// Only advances the plugin's own read-only gate. Never runs another tool or
// writes a message. All grants are intentionally volatile across plugin reload.
export const checkpointName='relay_verify_continue'
const readers=new Set(['read','glob','grep','skill'])
const ordinary=m=>!m?.source || ['user','human','composer'].includes(m.source.kind)
const appended=e=>e.surfaceOp===undefined || e.surfaceOp==='append'
const idOK=x=>typeof x==='string' && /^[\w.:-]{1,100}$/.test(x)
const error='Relay verification is not complete. Do not repeat an uncertain action. Explain what is missing and wait for the user.'
const safeEvidence=e=>{
  if(!e || !Array.isArray(e.entries) || !Number.isSafeInteger(e.needsReview))return false
  const unresolved=e.entries.filter(x=>x.outcome==='unknown'||x.outcome==='failed-unverified')
  return e.needsReview===unresolved.length && unresolved.every(x=>readers.has(x.name))
}
export function createVerification(){
  const gates=new Map()
  function arm(agent,message,b){
    gates.delete(agent.session.id)
    if(b?.waitForInstruction!==false || !idOK(b.noticeId) || !idOK(b.actionId) ||
      !idOK(message?.id) || !safeEvidence(b.evidence))return
    gates.set(agent.session.id,{agent,message:message.id,id:b.noticeId,action:b.actionId,
      route:agent.model.current(),stage:'armed',reads:new Map()})
  }
  function expire(s){gates.delete(s.id)}
  function event(s,e){
    const g=gates.get(s.id)
    if(!g||g.agent.session!==s)return
    const d=e.data
    if(e.type==='turn/end'||e.type==='model/selection'){expire(s);return}
    if(e.type==='turn/start'){
      if(g.stage!=='armed'||!Number.isSafeInteger(d.turn))return expire(s)
      g.stage='awaiting-notice';g.turn=d.turn;return
    }
    if(e.type==='user/message' && appended(e)){
      if(d.id===g.message && d.source?.kind==='dsh-disconnect-relay' &&
          d.source.form==='notice' && g.stage==='awaiting-notice'){g.stage='checking';return}
      if(ordinary(d)||d.source?.kind==='dsh-disconnect-relay')expire(s)
      return
    }
    if(e.type==='step/start' && d.turn===g.turn){
      if(!Number.isSafeInteger(d.step) || (g.step!==undefined && d.step<=g.step))return expire(s)
      if(g.effects?.size)return expire(s)
      g.effects=new Set();g.step=d.step;g.sole=undefined;g.now=undefined;return
    }
    if(d.turn!==g.turn || d.step!==g.step || !appended(e))return
    if(e.type==='assistant/message'){
      const calls=d.message?.content?.filter(x=>x?.type==='tool-call')??[]
      g.sole=calls.length===1?calls[0]:undefined
    }else if(e.type==='tool/call'){
      g.now={name:d.name,callId:d.callId}
      if(g.stage==='verified' && !readers.has(d.name))g.effects.add(d.callId)
      if(d.name==='read' && idOK(d.callId)){
        if(g.reads.size>=128 || g.reads.has(d.callId))return expire(s)
        g.reads.set(d.callId,{step:g.step,seq:e.seq,success:false})
      }
    }else if(e.type==='tool/result'){
      const key=d.message?.toolCallId,r=g.reads.get(key)
      if(g.effects?.delete(key) && (d.message.isError!==false || d.error))return expire(s)
      const matchedSeq=x=>!e.sourceEventSeqs || (e.sourceEventSeqs.length===1 && e.sourceEventSeqs[0]===x)
      if(r && r.step===g.step){
        if(r.seen)return expire(s)
        r.seen=true;r.success=d.message.isError===false && !d.error && matchedSeq(r.seq)
      }
      if(g.pending?.callId===key && g.pending.step===g.step){
        if(d.message.isError===false && !d.error && g.stage==='checking'){
          g.stage='verified';g.grantedStep=g.step
        }
        g.pending=undefined
      }
    }
  }
  function live(exec){
    const a=exec?.agent,s=a?.session,g=gates.get(s?.id)
    if(!g||g.agent!==a||g.agent.session!==s||exec.signal?.aborted!==false||
      a.inbox?.nextTurn?.length||a.inbox?.nextStep?.length)return
    const r=a.model.current()
    if(!r || r.provider!==g.route?.provider || r.model!==g.route?.model || r.reasoningEffort!==g.route?.reasoningEffort)return
    return g
  }
  function complete(args,exec){
    const g=live(exec),r=g?.reads.get(args?.readCallId)
    if(!g || g.stage!=='checking' || exec.parent || (exec.rootCallId && exec.rootCallId!==exec.callId) ||
      g.now?.name!==checkpointName || g.now.callId!==exec.callId ||
      g.sole?.name!==checkpointName || g.sole?.id!==exec.callId ||
      !args || args.noticeId!==g.id || !r?.success || !(r.step<g.step) || g.pending)throw new Error(error)
    g.pending={callId:exec.callId,step:g.step}
    return 'Verification receipt recorded. Continue the original task in the next model step. Normal host permissions still apply.'
  }
  function permits(exec){const g=live(exec);return !!g && g.stage==='verified' && g.step>g.grantedStep}
  function visible(a){const g=gates.get(a?.session?.id);return !!g && g.agent===a && g.stage==='checking'}
  return {arm,event,expire,complete,permits,visible,clear:()=>gates.clear()}
}
export function registerCheckpoint(ctx,gate){
  const tool={name:checkpointName,description:'After inspecting the interrupted task with read, acknowledge that successful read. Call alone, only for the current confirmed auto-continue relay, when it is safe to continue the original task. If evidence is unclear, stop and ask the user instead.',
    parameters:{type:'object',properties:{noticeId:{type:'string'},readCallId:{type:'string'}},required:['noticeId','readCallId'],additionalProperties:false},
    output:{schema:{type:'string'},render:(_,value)=>[{type:'text',text:value}]},
    async execute(args,exec){return gate.complete(args,exec)}}
  // Modern DSH: scoped registry. Older hosts expose a per-step activation
  // predicate instead. Neither path trusts a model's tool name as identity.
  const modern=typeof ctx.tools.include==='function'
  const legacy=!modern && typeof ctx.tools.register==='function' &&
    typeof ctx.tools.resolve==='function' && typeof ctx.tools.executable==='function'
  if(!modern&&!legacy)return ()=>false
  let active=true
  const all=a=>active && (a===undefined||gate.visible(a))?[tool]:[]
  ctx.effect(()=>{
    try{
      if(modern)return ctx.tools.include({get:(n,a)=>n===tool.name?all(a)[0]:undefined,getAll:all})
      return ctx.tools.register(tool,{when:({agent,signal})=>active && signal?.aborted===false && gate.visible(agent)})
    }catch{active=false;return ()=>{}} // Registry conflict stays fail-closed.
  },'disconnect-relay: scoped verification receipt')
  ctx.effect(()=>()=>{active=false},'disconnect-relay: withdraw receipt')
  return exec=>{
    if(!active || exec.parent)return false
    if(modern)return exec.definition===tool
    // Legacy execution lacks definition. Use its actual admitted step set
    // and the host's executable resolver, never the registered name alone.
    if(!exec.agent || !gate.visible(exec.agent) || !exec.toolSet)return false
    try{
      return exec.toolSet.view(exec.agent).get(tool.name)===tool &&
        ctx.tools.executable(tool.name,exec.agent,exec.toolSet)===tool
    }catch{return false}
  }
}
