import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { access } from 'node:fs/promises'
import { resolve } from 'node:path'
const { chromium }=await import(process.env.RELAY_PLAYWRIGHT||'playwright')
const brand='http://127.0.0.1:'+process.env.RELAY_WEB_PORT
let server
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const start=async()=>{
  server=spawn(process.env.RELAY_DSH_BINARY,['--profile','web','--patch',process.env.RELAY_PATCH,
    '--host','127.0.0.1','--port',process.env.RELAY_WEB_PORT,'--no-open'],{stdio:['ignore','pipe','pipe'],env:process.env})
  let log=''
  for(const stream of [server.stdout,server.stderr])stream.on('data',buf=>{log=(log+buf).slice(-12000)})
  for(let i=0;i<140;i++){
    const t=log.match(/[?&]token=([A-Za-z0-9_-]+)/)?.[1]
    if(t && await fetch(brand,{redirect:'manual',signal:AbortSignal.timeout(2000)}).catch(()=>null))return t
    if(server.exitCode!==null)throw Error('Host exited: '+log.replace(/token=\S+/g,'token=REDACTED').slice(-5000))
    await delay(200)
  }
  throw Error('Host start timed out: '+log.replace(/token=\S+/g,'token=REDACTED').slice(-3000))
}
const stop=async()=>{
  if(!server||server.exitCode!==null||server.signalCode!==null)return
  const exited=once(server,'exit')
  server.kill('SIGTERM')
  const timer=setTimeout(()=>server.kill('SIGKILL'),4500)
  try{await exited}finally{clearTimeout(timer)}
}
const stats=()=>fetch(process.env.RELAY_API_URL+'/test/stats').then(r=>r.json())
const browser=await chromium.launch({executablePath:process.env.RELAY_CHROMIUM,headless:true,args:['--no-sandbox']})
const page=await browser.newPage({viewport:{width:1260,height:850}})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
const chip=page.locator('[data-dsh-relay=""]').getByRole('button',{name:/^断线接力/}).first()
const dialog=page.getByRole('dialog',{name:'断线接力',exact:true})
const editor=page.locator('[data-composer-input=true][contenteditable=true]')
const active=async()=>editor.waitFor({state:'visible',timeout:20000})
const send=async question=>{
  await editor.fill(question)
  await page.getByRole('button',{name:'Send message',exact:true}).click({timeout:5000})
}
try{
  const token=await start()
  await page.goto(brand+'/?token='+token)
  await active()
  if(process.env.RELAY_RESTART_TEST==='2'){
    await send('RELAY_RESTART continue after relay while the host restarts')
    await chip.waitFor({state:'visible',timeout:18000})
    if(!await dialog.isVisible())await chip.click()
    await dialog.getByLabel('服务商',{exact:true}).selectOption('relay-new')
    await dialog.getByLabel('模型',{exact:true}).selectOption('relay-model')
    await dialog.getByRole('button',{name:'换模型继续',exact:true}).click()
    for(let i=0;i<80&&!(await stats()).some(x=>x.mode==='restart'&&x.side==='new');i++)await delay(150)
    const before=(await stats()).filter(x=>x.mode==='restart')
    assert.equal(before.filter(x=>x.side==='new'&&x.relay).length,1)
    assert.equal(before.filter(x=>x.side==='old').length,1)
    const route=new URL(page.url())
    await delay(500) // allow the persisted session and the running marker to flush
    await stop()
    route.searchParams.set('token',await start())
    await page.goto(route.href)
    await page.getByText('NEW ROUTE RESUMED',{exact:true}).waitFor({state:'visible',timeout:26000})
    await delay(1500)
    const after=(await stats()).filter(x=>x.mode==='restart')
    assert.equal(after.filter(x=>x.side==='old').length,1)
    assert.equal(after.filter(x=>x.side==='new').length,3) // initial interrupted request, native continuation, result of blocked write
    assert.equal(after.find(x=>x.side==='new'&&x.n===3)?.blocked,true)
    await assert.rejects(access(resolve(process.env.RELAY_FIXTURE_DIR,'relay-must-not-exist.txt')),{code:'ENOENT'})
    assert.deepEqual(errors,[])
    console.log('PASS rc.1 native startup resume continued a relay turn once, retained the selected route and blocked the attempted write')
  } else {
  await send('RELAY_WAIT task before a clean host restart')
  await chip.waitFor({state:'visible',timeout:15000})
  const before=await stats()
  assert.equal(before.filter(x=>x.side==='old'&&x.mode==='wait').length,1)
  assert.equal(before.filter(x=>x.side==='new').length,0)
  const route=new URL(page.url())
  await stop()
  route.searchParams.set('token',await start())
  await page.goto(route.href)
  await active()
  await delay(2500)
  assert.equal((await stats()).filter(x=>x.side==='new').length,0)
  console.log('PASS actual host restart while waiting did not submit to the alternate route')
  await send('RELAY_QUOTA ordinary new turn after restart')
  await chip.waitFor({state:'visible',timeout:16000})
  if(!await dialog.isVisible())await chip.click()
  await dialog.getByLabel('服务商',{exact:true}).selectOption('relay-new')
  await dialog.getByLabel('模型',{exact:true}).selectOption('relay-model')
  await dialog.getByRole('button',{name:'换模型继续',exact:true}).click()
  await page.getByText('NEW ROUTE RESUMED',{exact:true}).waitFor({state:'visible',timeout:17000})
  const after=await stats()
  assert.equal(after.filter(x=>x.mode==='quota'&&x.side==='new'&&x.relay).length,1)
  assert.equal(after.filter(x=>x.side==='new').length,1)
  console.log('PASS after restart a newly confirmed handoff reaches only the selected route once')
  assert.deepEqual(errors,[])
  }
}catch(e){
  console.log('PAGE ERRORS',errors)
  console.log('LIVENESS', JSON.stringify((await stats().catch(()=>null))))
  throw e
}finally{await browser.close();await stop()}
