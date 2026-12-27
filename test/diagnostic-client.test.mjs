import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const packageVersion=JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version
const client=readFileSync(new URL('../client.js',import.meta.url),'utf8')
  .replace("return {name:'dsh-disconnect-relay',inject:['slots'],apply}",
    'return {loadDiagnostic,localDiagnostic,relayVersion}')

function fixture(fetch,{timeoutMs=8,pauseMs=1}={}){
  let api
  const window={fetch,__ModuleLoader__:{load(spec){api=spec.factory(()=>({}))}}}
  vm.runInNewContext(client,{
    window,document:{baseURI:'dsh-app://app/'},URL,AbortController,
    AbortSignal:{any:xs=>AbortSignal.any(xs),timeout(){
      const ctl=new AbortController()
      setTimeout(()=>ctl.abort(new DOMException('deadline','TimeoutError')),timeoutMs)
      return ctl.signal
    }},
    setTimeout:fn=>setTimeout(fn,pauseMs),clearTimeout,
  })
  return api
}
const plain=x=>JSON.parse(JSON.stringify(x))
const report={schema:'dsh-disconnect-relay/diagnostics-v1'}

test('an ignored abort and a hanging response body both reach the bounded partial path',async()=>{
  const signals=[]
  const api=fixture((url,{signal})=>{
    assert.equal(url.searchParams.get('action'),'support-diagnostics')
    signals.push(signal)
    return signals.length===1?new Promise(()=>{}):{status:200,json:()=>new Promise(()=>{})}
  })
  const result=await api.loadDiagnostic(new AbortController().signal)
  assert.deepEqual(plain(result.attempts),[{kind:'timeout'},{kind:'timeout'}])
  assert.equal(signals.length,2)
  assert.ok(signals.every(s=>s.aborted))
})
test('transient failure recovers once without leaving a failed-attempt report',async()=>{
  let attempts=0
  const api=fixture(async()=>{
    if(++attempts===1)throw Error('secret URL should not leak')
    return {status:200,json:async()=>({ok:true,report})}
  },{timeoutMs:100})
  const result=await api.loadDiagnostic(new AbortController().signal)
  assert.deepEqual(plain(result),{report})
  assert.equal(attempts,2)
})
test('cancellation stops a hung request and stops a retry already queued',async()=>{
  for(const waiting of [true,false]){
    let attempts=0
    const ctl=new AbortController()
    const api=fixture(()=>{attempts++;return waiting?new Promise(()=>{}):{status:503,json:async()=>({})}},{timeoutMs:80,pauseMs:35})
    const pending=api.loadDiagnostic(ctl.signal)
    await new Promise(done=>setTimeout(done,6))
    ctl.abort()
    assert.equal(await pending,null)
    assert.equal(attempts,1)
  }
})
test('non-retryable response is classified and a local report allowlists saved scalars',async()=>{
  const api=fixture(async()=>({status:403,json:async()=>({reason:'API_KEY_TEST'})}),{timeoutMs:80})
  const result=await api.loadDiagnostic(new AbortController().signal)
  const partial=plain(api.localDiagnostic(result.attempts,{
    favoriteProviders:['PRIVATE_SOURCE','PRIVATE_SOURCE',null],retryProviders:'PRIVATE_SOURCE，another',
    templateCustom:'PRIVATE_TEXT',waitForInstruction:false,promptSeconds:29,quotaSeconds:999999,path:'PRIVATE_PATH',
  }))
  assert.equal(partial.relay,packageVersion)
  assert.equal(partial.complete,false)
  assert.deepEqual(partial.attempts,[{kind:'http',status:403}])
  assert.equal(partial.settings.favoriteSourceCount,1)
  assert.equal(partial.settings.retrySourceCount,2)
  assert.equal(partial.settings.hasCustomTemplate,true)
  assert.equal(partial.settings.waitForInstruction,false)
  assert.equal(partial.settings.quotaSeconds,null)
  assert.equal(partial.settings.promptSeconds,29)
  assert.ok(partial.unavailable.includes('recentEvents'))
  assert.doesNotMatch(JSON.stringify(partial),/PRIVATE_|API_KEY_TEST/)
  const absent=plain(api.localDiagnostic(result.attempts))
  assert.ok(absent.unavailable.includes('settings'))
  assert.equal(absent.settings,null)
})
