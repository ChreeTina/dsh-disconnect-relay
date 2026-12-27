import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allowRetryOverride, canOffer, makeRelay, hasOpenRelayNotice, retryOverride, toolEvidence } from '../relay-core.mjs'

const A={provider:'api',model:'a'},B={provider:'api',model:'b'},C={provider:'api',model:'c'}
const config={enabled:true,promptSeconds:2,customTransient:true,transientRetries:2,
  transientSeconds:5,quotaRetries:0,quotaSeconds:60,retryProviders:'api, api-2'}
const event=(type,data)=>({type,data})
function fixture({beforeSelect=()=>{},afterStart=()=>{},settings=config}={}) {
  const log=[], queued=[], sent=[]
  let route=A, cancellations=0, clock=0
  const relay=makeRelay({
    route:()=>route,events:()=>log,pending:()=>queued,idle:async()=>{},isIdle:()=>true,
    cancel:()=>{cancellations++},select:r=>{beforeSelect(r);route=r},message:(text,meta)=>({id:'m'+sent.length,text,meta}),
    start:m=>{sent.push(m);afterStart(m)},take:id=>{const i=queued.findIndex(x=>x.id===id);return i<0?null:queued.splice(i,1)[0]},
    park:m=>queued.unshift(m),
  },()=>settings,()=>clock)
  return {relay,observe:(type,data)=>{const e=event(type,data);log.push(e);relay.observe(e)},sent,queued,
    time:v=>{clock=v},cancelled:()=>cancellations}
}
test('only exact, explicitly listed provider IDs own retries',()=>{
  assert.equal(allowRetryOverride('api-2',config),true)
  assert.equal(allowRetryOverride('api-3',config),false)
  assert.equal(allowRetryOverride('openai-codex',config),false)
  assert.equal(allowRetryOverride('api',{retryProviders:''}),false)
  assert.equal(allowRetryOverride('api',{retryProviders:'*'}),false)
})
test('stream closed is actionable without a native retry',()=>{
  assert.equal(canOffer('STREAM_CLOSED'),true)
  const f=fixture()
  f.observe('turn/end',{turn:1,reason:{kind:'error',error:{code:'STREAM_CLOSED'}}})
  assert.equal(f.relay.snapshot().offer.code,'STREAM_CLOSED')
})
test('quota waiting event works without a request-error hook and can expire without changing model',()=>{
  const f=fixture()
  f.observe('llm/retry',{turn:1,retryId:'q',delayMs:5000,retry:1,failure:{code:'PI_AI_ERROR'}})
  assert.equal(f.relay.snapshot().offer.promptVisible,true)
  f.time(2001)
  assert.equal(f.relay.snapshot().offer.promptVisible,false)
  assert.equal(f.sent.length,0)
})
test('an unrelated retry-start does not hide the waiting action',()=>{
  const f=fixture()
  f.observe('llm/retry',{turn:1,retryId:'new',delayMs:5000,retry:1,failure:{code:'RATE_LIMIT'}})
  f.observe('llm/retry-started',{turn:1,retryId:'old',retry:1})
  assert.equal(f.relay.snapshot().phase,'offered')
})
test('double confirmation cancels and queues once',async()=>{
  const f=fixture()
  f.observe('llm/retry',{turn:1,retryId:'new',delayMs:5000,retry:1,failure:{code:'RATE_LIMIT'}})
  const id=f.relay.snapshot().offer.id
  const results=await Promise.all([f.relay.confirm(id,B),f.relay.confirm(id,C)])
  assert.deepEqual(results.map(r=>r.ok),[true,false])
  assert.equal(f.cancelled(),1)
  assert.equal(f.sent.length,1)
})
test('replacement failure allows another explicit choice, but never preempts human input',async()=>{
  const f=fixture()
  f.observe('turn/end',{turn:1,reason:{kind:'error',error:{code:'AUTH'}}})
  await f.relay.confirm(f.relay.snapshot().offer.id,B)
  f.observe('turn/start',{turn:2})
  f.observe('turn/end',{turn:2,reason:{kind:'error',error:{code:'AUTH'}}})
  const {packet}=f.relay.snapshot()
  f.queued.push({id:'human'})
  assert.equal((await f.relay.resumeRetained(packet.actionId,C)).reason,'queued-human')
  f.queued.pop()
  assert.equal((await f.relay.resumeRetained(packet.actionId,C)).ok,true)
  assert.equal(f.sent.length,2)
  assert.notEqual(f.sent[0].id,f.sent[1].id)
  assert.equal(f.sent[0].text,f.sent[1].text)
})
test('receipt errors remain unverified and do not copy arguments',()=>{
  const events=[
    event('tool/call',{turn:1,step:1,callId:'a',name:'write',arguments:{private:'fixture'}}),
    event('tool/result',{turn:1,step:1,message:{toolCallId:'a',isError:true}}),
  ]
  const out=toolEvidence(events,1)
  assert.equal(out.failedUnverified,1)
  assert.equal(JSON.stringify(out).includes('fixture'),false)
})
test('manual retries never extend auth failures or disabled quota overrides',()=>{
  assert.equal(retryOverride({code:'AUTH'},config),undefined)
  assert.equal(retryOverride({code:'QUOTA'},config),undefined)
  assert.equal(retryOverride({code:'RATE_LIMIT',providerRetryAfterMs:12000},config).maxDelayMs,12000)
})

const D={provider:'api',model:'d'}
const fail=(f,turn)=>f.observe('turn/end',{turn,reason:{kind:'error',error:{code:'AUTH'}}})
test('an action from a prior retained offer cannot switch a later failure',async()=>{
  const f=fixture()
  fail(f,1)
  assert.equal((await f.relay.confirm(f.relay.snapshot().offer.id,B)).ok,true)
  f.observe('turn/start',{turn:2})
  fail(f,2)
  const first=f.relay.snapshot().packet
  assert.equal((await f.relay.resumeRetained(first.actionId,C)).ok,true)
  f.observe('turn/start',{turn:3})
  fail(f,3)
  const second=f.relay.snapshot().packet
  assert.equal(first.id,second.id)
  assert.notEqual(first.actionId,second.actionId)
  assert.equal((await f.relay.resumeRetained(first.actionId,D)).reason,'stale')
  assert.equal(f.sent.length,2)
  assert.equal((await f.relay.resumeRetained(second.actionId,D)).ok,true)
  assert.equal(f.sent.length,3)
})
test('a failing select before dispatch can be retried with an explicit new route',async()=>{
  const f=fixture({beforeSelect:r=>{if(r===B)throw Error('fixture select rejected')}})
  fail(f,1)
  const original=f.relay.snapshot().offer.id
  assert.equal((await f.relay.confirm(original,B)).reason,'host-rejected')
  assert.equal(f.sent.length,0)
  const packet=f.relay.snapshot().packet
  assert.ok(packet.actionId)
  assert.notEqual(packet.actionId,original)
  assert.equal((await f.relay.resumeRetained(packet.actionId,C)).ok,true)
  assert.equal(f.sent.length,1)
})
test('a throw from dispatch does not rearm an ambiguous request',async()=>{
  const f=fixture({afterStart:()=>{throw Error('fixture lost acknowledgement')}})
  fail(f,1)
  assert.equal((await f.relay.confirm(f.relay.snapshot().offer.id,B)).reason,'host-rejected')
  assert.equal(f.sent.length,1)
  const packet=f.relay.snapshot().packet
  assert.equal(packet.actionId,null)
  assert.equal((await f.relay.resumeRetained(packet.id,C)).reason,'stale')
  assert.equal(f.sent.length,1)
})
test('official restart continuation carries read-only only for interrupted relay turns',()=>{
  const relay=event('user/message',{source:{kind:'dsh-disconnect-relay',form:'notice'},
    content:[{type:'text',text:'[DSH Relay 00000000-0000-4000-8000-000000000000] handoff'}]})
  const official=event('user/message',{source:{kind:'session-auto-resume'},content:[]})
  const user=event('user/message',{source:{kind:'human'},content:[]})
  const start=event('turn/start',{})
  const interrupted=event('turn/end',{reason:{kind:'interrupted'}})
  const completed=event('turn/end',{reason:{kind:'completed'}})
  assert.equal(hasOpenRelayNotice([start,relay,interrupted,start,official]),true)
  assert.equal(hasOpenRelayNotice([start,relay,interrupted,start,official,interrupted,start,official]),true)
  assert.equal(hasOpenRelayNotice([start,relay,completed,start,official]),false)
  assert.equal(hasOpenRelayNotice([start,relay,interrupted,start,official,user]),false)
  assert.equal(hasOpenRelayNotice([start,relay,interrupted,start,user]),false)
})


test('default waits, optional override is bound to one accepted action, and setting false enables auto mode',async()=>{
  for(const [setting,choice,expected] of [[undefined,undefined,true],[true,false,false],[false,undefined,false],[false,true,true],[false,'false',false]]){
    const f=fixture({settings:{...config,waitForInstruction:setting}})
    fail(f,1)
    const {id}=f.relay.snapshot().offer
    assert.equal((await f.relay.confirm(id,B,{waitForInstruction:choice})).ok,true)
    const [sent]=f.sent
    assert.equal(sent.meta.actionId,id)
    assert.equal(sent.meta.waitForInstruction,expected)
    assert.match(sent.text,new RegExp('DSH Relay '+sent.meta.noticeId))
    assert.equal(sent.text.includes('relay_verify_continue'),!expected)
    assert.equal(sent.text.includes('Wait for the next user message'),expected)
  }
})
test('manual same-model retry does not enter auto mode even if the setting is off',async()=>{
  const f=fixture({settings:{...config,waitForInstruction:false}})
  fail(f,1)
  assert.equal((await f.relay.confirm(f.relay.snapshot().offer.id,A,{retrySame:true,waitForInstruction:false})).ok,true)
  assert.equal(f.sent[0].meta.waitForInstruction,true)
})
test('auto failure retains both original and fresh evidence and new explicit action identity',async()=>{
  const f=fixture({settings:{...config,waitForInstruction:false}})
  f.observe('tool/call',{turn:1,step:1,callId:'prior_read',name:'read'})
  f.observe('tool/result',{turn:1,step:1,message:{toolCallId:'prior_read',isError:false}})
  fail(f,1)
  const firstId=f.relay.snapshot().offer.id
  assert.equal((await f.relay.confirm(firstId,B)).ok,true)
  f.observe('turn/start',{turn:2})
  f.observe('tool/call',{turn:2,step:2,callId:'new_mutation',name:'write'})
  fail(f,2)
  const retained=f.relay.snapshot().packet
  assert.equal(retained.evidence.needsReview,1)
  assert.equal(retained.evidence.completed,1)
  assert.equal(retained.evidence.total,2)
  assert.match(retained.text,/unknown; verify first: write \(new_mutation\)/)
  assert.notEqual(retained.actionId,firstId)
  assert.equal((await f.relay.resumeRetained(firstId,C)).reason,'stale')
  assert.equal((await f.relay.resumeRetained(retained.actionId,C,{waitForInstruction:true})).ok,true)
  assert.equal(f.sent[1].meta.actionId,retained.actionId)
  assert.equal(f.sent[1].meta.noticeId,f.sent[0].meta.noticeId)
  assert.notEqual(f.sent[0].id,f.sent[1].id)
  assert.equal(f.sent[1].meta.waitForInstruction,true)
  assert.equal(f.sent[1].meta.evidence.needsReview,1)
})
