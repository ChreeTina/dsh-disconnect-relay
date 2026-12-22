import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {setImmediate as flush} from 'node:timers/promises'
import {test} from 'node:test'
import vm from 'node:vm'
import {apply} from '../index.mjs'

const source=readFileSync(new URL('../client.js',import.meta.url),'utf8')
  .replace("return {name:'dsh-disconnect-relay',inject:['slots'],apply}",'return {readCatalog}')

function fixture(t,fetch) {
  t.mock.timers.enable({apis:['setTimeout']})
  const deadlines=[]
  let api
  const window={fetch,__ModuleLoader__:{load(spec){api=spec.factory(()=>({}))}}}
  vm.runInNewContext(source,{window,document:{baseURI:'http://host/'},URL,setTimeout,clearTimeout,
    AbortSignal:{any:xs=>AbortSignal.any(xs),timeout(ms){
      deadlines.push(ms)
      const c=new AbortController()
      setTimeout(()=>c.abort(new DOMException('deadline','TimeoutError')),ms)
      return c.signal
    }},
  })
  const tick=async ms=>{t.mock.timers.tick(ms);await flush()}
  const read=(provider,signal=new AbortController().signal)=>api.readCatalog('s',{action:'models',provider},'models',signal)
  return {api,tick,read,deadlines}
}
const good=p=>[{id:'m-'+p,name:p}]

function plugin(listModels) {
  let route
  const ctx={effect:cb=>cb(),inject(){},on(){},tools:{guard:()=>()=>{}},
    agents:{get:()=>({session:{header:{}}})},
    llm:{listProviders:()=>[{id:'a'},{id:'b'}],listModels},
    connection:{fetch:{register:x=>route=x.fetch}}}
  apply(ctx,{})
  return (url,init)=>route(new Request(url,init))
}
const modelsIn=(p,ms)=>new Promise(done=>setTimeout(()=>done(good(p)),ms))
test('valid 2.65s model catalogue reaches the actual client on its first read',async t=>{
  let calls=0
  const f=fixture(t,plugin(p=>{calls++;return modelsIn(p,2650)}))
  const pending=f.read('a')
  await flush();await f.tick(2650)
  assert.equal((await pending).list[0].id,'m-a')
  assert.equal(calls,1);assert.deepEqual(f.deadlines,[3000])
})
test('6s remote model catalogue reaches the actual client on its longer second read',async t=>{
  let calls=0
  const f=fixture(t,plugin(p=>{calls++;return modelsIn(p,6000)}))
  const pending=f.read('a')
  await flush();await f.tick(3000);await f.tick(350);await f.tick(6000)
  assert.equal((await pending).list[0].id,'m-a')
  assert.equal(calls,2);assert.deepEqual(f.deadlines,[3000,9000])
})
test('uncancellable transport or JSON read ends after two attempts; old selection cannot contribute a result',async t=>{
  const late=[]
  const f=fixture(t,async url=>{
    const provider=url.searchParams.get('provider')
    return {status:200,json:()=>provider==='a'?new Promise(resolve=>late.push(resolve)):Promise.resolve({ok:true,models:good(provider)})}
  })
  const abandoned=new AbortController(),first=f.read('a',abandoned.signal)
  await flush();abandoned.abort()
  assert.equal(await first,null)
  const current=await f.read('b')
  late.shift()({ok:true,models:good('a')});await flush()
  assert.equal(current.list[0].id,'m-b')
  const hung=f.read('a')
  await flush();await f.tick(3000);await f.tick(350);await f.tick(9000)
  assert.equal(await hung,null)
  for(const resolve of late)resolve({ok:true,models:good('a')})
  await flush();assert.deepEqual(f.deadlines,[3000,3000,3000,9000])
})
test('settings and provider directory keep two 3s attempts',async t=>{
  const f=fixture(t,()=>new Promise(()=>{}))
  const actions=['settings-sources','providers']
  const pending=actions.map(action=>f.api.readCatalog('s',{action},'providers',new AbortController().signal))
  await flush();await f.tick(3000);await f.tick(350);await f.tick(3000)
  assert.deepEqual(await Promise.all(pending),[null,null]);assert.deepEqual(f.deadlines,[3000,3000,3000,3000])
})
test('a server GET without client abort ends at 10s even if the adapter never settles',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  let reject
  const read=plugin(()=>new Promise((_,r)=>{reject=r}))
  const pending=read('http://host/api/dsh-disconnect-relay?session=s&action=models&provider=a')
  await flush();t.mock.timers.tick(10000)
  assert.equal((await pending).status,502)
  reject(Error('adapter unwound late'));await flush()
})
