/** Real browser, installed plugin, official DSH host; model traffic is scripted locally. */
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { access,readFile } from 'node:fs/promises'
const {chromium}=await import(process.env.RELAY_PLAYWRIGHT||'playwright')
const browser=await chromium.launch({headless:true,executablePath:process.env.RELAY_CHROMIUM,args:['--no-sandbox']})
const p=await browser.newPage({viewport:{width:1260,height:850}})
const errors=[], posts=[]
p.on('pageerror',e=>errors.push(e.message))
p.on('request',r=>{if(r.method()==='POST'&&r.url().includes('/api/dsh-disconnect-relay?'))try{posts.push(r.postDataJSON())}catch{}})
const dialog=p.getByRole('dialog',{name:'断线接力',exact:true})
const chip=p.locator('[data-dsh-relay=""]').getByRole('button',{name:/^断线接力/}).first()
const editor=p.locator('[data-composer-input=true][contenteditable=true]')
const currentFile=mode=>resolve(process.env.RELAY_FIXTURE_DIR, mode+'-result.txt')
const stats=()=>fetch(process.env.RELAY_API_URL+'/test/stats').then(r=>r.json())
const B=async mode=>(await stats()).filter(x=>x.side==='new'&&x.mode===mode)
const absent=async mode=>assert.rejects(access(currentFile(mode)),{code:'ENOENT'})
const saved=async mode=>assert.equal(await readFile(currentFile(mode),'utf8'),'R008 verified seed result\n')
const awaitCondition=async(fn,timeout=15000)=>{for(let i=0;i<timeout/100;i++){if(await fn())return;await p.waitForTimeout(100)}throw Error('condition timed out')}
async function start(msg) {
  const button=p.getByRole('button',{name:'Send message',exact:true})
  await p.waitForTimeout(400)
  for(let j=0;j<5;j++){
    await editor.fill(msg);await p.waitForTimeout(100)
    if(await button.isEnabled()&&await editor.innerText()===msg)break
  }
  await button.click({timeout:4000})
}
async function fresh() {
  await p.getByRole('button',{name:'New session',exact:true}).first().click()
  await editor.waitFor({state:'visible'})
  await p.getByText('Relay Test A',{exact:true}).last().waitFor({state:'visible'})
  await p.waitForTimeout(400)
}
async function open() {
  await chip.waitFor({state:'visible',timeout:12000})
  if(!await dialog.isVisible())await chip.click()
  await dialog.waitFor({state:'visible'})
}
const checkbox=()=>dialog.getByLabel('核对后等待指令',{exact:false})
async function switchModel(wait,mode){
  await open()
  assert.equal((await B(mode)).length,0)
  await dialog.getByLabel('服务商',{exact:true}).selectOption('relay-new')
  const model=dialog.getByLabel('模型',{exact:true})
  await model.locator('option[value="relay-model"]').waitFor({state:'attached'})
  await model.selectOption('relay-model')
  const cb=checkbox()
  await cb.waitFor({state:'visible'})
  if(wait!==undefined){
    if(await cb.isChecked()!==wait)await cb.click()
    assert.equal(await cb.isChecked(),wait)
  }
  await dialog.getByRole('button',{name:'换模型继续',exact:true}).click()
  if(wait!==undefined)assert.equal(posts.at(-1)?.waitForInstruction,wait)
}
const result=mode=>p.getByText('R008_'+mode.toUpperCase()+'_DONE',{exact:true}).waitFor({state:'visible',timeout:22000})
async function nav(){
  await p.getByRole('button',{name:'Account menu',exact:true}).click()
  await p.getByRole('menuitem',{name:'Settings',exact:true}).click()
  await p.getByRole('dialog',{name:'Settings',exact:true}).getByRole('button',{name:'断线接力',exact:true}).click()
  return p.getByRole('region',{name:'断线接力设置',exact:true}).last()
}
const closeSettings=()=>p.getByRole('dialog',{name:'Settings',exact:true}).getByRole('button',{name:'Close',exact:true}).click()
try{
  await p.goto(process.env.RELAY_WEB_URL+'/?token='+process.env.TEST_WEB_TOKEN)
  await p.waitForTimeout(1500)
  const welcome=p.getByRole('button',{name:'Continue',exact:true})
  if(await welcome.isVisible())await welcome.click()
  if(!await editor.isVisible()){
    await p.getByRole('button',{name:'Choose workspace',exact:true}).click()
    const menu=p.getByText('Add workspace…',{exact:true})
    if(await menu.isVisible()){
      const known=p.getByRole('menuitem',{name:'fixture-workspace',exact:true})
      if(await known.isVisible())await known.click()
      else await menu.click()
    }
    if(!await editor.isVisible()){
      await p.getByRole('button',{name:'Edit path',exact:true}).click()
      let path=p.getByRole('dialog').locator('input:visible').first()
      if(await path.count()===0)path=p.locator('input:visible').first()
      await path.fill(process.env.RELAY_FIXTURE_DIR);await path.press('Enter')
      await p.getByRole('button',{name:'Open',exact:true}).click()
    }
  }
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
  await p.getByText('R008_WAIT_EXPLICIT_DONE',{exact:true}).waitFor({state:'visible',timeout:20000})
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
  assert.match(JSON.stringify(traffic[3].lastTool),/Verification receipt recorded/)
  assert.equal(traffic[2].checkpointSchema?.additionalProperties,false)
  assert.deepEqual(traffic[2].checkpointSchema?.properties,{})
  assert.ok(traffic.at(-1).lastTool)
  console.log('PASS AUTO: pre-read write blocked; read receipt, checkpoint, later-step write all in same user-message count and same notice.')
  await fresh()
  await start('R008_WRONG read seed.txt, then write wrong-result.txt when permitted')
  await switchModel(false,'wrong');await result('wrong');await absent('wrong')
  traffic=await B('wrong')
  assert.equal(traffic.length,4)
  assert.match(JSON.stringify(traffic.at(-1).lastTool),/read-only verification/)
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
  await p.getByRole('button',{name:'Stop generating',exact:true}).click({timeout:5000})
  await p.waitForTimeout(1200)
  await absent('stop')
  assert.equal((await B('stop')).length,3)
  await chip.waitFor({state:'visible',timeout:8000})
  console.log('PASS STOP: stopped checkpoint-following request; no file and no further request.')
  assert.deepEqual(errors,[])
}catch(e){
  console.log('PAGE ERRORS',errors)
  console.log('LOCAL MOCK TRAFFIC',JSON.stringify(await stats().catch(()=>null)))
  await p.screenshot({path:resolve(process.env.RELAY_FIXTURE_DIR,'../failure.png')}).catch(()=>{})
  throw e
}finally{await browser.close()}
