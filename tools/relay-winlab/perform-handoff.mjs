// Public GitHub-hosted Windows worker only. Attach to the existing Electron renderer.
// No separate Chromium, credentials, desktop capture, or remote model endpoints.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {basename,resolve,relative,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {nativeGate} from './probe.mjs'
import {switchOnce,dismissCostNoticeWhenShown,waitStop} from './native-exercises.mjs'
const host=process.argv[2]
assert.ok(/^0\.(?:2|3|4)\.[0-3]-(?:alpha|rc)\.[1-9]$/.test(host),'invalid host');assert.ok(['solo','mixed'].includes(process.env.RELAY_MODE))
assert.equal(process.platform,'win32')
assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
const dir=resolve(process.env.RELAY_FIXTURE_DIR), root=resolve(process.env.RUNNER_TEMP)
const rel=relative(root,dir)
assert.ok(rel&&!rel.startsWith('..')&&!isAbsolute(rel))
assert.equal(basename(dir),'fixture-workspace')
const cdp='http://127.0.0.1:9222', browser=await chromium.connectOverCDP(cdp)
try{
 const pages=browser.contexts().flatMap(c=>c.pages())
 const page=pages.find(p=>p.url().startsWith('dsh-app://app/'))
 assert.ok(page,'existing Electron main window missing')
 const check=await page.evaluate(()=>({url:location.href,ua:navigator.userAgent}))
 nativeGate(process.platform,check.ua,check.url,'dsh-app')
 // UI can cache earlier module set even after native hot-loading. Reload the real renderer.
 await page.evaluate(()=>localStorage.setItem('dsh-cost-meter:display-onboarding-seen','1'))
 await page.reload({waitUntil:'domcontentloaded',timeout:70000})
 page.setDefaultTimeout(35000)
 await dismissCostNoticeWhenShown(page)
 // The gateway accepts one args object; the RC4 generated workspace contract
 // requires the path INSIDE its named 'request' parameter (unlike installBundle).
 // Wait for backend readiness independently of Chromium document readiness.
 async function sanitized(method,args){
  return page.evaluate(async ({method,args,dir})=>{
    const rpcId=crypto.randomUUID(), send=window.__DSH_TRANSPORT__?.fetch?.bind(window.__DSH_TRANSPORT__)||window.fetch.bind(window)
    let res
    try{res=await send(new URL('api/'+method,document.baseURI),{method:'POST',credentials:'same-origin',signal:AbortSignal.timeout(8000),headers:{'content-type':'application/json'},body:JSON.stringify({type:'client-request',rpcId,method,payload:{args}})})}
    catch{return {http:0,code:'transport'}}
    const b=await res.json().catch(()=>null), matched=b?.type==='server-response'&&b?.rpcId===rpcId
    const ok=res.ok&&matched&&b.result?.ok===true, value=ok?b.result.value:null
    const code=b?.result?.error?.code, out={http:res.status,matched,ok,code:typeof code==='string'&&/^[a-zA-Z0-9_/-]{1,60}$/.test(code)?code:null}
    if(method==='pluginManager/listBundles')return {...out,listed:Array.isArray(value)&&value.some(x=>x.name==='dsh-disconnect-relay'||x.bundle==='dsh-disconnect-relay'),array:Array.isArray(value),names:Array.isArray(value)?value.map(x=>x.name??x.bundle).filter(Boolean):[]}
    if(method==='pluginInventory/list')return {...out,inventory:Array.isArray(value?.entries)}
    const w=value?.workspace
    const norm=x=>typeof x==='string'?x.split('/').join(String.fromCharCode(92)).toLowerCase():''
    return {...out,created:typeof value?.created==='boolean'?value.created:null,titleMatches:w?.title==='fixture-workspace',pathMatches:norm(w?.path)===norm(dir),idPresent:typeof w?.workspaceId==='string'&&w.workspaceId.length>0}
  },{method,args,dir})
 }
 let ready=false, prev=''
 for(let i=0;i<55;i++){
   const r=await sanitized('pluginManager/listBundles',{}).catch(()=>({http:0,code:'renderer-loading'}))
   const summary=JSON.stringify(r);if(summary!==prev){console.log('Native host after reload:',summary);prev=summary}
   if(r.ok&&r.array){assert.equal(r.listed,process.env.RELAY_MODE!=='bare','Relay presence did not match control');if(process.env.RELAY_MODE==='solo')assert.deepEqual(r.names.filter(n=>!n.startsWith('@deepseek-ai/')),['dsh-disconnect-relay'],'solo must contain only Relay in Desktop managed packages');ready=true;break}
   await page.waitForTimeout(950)
 }
 assert.ok(ready,'host management RPC did not resume after reloading')
 const inventory=await sanitized('pluginInventory/list',{})
 console.log('Native inventory API after reload:',JSON.stringify(inventory))
 assert.ok(inventory.ok&&inventory.inventory,'current host inventory unavailable')
 const registered=await sanitized('workspace/create',{request:{path:dir}})
 console.log('Native fixture workspace registration:',JSON.stringify(registered))
 assert.ok(registered.ok&&registered.created!==null&&registered.titleMatches&&registered.pathMatches&&registered.idPresent,'fixture workspace was not verified')
 const editor=page.locator('[data-composer-input=true][contenteditable=true]')
 const pick=page.getByRole('menuitem',{name:'fixture-workspace',exact:true})
 for(let i=0;i<45;i++){
   let handled=false
   for(const n of [/^(Continue|继续)$/,/^(Keep status quo|保持现状)$/,/^(Got it|知道了)$/]){
     const b=page.getByRole('button',{name:n}).first();if(await b.isVisible()){await b.click({timeout:2500}).catch(()=>{});handled=true;break}
   }
   if(!handled && await editor.isVisible())break
   if(!handled && await pick.isVisible())await pick.click()
   else if(!handled){
     const choose=page.getByRole('button',{name:/^(Choose workspace|选择工作区)$/}).first()
     if(await choose.isVisible())await choose.click({timeout:2500}).catch(()=>{})
     else {
       const known=page.getByText('fixture-workspace',{exact:true}).first()
       if(await known.isVisible())await known.click({timeout:2500}).catch(()=>{})
     }
   }
   await page.waitForTimeout(800)
 }
 await editor.waitFor({state:'visible'})
 const fresh=page.getByRole('button',{name:/^(New session|新建会话|新会话)$/}).first()
 if(await fresh.isVisible())await fresh.click()
 await page.getByText('Relay Test A',{exact:true}).last().waitFor({state:'visible'})
 const observe=()=>process.env.RELAY_MODE==='solo'?undefined:execFileSync(process.execPath,[fileURLToPath(new URL('./mix-managed.mjs',import.meta.url)),host,'observe'],{stdio:'inherit',timeout:45000})
 if(process.env.RELAY_MODE!=='bare'){
 const verified=await switchOnce(page,observe)
 observe()
 console.log('Native Windows confirmed handoff:',JSON.stringify(verified))
 }
 await waitStop(page,process.env.RELAY_MODE==='bare')
 if(process.env.RELAY_MODE!=='bare'){
   observe()
   await fresh.click()
   await switchOnce(page,observe,true)
   observe()
 }
} finally {await browser.close()}
