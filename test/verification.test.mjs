import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createVerification,checkpointName,registerCheckpoint} from '../verification.mjs'
const W='write',C=checkpointName
function setup(g=createVerification(), id='s', opts={}){
  const session={id},agent={session,inbox:{nextTurn:[],nextStep:[]},model:{current:()=>({model:'B',provider:'mock'})}}
  let seq=0, step=0
  const callSeq=new Map()
  const ctl=new AbortController(),exec=(name,callId)=>({agent,name,callId,rootCallId:callId,signal:ctl.signal})
  const ev=(type,data,extra={})=>g.event(session,{type,data,seq:++seq,...extra})
  const binding={waitForInstruction:false,noticeId:'n',actionId:'action',evidence:{needsReview:0,entries:[]},...opts}
  g.arm(agent,{id:'delivery'},binding)
  ev('turn/start',{turn:2})
  function next(){ev('step/start',{step:++step,turn:2})}
  next()
  ev('user/message',{id:'delivery',source:{kind:'dsh-disconnect-relay',form:'notice'}})
  function calls(...list){ev('assistant/message',{turn:2,step,message:{content:list.map(([name,id])=>({type:'tool-call',name,id}))}})}
  function start(name,id,admit=true){ev('tool/call',{turn:2,step,name,callId:id});callSeq.set(id,seq);if(name==='read'&&admit)g.noteRead(exec(name,id));return seq}
  function end(id,isError=false,extra={},data={}){ev('tool/result',{turn:2,step,message:{toolCallId:id,isError,source:{kind:'tool',callId:id}},meta:{path:'/fixture',offset:1,totalLines:1,lines:[{number:1,text:'seed'}]},...data},{sourceEventSeqs:[callSeq.get(id)],...extra})}
  function read(id='r',fail=false){calls(['read',id]);const s=start('read',id);end(id,fail,{sourceEventSeqs:[s]})}
  function cp(list=[[C,'c']],args={},e=exec(C,'c')){
    calls(...list);start(C,e.callId);return g.complete(args,e)
  }
  function grant(){read();next();cp();end('c');next()}
  return {g,agent,ctl,ev,exec,next,calls,start,end,read,cp,grant,permitted:()=>g.permits(exec(W,'w'))}
}
test('receipt needs successful earlier read, independent check and committed success; same step stays closed',()=>{
 const f=setup();assert.equal(f.permitted(),false);assert.throws(()=>f.cp())
 f.next();f.read();assert.throws(()=>f.cp());const b=setup();b.read();b.next();assert.match(b.cp(),/next model step/);assert.equal(b.permitted(),false)
 b.end('c');assert.equal(b.permitted(),false);b.next();assert.equal(b.permitted(),true)
})
test('failed or unpaired read and failed checkpoint never open the gate',()=>{
 const f=setup();f.read('r',true);f.next();assert.throws(()=>f.cp())
 const b=setup();b.start('read','r');b.end('r',false,{sourceEventSeqs:[-1]});b.next();assert.throws(()=>b.cp())
 const c=setup();c.read();c.next();c.cp();c.end('c',true);c.next();assert.equal(c.permitted(),false)
})
test('default/wait mode, wrong notice, wrong agent and sub-calls cannot issue receipt',()=>{
 const a=setup(undefined,'s',{waitForInstruction:true});a.read();a.next();assert.throws(()=>a.cp())
 const b=setup();b.read();b.next();assert.throws(()=>b.cp(undefined,{noticeId:'old',readCallId:'r'}));assert.throws(()=>b.cp(undefined,undefined,{...b.exec(C,'c'),parent:{}}))
 const c=setup(b.g,'different');assert.throws(()=>b.cp(undefined,undefined,c.exec(C,'c')))
})
test('parallel checkpoint+write is refused; accepted foreign session cannot inherit verified state',()=>{
 const a=setup();a.read();a.next();assert.throws(()=>a.cp([[C,'c'],[W,'w']]))
 const b=setup(a.g,'other');b.grant();assert.equal(b.permitted(),true);assert.equal(a.permitted(),false)
})
test('uncertain mutations, unknown evidence and truncated unresolved list require user',()=>{
 for(const evidence of [undefined,{needsReview:1,entries:[]},{needsReview:1,entries:[{name:'edit',outcome:'failed-unverified'}]}]){
  const f=setup(undefined,'s',{evidence});f.read();f.next();assert.throws(()=>f.cp())
 }
 const f=setup(undefined,'s',{evidence:{needsReview:1,entries:[{name:'read',outcome:'unknown'}]}});f.grant();assert.equal(f.permitted(),true)
})
test('Stop, model change, a newer turn or human message revoke; no reload restoration of grants',()=>{
 for(const [type,data] of [['turn/end',{turn:2,reason:{kind:'aborted'}}],['turn/start',{turn:3}],['model/selection',{}],['user/message',{id:'new',source:{kind:'user'}}]]){
  const f=setup();f.grant();f.ev(type,data);assert.equal(f.permitted(),false)
 }
 const f=setup();f.grant();assert.equal(createVerification().permits(f.exec(W,'w')),false)
})
test('queued user, aborted invocation, newer route and disposed session are never privileged',()=>{
 const f=setup();f.grant();f.agent.inbox.nextTurn.push({id:'real-user'});assert.equal(f.permitted(),false)
 const b=setup();b.grant();b.ctl.abort();assert.equal(b.permitted(),false)
 const c=setup();c.grant();c.agent.model.current=()=>({provider:'third',model:'else'});assert.equal(c.permitted(),false)
 const d=setup();d.grant();d.g.expire(d.agent.session);assert.equal(d.permitted(),false)
})
test('failed or unsettled mutation after approval cannot be repeated using old receipt',()=>{
 const a=setup();a.grant();a.start(W,'w');a.end('w',true);assert.equal(a.permitted(),false)
 const b=setup();b.grant();b.start(W,'w');b.next();assert.equal(b.permitted(),false)
})

test('only the exact included checkpoint definition is admitted, not unrelated same-name tools',()=>{
 let registry
 const ctx={effect:fn=>fn(),tools:{include:r=>{registry=r;return ()=>{}}}}
 const gate=createVerification(),exact=registerCheckpoint(ctx,gate)
 const own=registry.get(checkpointName);assert.ok(own)
 assert.equal(exact({definition:own}),true);assert.equal(exact({definition:{name:checkpointName}}),false)
 assert.equal(exact({definition:own,parent:{}}),false)
 const conflict=registerCheckpoint({effect:fn=>fn(),tools:{include(){throw Error('duplicate')}}},gate)
 assert.equal(conflict({definition:own}),false)
})

test('legacy conditional registration scopes to the exact pending Agent and exact admitted definition',()=>{
 const good={},other={},signal=new AbortController().signal
 let definition,when
 const gate={visible:a=>a===good}
 let resolved
 const tools={
  register(t,opts){definition=t;when=opts.when;return ()=>{}},
  resolve(){},executable(){return resolved},
 }
 const allow=registerCheckpoint({effect:f=>f(),tools},gate)
 assert.ok(definition)
 assert.equal(when({agent:good,signal}),true)
 assert.equal(when({agent:other,signal}),false)
 assert.equal(when({agent:good,signal:AbortSignal.abort()}),false)
 assert.equal(allow({agent:good}),false)
 const set={view:a=>new Map([[checkpointName,a===good?definition:undefined]])}
 resolved=definition
 assert.equal(allow({agent:good,toolSet:set}),true)
 assert.equal(allow({agent:other,toolSet:set}),false)
 assert.equal(allow({agent:good,toolSet:set,parent:{}}),false)
 resolved={name:checkpointName}
 assert.equal(allow({agent:good,toolSet:set}),false)
 resolved=definition
 assert.equal(allow({agent:good,toolSet:{view:()=>new Map([[checkpointName,{name:checkpointName}]])}}),false)
 assert.equal(allow({agent:good,toolSet:{view:()=>{throw Error('disposed')}}}),false)
})
test('legacy registration not exposed without official conditional execution API',()=>{
 let calls=0
 const unsupported=registerCheckpoint({tools:{register(){calls++}},effect:f=>f()},{visible:()=>true})
 assert.equal(calls,0);assert.equal(unsupported({agent:{}}),false)
 const conflict=registerCheckpoint({tools:{register(){throw Error('conflict')},resolve(){},executable(){}},effect:f=>f()},{visible:()=>true})
 assert.equal(conflict({agent:{},toolSet:{}}),false)
})

test('opaque model-supplied arguments, stale evidence and non-object arguments never release gate',()=>{
 for(const params of [{noticeId:'n',readCallId:'r'},{readCallId:'forged'},[],null,'{}']){
  const f=setup();f.read();f.next();assert.throws(()=>f.cp(undefined,params));assert.equal(f.permitted(),false)
 }
 const stale=setup();stale.read();stale.next();stale.next();assert.throws(()=>stale.cp())
})
test('all read receipts in the immediately previous step must be native, admitted and successful',()=>{
 const f=setup();f.calls(['read','r1'],['read','r2']);f.start('read','r1');f.end('r1');f.start('read','r2');f.end('r2');f.next();f.cp();f.end('c');f.next();assert.equal(f.permitted(),true)
 const b=setup();b.calls(['read','r1'],['read','r2']);b.start('read','r1');b.end('r1');b.start('read','r2');b.end('r2',true);b.next();assert.throws(()=>b.cp())
 const c=setup();c.calls(['read','r1'],['read','r2']);c.start('read','r1');c.end('r1');c.start('read','r2');c.next();assert.throws(()=>c.cp())
})
test('unadmitted or nested read and forged native receipt cannot release gate',()=>{
 const f=setup();f.calls(['read','r']);f.start('read','r',false);f.end('r');f.next();assert.throws(()=>f.cp())
 const b=setup();b.calls(['read','r']);b.start('read','r',false);b.g.noteRead({...b.exec('read','r'),parent:{}});b.end('r');b.next();assert.throws(()=>b.cp())
 for(const data of [{meta:undefined},{message:{toolCallId:'r',isError:false,source:{kind:'tool',callId:'wrong'}}}]){
  const c=setup();c.calls(['read','r']);c.start('read','r');c.end('r',false,{},data);c.next();assert.throws(()=>c.cp())
 }
 const d=setup();d.calls(['read','r']);d.start('read','r');d.end('r',false,{sourceEventSeqs:undefined});d.next();assert.throws(()=>d.cp())
})
test('checkpoint committed receipt must match actual call sequence, and repeated checkpoint stays closed',()=>{
 const f=setup();f.read();f.next();f.cp();f.end('c',false,{sourceEventSeqs:[-1]});f.next();assert.equal(f.permitted(),false)
 const b=setup();b.grant();assert.throws(()=>b.cp());assert.equal(b.g.visible(b.agent),false)
})

test('composite and bounded long native read IDs plus opaque checkpoint IDs are bound by exact raw call sequence',()=>{
 const f=setup();const id='call_native|fc_1';f.read(id);f.next();const cp='call_checkpoint|fc_2'
 f.cp([[C,cp]],{},f.exec(C,cp));f.end(cp);f.next();assert.equal(f.permitted(),true)
 const b=setup();b.read('call_'+ 'x'.repeat(220)+'|fc_'+ 'y'.repeat(100));b.next();b.cp();b.end('c');b.next();assert.equal(b.permitted(),true)
})

test('opaque ID reuse across steps is allowed only with new genuine receipt; malformed, repeated and ambiguous events remain fail closed',()=>{
 const id='call|fc'
 const good=setup();good.read(id);good.next();good.read(id);good.next();good.cp();good.end('c');good.next();assert.equal(good.permitted(),true)
 for(const bad of ['x'.repeat(1025),'',' ','call|bad\u0000id']){
  const f=setup();f.read(bad);f.next();assert.throws(()=>f.cp());assert.equal(f.permitted(),false)
 }
 const d=setup();d.read(id);d.start('read',id);d.next();assert.throws(()=>d.cp())
 const e=setup();e.read(id);e.end(id);e.next();assert.throws(()=>e.cp())
 const f=setup();f.calls(['read',id],['read',id]);f.start('read',id);f.end(id);f.next();assert.throws(()=>f.cp())
})
test('mixed composite success and failed read cannot release; unmatchable prior evidence prevents even read-only name eligibility',()=>{
 const a=setup();a.calls(['read','call|one'],['read','call|two']);a.start('read','call|one');a.end('call|one');a.start('read','call|two');a.end('call|two',true);a.next();assert.throws(()=>a.cp())
 const b=setup(undefined,'s',{evidence:{needsReview:1,entries:[{name:'read',outcome:'unknown',unmatchable:true}]}});b.read('call|fc');b.next();assert.throws(()=>b.cp())
 const c=setup(undefined,'s',{evidence:{needsReview:1,entries:[{name:'write',outcome:'unknown'}]}});c.read('call|fc');c.next();assert.throws(()=>c.cp())
})
test('post-checkpoint opaque mutation mismatched or repeated result cannot authorize later steps',()=>{
 for(const mismatch of [true,false]){
  const f=setup();f.grant();f.start(W,'write|fc');f.end('write|fc',false,mismatch?{sourceEventSeqs:[-1]}:{})
  if(!mismatch)f.end('write|fc')
  f.next();assert.equal(f.permitted(),false)
 }
})
