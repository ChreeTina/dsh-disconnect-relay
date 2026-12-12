import { test } from 'node:test'
import assert from 'node:assert/strict'
import { templateChoices, isTemplate, selectTemplate, templateText } from '../templates.mjs'
import { handoffText, toolEvidence } from '../relay-core.mjs'

const known=[
  ['gpt-6.2','gpt'],['openai/gpt-6.2','gpt'],['claude-haiku-5-5','claude'],
  ['anthropic/claude-sonnet-5-5','claude'],['deepseek-v4-pro','deepseek'],
  ['google/gemini-3.1-flash','gemini'],['fast','generic'],['grok-4','generic'],
  ['not-claude-haiku-5-5','generic'],['glm-5.3','generic'],
]
for(const [model,expected] of known)test(model+' routes to '+expected,()=>{
  assert.equal(selectTemplate({provider:'gateway',model}),expected)
})
test('provider name alone is not a model alias; explicit family wins',()=>{
  assert.equal(selectTemplate({provider:'anthropic',model:'fast'}),'generic')
  assert.equal(selectTemplate({provider:'proxy',model:'gpt-6.2'},'claude'),'claude')
  assert.equal(selectTemplate({model:'claude-haiku-5-5'},'generic'),'generic')
  assert.equal(isTemplate('__proto__'),false)
  assert.equal(isTemplate(['gpt']),false)
})
const e=(type,data)=>({type,data})
const events=[
  e('tool/call',{turn:2,step:1,callId:'committed',name:'write',arguments:{fixture:'never include this'}}),
  e('tool/result',{turn:2,step:1,error:{code:'IO_ERROR'},message:{toolCallId:'committed',isError:true}}),
  e('assistant/message',{turn:2,step:2,message:{content:[{type:'tool-call',id:'not-dispatched',name:'write'}]}}),
  e('tool/result',{turn:2,step:2,error:{code:'ABORTED_BEFORE_DISPATCH'},message:{toolCallId:'not-dispatched',isError:true}}),
  e('tool/call',{turn:2,step:3,callId:'indeterminate',name:'write'}),
  e('tool/result',{turn:2,step:3,error:{code:'ABORTED'},message:{toolCallId:'indeterminate',isError:true}}),
]
test('host abort aliases separate not dispatched and indeterminate',()=>{
  const evidence=toolEvidence(events,2)
  assert.equal(evidence.notDispatched,1)
  assert.equal(evidence.failedUnverified,1)
  assert.equal(evidence.unknown,1)
})
test('same evidence and safeguards across all templates without copying raw args',()=>{
  const texts=[]
  for(const profile of templateChoices.filter(x=>x!=='auto')){
    const rendered=handoffText('fixture',events,2,profile)
    assert.match(rendered,/Use only read-only tools on this turn/)
    assert.match(rendered,/failed; effects unverified: write \(committed\)/)
    assert.match(rendered,/unknown; verify first: write \(indeterminate\)/)
    assert.match(rendered,/not dispatched: write \(not-dispatched\)/)
    assert.doesNotMatch(rendered,/never include this/)
    assert.ok(templateText(profile).length<=720)
    texts.push(rendered)
  }
  assert.equal(new Set(texts).size,5)
})

test('a journaled relay turn stays read-only over controller loss, but an old or spoofed notice does not',async()=>{
  const {hasOpenRelayNotice}=await import('../relay-core.mjs')
  const notice={source:{kind:'dsh-disconnect-relay',form:'notice'},content:[
    {type:'text',text:'[DSH Relay 12345678-1234-1234-1234-123456789abc] Handoff.'},
  ]}
  const history=[e('turn/start',{turn:2}),e('user/message',notice),e('assistant/message',{})]
  assert.equal(hasOpenRelayNotice(history),true)
  assert.equal(hasOpenRelayNotice([...history,e('turn/end',{turn:2})]),false)
  assert.equal(hasOpenRelayNotice([...history,e('turn/end',{turn:2}),e('turn/start',{turn:3})]),false)
  assert.equal(hasOpenRelayNotice([e('turn/start',{}),e('user/message',{...notice,source:{kind:'user'}})]),false)
  assert.equal(hasOpenRelayNotice([{...e('user/message',notice),surfaceOp:'replace'}]),false)
})
