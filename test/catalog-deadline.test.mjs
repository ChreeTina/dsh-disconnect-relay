import assert from 'node:assert/strict'
import {setImmediate as tick} from 'node:timers/promises'
import {test} from 'node:test'
import {apply} from '../index.mjs'

function fixture() {
  const hooks=new Map()
  const old={provider:'primary',model:'m'}
  const target={provider:'backup',model:'m'}
  let selected=old, started=0,route,resolveCatalogue
  let hangs=true
  const session={id:'catalog-hang',header:{},deriveMessages:()=>[],snapshotEvents:()=>[]}
  const agent={session,status:'idle',whenIdle:async()=>{},inbox:{nextStep:[],nextTurn:[]},
    model:{current:()=>selected,select:t=>{selected=t}},followup:()=>started++}
  const models=[{id:'m',inputModalities:['text']}]
  const ctx={
    effect:fn=>fn(),inject(){},
    agents:{get:id=>id===session.id?agent:undefined},tools:{guard:()=>()=>{}},
    llm:{listModels:()=>hangs?new Promise(resolve=>{resolveCatalogue=resolve}):Promise.resolve(models)},
    connection:{fetch:{register:x=>{route=x.fetch}}},on:(name,fn)=>hooks.set(name,fn),
  }
  apply(ctx,{})
  const status=new URL('http://localhost/api/dsh-disconnect-relay?session='+session.id)
  hooks.get('session/event')(session,{type:'turn/end',data:{turn:1,reason:{kind:'error',error:{code:'QUOTA'}}}})
  return {
    async post(signal) {
      const id=(await (await route(new Request(status))).json()).state.offer.id
      return route(new Request(status,{method:'POST',signal,headers:{'content-type':'application/json','x-dsh-relay':'action'},body:JSON.stringify({action:'switch',id,...target})}))
    },
    release(){hangs=false;resolveCatalogue?.(models)},
    stopped(){hooks.get('session/event')(session,{type:'turn/end',data:{turn:1,reason:{kind:'aborted',reason:{kind:'user'}}}})},
    counts(){return {selected,started}},
    old,target,
  }
}
test('confirm catalogue cannot authorize a late handoff, a new explicit confirmation works',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const f=fixture()
  const p=f.post()
  await tick()
  t.mock.timers.tick(10001)
  const timeout=await p
  assert.equal(timeout.status,502)
  assert.deepEqual(await timeout.json(),{ok:false,reason:'catalog-unavailable'})
  f.release()
  await tick()
  assert.deepEqual(f.counts(),{selected:f.old,started:0})
  const manual=await f.post()
  assert.equal(manual.status,200)
  assert.deepEqual(f.counts(),{selected:f.target,started:1})
})
test('caller disconnect makes confirmation stale; uncooperative adapter cannot finish switch',async()=>{
  const f=fixture(),c=new AbortController()
  const p=f.post(c.signal)
  await tick()
  c.abort()
  const stale=await p
  assert.equal(stale.status,409)
  assert.deepEqual(await stale.json(),{ok:false,reason:'stale'})
  f.release()
  await tick()
  assert.deepEqual(f.counts(),{selected:f.old,started:0})
})

test('stop during confirm catalogue validation invalidates the offer before the adapter returns',async()=>{
  const f=fixture()
  const p=f.post()
  await tick()
  f.stopped()
  f.release()
  const response=await p
  assert.equal(response.status,409)
  assert.deepEqual(await response.json(),{ok:false,reason:'stale'})
  assert.deepEqual(f.counts(),{selected:f.old,started:0})
})
