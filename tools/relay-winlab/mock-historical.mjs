import http from 'node:http'
const stats=[]
const lastCount=new Map()
const send=(res,n,data)=>{res.writeHead(n,{'content-type':'application/json'});res.end(JSON.stringify(data))}
http.createServer(async(req,res)=>{
  if(req.url==='/test/stats'){return send(res,200,stats)}
  if(req.method==='GET'&&req.url.endsWith('/models'))return send(res,200,{data:[{id:'relay-model',object:'model'}]})
  if(req.method!=='POST'||!req.url.endsWith('/chat/completions'))return send(res,404,{})
  let raw=''; for await(const c of req)raw+=c
  const body=JSON.parse(raw), side=req.url.startsWith('/old')?'old':'new'
  const msgs=JSON.stringify(body.messages||[])
  const mode=msgs.includes('RELAY_STREAMSTOP')?'streamstop':msgs.includes('RELAY_EDITED')?'edited':msgs.includes('RELAY_ADJUSTED')?'adjusted':msgs.includes('RELAY_TOOL')?'tool':msgs.includes('RELAY_RESTART')?'restart':msgs.includes('RELAY_VERIFY')?'verify':msgs.includes('RELAY_QUOTA')?'quota':msgs.includes('RELAY_RECOVER')?'recover':msgs.includes('RELAY_WAIT')?'wait':'normal'
  const n=(lastCount.get(side+mode)||0)+1;lastCount.set(side+mode,n)
  stats.push({atMs:Date.now(),side,mode,relay:msgs.includes('[DSH Relay'),claudeTemplate:msgs.includes('<first_check>'),customTemplate:msgs.includes('CUSTOM_TEMPLATE_TEST'),editedPreset:msgs.includes('EDITED_CLAUDE_TEST'),n})
  if(side==='old'&&(mode==='edited'||mode==='adjusted'||mode==='tool'||mode==='quota'||mode==='streamstop'||mode==='restart'||mode==='verify'&&n>1))return send(res,429,{error:{message:'insufficient_quota: mock balance exhausted',code:'insufficient_quota',type:'insufficient_quota'}})
  if(side==='old'&&(mode==='wait'||mode==='recover'&&n===1)){
    res.setHeader('retry-after',mode==='wait'?'45':'5')
    return send(res,429,{error:{message:'rate limit on test route',code:'rate_limit_error',type:'rate_limit_error'}})
  }
  const chunk=(delta,finish_reason=null)=>({id:'chatcmpl-relay-test',object:'chat.completion.chunk',created:1700000000,model:body.model,choices:[{index:0,delta,finish_reason}]})
  res.writeHead(200,{'content-type':'text/event-stream; charset=utf-8','cache-control':'no-cache'})
  if(side==='new'&&mode==='streamstop'){
    const record=stats.at(-1)
    record.firstChunkMs=Date.now()
    res.write('data: '+JSON.stringify(chunk({role:'assistant',content:'B STREAM HAS STARTED'}))+'\n\n')
    res.once('close',()=>{record.closedAtMs=Date.now()})
    // Keep B in the middle of its first response until the user stops it.
    return
  }
  if(side==='old'&&mode==='verify'&&n===1){
    const names=(body.tools??[]).map(x=>x.function?.name)
    const selected=names.includes('read')?'read':names.includes('run_code')?'run_code':null
    if (!selected) {
      res.write('data: '+JSON.stringify(chunk({role:'assistant',content:'Fixture has no read tool'},'stop'))+'\n\n')
    } else {
      const args=selected==='read'?{file_path:'relay-absent-fixture.txt'}:{code:'inspect(await tools.read({file_path:"relay-absent-fixture.txt"}))',description:'Inspect missing local fixture'}
      res.write('data: '+JSON.stringify(chunk({role:'assistant',tool_calls:[{index:0,id:'call_fixture_missing',type:'function',
        function:{name:selected,arguments:JSON.stringify(args)}}]}))+'\n\n')
      res.write('data: '+JSON.stringify(chunk({},'tool_calls'))+'\n\n')
    }
    return res.end('data: [DONE]\n\n')
  }
  if(side==='new'&&mode==='tool'&&n===1){
    const names=(body.tools??[]).map(x=>x.function?.name)
    const choice=names.includes('subusage_quota')?'subusage_quota':names.includes('run_code')?'run_code':null
    if(choice){
      const args=choice==='subusage_quota'?{}:{code:'inspect(await tools.subusage_quota({}))',description:'Test the first-turn guard'}
      res.write('data: '+JSON.stringify(chunk({role:'assistant',tool_calls:[{index:0,id:'call_quota_fixture',type:'function',function:{name:choice,arguments:JSON.stringify(args)}}]}))+'\n\n')
      res.write('data: '+JSON.stringify(chunk({},'tool_calls'))+'\n\n')
      return res.end('data: [DONE]\n\n')
    }
  }
  if(side==='new'&&mode==='tool'&&n===2)stats.at(-1).blocked=msgs.includes('for read-only verification')
  if(side==='new'&&mode==='restart'&&n===1){
    res.flushHeaders()
    return
  }
  if(side==='new'&&((mode==='verify'||mode==='edited')&&n===1||mode==='restart'&&n===2)){
    stats.at(-1).verifiedEvidence=msgs.includes('failed; effects unverified:')
    const names=(body.tools??[]).map(x=>x.function?.name)
    const selected=names.includes('write')?'write':names.includes('run_code')?'run_code':null
    if(selected){
      const args=selected==='write'?{file_path:'relay-must-not-exist.txt',content:'not sent'}:
        {code:'inspect(await tools.write({file_path:"relay-must-not-exist.txt",content:"not sent"}))',description:'Fixture write the relay must block'}
      res.write('data: '+JSON.stringify(chunk({role:'assistant',tool_calls:[{index:0,id:'call_fixture_duplicate',type:'function',
        function:{name:selected,arguments:JSON.stringify(args)}}]}))+'\n\n')
      res.write('data: '+JSON.stringify(chunk({},'tool_calls'))+'\n\n')
      return res.end('data: [DONE]\n\n')
    }
  }
  if(side==='new'&&((mode==='verify'||mode==='edited')&&n===2||mode==='restart'&&n===3))stats.at(-1).blocked=msgs.includes('for read-only verification')
  const answer=side==='new'?'NEW ROUTE RESUMED':'OLD ROUTE RECOVERED'
  res.write('data: '+JSON.stringify(chunk({role:'assistant',content:answer}))+'\n\n')
  res.write('data: '+JSON.stringify(chunk({},'stop'))+'\n\n')
  res.end('data: [DONE]\n\n')
}).listen(Number(process.env.RELAY_API_PORT||37921),'127.0.0.1')
