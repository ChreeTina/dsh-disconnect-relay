import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const {chromium}=await import(process.env.RELAY_PLAYWRIGHT||'playwright')
const browser=await chromium.launch({executablePath:process.env.RELAY_CHROMIUM,headless:true,args:['--no-sandbox']})
const page=await browser.newPage({viewport:{width:1260,height:850}})
const errors=[]
page.on('pageerror',e=>errors.push(e.name+': '+e.message))
try{
  await page.goto(process.env.RELAY_WEB_URL+'/?token='+process.env.TEST_WEB_TOKEN)
  const welcome=page.getByRole('button',{name:'Continue',exact:true})
  await Promise.race([welcome.waitFor({timeout:6000}),page.getByRole('button',{name:'Account menu',exact:true}).waitFor({timeout:6000})]).catch(()=>{})
  if(await welcome.isVisible())await welcome.click()
  await page.getByRole('button',{name:'Account menu',exact:true}).click({timeout:20000})
  await page.getByRole('menuitem',{name:'Settings',exact:true}).click()
  await page.getByRole('dialog',{name:'Settings',exact:true}).getByRole('button',{name:'断线接力',exact:true}).click()
  const settings=page.getByRole('region',{name:'断线接力设置',exact:true}).last()
  const support=settings.getByRole('region',{name:'支持诊断',exact:true})
  const report=support.getByLabel('诊断报告',{exact:true})
  const gen=support.getByRole('button',{name:'生成诊断',exact:true})
  const fav=settings.getByRole('group',{name:'常用来源',exact:true})
  const provider=fav.getByRole('switch',{name:/ · relay-old$/})
  const refresh=fav.getByRole('button',{name:'重新获取列表'})
  await provider.waitFor({timeout:12000})
  let dCalls=0,listCalls=0,dMode='timeout-once',listMode='normal'
  await page.route('**/api/dsh-disconnect-relay?**',async route=>{
    const action=new URL(route.request().url()).searchParams.get('action')
    if(action==='support-diagnostics'){
      dCalls++
      if(dMode==='timeout-once'&&dCalls===1){
        await new Promise(r=>setTimeout(r,5550))
        return route.abort('timedout').catch(()=>{})
      }
      if(dMode==='double-error')return route.fulfill({status:503,json:{error:'PRIVATE_BACKEND_ERROR'}})
      if(dMode==='forbidden')return route.fulfill({status:403,json:{error:'PRIVATE_BACKEND_ERROR'}})
    }
    if(action==='settings-sources'){
      listCalls++
      if(listMode==='fail'){
        await new Promise(r=>setTimeout(r,650))
        return route.fulfill({status:503,json:{error:'PRIVATE_BACKEND_ERROR'}})
      }
    }
    return route.continue()
  })
  await gen.click()
  await support.getByText('诊断已生成。',{exact:true}).waitFor({timeout:15000})
  const full=JSON.parse(await report.innerText())
  assert.equal(dCalls,2);assert.equal(full.relay,'0.3.9');assert.equal(full.dsh,process.env.DSH_VERSION)
  assert.equal(full.schema,'dsh-disconnect-relay/diagnostics-v1')
  console.log('PASS browser: five-second timeout followed by one retry and complete report')
  dCalls=0;dMode='double-error'
  await settings.getByRole('spinbutton',{name:'提示展开时长（秒）'}).fill('227')
  await gen.click()
  await support.getByText(/已生成简要报告/).waitFor()
  const partial=JSON.parse(await report.innerText())
  assert.equal(dCalls,2);assert.equal(partial.complete,false)
  assert.equal(partial.schema,'dsh-disconnect-relay/diagnostics-local-v1')
  assert.ok(partial.unavailable.includes('recentEvents'))
  assert.ok(!Object.hasOwn(partial,'recentEvents'))
  assert.equal(partial.settings.promptSeconds,full.settings.promptSeconds)
  assert.doesNotMatch(JSON.stringify(partial),/PRIVATE_BACKEND_ERROR|relay-old|relay-new|fixture-workspace|local-fixture-only|token=/)
  const downloading=page.waitForEvent('download')
  await support.getByRole('button',{name:'下载报告',exact:true}).click()
  assert.deepEqual(JSON.parse(await readFile(await (await downloading).path(),'utf8')),partial)
  await settings.getByRole('button',{name:'放弃更改'}).click()
  console.log('PASS browser: two failures give downloadable local report with saved settings and no private payload')
  dCalls=0;dMode='forbidden'
  await gen.click()
  await support.getByText(/已生成简要报告/).waitFor()
  assert.equal(dCalls,1)
  console.log('PASS browser: permanent HTTP refusal is not retried')
  listMode='fail';listCalls=0
  await refresh.click()
  await fav.getByText(/正在读取 DSH 来源/).waitFor()
  assert.equal(await provider.isVisible(),true)
  await fav.getByText(/上次成功读取的列表/).waitFor()
  assert.equal(listCalls,2);assert.equal(await provider.isVisible(),true)
  assert.equal(await provider.isDisabled(),true)
  assert.equal(await settings.getByRole('button',{name:'保存设置'}).isDisabled(),true)
  listMode='normal'
  await refresh.click()
  await fav.getByText(/正在读取 DSH 来源/).waitFor({state:'hidden'})
  assert.equal(await provider.isEnabled(),true)
  assert.equal(await fav.getByText(/上次成功读取的列表/).count(),0)
  console.log('PASS browser: failed catalog refresh keeps list visible; fresh confirmation restores new choices')
  assert.deepEqual(errors,[])
  assert.deepEqual(await fetch(process.env.RELAY_API_URL+'/test/stats').then(r=>r.json()),[])
}finally{await browser.close()}
