// Windows CI only. Drive the official Desktop renderer and its normal package-manager
// RPC; no CLI write to Electron's reserved profile and no auth token extraction.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {resolve,basename} from 'node:path'
import {pathToFileURL} from 'node:url'
import {nativeGate,evaluate} from './probe.mjs'
const scheme=process.argv[2],tar=process.env.RELAY_DESKTOP_TAR
assert.equal(process.platform,'win32')
assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
assert.equal(basename(tar),'dsh-disconnect-relay-0.3.14-rc.1.tgz')
assert.equal(createHash('sha256').update(await readFile(tar)).digest('hex'),process.env.RELAY_VERIFIED_SHA)
const spec='file:'+resolve(tar).split(String.fromCharCode(92)).join('/')
const welcome=pathToFileURL(resolve(process.env.RELAY_OFFICIAL_WELCOME)).href
const delay=t=>new Promise(r=>setTimeout(r,t))
let socket,stage='start',lastStatus=''
const deadline=Date.now()+12*60_000
while(Date.now()<deadline&&!socket){
  try{
    const tabs=await(await fetch('http://127.0.0.1:9222/json/list',{signal:AbortSignal.timeout(2000)})).json()
    const w=tabs.find(t=>t.type==='page'&&t.url===welcome)
    if(w){
      stage='welcome'
      await evaluate(w.webSocketDebuggerUrl,`(()=>{if(!navigator.userAgent.includes('Electron/')||location.href!==${JSON.stringify(welcome)})return false;
        const btn=[...document.querySelectorAll('button')].filter(b=>b.getClientRects().length&&!b.disabled);
        const pick=names=>btn.find(b=>names.includes(b.textContent.trim()));const b=pick(['Set up later','稍后配置'])||pick(['Add API Key','添加 API Key']);if(b)b.click();return !!b})()`)
    }
    for(const t of tabs.filter(t=>t.type==='page'&&t.url.startsWith(scheme+'://app/'))){
      const info=await evaluate(t.webSocketDebuggerUrl,"({agent:navigator.userAgent,href:location.href,ready:document.readyState})")
      nativeGate(process.platform,info.agent,info.href,scheme)
      if(info.ready!=='complete')continue
      // RC4 serves / itself before starting the host. During this normal phase main.ts
      // returns an empty 503 for all /api routes. Probe a read-only method, never retry install.
      const rxRead=`(async()=>{
        const method='pluginManager/listBundles',rpcId=crypto.randomUUID();
        const go=window.__DSH_TRANSPORT__?.fetch?.bind(window.__DSH_TRANSPORT__)||window.fetch.bind(window);
        const res=await go(new URL('api/'+method,document.baseURI),{method:'POST',credentials:'same-origin',
          headers:{'content-type':'application/json'},signal:AbortSignal.timeout(5500),
          body:JSON.stringify({type:'client-request',rpcId,method,payload:{args:{}}})});
        const b=await res.json().catch(()=>null);
        return {http:res.status,ready:res.status===200&&b?.type==='server-response'&&b?.rpcId===rpcId&&b?.result?.ok===true&&Array.isArray(b.result.value),
          err:typeof b?.result?.error?.code==='string'&&/^[a-zA-Z0-9_/-]{1,48}$/.test(b.result.error.code)?b.result.error.code:''}
      })()`
      let readiness
      try{readiness=await evaluate(t.webSocketDebuggerUrl,rxRead,8500)}catch{readiness={http:0,ready:false}}
      stage='host '+String(readiness.http)+(readiness.err?' '+readiness.err:'')
      if(lastStatus!==stage){console.log('Desktop readiness:',stage);lastStatus=stage}
      if(readiness.ready){socket=t.webSocketDebuggerUrl;break}
    }
  }catch{}
  if(!socket)await delay(1000)
}
assert.ok(socket,'native app not available: '+stage)
if(process.env.RELAY_MODE==='bare'){console.log('Clean native host, no Relay or community installs.');process.exit(0)}
console.log('Native Electron product window ready; installing candidate with Desktop plugin manager.')
const exp=`(async()=>{
  const method='pluginManager/installBundle',id=crypto.randomUUID();
  const target=new URL('api/'+method,document.baseURI);
  const send=window.__DSH_TRANSPORT__?.fetch?.bind(window.__DSH_TRANSPORT__)||window.fetch.bind(window);
  const response=await send(target,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},
    body:JSON.stringify({type:'client-request',rpcId:id,method,payload:{args:{spec:${JSON.stringify(spec)},options:{
    enabled:true,saveExact:true,requestId:id,expected:{name:'dsh-disconnect-relay',version:'0.3.14-rc.1'}}}}})});
  let data;try{data=await response.json()}catch{return {code:response.status,nonJson:true}}
  const valid=data.type==='server-response'&&data.rpcId===id&&data.result?.ok===true;
  const v=valid?data.result.value:{};
  const safe=(s)=>typeof s==='string'&&/^[a-z0-9-]{1,80}$/i.test(s)?s:null;
  return {code:response.status,valid,application:safe(v.application),stage:safe(v.stage),error:safe(v.error?.code)||safe(data.result?.error?.code),bundle:safe(v.bundle),version:v.version==='0.3.14-rc.1'?v.version:null}
})()`
const result=await evaluate(socket,exp,8*60_000)
console.log('Desktop install receipt',JSON.stringify(result))
assert.equal(result.code,200)
assert.equal(result.valid,true)
assert.equal(result.application,'applied','Native profile result is not active; do not report Relay compatibility.')
assert.equal(result.bundle,'dsh-disconnect-relay')
assert.equal(result.version,'0.3.14-rc.1')
