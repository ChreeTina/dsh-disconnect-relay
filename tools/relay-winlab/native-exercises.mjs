// Optional Desktop exercises. Pass a Playwright Page attached to the existing Electron
// app and an isolated, normally initialized workspace. Do not launch another browser.
import assert from 'node:assert/strict'
import {nativeGate} from './probe.mjs'
export const testedPackageNames=['dsh-codex-subscription','dsh-plugin-subscriptions','dsh-context','dsh-chat-import','dshmarket','dsh-llm-retry-settings','dsh-daruma','dsh-better-sidebar','dsh-cost-meter','dsh-client-auto-continue']
const suffix=name=>testedPackageNames.find(pkg=>name===pkg||name.startsWith(pkg+'/'))
export function countedActive(rows) {
  const active=new Set()
  for(const r of rows) if(suffix(r.name)&&((r.label==='Status'&&r.status==='Running')||(r.label==='运行状态'&&r.status==='运行中')))active.add(suffix(r.name))
  assert.ok(active.size>=8,'fewer than 8 distinct community packages have observed active fibers')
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
  const dialog=page.getByRole('dialog',{name:/^(Compatibility fix|兼容修复)$/})
  await page.addLocatorHandler(dialog,async visible=>{
    // The community package can show its migration question only after A's first use.
    // Decline its OPTIONAL history migration using its own visible button; never force a click past a modal.
    await visible.getByRole('button',{name:/^(Keep status quo|保持现状)$/}).click()
    await visible.waitFor({state:'hidden',timeout:6000})
    console.log('Dismissed the optional cost-history migration with Keep status quo.')
  },{times:2})
  const intro=page.locator('dialog.cm-context-intro[aria-labelledby="cm-context-intro-title"]').filter({
    has:page.getByRole('heading',{name:/^(See context usage and costs together|让上下文占用与费用一起可见)$/})
  })
  await page.addLocatorHandler(intro,async visible=>{
    // Decline optional context-cost integration (not the separate history migration).
    await visible.getByRole('button',{name:/^(Not now|暂不启用)$/}).click()
    await visible.waitFor({state:'hidden',timeout:6000})
    console.log('Declined optional context-cost integration with Not now.')
  },{times:2})
}
export async function switchOnce(page,observeActive){
  await guard(page)
  await dismissCostNoticeWhenShown(page)
  const stats=async()=>{
    const r=await fetch('http://127.0.0.1:37921/test/stats',{signal:AbortSignal.timeout(2500)})
    assert.equal(r.status,200);return await r.json()
  }
  assert.equal((await stats()).length,0,'fresh local mock is required')
  const editor=page.locator('[data-composer-input=true][contenteditable=true]')
  await page.getByText('Relay Test A',{exact:true}).last().waitFor({state:'visible'})
  const prompt='RELAY_QUOTA mock API balance exhausted '+Date.now()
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
  assert.equal((await stats()).filter(x=>x.side==='new').length,0,'no unconfirmed switch')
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
  await dialog.getByRole('button',{name:'换模型继续',exact:true}).click()
  await page.getByText('NEW ROUTE RESUMED',{exact:true}).waitFor({state:'visible',timeout:48000})
  await page.waitForTimeout(6000)
  const calls=await stats()
  assert.equal(calls.filter(x=>x.side==='old').length,1)
  assert.equal(calls.filter(x=>x.side==='new').length,1)
  assert.equal(calls.filter(x=>x.side==='new'&&x.relay&&x.claudeTemplate&&x.mode==='quota').length,1)
  return {oldRequests:1,newRequests:1,template:'claude',confirmed:true,observationAfterHandoffMs:6000}
}
