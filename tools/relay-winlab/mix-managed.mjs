// Subsequent isolated CI stage, after Desktop readback. No profile mutation through CLI.
// Use Windows-hosted worker with native renderer still open; provider fixture is separate.
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {resolve,join,relative,isAbsolute} from 'node:path'
import {nativeGate,evaluate} from './probe.mjs'
const version=process.argv[2],allowed=JSON.parse(await readFile(new URL('./mixed-lock.json',import.meta.url),'utf8'))[version]
assert.equal(process.platform,'win32');assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
assert.ok(allowed?.length===9)
const dir=resolve(process.env.RELAY_MIX_DIR)
const rel=relative(resolve(process.env.RUNNER_TEMP),dir)
assert.ok(rel&&!rel.startsWith('..')&&!isAbsolute(rel))
await mkdir(dir,{recursive:true})
const names=new Set(allowed.map(p=>p.name))
async function getSocket(){
 const list=await(await fetch('http://127.0.0.1:9222/json/list',{signal:AbortSignal.timeout(3000)})).json()
 for(const t of list.filter(x=>x.type==='page'&&x.url.startsWith('dsh-app://app/'))){
  const detail=await evaluate(t.webSocketDebuggerUrl,"({ua:navigator.userAgent,url:location.href})")
  nativeGate(process.platform,detail.ua,detail.url,'dsh-app');return t.webSocketDebuggerUrl
 }
 throw Error('native app window unavailable')
}
async function rpc(method,args,projection,timeout){
 assert.ok(['pluginManager/installBundle','pluginInventory/list'].includes(method))
 const rpcId=randomUUID(),req=JSON.stringify({type:'client-request',rpcId,method,payload:{args}})
 const exp=`(async()=>{
  const transport=window.__DSH_TRANSPORT__?.fetch?.bind(window.__DSH_TRANSPORT__)||window.fetch.bind(window);
  const response=await transport(new URL(${JSON.stringify('api/'+method)},document.baseURI),
   {method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:${JSON.stringify(req)}});
  if(!response.ok)throw Error('RPC HTTP '+response.status);
  const b=await response.json();if(b.type!=='server-response'||b.rpcId!==${JSON.stringify(rpcId)}||b.result?.ok!==true)throw Error('native manager rejected RPC');
  const r=b.result.value;return (${projection})(r)
 })()`
 return evaluate(await getSocket(),exp,timeout)
}
const failed=[]
assert.ok(['install','observe'].includes(process.argv[3]))
if(process.argv[3]==='install') for(const {name,version:v,sha256} of allowed){
 try {
 assert.ok(/^(dsh-[a-z0-9-]+|dshmarket)$/.test(name)&&/^\d+\.\d+\.\d+(?:-[a-z0-9.]+)?$/.test(v))
 const archive=name+'-'+v+'.tgz',f=join(dir,archive)
 const r=await fetch('https://registry.npmjs.org/'+name+'/-/'+archive,{signal:AbortSignal.timeout(60000),redirect:'error'})
 assert.ok(r.ok,name+' not downloaded');const bytes=Buffer.from(await r.arrayBuffer())
 assert.equal(createHash('sha256').update(bytes).digest('hex'),sha256)
 await writeFile(f,bytes,{flag:'wx'})
 const record=await rpc('pluginManager/installBundle',{spec:'file:'+f.split(String.fromCharCode(92)).join('/'),options:{enabled:true,saveExact:true,requestId:randomUUID(),expected:{name,version:v}}},
  'r=>({bundle:r.bundle,version:r.version,application:r.application,reason:r.error?.code})',480_000)
 assert.equal(record.bundle,name);assert.equal(record.version,v);assert.equal(record.application,'applied')
 } catch {failed.push(name);console.log('Mixed member did not pass its own install/activation:',name)}
}
console.log('Install/activation exceptions:',failed.length)
if(process.argv[3]==='install')process.exit(failed.length===0?0:1)
const seen=await rpc('pluginInventory/list',{},`r=>[...new Set([...(r.entries??[]),...(r.agentPresets??[]).flatMap(x=>x.rows??[])].filter(x=>x.enabled===true&&x.fiberPhase==='active').map(x=>String(x.moduleName).split('/')[0]).filter(x=>${JSON.stringify([...names])}.includes(x)))].sort()`,10000)
assert.deepEqual(seen,[...names].sort(),'not all nine pinned community packages have live active fibers')
console.log('MS Windows native Cordis fiber active:',seen.join(', '))
