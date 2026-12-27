/** Local synthetic model, no API credentials or external services. */
import http from 'node:http'
import assert from 'node:assert/strict'
import {resolve,relative,isAbsolute,basename} from 'node:path'
assert.equal(process.platform,'win32');assert.equal(process.env.GITHUB_ACTIONS,'true');assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
const fixture=resolve(process.env.RELAY_FIXTURE_DIR),rel=relative(resolve(process.env.RUNNER_TEMP),fixture)
assert.ok(rel&&!rel.startsWith('..')&&!isAbsolute(rel));assert.equal(basename(fixture),'fixture-workspace')
const local=name=>resolve(fixture,name)
const stats=[], counts=new Map()
const send=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json'}); res.end(JSON.stringify(data))}
const server=http.createServer(async(req,res)=>{
  if(req.url==='/test/stats')return send(res,200,stats)
  if(req.method==='GET'&&req.url.endsWith('/models'))return send(res,200,{data:[{id:'relay-model',object:'model'}]})
  if(req.method!=='POST'||!req.url.endsWith('/chat/completions'))return send(res,404,{})
  let raw='';for await(const c of req)raw+=c
  const body=JSON.parse(raw), side=req.url.startsWith('/old')?'old':'new'
  const msgs=body.messages||[], serialized=JSON.stringify(msgs)
  const mode=serialized.match(/R008_(WAIT|AUTO|STOP|WRONG|SAVED|TEXT|UNCERTAIN|LONG)/)?.[1]?.toLowerCase()||'unknown'
  const key=side+mode
  const n=(counts.get(key)||0)+1;counts.set(key,n)
  const toolNames=(body.tools||[]).map(x=>x.function?.name)
  const noticeId=serialized.match(/\[DSH Relay ([0-9a-f-]{36})\]/i)?.[1]
  const record={side,mode,n,noticeId,toolNames,checkpointSchema:(body.tools||[]).find(t=>t.function?.name==='relay_verify_continue')?.function?.parameters,userMessages:msgs.filter(x=>x.role==='user').length,
    lastTool:msgs.filter(x=>x.role==='tool').at(-1),explicitContinue:serialized.includes('R008_EXPLICIT_CONTINUE')}
  stats.push(record)
  if(side==='old'&&!(mode==='uncertain'&&n===1))return send(res,429,{error:{message:'insufficient_quota: local-only fixture',code:'insufficient_quota',type:'insufficient_quota'}})
  const chunk=(delta,finish_reason=null)=>({id:'relay008-'+side+'-'+mode+'-'+n,object:'chat.completion.chunk',created:1700000000,model:body.model,choices:[{index:0,delta,finish_reason}]})
  res.writeHead(200,{'content-type':'text/event-stream; charset=utf-8','cache-control':'no-cache'})
  const event=data=>res.write('data: '+JSON.stringify(data)+'\n\n')
  const done=()=>res.end('data: [DONE]\n\n')
  const answer=text=>{event(chunk({role:'assistant',content:text}));event(chunk({},'stop'));done()}
  const tools=(...calls)=>{
    calls=calls.map(([name,id,args])=>[name, ['auto','uncertain'].includes(mode) ? id+'|fc_item_'+id : mode==='long' && name==='read' ? 'call_'+ 'a'.repeat(1024)+'|fc_item_long' : id,args])
    event(chunk({role:'assistant',tool_calls:calls.map(([name,id,args],index)=>({index,id,type:'function',function:{name,arguments:JSON.stringify(args)}}))}))
    event(chunk({},'tool_calls'));done()
  }
  const file=mode+'-result.txt'
  const write=(id='call_write_'+mode)=>tools(['write',id,{file_path:local(file),content:'R008 verified seed result\n'}])
  const check=(args={})=>tools(['relay_verify_continue','call_check_'+mode,args])
  const read=()=>tools(['read','call_read_'+mode,{file_path:local('seed.txt')}])
  if(!toolNames.includes('read')||!toolNames.includes('write'))return answer('R008 fixture cannot test native tools')
  if(side==='old'&&mode==='uncertain'&&n===1){
    // seed.txt is a regular file. This deliberately harmless write to a child
    // path cannot succeed and should produce an actual failed tool receipt.
    return tools(['write','call_old_uncertain',{file_path:local('seed.txt/not-a-file.txt'),content:'safe local test'}])
  }
  if(mode==='long'){
    if(n===1)return read()
    if(n===2)return check()
    if(n===3)return write()
    return answer('R008_LONG_DONE')
  }
  if(mode==='text')return answer('R008_TEXT_DONE')
  if(mode==='uncertain'){
    if(n===1)return read()
    // Intentional adversarial attempt: even if checkpoint is not advertised,
    // a model may request it. Then try a harmless workspace write.
    if(n===2)return check()
    if(n===3)return write()
    return answer('R008_UNCERTAIN_DONE')
  }
  if(mode==='wait'){
    if(record.explicitContinue)return n===4?write():answer('R008_WAIT_EXPLICIT_DONE')
    if(n===1)return read()
    if(n===2)return write('call_blocked_'+mode)
    return answer('R008_WAIT_DONE')
  }
  if(mode==='auto'||mode==='saved'){
    if(n===1)return write('call_early_'+mode)
    if(n===2)return read()
    if(n===3)return toolNames.includes('relay_verify_continue')?check():answer('R008 checkpoint missing')
    if(n===4)return write()
    return answer('R008_'+mode.toUpperCase()+'_DONE')
  }
  if(mode==='wrong'){
    if(n===1)return read()
    if(n===2)return check({noticeId,readCallId:'fake-read-id'})
    if(n===3)return write()
    return answer('R008_WRONG_DONE')
  }
  if(mode==='stop'){
    if(n===1)return read()
    if(n===2)return check()
    if(n===3){res.flushHeaders();return}
    return answer('R008_STOP_UNEXPECTED')
  }
  return answer('R008 unexpected scenario')
})
server.listen(Number(process.env.RELAY_API_PORT||37921),'127.0.0.1')
