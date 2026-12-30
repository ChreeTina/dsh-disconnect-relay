// Optional Desktop exercises. Pass a Playwright Page attached to the existing Electron
// app and an isolated, normally initialized workspace. Do not launch another browser.
import assert from 'node:assert/strict'
import {journal} from './journal.mjs'
import {nativeGate} from './probe.mjs'
export const testedPackageNames=['dsh-codex-subscription','dsh-plugin-subscriptions','dsh-context','dsh-chat-import','dshmarket','dsh-llm-retry-settings','dsh-better-sidebar','dsh-cost-meter','dsh-client-auto-continue']
const suffix=name=>testedPackageNames.find(pkg=>name===pkg||name.startsWith(pkg+'/'))
export function countedActive(rows) {
  const active=new Set()
  for(const r of rows) if(suffix(r.name)&&((r.label==='Status'&&r.status==='Running')||(r.label==='运行状态'&&r.status==='运行中')))active.add(suffix(r.name))
  assert.equal(active.size,testedPackageNames.length,'not every pinned community package has an observed active fiber')
  return [...active].sort()
}
async function guard(page){
  assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
  const obs=await page.evaluate(()=>({agent:navigator.userAgent,href:location.href}))
  nativeGate(process.platform,obs.agent,obs.href,'dsh-app')
}
// Open built-in Plugin inventory in Settings first; reads current Loader status, not package metadata.
export async function inventory(page){
  await guard(page)
  for(const group of await page.locator('section[data-plugin-scope]').all()){
    const toggle=group.locator('button[aria-controls][aria-expanded]').first()
    if(await toggle.count()&&await toggle.getAttribute('aria-expanded')==='false')await toggle.click()
  }
  let rows=[]
  for(const row of await page.locator('[data-plugin-module]').all()){
    const name=await row.getAttribute('data-plugin-module')
    if(!suffix(name))continue
    const toggle=row.locator('button[aria-controls][aria-expanded]').first()
    if(await toggle.count()&&await toggle.getAttribute('aria-expanded')==='false')await toggle.click()
    rows.push(...await row.evaluate((el,name)=>[...el.querySelectorAll('dl div')].map(x=>({name,label:x.querySelector('dt')?.textContent,status:x.querySelector('dd')?.textContent})), name))
  }
  return countedActive(rows)
}
// Start at a new test session using test/mock-overlay.yml, fresh loopback mock on 37921, no subscription or API keys.
export async function dismissCostNoticeWhenShown(page){
  // Both optional community-plugin modals can appear together. Only dismiss
  // the visible topmost actionable button; never force through another dialog.
  const compat=page.getByRole('dialog',{name:/^(Compatibility fix|兼容修复)$/})
  const intro=page.locator('dialog.cm-context-intro[aria-labelledby="cm-context-intro-title"]').filter({
    has:page.getByRole('heading',{name:/^(See context usage and costs together|让上下文占用与费用一起可见)$/})
  })
  // The pinned cost-meter package renders a periodic tariff-transition alert.
  // Dismiss its documented visible button, never force the underlying relay action.
  const peak=page.locator('[data-document-portal][data-plugin="dsh-cost-meter"] .cm-peak-alert[role="alert"]')
  await page.addLocatorHandler(peak,async()=>{
    const button=peak.locator('button[data-cm-action="dismiss"]')
    assert.equal(await button.count(),1,'ambiguous tariff notice dismiss')
    await button.click({timeout:5000})
    console.log('Dismissed optional cost-meter tariff-transition notice.')
  },{times:8})
  const modals=page.locator('dialog[open].cm-codex-compat-dialog, dialog[open].cm-context-intro').first()
  await page.addLocatorHandler(modals,async()=>{
    for(let i=0;i<25;i++){
      if(!(await compat.isVisible())&&!(await intro.isVisible()))return
      const actions=[
        [compat, /^(Keep status quo|保持现状)$/, 'Dismissed optional cost-history migration.'],
        [intro, /^(Not now|暂不启用)$/, 'Declined optional context-cost integration.']
      ]
      let acted=false
      for(const [dialog,label,note] of actions){
        if(!(await dialog.isVisible()))continue
        const b=dialog.getByRole('button',{name:label})
        if(!(await b.isVisible())||!(await b.isEnabled()))continue
        const topmost=await b.evaluate(el=>{
          const r=el.getBoundingClientRect()
          const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
          return !!hit&&el.contains(hit)
        }).catch(()=>false)
        if(!topmost)continue
        try{await b.click({timeout:1500});console.log(note);acted=true;break}catch{}
      }
      if(!acted)await page.waitForTimeout(150)
    }
    assert.ok(!(await compat.isVisible())&&!(await intro.isVisible()),'Optional stacked community-plugin modals remained open')
  },{times:4})
}
export async function switchOnce(page,observeActive,streamStop=false){
  await guard(page)
  const stats=async()=>{
    const r=await fetch('http://127.0.0.1:37921/test/stats',{signal:AbortSignal.timeout(2500)})
    assert.equal(r.status,200);return await r.json()
  }
  const before=(await stats()).length
  if(!streamStop)assert.equal(before,0,'fresh local mock is required')
  const editor=page.locator('[data-composer-input=true][contenteditable=true]')
  await page.getByText('Relay Test A',{exact:true}).last().waitFor({state:'visible'})
  const prompt=(streamStop?'RELAY_STREAMSTOP ':'RELAY_QUOTA mock API balance exhausted ')+Date.now()
  const send=page.getByRole('button',{name:/^(Send message|发送消息)$/})
  for(let i=0;i<5;i++){await editor.fill(prompt);await page.waitForTimeout(150);if(await send.isEnabled()&&await editor.innerText()===prompt)break}
  await page.getByRole('button',{name:/^(Send message|发送消息)$/}).click()
  const chip=page.locator('[data-dsh-relay=""]').getByRole('button',{name:/^断线接力/}).first()
  await page.waitForTimeout(800)
  const title=page.getByText(prompt,{exact:true}).first()
  if(!await chip.isVisible()){
    await title.waitFor({state:'visible',timeout:12000}).catch(()=>{})
    if(!await chip.isVisible()&&await title.isVisible())await title.click()
  }
  await chip.waitFor({state:'visible',timeout:48000})
  const dialog=page.getByRole('dialog',{name:'断线接力',exact:true})
  if(!await dialog.isVisible())await chip.click()
  assert.match(await dialog.innerText(),/额度用尽|额度不足/)
  assert.equal((await stats()).slice(before).filter(x=>x.side==='new').length,0,'no unconfirmed switch')
  await observeActive()
  if(!await dialog.isVisible())await chip.click()
  const provider=dialog.getByLabel('服务商',{exact:true}),model=dialog.getByLabel('模型',{exact:true})
  await provider.selectOption('relay-new')
  const option=model.locator('option[value="relay-model"]')
  try {await option.waitFor({state:'attached',timeout:25000})}
  catch(e){
    const refresh=dialog.getByRole('button',{name:'重新获取列表',exact:true})
    if(!await refresh.isVisible()||!await refresh.isEnabled()) throw e
    await refresh.click()
    console.log('Model catalogue needed the visible refresh action; no model request has been submitted.')
    await provider.selectOption('relay-new')
    await option.waitFor({state:'attached',timeout:35000})
  }
  await model.selectOption('relay-model')
  await dialog.getByLabel('接力模板',{exact:true}).selectOption('claude')
  assert.equal(await dialog.getByRole('checkbox',{name:'核对后等待指令',exact:true}).isChecked(),true,'legacy exercise must stay in default wait mode')
  assert.equal((await stats()).slice(before).filter(x=>x.side==='new').length,0,'B received a request before explicit confirmation')
  await dialog.getByRole('button',{name:'换模型继续',exact:true}).click()
  if(streamStop){
    await page.getByText('B STREAM HAS STARTED',{exact:true}).waitFor({state:'visible',timeout:48000})
    const stop=page.getByRole('button',{name:/^(Stop generating|停止生成)$/})
    await stop.waitFor({state:'visible'})
    const at=Date.now(), pre=(await stats()).slice(before)
    assert.deepEqual(pre.map(x=>[x.side,x.mode]),[['old','streamstop'],['new','streamstop']])
    assert.ok(pre[1].relay && pre[1].claudeTemplate && pre[1].firstChunkMs<=at && !pre[1].closedAtMs,'B was not actively streaming immediately before user stop')
    await stop.click() // Only one real UI click.
    await stop.waitFor({state:'hidden',timeout:12000})
    await page.waitForTimeout(33000)
    const calls=(await stats()).slice(before), ev=await journal(prompt)
    assert.deepEqual(calls.map(x=>[x.side,x.mode]),[['old','streamstop'],['new','streamstop']])
    assert.ok(calls[1].closedAtMs>=at,'Native transport did not close B')
    assert.deepEqual(ev.filter(x=>x.type==='turn/start').length,2)
    assert.equal(ev.filter(x=>x.type==='turn/end').at(-1)?.reason,'aborted')
    assert.equal(ev.filter(x=>x.type==='llm/retry-started').length,0)
    const receipt={oldRequests:1,newRequests:1,bFirstChunkMs:calls[1].firstChunkMs,clickedAtMs:at,bTransportClosedAtMs:calls[1].closedAtMs,terminalMs:ev.filter(x=>x.type==='turn/end').at(-1).atMs,observedAfterMs:33000}
    console.log('Native Windows single-click stop during a visibly streaming B:',JSON.stringify(receipt));return receipt
  }
  await page.getByText('NEW ROUTE RESUMED',{exact:true}).waitFor({state:'visible',timeout:48000})
  await page.waitForTimeout(6000)
  const calls=await stats()
  assert.equal(calls.filter(x=>x.side==='old').length,1)
  assert.equal(calls.filter(x=>x.side==='new').length,1)
  assert.equal(calls.filter(x=>x.side==='new'&&x.relay&&x.claudeTemplate&&x.mode==='quota').length,1)
  return {oldRequests:1,newRequests:1,template:'claude',confirmed:true,observationAfterHandoffMs:6000}
}
export async function waitStop(page,bare=false){
  let prompt
  await guard(page)
  const editor=page.locator('[data-composer-input=true][contenteditable=true]')
  const send=page.getByRole('button',{name:/^(Send message|发送消息)$/})
  const chip=page.locator('[data-dsh-relay=""]').getByRole('button',{name:/^断线接力/}).first()
  const dialog=page.getByRole('dialog',{name:'断线接力',exact:true})
  const stats=async mode=>{
    const r=await fetch('http://127.0.0.1:37921/test/stats',{signal:AbortSignal.timeout(2500)})
    assert.equal(r.status,200);const calls=await r.json();return mode?calls.filter(x=>x.mode===mode):calls
  }
  async function start(mode){
    assert.equal((await stats(mode)).length,0)
    await page.getByRole('button',{name:/^(New session|新建会话|新会话)$/}).first().click()
    await page.getByText('Relay Test A',{exact:true}).last().waitFor({state:'visible'})
    const msg='RELAY_'+mode.toUpperCase()+' '+Date.now()
    prompt=msg
    for(let i=0;i<5;i++){await editor.fill(msg);await page.waitForTimeout(140);if(await send.isEnabled()&&await editor.innerText()===msg)break}
    await send.click()
    await page.waitForTimeout(300)
    const title=page.getByText(msg,{exact:true}).first()
    if(bare){
      if(await title.isVisible())await title.click()
      for(let i=0;i<90;i++){
        const j=await journal(prompt)
        const retry=j.find(x=>x.type==='llm/retry')
        if(retry){assert.ok(retry.delayMs>0);return Math.ceil(retry.delayMs/1000)}
        await page.waitForTimeout(150)
      }
      throw Error('No native retry scheduled on clean host')
    }
    if(!await chip.isVisible() && await title.isVisible())await title.click()
    await chip.waitFor({state:'visible',timeout:35000})
    if(!await dialog.isVisible())await chip.click()
    const status=dialog.getByText(/^\d+ 秒后重试$/)
    await status.waitFor({state:'visible',timeout:7000})
    const remaining=parseInt(await status.innerText(),10)
    assert.ok(remaining>0&&remaining<=90,'Expected a live scheduled retry')
    console.log('Visible scheduled retry:',JSON.stringify({mode,remaining,atMs:Date.now()}))
    await dialog.getByRole('button',{name:'继续等待',exact:true}).click()
    await dialog.waitFor({state:'hidden',timeout:5000})
    return remaining
  }
  const beforeRecover=(await stats()).length
  await start('recover') // A advertises 5s, then returns a real completion.
  await page.getByText('OLD ROUTE RECOVERED',{exact:true}).waitFor({state:'visible',timeout:95000})
  assert.deepEqual((await stats()).slice(beforeRecover).map(x=>[x.side,x.mode]),[['old','recover'],['old','recover']])
  console.log('Native Windows continue waiting: A2/B0; response visible.')
  const beforeStop=(await stats()).length
  const delay=await start('wait') // Observe host countdown, not just upstream Retry-After.
  const stop=page.getByRole('button',{name:/^(Stop generating|停止生成)$/})
  const prior=(await stats()).slice(beforeStop).map(x=>[x.side,x.mode])
  console.log('Stop immediately before click:',JSON.stringify({atMs:Date.now(),prior,enabled:await stop.isEnabled(),visible:await stop.isVisible()}))
  assert.deepEqual(prior,[['old','wait']],'first retry already started before Stop was pressed')
  await stop.click()
  console.log('Stop click returned:',JSON.stringify({atMs:Date.now(),requests:(await stats()).slice(beforeStop).map(x=>[x.side,x.mode])}))
  await stop.waitFor({state:'hidden',timeout:12000})
  console.log('Stop no longer displayed:',JSON.stringify({atMs:Date.now(),sendVisible:await send.isVisible()}))
  await page.waitForTimeout((delay+3)*1000)
  console.log('Final complete requests after Stop:',JSON.stringify((await stats()).slice(beforeStop).map(x=>({atMs:x.atMs,mode:x.mode,side:x.side}))))
  const events=await journal(prompt)
  console.log('Native journal (timing and terminal status only):',JSON.stringify(events))
  assert.ok(events.some(e=>e.type==='llm/retry'&&e.delayMs>0))
  assert.ok(events.some(e=>e.type==='turn/end'&&e.reason==='aborted'),'native turn did not finish aborted')
  assert.equal(events.filter(e=>e.type==='llm/retry-started').length,0)
  assert.deepEqual((await stats()).slice(beforeStop).map(x=>[x.side,x.mode]),[['old','wait']])
  console.log('Native Windows user stop: one ordinary click, A1/B0 beyond the observed retry deadline.')
}
