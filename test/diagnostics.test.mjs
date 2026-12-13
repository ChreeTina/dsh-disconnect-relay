import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createDiagnostics} from '../diagnostics.mjs'

test('support report only serializes approved scalars and status codes',()=>{
  const d=createDiagnostics(()=>120000), secret='PRIVATE-CANARY-9242'
  d.record('request-failed','QUOTA')
  d.record('catalog-failed',secret)
  d.record(secret,'blocked')
  const report=d.report({relay:'0.3.7',dsh:'0.3.0-rc.1',node:'v24.24.0',
    platform:'linux',cpu:'x64',account:secret,
    settings:{enabled:true,promptSeconds:30,favoriteProviders:[secret],retryProviders:secret,
      templateCustom:secret,apiKey:secret,transientRetries:secret,quotaRetries:2},
    hasCustomTemplate:true})
  assert.equal(report.dsh,'0.3.0-rc.1')
  assert.equal(report.settings.favoriteSourceCount,1)
  assert.equal(report.settings.retrySourceCount,1)
  assert.equal(report.settings.hasCustomTemplate,true)
  assert.equal(report.settings.transientRetries,null)
  assert.deepEqual(report.recentEvents.map(({event,code})=>[event,code]),[['request-failed','QUOTA'],['catalog-failed','other']])
  assert.doesNotMatch(JSON.stringify(report),/PRIVATE-CANARY/)
  const rejected=d.report({dsh:secret,node:secret,platform:secret,cpu:secret})
  assert.doesNotMatch(JSON.stringify(rejected),/PRIVATE-CANARY/)
})

test('report snapshots are capped, detached, relative and resettable',()=>{
  let t=60000
  const d=createDiagnostics(()=>t)
  d.record('host-retry','TIMEOUT')
  for(let i=0;i<30;i++)d.record('handoff','queued')
  t+=120000
  const first=d.report()
  assert.equal(first.recentEvents.length,30)
  assert.ok(first.recentEvents.every(e=>e.code==='queued'&&e.minutesAgo===2))
  first.recentEvents[0].code='tampered'
  assert.equal(d.report().recentEvents[0].code,'queued')
  d.clear()
  assert.equal(d.report().recentEvents.length,0)
})
