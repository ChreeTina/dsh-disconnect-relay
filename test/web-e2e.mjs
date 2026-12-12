import assert from 'node:assert/strict'
const { chromium }=await import(process.env.RELAY_PLAYWRIGHT||'playwright')
import { resolve } from 'node:path'
import { access } from 'node:fs/promises'
const browser=await chromium.launch({executablePath:process.env.RELAY_CHROMIUM,
  headless:true,args:['--no-sandbox']})
const p=await browser.newPage({viewport:{width:1260,height:850}})
const errors=[]
p.on('pageerror',e=>errors.push(e.message))
const dialog=p.getByRole('dialog',{name:'断线接力',exact:true})
const expectQuota=process.env.RELAY_QUOTA_TOOL==='1'
const hint=dialog.locator('[data-relay-quota-hint]')
const hintText='接力首轮暂不能调用「查额度」，界面上的额度显示不受影响。'
const showHint=async(on=expectQuota)=>{
  await p.waitForFunction(want=>document.querySelectorAll('[data-relay-quota-hint]').length===(want?1:0),on,{timeout:1800})
  if(on){
    assert.equal(await hint.innerText(),hintText)
    assert.ok(await hint.evaluate(e=>e.nextElementSibling.innerText.includes('换模型继续')))
  }
}
const chip=p.locator('[data-dsh-relay=""]').getByRole('button',{name:/^断线接力/}).first()
const idleChip=p.locator('[data-dsh-relay="idle"]').getByRole('button',{name:'断线接力',exact:true})
const editor=p.locator('[data-composer-input=true][contenteditable=true]')
async function start(msg) {
  const button=p.getByRole('button',{name:'Send message',exact:true})
  await p.waitForTimeout(420)
  for(let j=0;j<5;j++){
    await editor.fill(msg)
    await p.waitForTimeout(100)
    if(await button.isEnabled() && await editor.innerText()===msg)break
  }
  await button.click({timeout:4000})
}
async function fresh() {
  await p.getByRole('button',{name:'New session',exact:true}).first().click()
  await editor.waitFor({state:'visible'})
  await p.getByText('Relay Test A',{exact:true}).last().waitFor({state:'visible'})
  await p.waitForTimeout(450)
}
async function open() {
  await chip.waitFor({state:'visible',timeout:10000})
  if(!await dialog.isVisible())await chip.click()
  await dialog.waitFor({state:'visible',timeout:5000})
}
async function switchModel(template,{pauseAfterPick=false}={}) {
  // Hold open if the initial 2s prompt auto-collapses. A collapsed wait remains actionable.
  if(!await dialog.isVisible())await open()
  await showHint(false)
  const select=dialog.getByLabel('服务商',{exact:true}),model=dialog.getByLabel('模型',{exact:true})
  if(template==='claude'){
    await select.selectOption('relay-old')
    await model.selectOption('relay-model')
    await showHint(false)
    assert.equal(await dialog.getByRole('button',{name:'换模型继续'}).isDisabled(),true)
  }
  await select.selectOption('relay-new')
  await model.locator('option[value="relay-model"]').waitFor({state:'attached'})
  await showHint(false)
  await model.selectOption('relay-model')
  await showHint()
  if(template==='claude'){
    await model.selectOption('')
    await showHint(false)
    await model.selectOption('relay-model')
    await showHint()
    if(process.env.RELAY_PROOF)await dialog.screenshot({path:process.env.RELAY_PROOF.replace(/\.png$/,'-hint.png')})
    console.log('PASS inline hint: hidden until a different route is chosen, hides on clear; scoped tool visible =',expectQuota)
  }
  if(template)await dialog.getByLabel('接力模板',{exact:true}).selectOption(template)
  if(pauseAfterPick){await p.waitForTimeout(4500);assert.equal(await dialog.isVisible(),true)}
  await dialog.getByRole('button',{name:'换模型继续',exact:true}).click()
  await p.getByText('NEW ROUTE RESUMED',{exact:true}).waitFor({state:'visible',timeout:15000})
}
const stats=async()=>fetch(process.env.RELAY_API_URL+'/test/stats').then(r=>r.json())
try{
  await p.goto(process.env.RELAY_WEB_URL+'/?token='+process.env.TEST_WEB_TOKEN)
  const welcome=p.getByRole('button',{name:'Continue',exact:true})
  await p.waitForTimeout(1500)
  if(await welcome.isVisible())await welcome.click()
  const ws=p.getByRole('button',{name:'Choose workspace',exact:true})
  if(!await editor.isVisible()){
    await ws.click()
    const menu=p.getByText('Add workspace…',{exact:true})
    if(await menu.isVisible()) {
      const known=p.getByRole('menuitem',{name:'fixture-workspace',exact:true})
      if(await known.isVisible()) {await known.click()}
      else await menu.click()
    }
    if(!await editor.isVisible()){
    await p.getByRole('button',{name:'Edit path',exact:true}).click()
    let path=p.getByRole('dialog').locator('input:visible').first()
    if(await path.count()===0)path=p.locator('input:visible').first()
    await path.fill(resolve(process.env.RELAY_FIXTURE_DIR||'fixture-workspace'));await path.press('Enter')
    await p.getByRole('button',{name:'Open',exact:true}).click()
    }
  }
  if(process.env.RELAY_CATALOG_TEST==='1'){
    let providerFetches=0, modelFetches=0, rejectAuth=false, hangNextProvider=false, staleFetches=0
    await p.route('**/api/dsh-disconnect-relay?**',async route=>{
      const req=route.request(), q=new URL(req.url()).searchParams
      if(req.method()!=='GET')return route.continue()
      if(q.get('action')==='providers'){
        providerFetches++
        if(hangNextProvider){
          hangNextProvider=false
          await new Promise(r=>setTimeout(r,4200))
          return route.continue().catch(()=>{})
        }
        if(rejectAuth){
          return route.fulfill({status:403,json:{ok:false,reason:'forbidden'}})
        }
        if(providerFetches===1)return route.abort('connectionreset')
      }
      if(q.get('action')==='models' && q.get('provider')==='relay-new'){
        modelFetches++
        if(modelFetches<=2)return route.fulfill({status:502,json:{ok:false,reason:'catalog-unavailable'}})
      }
      if(q.get('action')==='models' && q.get('provider')==='relay-old'){
        staleFetches++
        await new Promise(r=>setTimeout(r,700))
        return route.fulfill({status:200,json:{ok:true,models:[{id:'stale-model',name:'STALE MODEL'}]}}).catch(()=>{})
      }
      return route.continue()
    })
    async function waitForOption(select,text){
      await select.locator('option').filter({hasText:text}).waitFor({state:'attached',timeout:12000})
    }
    await start('RELAY_QUOTA exercise catalog recovery without a second model call')
    await open()
    const providers=dialog.getByLabel('服务商',{exact:true})
    const models=dialog.getByLabel('模型',{exact:true})
    const refresh=dialog.getByRole('button',{name:'重新获取列表',exact:true})
    await waitForOption(providers,'Relay New')
    assert.equal(providerFetches,2)
    assert.equal((await stats()).filter(x=>x.side==='new').length,0)
    console.log('PASS catalog: one transport failure reloaded the providers automatically')
    await providers.selectOption('relay-new')
    await dialog.getByText('暂时无法读取这个服务商的模型列表。',{exact:true}).waitFor({state:'visible'})
    assert.equal(modelFetches,2)
    assert.equal(await dialog.getByRole('button',{name:'换模型继续'}).isDisabled(),true)
    await refresh.click()
    await waitForOption(models,'Relay Test B')
    assert.equal(modelFetches,3)
    console.log('PASS catalog: exhausted model catalog retry shows a scoped error and manual refresh recovers')
    await providers.selectOption('relay-old')
    await p.waitForFunction(()=>!!document.querySelector('[aria-label="模型"] option[value=""]'))
    await p.waitForTimeout(100)
    assert.equal(staleFetches,1)
    await providers.selectOption('relay-new')
    await waitForOption(models,'Relay Test B')
    await p.waitForTimeout(800)
    assert.equal(await models.locator('option[value="stale-model"]').count(),0)
    assert.equal((await stats()).filter(x=>x.side==='new').length,0)
    await showHint(false)
    await models.selectOption('relay-model')
    await showHint()
    if(expectQuota){
      await providers.selectOption('relay-old')
      await showHint(false)
      await providers.selectOption('relay-new')
      await waitForOption(models,'Relay Test B')
      await models.selectOption('relay-model')
      await showHint(true)
      let release,seen
      const stalled=new Promise(resolve=>{release=resolve}),startedRefresh=new Promise(resolve=>{seen=resolve})
      const intercept=async route=>{
        if(new URL(route.request().url()).searchParams.get('action')!=='models')return route.fallback()
        seen();await stalled
        return route.fulfill({json:{ok:true,hasQuotaTool:false,models:[{id:'relay-model',name:'Relay Test B'}]}})
      }
      await p.route('**/api/dsh-disconnect-relay?**',intercept)
      await refresh.click()
      await startedRefresh
      await showHint(false)
      release()
      await waitForOption(models,'Relay Test B')
      await showHint(false)
      await p.unroute('**/api/dsh-disconnect-relay?**',intercept)
      await refresh.click()
      await showHint(true)
      console.log('PASS inline hint: source change and refresh clear stale hint, scoped tool can disappear and return')
    }
    await dialog.getByRole('button',{name:'换模型继续',exact:true}).click()
    await p.getByText('NEW ROUTE RESUMED',{exact:true}).waitFor({state:'visible',timeout:15000})
    assert.equal((await stats()).filter(x=>x.side==='new'&&x.relay).length,1)
    console.log('PASS catalog: delayed earlier provider result cannot replace the current list or dispatch a model request')
    await fresh()
    rejectAuth=true
    const beforeForbidden=providerFetches
    await start('RELAY_QUOTA catalog auth error does not retry silently')
    await open()
    await dialog.getByText('暂时无法读取服务商列表。',{exact:true}).waitFor({state:'visible'})
    await p.waitForTimeout(700)
    assert.equal(providerFetches,beforeForbidden+1)
    rejectAuth=false
    hangNextProvider=true
    const started=Date.now()
    await refresh.click()
    await waitForOption(providers,'Relay New')
    assert.equal(providerFetches,beforeForbidden+3)
    assert.ok(Date.now()-started>=3000)
    assert.equal((await stats()).filter(x=>x.side==='new').length,1)
    console.log('PASS catalog: 403 is not retried automatically, and a stalled manual refresh times out and retries once')
    assert.deepEqual(errors,[])
  } else {
  await start('RELAY_WAIT continue this existing task')
  await dialog.waitFor({state:'visible',timeout:12000})
  assert.match(await dialog.innerText(),/限流|请求失败/)
  await dialog.waitFor({state:'hidden',timeout:9_000})
  assert.equal((await stats()).filter(x=>x.side==='new').length,0)
  await open()
  if(process.env.RELAY_PROOF)await p.screenshot({path:process.env.RELAY_PROOF})
  await switchModel()
  const switched=(await stats()).filter(x=>x.mode==='wait')
  assert.equal(switched.filter(x=>x.side==='old').length,1)
  assert.equal(switched.filter(x=>x.side==='new'&&x.relay).length,1)
  console.log('PASS browser wait: popup times out, card remains, action stops A and sends exactly one relay to B')
  await fresh()
  await start('RELAY_RECOVER recover without switching')
  await open()
  await dialog.getByRole('button',{name:'继续等待',exact:true}).click()
  await p.getByText('OLD ROUTE RECOVERED',{exact:true}).waitFor({state:'visible',timeout:14000})
  await chip.waitFor({state:'hidden',timeout:3000})
  const recovered=(await stats()).filter(x=>x.mode==='recover')
  assert.equal(recovered.filter(x=>x.side==='old').length,2)
  assert.equal(recovered.filter(x=>x.side==='new').length,0)
  console.log('PASS browser continue waiting: original route recovered, backup never called')
  await fresh()
  await start('RELAY_QUOTA mock API balance exhausted')
  await open()
  assert.match(await dialog.innerText(),/额度用尽/)
  await switchModel('claude',{pauseAfterPick:true})
  const quota=(await stats()).filter(x=>x.mode==='quota')
  assert.equal(quota.filter(x=>x.side==='old').length,1)
  assert.equal(quota.filter(x=>x.side==='new'&&x.relay&&x.claudeTemplate).length,1)
  console.log('PASS browser quota: terminal failure keeps the panel after choice; explicit Claude template reaches the new route')
  await fresh()
  await start('RELAY_VERIFY inspect the missing fixture')
  await open()
  await dialog.getByText('1 项工具操作需要核对',{exact:true}).waitFor({state:'visible',timeout:5000})
  assert.match(await dialog.innerText(),/实际影响待核对/)
  await switchModel()
  const verification=(await stats()).filter(x=>x.mode==='verify')
  assert.equal(verification.filter(x=>x.side==='old').length,2)
  assert.equal(verification.filter(x=>x.side==='new'&&x.relay).length,2)
  assert.equal(verification.find(x=>x.side==='new'&&x.n===1)?.verifiedEvidence,true)
  assert.equal(verification.find(x=>x.side==='new'&&x.n===2)?.blocked,true)
  await assert.rejects(access(resolve(process.env.RELAY_FIXTURE_DIR||'fixture-workspace','relay-must-not-exist.txt')),{code:'ENOENT'})
  console.log('PASS browser verification: ambiguous tool error shown before switch; next route gets evidence and attempted write is blocked')
  if(expectQuota){
    await fresh()
    await start('RELAY_TOOL test a blocked local quota tool')
    await open()
    await switchModel()
    const guard=(await stats()).filter(x=>x.mode==='tool'&&x.side==='new')
    assert.equal(guard.length,2)
    assert.equal(guard[1].blocked,true)
    await assert.rejects(access(resolve(process.env.RELAY_FIXTURE_DIR,'quota-called.txt')),{code:'ENOENT'})
    console.log('PASS quota: mock model requested subusage_quota, read-only guard blocked it before execution')
  }
  const nav=async()=>{
    await p.getByRole('button',{name:'Account menu',exact:true}).click({timeout:8000})
    await p.getByRole('menuitem',{name:'Settings',exact:true}).click({timeout:8000})
    await p.getByRole('dialog',{name:'Settings',exact:true}).getByRole('button',{name:'断线接力',exact:true}).click({timeout:8000})
    return p.getByRole('region',{name:'断线接力设置',exact:true}).last()
  }
  const closeSettings=()=>p.getByRole('dialog',{name:'Settings',exact:true}).getByRole('button',{name:'Close',exact:true}).click()
  await idleChip.waitFor({state:'visible',timeout:8000})
  await idleChip.click()
  await dialog.getByText(/当前没有待接力的请求/).waitFor({state:'visible'})
  assert.equal(await dialog.getByLabel('服务商',{exact:true}).count(),0)
  await dialog.press('Escape')
  await dialog.waitFor({state:'hidden'})
  console.log('PASS composer: default idle entry opens an informational panel without model selectors')

  let setting=await nav()
  const timed='提示展开时长（秒）', pinned='输入框常驻显示'
  let duration=setting.getByRole('spinbutton',{name:timed,exact:true})
  let toggle=setting.getByRole('switch',{name:pinned,exact:true})
  let save=setting.getByRole('button',{name:'保存设置',exact:true})
  await duration.waitFor({state:'visible'})
  assert.equal(await toggle.getAttribute('aria-checked'),'true')
  assert.equal(await save.count(),1)
  if(process.env.RELAY_PROOF) await p.screenshot({path:process.env.RELAY_PROOF.replace(/\.png$/,'-settings.png')})
  if(process.env.RELAY_SOURCES_TEST==='1'){
    const fav=setting.getByRole('group',{name:'常用来源',exact:true})
    const retry=setting.getByRole('group',{name:'重试来源',exact:true})
    const choice=(scope,id)=>scope.getByRole('switch',{name:new RegExp(' · '+id+'$')})
    const checked=(scope,id)=>choice(scope,id).getAttribute('aria-checked')
    const expand=setting.locator('summary').filter({hasText:'高级：模型请求重试'})
    const requestLog=[]
    let mode='normal',hidden=false
    await p.route('**/api/dsh-disconnect-relay?**',async route=>{
      const request=route.request(),q=new URL(request.url()).searchParams
      const action=q.get('action')
      if(action)requestLog.push(action)
      if(action==='settings-sources'&&mode==='error')return route.fulfill({status:403,json:{ok:false}})
      if(action==='settings-sources'&&mode==='gone'||action==='providers'&&hidden)
        return route.fulfill({json:{ok:true,providers:[{id:'relay-new',name:'Relay New'}]}})
      return route.continue()
    })
    const sent=(await stats()).length
    await choice(fav,'relay-old').waitFor({state:'visible'})
    await expand.click()
    assert.equal(await checked(fav,'relay-old'),'false')
    assert.equal(await checked(retry,'relay-old'),'true')
    assert.equal(await checked(retry,'relay-new'),'false')
    const search=fav.getByRole('searchbox')
    await search.fill('OLD')
    assert.equal(await choice(fav,'relay-new').count(),0)
    await choice(fav,'relay-old').click()
    await search.fill('')
    await choice(fav,'relay-new').click()
    assert.equal(await checked(fav,'relay-new'),'true')
    await choice(fav,'relay-new').click()
    assert.equal(await checked(retry,'relay-new'),'false')
    assert.equal(await checked(retry,'relay-old'),'true')
    const manual=retry.locator('summary')
    await manual.click()
    const typed=retry.getByLabel('DSH 来源 ID')
    await typed.fill('wrong-id')
    await retry.getByRole('button',{name:'添加',exact:true}).click()
    await retry.getByText(/找不到这个来源/).waitFor()
    assert.equal(await checked(retry,'relay-new'),'false')
    await typed.fill('relay-new')
    await typed.press('Enter')
    assert.equal(await checked(retry,'relay-new'),'true')
    await choice(retry,'relay-new').click()
    await choice(retry,'relay-new').click()
    assert.equal(await checked(fav,'relay-new'),'false')
    assert.equal(requestLog.filter(x=>x==='models').length,0)
    console.log('PASS sources: independent searchable multi-select and strict provider-ID fallback, no model-list probes')
    const custom=setting.getByRole('switch',{name:'自定义临时失败重试',exact:true})
    const quotaRetries=setting.getByRole('spinbutton',{name:'额外重试次数',exact:true})
    const transientRetries=setting.getByRole('spinbutton',{name:'最多重试次数',exact:true})
    const quotaInterval=setting.getByRole('spinbutton',{name:'额度用完重试间隔（秒）',exact:true})
    assert.equal(await quotaRetries.inputValue(),'0')
    assert.equal(await quotaInterval.isDisabled(),true)
    assert.equal(await custom.getAttribute('aria-checked'),'true')
    await custom.click()
    assert.equal(await transientRetries.isDisabled(),true)
    await custom.click()
    assert.equal(await transientRetries.inputValue(),'3')
    await quotaRetries.fill('2')
    assert.equal(await quotaInterval.isEnabled(),true)
    await quotaRetries.fill('0')
    await setting.getByRole('heading',{name:'临时失败时重试',exact:true}).waitFor()
    await setting.getByRole('heading',{name:'额度用完时重试',exact:true}).waitFor()
    await setting.getByText('API 或订阅额度耗尽后，系统会按当前重试设置等待并自动重试。若部分「订阅接入插件」已安排重试，接力卡只显示剩余等待时间，不另行重试。',{exact:true}).waitFor({timeout:3000})
    const badges=setting.locator('.relay-retry-badge')
    assert.deepEqual(await badges.allTextContents(),['最多 3 次，间隔 8 秒','沿用 DSH 默认设置'])
    await quotaRetries.fill('2')
    await transientRetries.fill('0')
    assert.deepEqual(await badges.allTextContents(),['不重试','最多 2 次，间隔 300 秒'])
    await transientRetries.fill('3')
    await quotaRetries.fill('0')
    const badgeChecks=await badges.evaluateAll(list=>list.map(el=>{
      const title=el.parentElement, para=title.nextElementSibling,style=title.style.cssText
      title.style.width='210px'
      const b=el.getBoundingClientRect(),t=title.getBoundingClientRect(),p=para.getBoundingClientRect(),cs=getComputedStyle(el)
      const ok=b.right<=t.right+1&&b.left>=t.left-1&&p.top-t.bottom>=7&&title.scrollWidth<=title.clientWidth+1&&el.tagName==='SPAN'&&el.tabIndex===-1&&cs.borderTopWidth==='1px'&&cs.backgroundColor!=='rgba(0, 0, 0, 0)'
      title.style.cssText=style
      return ok
    }))
    assert.deepEqual(badgeChecks,[true,true])
    console.log('PASS settings: quota copy, both noninteractive status badges, zero/default policies and 210px wrapping')
    await badges.last().scrollIntoViewIfNeeded()
    if(process.env.RELAY_PROOF)await p.screenshot({path:process.env.RELAY_PROOF.replace(/\.png$/,'-policy.png')})
    await expand.click()
    mode='error'
    await save.click()
    await setting.getByText(/无法核对来源/).waitFor({timeout:8000})
    assert.equal(await checked(fav,'relay-old'),'true')
    mode='gone'
    await save.click()
    await setting.getByText(/新选的来源已不可用/).waitFor({timeout:8000})
    mode='normal'
    await save.click()
    await setting.getByText(/已保存/).waitFor({timeout:8000})
    assert.equal(await save.isDisabled(),true)
    if(process.env.RELAY_PROOF)await p.screenshot({path:process.env.RELAY_PROOF.replace(/\.png$/,'-favorites.png')})
    await closeSettings()
    assert.equal((await stats()).length,sent)
    console.log('PASS sources: failed read and stale provider blocked save; draft survived; one successful batch, no model traffic')
    const s=await nav()
    const f=s.getByRole('group',{name:'常用来源',exact:true}),r=s.getByRole('group',{name:'重试来源',exact:true})
    await choice(f,'relay-old').waitFor({state:'visible'})
    assert.equal(await checked(f,'relay-old'),'true')
    assert.equal(await checked(f,'relay-new'),'false')
    await s.locator('summary').filter({hasText:'高级：模型请求重试'}).click()
    assert.equal(await checked(r,'relay-old'),'true')
    assert.equal(await checked(r,'relay-new'),'true')
    assert.equal(await s.getByRole('spinbutton',{name:'额外重试次数',exact:true}).inputValue(),'0')
    mode='error'
    await r.getByRole('button',{name:'重新获取列表'}).click()
    await r.getByText(/已选项仍保留/).waitFor()
    assert.equal(await s.getByRole('button',{name:'保存设置'}).isDisabled(),true)
    mode='normal'
    await r.getByRole('button',{name:'重新获取列表'}).click()
    await choice(r,'relay-old').waitFor()
    assert.equal(await checked(r,'relay-new'),'true')
    await closeSettings()
    console.log('PASS sources: persisted choices reloaded, scoped errors retain selections, quota zero survived')
    await fresh()
    await start('RELAY_QUOTA source ordering')
    await open()
    const select=dialog.getByLabel('服务商',{exact:true})
    const opt=id=>select.locator('option[value="'+id+'"]')
    const more=dialog.getByRole('button',{name:'其他来源（折叠）',exact:true})
    await more.waitFor()
    assert.equal(await opt('relay-new').count(),0)
    assert.match(await opt('relay-old').innerText(),/^★ /)
    const searchAll=dialog.getByRole('searchbox',{name:'搜索全部来源'})
    await searchAll.fill('relay-new')
    assert.equal(await opt('relay-new').count(),1)
    assert.equal(await opt('relay-old').count(),0)
    await searchAll.fill('')
    assert.equal(await opt('relay-new').count(),0)
    await more.click()
    await select.selectOption('relay-new')
    await dialog.getByRole('button',{name:'其他来源（展开）',exact:true}).click()
    assert.equal(await select.inputValue(),'relay-new')
    assert.equal(await select.locator('option').nth(1).getAttribute('value'),'relay-old')
    if(process.env.RELAY_PROOF)await p.screenshot({path:process.env.RELAY_PROOF.replace(/\.png$/,'-chosen.png')})
    await switchModel()
    console.log('PASS sources: favorites first, unstarred can be selected, selection survives collapse, handoff succeeds')
    await fresh()
    hidden=true
    await start('RELAY_QUOTA favorite went away')
    await open()
    await dialog.getByText(/常用来源暂不可用/).waitFor()
    assert.equal(await opt('relay-new').count(),1)
    assert.equal(await more.count(),0)
    await switchModel()
    console.log('PASS sources: unavailable favorites show alternate sources without extra clicks, no duplicate dispatch')
    assert.equal((await stats()).filter(x=>x.side==='new'&&x.mode==='quota').length,3)
    assert.deepEqual(errors,[])
    hidden=false
    await idleChip.waitFor({state:'visible',timeout:10000})
    await nav()
    await duration.waitFor({state:'visible'})
  }
  await duration.fill('24')
  await toggle.click()
  await setting.getByRole('button',{name:'放弃更改',exact:true}).click()
  assert.equal(await toggle.getAttribute('aria-checked'),'true')
  assert.equal(await duration.inputValue(),'4')
  await duration.fill('24')
  await toggle.click()
  await save.click()
  await setting.getByText(/已保存/).waitFor({state:'visible',timeout:8000})
  await closeSettings()
  await idleChip.waitFor({state:'hidden',timeout:8000})

  await p.getByRole('button',{name:'Plugins',exact:true}).click()
  await p.getByRole('button',{name:'View dsh-disconnect-relay',exact:true}).click()
  setting=p.getByRole('region',{name:'断线接力设置',exact:true}).last()
  duration=setting.getByRole('spinbutton',{name:timed,exact:true})
  toggle=setting.getByRole('switch',{name:pinned,exact:true})
  await duration.waitFor({state:'visible'})
  assert.equal(await duration.inputValue(),'24')
  assert.equal(await toggle.getAttribute('aria-checked'),'false')
  console.log('PASS settings: one save updates two fields; draft discard and the shared settings entry work')
  await fresh()
  await idleChip.waitFor({state:'hidden'})
  await start('RELAY_QUOTA real offer still appears when idle pin is off')
  await open()
  await dialog.getByLabel('服务商',{exact:true}).waitFor()
  console.log('PASS composer: disabling the idle chip does not suppress a real failure')
  console.log('PAGE ERRORS',errors)
  assert.deepEqual(errors,[])
  }
}catch(e){
  console.log('PAGE ERRORS',errors)
  console.log('BODY', (await p.locator('body').innerText()).slice(-6500))
  console.log('STATS',await stats().catch(()=>null))
  throw e
}finally{await browser.close()}
