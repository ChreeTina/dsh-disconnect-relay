const { createCodexQuotaRetryHandler } = await import(process.env.DSH_RELAY_CODEX_QUOTA_MODULE!)
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import { afterEach, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import LlmRuntime, { createUserMessage, LlmAdapter, LlmError, resolveRetryPolicy } from '@deepseek-ai/dsh-llm'
import type { GenerateOptions, StreamChunk, ToolCallId } from '@deepseek-ai/dsh-llm'
import { type SessionId } from '@deepseek-ai/dsh-session'
import SessionStore from '@deepseek-ai/dsh-session-store'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import { defineContentToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import TokenMeter from '@deepseek-ai/dsh-token-meter'
import BasicCompaction from '@deepseek-ai/dsh-compaction-basic'
import * as retry from '../../src/index.ts'
import * as relay from './index.mjs'
import { appendFile, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { retryOverride, describeTools, toolEvidence, makeRelay } from './relay-core.mjs'

const OLD={provider:'openai-codex',model:'model'}
const NEW={provider:'new',model:'model'}
const BIG={provider:'big',model:'model'}
function response(text:string): StreamChunk[] {return [
  {type:'block-start',index:0,blockType:'text'},
  {type:'text-delta',index:0,text},
  {type:'block-end',index:0,block:{type:'text',text}},
  {type:'finish',reason:{kind:'stop'}},
]}
function write(id:string, name='write_note', args='{"id":"A"}'): StreamChunk[] {
  const tool=brandString<ToolCallId>(id)
  return [{type:'block-start', index:0, blockType:'tool-call'},
    {type:'tool-call-delta',index:0,id:tool,name,argumentsDelta:args},
    {type:'block-end',index:0,block:{type:'tool-call',id:tool,name,arguments:args}},
    {type:'finish',reason:{kind:'tool-calls'}}]
}
class Adapter extends LlmAdapter {
  readonly requests:GenerateOptions[]=[]
  constructor(readonly script:(StreamChunk[]|Error)[],readonly window=100000, readonly noRetry=false){super()}
  override providerRetryPolicy(){
    return resolveRetryPolicy({mode:'normal',maxRetries:this.noRetry?0:2,backoff:{initialDelayMs:500,maxDelayMs:10000,jitterRatio:0}},'fixture')
  }
  override async listModels(provider:string){return [{provider,id:'model',name:provider,inputModalities:['text' as const]}]}
  override async resolveModel(provider:string,model:string){return {provider,id:model,name:model,context:{contextWindow:this.window}}}
  override async *stream(options:GenerateOptions):AsyncIterable<StreamChunk>{
    this.requests.push(options)
    const row=this.script.shift()
    if(row instanceof Error)throw row
    if(!row)throw new Error('script exhausted')
    yield* row
  }
}
let number=0
const contexts:Context[]=[]
const folders:string[]=[]
afterEach(async()=>{vi.useRealTimers();for(const c of contexts.splice(0))await c.fiber.dispose();for(const p of folders.splice(0))await rm(p,{recursive:true,force:true})})
async function harness(args:{
  old:(StreamChunk[]|Error)[]; next:(StreamChunk[]|Error)[]; big?:(StreamChunk[]|Error)[];
  nextWindow?:number; compact?:boolean; config?:Record<string,unknown>; fixtureFile?:string; loseReceipt?:boolean; codexHook?:boolean; providerNoRetry?:boolean
}){
  const ctx=new Context()
  contexts.push(ctx)
  for(const p of [LlmRuntime,SessionStore,PersistedSessionDataService,SessionProjectionRegistry,SystemPrompt,ToolRuntime,NativeToolRegistry,AgentRegistry])await ctx.plugin(p as never)
  await ctx.plugin(Object.assign(async(c:Context)=>retry.apply(c,{},{}),{inject:retry.inject}))
  if(args.compact){await ctx.plugin(TokenMeter);await ctx.plugin(BasicCompaction,{headroomTokens:0,maxTokens:32,thresholdRatio:.5,retainTokens:100})}
  await ctx.plugin(AgentLoop,{agents:[]})
  const old=new Adapter(args.old,undefined,args.providerNoRetry),next=new Adapter(args.next,args.nextWindow),big=new Adapter(args.big??[])
  for(const [p,a] of [['openai-codex',old],['new',next],['big',big]] as const)ctx.llm.registerAdapter([p],a)
  const writes:string[]=[]
  ctx.tools.register(defineContentToolFixture({name:'write_note',description:'fixture write',parameters:{id:{type:'string',required:true}},
    async execute(a){
      writes.push(String(a.id))
      if(args.fixtureFile)await appendFile(args.fixtureFile,String(a.id)+'\n','utf8')
      if(args.loseReceipt)throw new Error('simulated acknowledgement loss after file write')
      return [{type:'text',text:'wrote'}]
    },
  }))
  if(args.fixtureFile)ctx.tools.register(defineContentToolFixture({name:'read',description:'fixture read',parameters:{id:{type:'string',required:true}},
    async execute(){return [{type:'text',text:'observed file: '+await readFile(args.fixtureFile!,'utf8')}]},
  }))
  let route: (req:Request)=>Promise<Response>
  ctx.provide('connection',{fetch:{register(x){route=x.fetch;return ()=>{}}}} as never)
  await ctx.plugin(Object.assign((c:Context)=>relay.apply(c,args.config??{}),{inject:relay.inject}))
  if(args.codexHook)ctx.on('agent/request-error',createCodexQuotaRetryHandler({
    usageReader:{async read(){return {rateLimits:[{id:'codex',windows:[{
      usedPercent:100,windowSeconds:18000,resetsAt:Math.ceil(Date.now()/1000)+60,
    }]}]}}},
  }),true)
  const id=brandString<SessionId>('relay-fixture-'+(++number))
  const agent=await ctx.agentLoop.create(id,{...OLD,maxTokens:32})
  const start=(text='continue task')=>agent.followup(createUserMessage({content:[{type:'text',text}],source:{kind:'user'}}))
  const status=async()=> (await route(new Request('http://localhost/api/dsh-disconnect-relay?session='+id))).json()
  const post=async(body,headers=true)=> (await route(new Request('http://localhost/api/dsh-disconnect-relay?session='+id,{
    method:'POST',headers:{'content-type':'application/json',...(headers?{'x-dsh-relay':'action'}:{})},body:JSON.stringify(body),
  }))).json()
  const waiting=()=>new Promise<void>(ok=>{const off=ctx.on('session/event',(s,e)=>{if(s===agent.session&&e.type==='llm/retry'){off();ok()}})})
  const events=(type:string)=>agent.session.snapshotEvents().filter(e=>e.type===type)
  return {agent,old,next,big,start,status,post,waiting,events,writes}
}
const rate=()=>new LlmError('limited','RATE_LIMIT')
const exhausted=()=>new LlmError('no allowance','QUOTA')

it('bounded retry override prefers server delay, and does not retry AUTH',()=>{
  const cfg={...relay.defaults,customTransient:true,quotaRetries:2}
  expect(retryOverride({code:'RATE_LIMIT',providerRetryAfterMs:12_000},cfg)).toMatchObject({mode:'normal',maxRetries:5,initialDelayMs:5000,maxDelayMs:12000})
  expect(retryOverride({code:'QUOTA'},cfg)).toMatchObject({maxRetries:2,initialDelayMs:300000})
  expect(retryOverride({code:'QUOTA'},relay.defaults)).toBeUndefined()
  expect(retryOverride({code:'AUTH'},cfg)).toBeUndefined()
})
it('records unknown actions but does not put arguments in the handoff',()=>{
  expect(describeTools([{type:'tool/call',data:{callId:'a',name:'write_note',arguments:'PRIVATE'}}]))
    .toEqual([{id:'a',name:'write_note',status:'unknown; verify first'}])
})
it.each([true,false])('dismiss or timeout never launches another model (dismiss=%s)',async dismiss=>{
  vi.useFakeTimers()
  const h=await harness({old:[rate(),response('old recovered')],next:[],config:{promptSeconds:1,customTransient:true,transientSeconds:5}})
  const event=h.waiting();h.start();await event
  const {offer}=(await h.status()).state
  if(dismiss)await h.post({id:offer.id,action:'dismiss'})
  await vi.advanceTimersByTimeAsync(1_100)
  expect((await h.status()).state.offer.promptVisible).toBe(false)
  expect(h.old.requests).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(4_100)
  await h.agent.whenIdle()
  expect(h.old.requests).toHaveLength(2)
  expect(h.next.requests).toHaveLength(0)
  expect(await h.post({id:offer.id,action:'switch',...NEW})).toMatchObject({ok:false,reason:'stale'})
})
it('quota without retry is actionable and only accepts explicit, valid switches',async()=>{
  const h=await harness({old:[exhausted()],next:[response('new')]})
  h.start();await h.agent.whenIdle()
  expect(h.events('llm/retry')).toHaveLength(0)
  const {offer}=(await h.status()).state
  expect(offer).toMatchObject({code:'QUOTA',kind:'failed'})
  expect(await h.post({id:offer.id,action:'switch',...NEW},false)).toMatchObject({ok:false})
  expect(await h.post({id:offer.id,action:'switch',provider:'made-up',model:'made-up'})).toMatchObject({ok:false})
  expect(h.next.requests).toHaveLength(0)
  expect(await h.post({id:offer.id,action:'switch',...NEW})).toMatchObject({ok:true})
  await h.agent.whenIdle()
  expect(h.next.requests).toHaveLength(1)
  expect(JSON.stringify(h.next.requests[0])).toContain('[DSH Relay')
})
it('explicit switch cancels the native backoff; two clicks open only one turn',async()=>{
  vi.useFakeTimers()
  const h=await harness({old:[rate()],next:[response('one handoff')]})
  const event=h.waiting();h.start();await event
  const {offer}=(await h.status()).state
  const a=await Promise.all([h.post({id:offer.id,action:'switch',...NEW}),h.post({id:offer.id,action:'switch',...NEW})])
  expect(a.filter(x=>x.ok)).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(60_000);await h.agent.whenIdle()
  expect(h.old.requests).toHaveLength(1)
  expect(h.next.requests).toHaveLength(1)
  expect(h.events('llm/retry-started')).toHaveLength(0)
})
it('keeps queued user input instead of switching under it',async()=>{
  vi.useFakeTimers()
  const h=await harness({old:[rate(),response('retry'),response('queued')],next:[]})
  const event=h.waiting();h.start();await event
  h.start('user queued a new message')
  const {offer}=(await h.status()).state
  expect(await h.post({id:offer.id,action:'switch',...NEW})).toMatchObject({ok:false,reason:'queued-human'})
  await vi.advanceTimersByTimeAsync(1000);await h.agent.whenIdle()
  expect(h.next.requests).toHaveLength(0);expect(h.old.requests).toHaveLength(3)
})
it('first relay turn rejects repeated write even if the new model asks again',async()=>{
  vi.useFakeTimers()
  const h=await harness({old:[write('call-1'),rate()],next:[write('call-2'),response('blocked correctly')]})
  const event=h.waiting();h.start();await event
  const {offer}=(await h.status()).state
  await h.post({id:offer.id,action:'switch',...NEW});await h.agent.whenIdle()
  expect(h.writes).toEqual(['A'])
  expect(JSON.stringify(h.next.requests[0])).toContain('completed: write_note (call-1)')
  expect(JSON.stringify(h.next.requests[1])).toContain('for read-only verification')
})
it('real compaction failure preserves the queued handoff and can be recovered on one explicitly selected fitting route',async()=>{
  const h=await harness({old:[response('previous result '+'evidence fixture '.repeat(220)),exhausted(),new LlmError('old unavailable','TRANSPORT')],
    next:[],nextWindow:2000,big:[response('recovered on fitting route')],compact:true})
  h.start('prior goal '+'project work '.repeat(120));await h.agent.whenIdle()
  h.start('continue existing work');await h.agent.whenIdle()
  const {offer}=(await h.status()).state
  await h.post({id:offer.id,action:'switch',...NEW});await h.agent.whenIdle()
  expect(h.old.requests.filter(r=>r.purpose==='compaction')).toHaveLength(1)
  expect(h.next.requests).toHaveLength(0)
  const state=(await h.status()).state
  expect(state.phase).toBe('retained')
  expect(h.agent.inbox.nextTurn.filter(m=>JSON.stringify(m).includes('[DSH Relay'))).toHaveLength(1)
  expect(await h.post({id:state.packet.actionId,action:'resume-retained',...BIG})).toMatchObject({ok:true})
  await h.agent.whenIdle()
  expect(h.big.requests).toHaveLength(1)
  expect(JSON.stringify(h.big.requests[0])).toContain('[DSH Relay')
  expect(h.agent.inbox.nextTurn).toHaveLength(0)
})
it('configured quota retry is bounded and preserves current route without confirmation',async()=>{
  vi.useFakeTimers()
  const h=await harness({old:[exhausted(),exhausted(),response('must not run')],next:[],config:{quotaRetries:1,quotaSeconds:5}})
  const scheduled=h.waiting();h.start();await scheduled
  expect((await h.status()).state.offer).toMatchObject({code:'QUOTA',kind:'waiting'})
  await vi.advanceTimersByTimeAsync(60_000)
  await h.agent.whenIdle()
  expect(h.old.requests).toHaveLength(2)
  expect(h.next.requests).toHaveLength(0)
  expect((await h.status()).state.offer).toMatchObject({code:'QUOTA',kind:'failed'})
})
it('custom transient limit survives alternating failure types',async()=>{
  vi.useFakeTimers()
  const h=await harness({old:[rate(),new LlmError('offline','TRANSPORT'),rate(),response('must not run')],next:[],
    config:{customTransient:true,transientRetries:2,transientSeconds:1}})
  const scheduled=h.waiting();h.start();await scheduled
  await vi.advanceTimersByTimeAsync(60_000);await h.agent.whenIdle()
  expect(h.old.requests).toHaveLength(3)
  expect(h.next.requests).toHaveLength(0)
})
it('human stop and plugin disable do not create a new handoff',async()=>{
  vi.useFakeTimers()
  const h=await harness({old:[rate(),response('unused')],next:[]})
  const scheduled=h.waiting();h.start();await scheduled
  h.agent.cancel({kind:'user'})
  await h.agent.whenIdle()
  expect((await h.status()).state.offer).toBeNull()
  expect(h.next.requests).toHaveLength(0)
  const off=await harness({old:[exhausted()],next:[],config:{enabled:false}})
  off.start();await off.agent.whenIdle()
  expect(await off.status()).toMatchObject({enabled:false,state:{phase:'idle'}})
})

function call(turn:number,step:number,callId:string,name:string='write'){
  return {type:'tool/call',data:{turn,step,callId,name,arguments:'PRIVATE_ARGUMENT'}}
}
function receipt(turn:number,step:number,toolCallId:string,isError:boolean,code?:string){
  return {type:'tool/result',surfaceOp:'append',data:{turn,step,message:{toolCallId,isError,content:[{type:'text',text:'PRIVATE_RECEIPT'}]},
    ...(code?{error:{code}}:{})}}
}
it('correlates receipts by turn, step and call ID; abort is not proof of no effect',()=>{
  const entries=[
    call(2,1,'same'),receipt(2,1,'same',false),
    call(3,1,'same'),receipt(3,1,'same',true,'TOOL_NOT_STARTED'),
    call(3,2,'same'),receipt(3,2,'same',true,'TOOL_OUTCOME_UNKNOWN'),
    call(3,3,'aborted'),receipt(3,3,'aborted',true,'TOOL_ABORTED'),
    call(3,3,'never'),receipt(3,3,'never',true,'TOOL_ABORTED_BEFORE_DISPATCH'),
    call(3,3,'failed'),receipt(3,3,'failed',true),
    call(3,3,'missing'),call(3,3,'done'),receipt(3,3,'done',false),
    {...receipt(3,3,'done',true),surfaceOp:'replace'},
    receipt(3,4,'missing',false), // Same id is not a receipt for another step.
  ]
  const result=toolEvidence(entries,3)
  expect(result).toMatchObject({needsReview:4,unknown:3,failedUnverified:1,notDispatched:2,completed:1,total:7})
  expect(result.entries.filter(e=>e.id==='same').map(e=>e.outcome)).toEqual(['unknown','not-dispatched'])
  expect(JSON.stringify(result)).not.toContain('PRIVATE_')
})
it('prioritizes unconfirmed operations over more than 30 newer successes',()=>{
  const steps=Array.from({length:35},(_,i)=>[call(4,i+1,'done'+i),receipt(4,i+1,'done'+i,false)]).flat()
  const result=toolEvidence([call(4,0,'awaiting'),...steps],4)
  expect(result).toMatchObject({needsReview:1,completed:35,total:36})
  expect(result.entries).toHaveLength(30)
  expect(result.entries[0]).toMatchObject({id:'awaiting',outcome:'unknown'})
})
it('refreshes evidence from the settled journal rather than trusting the old prompt',async()=>{
  const journal=[call(1,1,'pending')]
  const failure={code:'TRANSPORT'}
  let queued=''
  const c=makeRelay({route:()=>OLD,events:()=>journal,pending:()=>[],cancel:()=>{
    journal.push(receipt(1,1,'pending',true,'TOOL_ABORTED'))
    journal.push(call(1,1,'finished'),receipt(1,1,'finished',false))
  },idle:async()=>{},select:()=>{},message:text=>text,start:m=>{queued=m}},()=>relay.defaults)
  c.observe({type:'turn/start',data:{turn:1}})
  c.observe({type:'llm/retry',data:{turn:1,failure,retry:1,delayMs:5000}})
  expect(c.snapshot().offer.evidence).toMatchObject({needsReview:1,completed:0})
  expect(await c.confirm(c.snapshot().offer.id,NEW)).toMatchObject({ok:true})
  expect(queued).toContain('completed: write (finished)')
  expect(queued).toContain('unknown; verify first: write (pending)')
})
it('a real file write followed by an ambiguous error survives handoff without a duplicate write',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'dsh-relay-receipt-'));folders.push(folder)
  const fixtureFile=join(folder,'notes.txt')
  const h=await harness({old:[write('original'),exhausted()],
    next:[write('repeat'),write('inspect','read'),response('checked one existing write'),write('new-turn','write_note','{"id":"B"}'),response('user approved a new edit')],
    fixtureFile,loseReceipt:true})
  h.start();await h.agent.whenIdle()
  expect(await readFile(fixtureFile,'utf8')).toBe('A\n')
  expect(h.events('tool/result')[0].data.message.isError).toBe(true)
  const {offer}=(await h.status()).state
  expect(offer.evidence).toMatchObject({needsReview:1,failedUnverified:1,completed:0})
  expect(offer.evidence.entries[0]).toMatchObject({id:'original',outcome:'failed-unverified'})
  expect(await h.post({id:offer.id,action:'switch',...NEW})).toMatchObject({ok:true})
  await h.agent.whenIdle()
  expect(await readFile(fixtureFile,'utf8')).toBe('A\n')
  expect(h.writes).toEqual(['A'])
  expect(JSON.stringify(h.next.requests[0])).toContain('failed; effects unverified: write_note (original)')
  expect(JSON.stringify(h.next.requests[1])).toContain('for read-only verification')
  expect(JSON.stringify(h.next.requests[2])).toContain('observed file:')
  h.start('Please write B now.');await h.agent.whenIdle()
  expect(h.writes).toEqual(['A','B'])
  expect(await readFile(fixtureFile,'utf8')).toBe('A\nB\n')
})

it('audit: subscription quota hook registered after Relay leaves a Relay card even when taking first priority',async()=>{
  vi.useFakeTimers()
  const h=await harness({old:[rate(),response('quota recovered')],next:[],codexHook:true})
  const scheduled=h.waiting();h.start();await scheduled
  expect(h.events('llm/retry')[0]?.data?.retryId).toMatch(/^codex-quota-/)
  expect((await h.status()).state).toMatchObject({phase:'offered',offer:{kind:'waiting'}})
  await vi.advanceTimersByTimeAsync(80_000);await h.agent.whenIdle()
  expect(h.old.requests).toHaveLength(2)
  expect(h.next.requests).toHaveLength(0)
})
it('audit: custom Relay preserves an unlisted subscription no-retry policy',async()=>{
  vi.useFakeTimers()
  const h=await harness({old:[rate(),response('unexpected retry')],next:[],providerNoRetry:true,
    config:{customTransient:true,transientRetries:1,transientSeconds:1}})
  h.start();await h.agent.whenIdle()
  expect(h.events('llm/retry')).toHaveLength(0)
  expect(h.old.requests).toHaveLength(1)
})

it('audit: host STREAM_CLOSED shows a switch offer after the turn fails',async()=>{
  const h=await harness({old:[new LlmError('stream closed','STREAM_CLOSED')],next:[],providerNoRetry:true})
  h.start();await h.agent.whenIdle()
  expect(h.events('turn/end').at(-1)?.data?.reason).toMatchObject({kind:'error'})
  expect((await h.status()).state).toMatchObject({phase:'offered',offer:{code:'STREAM_CLOSED',kind:'failed'}})
})

it('audit: explicit switch aborts the real Codex quota hook and resumes exactly once',async()=>{
  vi.useFakeTimers()
  const h=await harness({old:[rate(),response('unexpected old retry')],next:[response('new continued')],codexHook:true})
  const scheduled=h.waiting();h.start();await scheduled
  const {offer}=(await h.status()).state
  expect(offer.kind).toBe('waiting')
  expect(await h.post({id:offer.id,action:'switch',...NEW})).toMatchObject({ok:true})
  await vi.advanceTimersByTimeAsync(80_000);await h.agent.whenIdle()
  expect(h.old.requests).toHaveLength(1)
  expect(h.next.requests).toHaveLength(1)
  expect(h.events('llm/retry-started')).toHaveLength(0)
})

it('audit: another explicit selection resumes after the first replacement consumed its notice and failed',async()=>{
  const h=await harness({old:[exhausted()],next:[new LlmError('cannot authorize','AUTH')],big:[response('third continued')],providerNoRetry:true})
  h.start();await h.agent.whenIdle()
  const {offer}=(await h.status()).state
  expect(await h.post({id:offer.id,action:'switch',...NEW})).toMatchObject({ok:true})
  await h.agent.whenIdle()
  const {phase,packet}=(await h.status()).state
  expect(phase).toBe('retained')
  expect(h.agent.inbox.nextTurn).toHaveLength(0)
  expect(await h.post({id:packet.actionId,action:'resume-retained',...BIG})).toMatchObject({ok:true})
  await h.agent.whenIdle()
  expect(h.old.requests).toHaveLength(1)
  expect(h.next.requests).toHaveLength(1)
  expect(h.big.requests).toHaveLength(1)
  expect((await h.status()).state.phase).toBe('complete')
})
