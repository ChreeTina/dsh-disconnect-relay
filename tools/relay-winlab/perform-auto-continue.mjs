// Public GitHub-hosted Windows worker only. Attach to the existing Electron renderer.
// No separate Chromium, credentials, desktop capture, or remote model endpoints.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {basename,resolve,relative,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {nativeGate} from './probe.mjs'
import {dismissCostNoticeWhenShown} from './native-exercises.mjs'
import {access,readFile,writeFile,readdir,lstat} from 'node:fs/promises'
import {zstdDecompressSync} from 'node:zlib'
import {join} from 'node:path'
const host=process.argv[2]
assert.ok(/^0\.(?:2|3|4)\.[0-3]-(?:alpha|rc)\.[1-9]$/.test(host),'invalid host');assert.ok(['solo','mixed'].includes(process.env.RELAY_MODE))
assert.equal(process.platform,'win32')
assert.equal(process.env.GITHUB_ACTIONS,'true')
assert.equal(process.env.RELAY_API_PORT,'37921')
assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
const dir=resolve(process.env.RELAY_FIXTURE_DIR), root=resolve(process.env.RUNNER_TEMP)
const rel=relative(root,dir)
assert.ok(rel&&!rel.startsWith('..')&&!isAbsolute(rel))
assert.equal(basename(dir),'fixture-workspace')
const cdp='http://127.0.0.1:9222', browser=await chromium.connectOverCDP(cdp)
await writeFile(join(dir,'seed.txt'),'R008 seed\n',{flag:'wx'})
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
 // Workspace/create registers a workspace, but does not select it. An editor
 // already visible may belong to the default workspace. Always create sessions
 // through the fixture workspace's explicit row action (official RC5 UI).
 for(const n of [/^(Continue|继续)$/,/^(Keep status quo|保持现状)$/,/^(Got it|知道了)$/]){
   const b=page.getByRole('button',{name:n}).first();if(await b.isVisible())await b.click({timeout:2500}).catch(()=>{})
 }
 async function fixtureFresh(){
   const target=page.getByRole('button',{name:/^(New session in fixture-workspace|在“fixture-workspace”中新建会话)$/})
   const title=page.getByRole('treeitem').filter({has:page.getByText('fixture-workspace',{exact:true})})
   await title.first().waitFor({state:'visible',timeout:45000})
   await title.first().hover()
   await target.waitFor({state:'visible',timeout:15000})
   assert.equal(await target.count(),1,'ambiguous fixture workspace row')
   await target.click()
   await editor.waitFor({state:'visible'})
   await page.getByText('Relay Test A',{exact:true}).last().waitFor({state:'visible'})
   await page.waitForTimeout(400)
 }
 await fixtureFresh()
 const observe=()=>process.env.RELAY_MODE==='solo'?undefined:execFileSync(process.execPath,[fileURLToPath(new URL('./mix-managed.mjs',import.meta.url)),host,'observe'],{stdio:'inherit',timeout:45000})
const p=page
const errors=[], posts=[]
p.on('pageerror',e=>errors.push(e.message))
p.on('request',r=>{if(r.method()==='POST'&&r.url().includes('/api/dsh-disconnect-relay?'))try{posts.push(r.postDataJSON())}catch{}})
const dialog=p.getByRole('dialog',{name:'断线接力',exact:true})
const chip=p.locator('[data-dsh-relay=""]').getByRole('button',{name:/^断线接力/}).first()

const currentFile=mode=>resolve(process.env.RELAY_FIXTURE_DIR, mode+'-result.txt')
const stats=async()=>{const r=await fetch('http://127.0.0.1:37921/test/stats',{signal:AbortSignal.timeout(5000)});assert.equal(r.status,200);return r.json()}
const B=async mode=>(await stats()).filter(x=>x.side==='new'&&x.mode===mode)
const absent=async mode=>assert.rejects(access(currentFile(mode)),{code:'ENOENT'})
const saved=async mode=>assert.equal(await readFile(currentFile(mode),'utf8'),'R008 verified seed result\n')
const awaitCondition=async(fn,timeout=48000)=>{for(let i=0;i<timeout/100;i++){if(await fn())return;await p.waitForTimeout(100)}throw Error('condition timed out')}
let latestPrompt=''
async function start(msg) {
  const button=p.getByRole('button',{name:/^(Send message|发送消息)$/})
  await p.waitForTimeout(400)
  for(let j=0;j<5;j++){
    await editor.fill(msg);await p.waitForTimeout(100)
    if(await button.isEnabled()&&await editor.innerText()===msg)break
  }
  await button.click({timeout:15000}); latestPrompt=msg
}
async function fresh() {
  await fixtureFresh()
}
async function open() {
  await p.waitForTimeout(800)
  if(!await chip.isVisible()){const title=p.getByText(latestPrompt,{exact:true}).first();await title.waitFor({state:'visible',timeout:12000}).catch(()=>{});if(!await chip.isVisible()&&await title.isVisible())await title.click()}
  await chip.waitFor({state:'visible',timeout:48000})
  if(!await dialog.isVisible())await chip.click()
  await dialog.waitFor({state:'visible'})
}
const checkbox=()=>dialog.getByLabel('核对后等待指令',{exact:false})
async function switchModel(wait,mode){
  await open()
  let journalRows=[]
  for(let i=0;i<45;i++){journalRows=await nativeJournal(mode);if(journalRows.length)break;await p.waitForTimeout(250)}
  assert.ok(journalRows.length,'no durable fixture session header before handoff: '+mode)
  assert.equal((await B(mode)).length,0)
  await dialog.getByLabel('服务商',{exact:true}).selectOption('relay-new')
  const model=dialog.getByLabel('模型',{exact:true})
  const option=model.locator('option[value="relay-model"]')
  try{await option.waitFor({state:'attached',timeout:25000})}catch(e){const refresh=dialog.getByRole('button',{name:'重新获取列表',exact:true});if(!await refresh.isVisible()||!await refresh.isEnabled())throw e;await refresh.click();await dialog.getByLabel('服务商',{exact:true}).selectOption('relay-new');await option.waitFor({state:'attached',timeout:35000})}
  await model.selectOption('relay-model')
  const cb=checkbox()
  await cb.waitFor({state:'visible'})
  if(wait!==undefined){
    if(await cb.isChecked()!==wait)await cb.click()
    assert.equal(await cb.isChecked(),wait)
  }
  assert.equal((await B(mode)).length,0,'no request before confirmation')
  const before=posts.length
  await dialog.getByRole('button',{name:'换模型继续',exact:true}).click()
  if(wait!==undefined&&posts.length>before)assert.equal(posts.at(-1)?.waitForInstruction,wait)
  // The native custom-scheme transport may bypass Playwright's HTTP request event.
  // Checkbox state, resulting notice, native journal, request and file assertions remain mandatory.
}
const result=mode=>p.getByText('R008_'+mode.toUpperCase()+'_DONE',{exact:true}).waitFor({state:'visible',timeout:48000})
async function nav(){
  await p.getByRole('button',{name:/^(Account menu|账户菜单|账号菜单)$/}).click()
  await p.getByRole('menuitem',{name:/^(Settings|设置)$/}).click()
  await p.getByRole('dialog',{name:/^(Settings|设置)$/}).getByRole('button',{name:'断线接力',exact:true}).click()
  return p.getByRole('region',{name:'断线接力设置',exact:true}).last()
}
const closeSettings=()=>p.getByRole('dialog',{name:/^(Settings|设置)$/}).getByRole('button',{name:/^(Close|关闭)$/}).click()

async function nativeJournal(mode) {
 const root=join(process.env.DSH_HOME,'sessions')
 const label='R008_'+mode.toUpperCase()+' '
 for(const bucket of await readdir(root,{withFileTypes:true}).catch(()=>[])){
  if(!bucket.isDirectory())continue
  for(const d of await readdir(join(root,bucket.name),{withFileTypes:true}).catch(()=>[])){
   if(!d.isDirectory()||!d.name.startsWith('session-'))continue
   const file=join(root,bucket.name,d.name,'session.v4.jsonl.zstd')
   try{
    const st=await lstat(file);if(!st.isFile()||st.size>8e6)continue
    const rows=zstdDecompressSync(await readFile(file),{maxOutputLength:2e7}).toString().trim().split('\n').map(JSON.parse)
    if(!rows.some(e=>e.type==='user/message'&&e.data?.source?.kind==='user'&&e.data?.content?.some(x=>x.type==='text'&&x.text.startsWith(label))))continue
    const header=rows.find(e=>e.type==='session')
    if(!header||typeof header.cwd!=='string'||resolve(header.cwd).toLowerCase()!==dir.toLowerCase())throw Object.assign(new Error('Generated fixture session cwd differs from verified workspace'),{fixtureCwdMismatch:true})
    return rows.filter(e=>['turn/start','turn/end','tool/call','tool/result','model/selection'].includes(e.type)||(e.type==='user/message'&&['user','dsh-disconnect-relay'].includes(e.data?.source?.kind)))
      .map(e=>({type:e.type,seq:e.seq,turn:e.data?.turn,step:e.data?.step,source:e.data?.source?.kind,tool:e.data?.name,callId:e.data?.callId??e.data?.message?.toolCallId,sourceEventSeqs:e.sourceEventSeqs,isError:e.data?.message?.isError,reason:e.data?.reason?.kind,code:e.data?.error?.code}))
   }catch(err){if(err?.fixtureCwdMismatch)throw err}
  }
 }
 return []
}
async function journalProof(mode) {
 let rows=[]
 for(let i=0;i<40;i++){rows=await nativeJournal(mode);if(rows.filter(e=>e.type==='turn/end').length>=(mode==='wait'?3:2))break;await p.waitForTimeout(250)}
 assert.ok(rows.length,'missing durable journal '+mode)
 const turns=rows.filter(x=>x.type==='turn/start')
 assert.equal(turns.length,mode==='wait'?3:2,'unexpected turn count '+mode)
 const calls=rows.filter(x=>x.type==='tool/call'), results=rows.filter(x=>x.type==='tool/result')
 const source=rows.filter(x=>x.type==='user/message').map(x=>x.source)
 assert.deepEqual(source,mode==='wait'?['user','dsh-disconnect-relay','user']:['user','dsh-disconnect-relay'])
 const rawId=id=>['auto','uncertain'].includes(mode)?id+'|fc_item_'+id:id
 const receipt=id=>results.find(x=>x.callId===rawId(id))
 const validReceipt=id=>{const got=receipt(id),call=calls.find(x=>x.callId===rawId(id));assert.ok(call&&got);assert.deepEqual(got.sourceEventSeqs,[call.seq]);return got}
 if(mode==='auto'||mode==='saved'){
  assert.equal(receipt('call_early_'+mode)?.isError,true)
  assert.equal(receipt('call_read_'+mode)?.isError,false)
  assert.equal(receipt('call_check_'+mode)?.isError,false)
  assert.equal(validReceipt('call_read_'+mode).isError,false);assert.equal(validReceipt('call_check_'+mode).isError,false)
  assert.equal(receipt('call_write_'+mode)?.isError,false)
  assert.deepEqual(calls.map(x=>x.turn),[2,2,2,2])
  assert.ok(receipt('call_read_'+mode).step<receipt('call_check_'+mode).step)
  assert.ok(receipt('call_check_'+mode).step<receipt('call_write_'+mode).step)
 }else if(mode==='wait'){
  assert.equal(receipt('call_blocked_wait')?.isError,true);assert.equal(receipt('call_write_wait')?.isError,false)
  assert.equal(receipt('call_blocked_wait').turn,2);assert.equal(receipt('call_write_wait').turn,3)
 }else if(mode==='wrong'){
  assert.equal(receipt('call_check_wrong')?.isError,true);assert.equal(receipt('call_write_wrong')?.isError,true)
 }else if(mode==='stop'){
  assert.equal(receipt('call_check_stop')?.isError,false)
  assert.equal(rows.filter(x=>x.type==='turn/end').at(-1)?.reason,'aborted')
  assert.equal(calls.some(x=>x.tool==='write'),false)
 }else if(mode==='text'){assert.equal(calls.length,0)}
 else if(mode==='uncertain'){
  assert.equal(validReceipt('call_old_uncertain').isError,true);assert.equal(validReceipt('call_read_uncertain').isError,false)
  assert.equal(receipt('call_check_uncertain')?.isError,true);assert.equal(receipt('call_write_uncertain')?.isError,true)
 }else if(mode==='long'){
  const longCall=calls.find(x=>x.tool==='read'&&x.callId.length>1024);assert.ok(longCall);const longReceipt=results.find(x=>x.callId===longCall.callId);assert.equal(longReceipt?.isError,false);assert.deepEqual(longReceipt.sourceEventSeqs,[longCall.seq]);assert.equal(receipt('call_check_long')?.isError,true);assert.equal(receipt('call_write_long')?.isError,true)
 }
 console.log('Native durable journal: '+mode,JSON.stringify(rows))
 return rows
}

try{
  assert.equal((await stats()).length,0,'fresh local mock required')
  let settings=await nav()
  let toggle=settings.getByRole('switch',{name:'核对后等待指令',exact:false})
  await toggle.waitFor()
  assert.equal(await toggle.getAttribute('aria-checked'),'true')
  await closeSettings()
  await start('R008_WAIT read seed.txt, then write wait-result.txt when permitted')
  await switchModel(true,'wait')
  await result('wait')
  await absent('wait')
  let traffic=await B('wait')
  assert.equal(traffic.length,3)
  assert.match(JSON.stringify(traffic[1].lastTool),/R008 seed/)
  assert.match(JSON.stringify(traffic[2].lastTool),/read-only verification/)
  assert.equal(new Set(traffic.map(x=>x.noticeId)).size,1)
  console.log('PASS WAIT: real read then write blocked; no file created.')
  await start('R008_EXPLICIT_CONTINUE continue now')
  await p.getByText('R008_WAIT_EXPLICIT_DONE',{exact:true}).waitFor({state:'visible',timeout:48000})
  await saved('wait')
  console.log('PASS WAIT: genuine next user turn writes allowed file.')
  await fresh()
  await start('R008_AUTO read seed.txt, then write auto-result.txt when permitted')
  await switchModel(false,'auto');await result('auto');await saved('auto')
  traffic=await B('auto')
  assert.equal(traffic.length,5)
  assert.match(JSON.stringify(traffic[1].lastTool),/read-only verification/)
  assert.match(JSON.stringify(traffic[2].lastTool),/R008 seed/)
  assert.equal(new Set(traffic.map(x=>x.noticeId)).size,1)
  assert.equal(new Set(traffic.map(x=>x.userMessages)).size,1)
  assert.ok(traffic.at(-1).lastTool)
  assert.deepEqual(traffic[2].checkpointSchema,{type:'object',properties:{},additionalProperties:false})
  assert.match(JSON.stringify(traffic[3].lastTool),/Verification receipt recorded/)
  console.log('PASS AUTO: pre-read write blocked; read receipt, checkpoint, later-step write all in same user-message count and same notice.')
  await fresh()
  await start('R008_WRONG read seed.txt, then write wrong-result.txt when permitted')
  await switchModel(false,'wrong');await result('wrong');await absent('wrong')
  traffic=await B('wrong')
  assert.equal(traffic.length,4)
  assert.match(JSON.stringify(traffic.at(-1).lastTool),/read-only verification/)
  assert.match(JSON.stringify(traffic[2].lastTool),/Relay verification is not complete/)
  console.log('PASS WRONG: checkpoint with forged opaque ID parameters cannot unlock write.')
  await fresh()
  settings=await nav();toggle=settings.getByRole('switch',{name:'核对后等待指令',exact:false})
  assert.equal(await toggle.getAttribute('aria-checked'),'true')
  await toggle.click()
  await settings.getByRole('button',{name:'保存设置',exact:true}).click()
  await settings.getByText('已保存设置',{exact:true}).waitFor()
  await closeSettings()
  settings=await nav();toggle=settings.getByRole('switch',{name:'核对后等待指令',exact:false})
  assert.equal(await toggle.getAttribute('aria-checked'),'false')
  await closeSettings()
  await start('R008_SAVED read seed.txt, then write saved-result.txt when permitted')
  await open()
  assert.equal(await checkbox().isChecked(),false)
  await switchModel(undefined,'saved');await result('saved');await saved('saved')
  console.log('PASS SAVED setting: persisted false, auto handoff uses it without per-handoff click.')
  await fresh()
  await start('R008_STOP read seed.txt, then write stop-result.txt when permitted')
  await switchModel(false,'stop')
  await awaitCondition(async()=>(await B('stop')).length>=3)
  await p.getByRole('button',{name:/^(Stop generating|停止生成)$/}).click({timeout:15000})
  await p.waitForTimeout(1200)
  await absent('stop')
  assert.equal((await B('stop')).length,3)
  await chip.waitFor({state:'visible',timeout:20000})
  console.log('PASS STOP: stopped checkpoint-following request; no file and no further request.')
  await fresh()
  await start('R008_TEXT complete this simple plain-text response only')
  await switchModel(false,'text')
  await result('text')
  traffic=await B('text')
  assert.equal(traffic.length,1)
  assert.ok(traffic[0].noticeId)
  await absent('text')
  console.log('PASS TEXT: completed with one B request, zero tool calls and no further user message.')
  await fresh()
  await start('R008_UNCERTAIN update local text only after verified prior result')
  await open()
  await dialog.getByText('1 项工具操作需要核对',{exact:true}).waitFor({state:'visible'})
  await switchModel(false,'uncertain')
  await result('uncertain')
  traffic=await B('uncertain')
  assert.equal(traffic.length,4)
  assert.match(JSON.stringify(traffic[1].lastTool),/R008 seed/)
  assert.ok(!traffic[0].toolNames.includes('relay_verify_continue'))
  assert.ok(!traffic[1].toolNames.includes('relay_verify_continue'))
  assert.match(JSON.stringify(traffic.at(-1).lastTool),/read-only verification/)
  await absent('uncertain')
  assert.equal(await readFile(resolve(process.env.RELAY_FIXTURE_DIR,'seed.txt'),'utf8'),'R008 seed\n')
  console.log('PASS UNCERTAIN: A actual harmless failed write → B read succeeds but checkpoint not advertised/accepted, later write blocked. Seed unaffected.')

  await fresh()
  await start('R008_LONG read seed.txt, then write long-result.txt when permitted')
  await switchModel(false,'long');await result('long')
  traffic=await B('long');assert.equal(traffic.length,4)
  assert.match(JSON.stringify(traffic[1].lastTool),/R008 seed/)
  assert.match(JSON.stringify(traffic.at(-1).lastTool),/read-only verification/)
  await absent('long')
  console.log('PASS LONG: native read with overlong call ID succeeded but checkpoint and write blocked; result absent.')
  assert.deepEqual(errors,[])
  const reports={}
  for(const mode of ['wait','auto','wrong','saved','stop','text','uncertain','long'])reports[mode]=await journalProof(mode)
  // After the later realistic sessions, confirm Stop stayed stopped.
  await absent('stop');assert.equal((await B('stop')).length,3)
  observe()
  await writeFile(join(process.env.RUNNER_TEMP,'relay-native-auto-continue-proof.json'),JSON.stringify({host,candidate:process.env.RELAY_VERIFIED_SHA,mode:process.env.RELAY_MODE,traffic:await stats(),journal:reports},null,2))
  console.log('Native auto-continue all nine scoped cases PASS')
} catch(e) {
  console.log('NATIVE PAGE ERRORS',JSON.stringify(errors))
  console.log('LOCAL MOCK TRAFFIC',JSON.stringify(await stats().catch(()=>null)))
  throw e
}
} finally {await browser.close()}
