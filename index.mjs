import z from '@deepseek-ai/schemastery'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { isAbsolute } from 'node:path'
import pkg from './package.json' with {type:'json'}
import { createVerification,registerCheckpoint,checkpointName } from './verification.mjs'
import { createDiagnostics } from './diagnostics.mjs'
import { isTemplate, templateConfigKeys, cleanTemplate, presetDrafts, templateText, configuredTemplate, maxTemplateLength } from './templates.mjs'
import { readFile } from 'node:fs/promises'
import { templatePreview, hasQuotaTool, makeRelay, retryOverride, allowRetryOverride, hasOpenRelayNotice, isRelayNotice, quota, transient } from './relay-core.mjs'

export const name='dsh-disconnect-relay'
export const inject=['agents','tools','llm','connection']
export const defaults=Object.freeze({waitForInstruction:true,enabled:true,showComposerButton:true,favoriteProviders:[],promptSeconds:30,customTransient:false,transientRetries:5,transientSeconds:5,quotaRetries:0,quotaSeconds:300,retryProviders:'',...Object.fromEntries(Object.values(templateConfigKeys).map(key=>[key,'']))})
export const Config=z.object({
  ...Object.fromEntries(Object.values(templateConfigKeys).map(key=>[key,z.string().default('').volatile()])),
  waitForInstruction:z.boolean().default(true).description('核对后等待指令 / Wait after verification').volatile(),
  enabled:z.boolean().default(true).description('启用断线接力 / Enable disconnect relay').volatile(),
  showComposerButton:z.boolean().default(true).description('输入框工具栏常驻按钮 / Always show composer entry').volatile(),
  favoriteProviders:z.array(z.string()).default([]).description('常用来源 / Favorite providers').volatile(),
  promptSeconds:z.natural().min(1).max(600).default(30).description('卡片展开秒数；超时只收起，不切模型 / Prompt seconds (never auto-switch)').volatile(),
  customTransient:z.boolean().default(false).description('自定义断线与临时错误重试 / Override transient retries').volatile(),
  transientRetries:z.natural().max(20).default(5).description('临时错误最多重试几次 / Transient retries').volatile(),
  transientSeconds:z.natural().min(1).max(3600).default(5).description('临时错误重试间隔（秒）/ Transient interval (seconds)').volatile(),
  quotaRetries:z.natural().max(20).default(0).description('额度错误额外重试次数，0 不追加 / Extra quota retries (0 = inherit)').volatile(),
  retryProviders:z.string().default('').description('允许接力自定义重试的 API 服务商 ID（逗号分隔） / API provider IDs for custom retry').volatile(),
  quotaSeconds:z.natural().min(5).max(86400).default(300).description('额度重试间隔（秒）/ Quota interval (seconds)').volatile(),
})

export function readConfig(c={}) {
  const out={...defaults}
  for(const key of Object.keys(out)){
    const v=c[key]
    const x=v && typeof v.get==='function' ? v.get():v
    if(x!==undefined) out[key]=x
  }
  return out
}

const READ_ONLY=new Set(['read','glob','grep','skill'])
const path='/api/dsh-disconnect-relay'
const reply=(data, status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}})
const bad=(reason,status=409)=>reply({ok:false,reason},status)
const textId=x=>typeof x==='string' && x.length>0 && x.length<=512 && !/[\r\n\0]/.test(x)
const hasImage=agent=>agent.session.deriveMessages().some(m=>m.content?.some?.(x=>x.type==='image'))
const CATALOG_READ_TIMEOUT_MS=10000
const CATALOG_CONFIRM_TIMEOUT_MS=10000

// The adapter may not support cancellation. Bound the caller's wait, never
// authorize a handoff from an adapter result that arrives after the deadline.
function boundedModelCatalog(load,signal,timeoutMs) {
  if(signal.aborted)return Promise.reject(signal.reason)
  let stop
  const deadline=new Promise((_,reject)=>{
    const abort=()=>reject(signal.reason)
    const timer=setTimeout(()=>reject(new Error('Model catalogue deadline exceeded')),timeoutMs)
    signal.addEventListener('abort',abort,{once:true})
    stop=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort)}
  })
  return Promise.race([Promise.resolve().then(load),deadline]).finally(stop)
}


function resolveDshVersion() {
  // Prefer the host entry's resolution, never copy its path into reports.
  const candidates=[...(isAbsolute(process.argv[1]||'')?[process.argv[1]]:[]),import.meta.url]
  for(const entry of candidates)try{
    const manifest=createRequire(entry)('@deepseek-ai/dsh/package.json')
    if(manifest?.name==='@deepseek-ai/dsh')return manifest.version
  }catch{}
  return null
}

export function apply(ctx, config={}) {
  const diagnostic=createDiagnostics()
  const verification=createVerification()
  const isCheckpoint=registerCheckpoint(ctx,verification)
  const controllers=new Map()
  const retryCounts=new Map()
  const relayTurn=new Map()
  const read=()=>readConfig(config)
  function detach(agent) { verification.expire(agent.session); controllers.delete(agent.session.id); retryCounts.delete(agent.session.id); relayTurn.delete(agent.session.id) }
  function get(agent) {
    if(!agent || agent.session.header.parentSession!==undefined) return undefined
    const key=agent.session.id
    if(controllers.has(key)) return controllers.get(key)
    const confirmed=new WeakMap()
    const controller=makeRelay({
      route:()=>agent.model.current(),
      events:()=>agent.session.snapshotEvents(),
      pending:()=>[...agent.inbox.nextTurn,...agent.inbox.nextStep],
      idle:()=>agent.whenIdle(),
      isIdle:()=>agent.status==='idle',
      cancel:()=>agent.cancel({kind:'hook',reason:'User confirmed switching relay model'},{keepInbox:true}),
      select:r=>agent.model.select(r),
      message:(text,binding)=>{const message=Object.freeze({id:randomUUID(),role:'user',content:Object.freeze([{type:'text',text}]),source:Object.freeze({kind:name,form:'notice',summary:'断线接力 / Disconnect relay'})});confirmed.set(message,binding);return message},
      start:m=>{verification.arm(agent,m,confirmed.get(m));confirmed.delete(m);try{return agent.followup(m)}catch(err){verification.expire(agent.session);throw err}},
      take:id=>agent.inbox.remove(id),
      park:m=>agent.inbox.prepend('next-turn',m),
    },read)
    controllers.set(key, controller)
    return controller
  }
  ctx.inject(['settings'],scope=>{
    scope.effect(()=>scope.settings.configure({auto:false},ctx.fiber), 'disconnect-relay: owns settings card')
  })
  ctx.on('agent/disposed',({agent})=>detach(agent))
  ctx.on('session/event',(session,event)=>{
    verification.event(session,event)
    if(event.type==='turn/start' || event.type==='turn/end') {
      retryCounts.delete(session.id)
      relayTurn.delete(session.id)
    }
    if(event.type==='user/message' && (event.surfaceOp===undefined || event.surfaceOp==='append') &&
       isRelayNotice(event.data))relayTurn.set(session.id,true)
    if(event.type==='llm/retry'){
      const code=event.data.failure?.code
      if(session.header?.parentSession===undefined)diagnostic.record('host-retry',code)
      const group=quota.has(code)?'quota':transient.has(code)?'transient':null
      if(group){
        const old=retryCounts.get(session.id)??{quota:0,transient:0}
        old[group]+=1
        retryCounts.set(session.id,old)
      }
    }
    let c=controllers.get(session.id)
    // Another request-error hook can own the wait and never call next().
    // The durable event is the common observation point across load orders.
    if(!c && read().enabled && (event.type==='llm/retry' ||
      (event.type==='turn/end' && event.data.reason?.kind==='error'))){
      const agent=ctx.agents.get(session.id)
      if(agent?.session===session) c=get(agent)
    }
    if(c) c.observe(event)
  })
  function onRequestFailure(p,next,failure,provider){
    if(read().enabled && !p.signal.aborted){
      const c=get(p.agent)
      if(c){
        diagnostic.record('request-failed',failure?.code)
        c.failure(p.turn,failure)
        const settings=read()
        const override=allowRetryOverride(provider,settings) ? retryOverride(failure,settings) : undefined
        if(override) {
          const group=quota.has(failure.code)?'quota':'transient'
          diagnostic.record('retry-policy',group)
          const count=retryCounts.get(p.agent.session.id)?.[group]??0
          // Also bound retries across changes to the native policy key, e.g. a new Retry-After.
          p.retryPolicy=count>=override.maxRetries?{...override,maxRetries:0}:override
        }
      }
    }
    return next()
  }
  // Host 0.4 dispatches request-finish for every result (including successes).
  // Keep the native retry executor as the sole owner of wait/cancellation.
  ctx.on('agent/request-error',(p,next)=>onRequestFailure(p,next,p.failure,p.provider),{prepend:true})
  ctx.on('agent/request-finish',(p,next)=>{
    if(p.reason.kind!=='error' && p.reason.kind!=='aborted')return next()
    return onRequestFailure(p,next,p.reason.failure,p.config.provider)
  },{prepend:true})

  ctx.effect(()=>ctx.tools.guard(exec=>{
    if(!exec.agent)return
    if(READ_ONLY.has(exec.name)){
      if(exec.name==='read' && read().enabled)verification.noteRead(exec)
      return
    }
    const session=exec.agent.session
    if(controllers.get(session.id)?.snapshot().phase!=='resuming') {
      if(!relayTurn.has(session.id))relayTurn.set(session.id,hasOpenRelayNotice(session.snapshotEvents()))
      if(!relayTurn.get(session.id))return
    }
    if(read().enabled && ((exec.name===checkpointName && isCheckpoint(exec) && verification.visible(exec.agent)) || verification.permits(exec)))return
    diagnostic.record('read-only-block','blocked')
    if(read().enabled && verification.visible(exec.agent))return 'This relay is still in read-only verification. Inspect the relevant file with read. In the next model step call relay_verify_continue alone with {}, then continue the original task after success. If the tool or evidence is unavailable, stop and ask the user.'
    return 'The first relay turn is for read-only verification. Do not replay side effects; use a later user turn after checking what happened.'
  }), 'disconnect-relay: read-only first turn')

  ctx.inject(['skills'],scope=>{
    const desc='Verify saved work before continuing a DSH session after an interruption.'
    const candidate={name:'dsh-relay-recovery',description:desc, invocation:{modelInvocable:true,userInvocable:true},provider:name,source:'bundled',rank:30,
      resourceBase:{kind:'opaque',description:'Bundled relay skill'},locator:'dsh-relay-recovery'}
    scope.effect(()=>scope.skills.registerProvider(()=>({
      name,
      async list(){return {candidates:[candidate],complete:true}},
      async get(c){
        if(c.name!==candidate.name)return undefined
        const content=(await readFile(new URL('./skills/dsh-relay-recovery/SKILL.md',import.meta.url),'utf8')).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/,'')
        return {kind:'loaded',name:candidate.name,description:desc,content,invocation:candidate.invocation,provider:name,source:'bundled',resourceBase:{kind:'opaque',description:'Bundled relay skill'}}
      },
    })), 'disconnect-relay: recovery skill')
  })

  ctx.effect(()=>ctx.connection.fetch.register({
    path, methods:['GET','POST'],requestBody:'buffered',
    async fetch(req){
      const url=new URL(req.url)
      const id=url.searchParams.get('session')
      const action=url.searchParams.get('action')
      const prefs=()=>{const {enabled,showComposerButton,promptSeconds,waitForInstruction}=read();return {enabled,showComposerButton,promptSeconds,waitForInstruction:waitForInstruction!==false}}
      if(req.method==='GET' && action==='support-diagnostics'){
        const settings=read()
        return reply({ok:true,report:diagnostic.report({
          relay:pkg.version,dsh:resolveDshVersion(),node:process.version,
          platform:process.platform,cpu:process.arch,settings,
          hasCustomTemplate:!!configuredTemplate('custom',settings),
        })})
      }
      if(req.method==='GET' && action==='prefs')return reply({ok:true,...prefs()})
      // The local registry contains both API routes and plugin-provided sources.
      // Never enumerate models, probe credentials or request balances in Settings.
      const sources=()=>{
        try{
          const providers=ctx.llm.listProviders().filter(x=>textId(x?.id))
            .map(x=>({id:x.id,name:typeof x.name==='string'?x.name:x.id}))
          return reply({ok:true,providers})
        }catch{diagnostic.record('catalog-failed',action);return bad('catalog-unavailable',502)}
      }
      if(req.method==='GET' && action==='settings-sources')return sources()
      if(req.method==='GET' && action==='settings-templates'){
        const editable=presetDrafts()
        const presets=Object.fromEntries(Object.keys(editable).map(id=>[id,templateText(id)]))
        return reply({ok:true,editable,presets,maxLength:maxTemplateLength})
      }
      if(req.method==='POST' && action==='settings-template-preview'){
        if(req.headers.get('x-dsh-relay')!=='action' || !req.headers.get('content-type')?.startsWith('application/json'))return bad('invalid-action',400)
        try{
          const raw=await req.text()
          if(raw.length>14000)return bad('too-large',413)
          const {profile,override,waitForInstruction}=JSON.parse(raw)
          if(!isTemplate(profile)||profile==='auto'||typeof override!=='string'||
            (override!==''&&!cleanTemplate(override))||(profile==='custom'&&!cleanTemplate(override)))
            return bad('invalid-template',400)
          return reply({ok:true,text:templatePreview(profile,override,waitForInstruction!==false)})
        }catch{return bad('invalid-action',400)}
      }
      if(!textId(id))return bad('invalid-session',400)
      const agent=ctx.agents.get(id)
      if((!agent || agent.session.header.parentSession!==undefined) && req.method==='GET' && !action)
        return reply({ok:true,...prefs(),...(agent?{showComposerButton:false}:{}),now:Date.now(),state:{phase:'idle'},current:null})
      if(!agent || agent.session.header.parentSession!==undefined)return bad('session-not-live',404)
      const c=controllers.get(id)
      if(req.method==='GET'){
        if(action==='providers')return sources()
        if(action==='models'){
          const provider=url.searchParams.get('provider')
          if(!textId(provider))return bad('invalid-route',400)
          try {
            if(!ctx.llm.listProviders().some(p=>p.id===provider))return bad('invalid-route',400)
            const models=await boundedModelCatalog(()=>ctx.llm.listModels(provider),req.signal,CATALOG_READ_TIMEOUT_MS)
            return reply({ok:true,hasQuotaTool:hasQuotaTool(ctx.tools,agent),models:models.slice(0,500).map(m=>({id:m.id,name:m.name}))})
          } catch{diagnostic.record('catalog-failed','models');return bad('catalog-unavailable',502)}
        }
        const state=c?.snapshot()??{phase:'idle'}
        return reply({ok:true,...prefs(),now:Date.now(),state,current:agent.model.current()??null,
          ...(state.offer||state.packet?{favoriteProviders:read().favoriteProviders,customTemplateAvailable:!!configuredTemplate('custom',read())}:{})})
      }
      // Owner-only connection route + explicit browser action, never a model tool.
      if(req.headers.get('x-dsh-relay')!=='action' || !req.headers.get('content-type')?.startsWith('application/json'))return bad('invalid-action',400)
      if(!read().enabled || !c)return bad('inactive')
      let body
      try{
        const raw=await req.text()
        if(raw.length>4000)return bad('too-large',413)
        body=JSON.parse(raw)
      }catch{return bad('invalid-action',400)}
      if(!body || typeof body!=='object' || !textId(body.id))return bad('invalid-action',400)
      if(body.action==='dismiss')return reply({ok:c.dismiss(body.id)})
      if(body.action==='retry'){
        const target=agent.model.current()
        const done=await c.confirm(body.id,target,{retrySame:true,template:'generic'})
        diagnostic.record('handoff',done.reason)
        return reply(done,done.ok?200:409)
      }
      if(!['switch','resume-retained'].includes(body.action) || !textId(body.provider) || !textId(body.model))return bad('invalid-action',400)
      if(body.waitForInstruction!==undefined && typeof body.waitForInstruction!=='boolean')return bad('invalid-action',400)
      const template=body.template??'generic'
      if(!isTemplate(template))return bad('invalid-template',400)
      // Validate the exact advertised route, but never ping a model or predict quota.
      const target={provider:body.provider,model:body.model}
      try {
        const hit=(await boundedModelCatalog(()=>ctx.llm.listModels(target.provider),req.signal,CATALOG_CONFIRM_TIMEOUT_MS)).find(x=>x.id===target.model)
        if(!hit || (hit.inputModalities && !hit.inputModalities.includes('text')) ||
          (hasImage(agent) && !hit.inputModalities?.includes('image')))return bad('invalid-route',400)
      } catch {
        if(req.signal.aborted)return bad('stale')
        diagnostic.record('catalog-failed','switch-validation');return bad('catalog-unavailable',502)
      }
      // The asynchronous catalog check can outlive a successful old retry.
      if(req.signal.aborted || ctx.agents.get(id)!==agent || controllers.get(id)!==c){diagnostic.record('handoff','stale');return bad('stale')}
      const done=body.action==='switch' ? await c.confirm(body.id,target,{template,waitForInstruction:body.waitForInstruction}): await c.resumeRetained(body.id,target,{template,waitForInstruction:body.waitForInstruction})
      diagnostic.record('handoff',done.reason)
      return reply(done,done.ok?200:409)
    },
  }), 'disconnect-relay: authenticated browser controls')
  ctx.effect(()=>()=>{verification.clear();controllers.clear();retryCounts.clear();relayTurn.clear();diagnostic.clear()}, 'disconnect-relay: session state')
}
