import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'

export function nativeGate(platform, agent, raw, scheme) {
  assert.equal(platform,'win32','Windows runner required')
  assert.match(agent,/Electron\/\d+/,'Electron renderer required')
  assert.match(scheme,/^[a-z][a-z0-9+-]*$/)
  assert.ok(!['http','https','ws','wss','file','chrome','chrome-extension','devtools','data','about'].includes(scheme))
  const u=new URL(raw)
  assert.equal(u.protocol,scheme+':')
  assert.equal(u.hostname,'app')
}
export function reportGate(result,host,relay) {
  assert.equal(result.status,200)
  assert.equal(result.schema,'dsh-disconnect-relay/diagnostics-v1','local fallback is not a host result')
  assert.equal(result.platform,'win32')
  assert.equal(result.relay,relay)
  assert.equal(result.dsh,host)
  assert.equal(result.prefs,true)
  assert.equal(result.sources,true)
  assert.equal(result.waitForInstruction,true,'default wait mode not confirmed by prefs')
  assert.equal(result.diagnosticWaitForInstruction,true,'default wait mode absent from host diagnostics')
}
export async function evaluate(wsUrl,expression,timeout=6000) {
  const u=new URL(wsUrl)
  assert.equal(u.hostname,'127.0.0.1')
  assert.equal(u.protocol,'ws:')
  const ws=new WebSocket(wsUrl)
  try {
    return await new Promise((resolve,reject)=>{
      const t=setTimeout(()=>reject(Error('renderer evaluation timed out')),timeout)
      const finish=(f,x)=>{clearTimeout(t);f(x)}
      ws.onerror=()=>finish(reject,Error('renderer connection failed'))
      ws.onclose=()=>finish(reject,Error('renderer closed'))
      ws.onopen=()=>ws.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}))
      ws.onmessage=({data})=>{
        const r=JSON.parse(data);if(r.id!==1)return
        if(r.error||r.result?.exceptionDetails) finish(reject,Error('renderer evaluation failed'))
        else finish(resolve,r.result?.result?.value)
      }
    })
  } finally {ws.close()}
}
const expression=`(async()=>{
  const take=async(action)=>{
    const url=new URL('api/dsh-disconnect-relay',document.baseURI);url.searchParams.set('action',action);
    const fetcher=window.__DSH_TRANSPORT__?.fetch?.bind(window.__DSH_TRANSPORT__)||window.fetch.bind(window);
    const res=await fetcher(url,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(3000)});
    const body=await res.json();return {s:res.status,b:body}
  };
  const [diag,p,s]=await Promise.all(['support-diagnostics','prefs','settings-sources'].map(take));
  const r=diag.b?.report??{};
  return {href:location.href,agent:navigator.userAgent,status:diag.s,schema:r.schema,platform:r.platform,relay:r.relay,dsh:r.dsh,prefs:p.s===200&&p.b?.ok===true&&typeof p.b.enabled==='boolean',sources:s.s===200&&s.b?.ok===true&&Array.isArray(s.b.providers),waitForInstruction:p.b?.waitForInstruction,diagnosticWaitForInstruction:r.settings?.waitForInstruction}
})()`
async function run(){
  const [host,relay,scheme,file]=process.argv.slice(2)
  assert.equal(process.platform,'win32','Windows runner required')
  assert.ok(host&&relay&&scheme&&file)
  const base='http://127.0.0.1:9222'
  let why='CDP not ready'
  for(let i=0;i<90;i++){
    try{
      const tabs=await (await fetch(base+'/json/list',{signal:AbortSignal.timeout(2000)})).json()
      // Fresh profiles may open the ordinary onboarding window, not the product window.
      // Only the exact file from the official checked-out application qualifies.
      const welcomeUrl=pathToFileURL(resolve(process.env.RELAY_OFFICIAL_WELCOME)).href
      const welcome=tabs.find(t=>t.type==='page' && t.url===welcomeUrl)
      if(welcome) {
        const expr=`(()=>{if(!/Electron\\//.test(navigator.userAgent)||location.href!==${JSON.stringify(welcomeUrl)})return false;
          const b=[...document.querySelectorAll('button')].filter(e=>e.getClientRects().length&&!e.disabled);
          const pick=(names)=>b.find(e=>names.includes(e.textContent.trim()));
          const e=pick(['Set up later','稍后配置'])||pick(['Add API Key','添加 API Key']);
          if(e)e.click(); return !!e})()`
        await evaluate(welcome.webSocketDebuggerUrl,expr)
      }
      const targets=tabs.filter(t=>t.type==='page'&&t.url.startsWith(scheme+'://app/'))
      assert.ok(targets.length>0,'native app window not ready')
      for(const t of targets){
        const r=await evaluate(t.webSocketDebuggerUrl,expression)
        nativeGate(process.platform,r.agent,r.href,scheme)
        reportGate(r,host,relay)
        await writeFile(file,JSON.stringify({check:'native-renderer-host-readback',platform:'win32',host:r.dsh,relay:r.relay,schema:r.schema,prefs:r.prefs,sources:r.sources,waitForInstruction:r.waitForInstruction,diagnosticWaitForInstruction:r.diagnosticWaitForInstruction},null,2)+'\n')
        return
      }
    }catch(e){why=e.message}
    await new Promise(r=>setTimeout(r,1200))
  }
  throw Error(why)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await run()
