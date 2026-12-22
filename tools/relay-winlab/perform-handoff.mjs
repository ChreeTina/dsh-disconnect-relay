// Public GitHub-hosted Windows worker only. Attach to the existing Electron renderer.
// No separate Chromium, credentials, desktop capture, or remote model endpoints.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {basename,resolve,relative,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {nativeGate} from './probe.mjs'
import {switchOnce} from './native-exercises.mjs'
const host=process.argv[2]
assert.equal(host,'0.3.0-rc.4')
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
 const ready=await page.evaluate(async path=>{
   const method='workspace/create',rpcId=crypto.randomUUID()
   const send=window.__DSH_TRANSPORT__?.fetch?.bind(window.__DSH_TRANSPORT__)||window.fetch.bind(window)
   const res=await send(new URL('api/'+method,document.baseURI),{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({type:'client-request',rpcId,method,payload:{args:{path}}})})
   const b=await res.json();return res.ok&&b.rpcId===rpcId&&b.result?.ok===true&&b.result.value?.workspace?.title==='fixture-workspace'
 },dir)
 assert.ok(ready,'could not register temporary workspace in native host')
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
 const observe=()=>execFileSync(process.execPath,[fileURLToPath(new URL('./mix-managed.mjs',import.meta.url)),host,'observe'],{stdio:'inherit',timeout:45000})
 const verified=await switchOnce(page,observe)
 observe()
 console.log('Native Windows confirmed handoff:',JSON.stringify(verified))
} finally {await browser.close()}
