import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hasQuotaTool } from '../relay-core.mjs'

test('quota hint uses the agent-scoped definition; does not activate, execute or infer the source',()=>{
  const seen=[], allowed={}, hidden={provider:'subusage_quota',model:'subusage_quota'}
  const tools={
    get(name,scope){seen.push([name,scope]); return scope===allowed?{execute(){seen.push('ran')}}:undefined},
    executable(){seen.push('resolved')}
  }
  assert.equal(hasQuotaTool(tools,allowed),true)
  assert.equal(hasQuotaTool(tools,hidden),false)
  assert.equal(hasQuotaTool(tools,undefined),false)
  assert.deepEqual(seen,[['subusage_quota',allowed],['subusage_quota',hidden]])
})
test('missing or throwing registry does not break handoff',()=>{
  assert.equal(hasQuotaTool({},{}),false)
  assert.equal(hasQuotaTool({get(){throw Error('unloading')}},{}),false)
})
