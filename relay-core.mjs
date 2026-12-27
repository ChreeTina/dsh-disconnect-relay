import { randomUUID } from 'node:crypto'
import { selectTemplate, templateText, configuredTemplate, templateStop, autoTemplateStop } from './templates.mjs'

// Inspect the current scope only. Never activate a conditional tool or call it.
export function hasQuotaTool(tools,agent) {
  if(!agent)return false
  try{return !!tools.get('subusage_quota',agent)}
  catch{return false} // A compatibility hint must never prevent model selection.
}

export const transient = new Set(['RATE_LIMIT','TIMEOUT','TRANSPORT','SERVER','EMPTY_RESPONSE','STREAM_CLOSED'])
export const quota = new Set(['QUOTA','ACCOUNT_QUOTA'])
const terminal = new Set(['AUTH','MISSING_CREDENTIAL','INVALID_CREDENTIAL','PI_AI_ERROR','UNKNOWN'])
export function canOffer(code) { return transient.has(code) || quota.has(code) || terminal.has(code) }

export function isRelayNotice(message) {
  return message?.source?.kind==='dsh-disconnect-relay' && message.source.form==='notice' &&
    Array.isArray(message.content) && message.content.some(part=>part?.type==='text' &&
      typeof part.text==='string' && /^\[DSH Relay [0-9a-f-]{36}\] /i.test(part.text))
}

// Preserve the restriction through host hot reload and official startup
// recovery, but never carry it over to a subsequent ordinary user turn.
export function hasOpenRelayNotice(events) {
  let relay=false, official=false, ordinary=false, waitingForPrior=false
  for(let i=events.length-1;i>=0;i--){
    const event=events[i]
    if(event.type==='turn/end'){
      const reason=event.data?.reason
      if(!waitingForPrior || (reason?.kind!=='interrupted' &&
        !(reason?.kind==='aborted' && reason.reason?.kind==='disposed')))return false
      waitingForPrior=false
      continue
    }
    if(event.type==='turn/start'){
      if(waitingForPrior)return false
      if(relay)return true
      if(!official||ordinary)return false
      waitingForPrior=true
      relay=false;official=false;ordinary=false
      continue
    }
    if(event.type==='user/message' && (event.surfaceOp===undefined || event.surfaceOp==='append')){
      if(isRelayNotice(event.data))relay=true
      else if(event.data?.source?.kind==='session-auto-resume')official=true
      else ordinary=true
    }
  }
  return false
}

const safeName = s => typeof s === 'string' && /^[\w.:-]{1,100}$/.test(s)
export const skillText = 'Continue the unfinished user task in this existing session. First verify the last known output and any uncertain side effects. Do not replay completed tool actions. A tool error or missing result is not proof that no write occurred. Use read-only inspection for this first turn. Report what is verified and what remains uncertain, then wait for the user before making changes.'

// Classify durable events only. A recorded error can follow a committed write.
const noDispatch = new Set(['TOOL_NOT_STARTED','TOOL_ABORTED_BEFORE_DISPATCH','ABORTED_BEFORE_DISPATCH'])
const indeterminate = new Set(['TOOL_OUTCOME_UNKNOWN','TOOL_ABORTED','ABORTED'])
const uncertain = new Set(['unknown','failed-unverified'])
const outcomes = {
  completed:'completed',
  'not-dispatched':'not dispatched',
  'failed-unverified':'failed; effects unverified',
  unknown:'unknown; verify first',
}
// Opaque host IDs are correlation data, not presentation strings. In
// particular pi-ai OpenAI Responses uses call_id|item_id. Keep the exact ID
// in the private map; never normalize/truncate it or copy opaque text into
// the relay notice. Malformed/unbounded IDs are unmatchable, not absent.
export const validToolCallId=id=>typeof id==='string' && id.length>=1 &&
  id.length<=1024 && !/[\s\x00-\x1f\x7f-\x9f]/.test(id)
const callKey = (d,id) => JSON.stringify([d.turn,d.step,id])
const scoped=d=>Number.isSafeInteger(d.turn)&&Number.isSafeInteger(d.step)
const displayId=(id,n)=>safeName(id)&&!/^sk-/i.test(id)?id:'opaque-call-'+n
function collectTools(events, turn) {
  const calls = new Map(), unmatched=[]
  let ordinal=0
  const cleanName=n=>safeName(n)?n:'tool'
  const make=(id,name,started=false)=>({id:displayId(id,++ordinal),name:cleanName(name),started})
  const unknown=(id,name)=>unmatched.push({...make(id,name),unmatchable:true,ambiguous:true})
  const ambiguous=(entry,name)=>{
    entry.ambiguous=true;entry.unmatchable=true
    if(name&&entry.name!==cleanName(name))entry.name='tool'
  }
  for (const e of events) {
    const d=e.data
    if(!d || !['assistant/message','tool/call','tool/result'].includes(e.type))continue
    if(turn!==undefined && Number.isSafeInteger(d.turn) && d.turn!==turn)continue
    // A surface rewrite changes the displayed payload, not the execution.
    if(e.surfaceOp!==undefined && e.surfaceOp!=='append')continue
    if (e.type==='assistant/message') {
      for (const block of d.message?.content ?? []) {
        if(block.type!=='tool-call')continue
        if(!scoped(d)||!validToolCallId(block.id)){unknown(block.id,block.name);continue}
        const key=callKey(d,block.id),entry=calls.get(key)
        if(entry)ambiguous(entry,block.name)
        else calls.set(key,make(block.id,block.name))
      }
    }
    if (e.type==='tool/call') {
      if(!scoped(d)||!validToolCallId(d.callId)){unknown(d.callId,d.name);continue}
      const key=callKey(d,d.callId),entry=calls.get(key)
      if(entry?.started){ambiguous(entry,d.name);continue}
      if(entry){
        if(entry.name!==cleanName(d.name))ambiguous(entry,d.name)
        entry.started=true;entry.callSeq=e.seq
      }else calls.set(key,{...make(d.callId,d.name,true),callSeq:e.seq})
    }
    if (e.type==='tool/result') {
      const id=d.message?.toolCallId
      if(!scoped(d)||!validToolCallId(id)){unknown(id,'tool');continue}
      const key=callKey(d,id),entry=calls.get(key)
      if(!entry){unknown(id,'tool');continue}
      if(entry.outcome){ambiguous(entry);continue}
      if((d.message?.source && (d.message.source.kind!=='tool'||d.message.source.callId!==id)) ||
          (e.sourceEventSeqs!==undefined && (!Array.isArray(e.sourceEventSeqs) ||
            e.sourceEventSeqs.length!==1 || !Number.isSafeInteger(entry.callSeq) || e.sourceEventSeqs[0]!==entry.callSeq))){
        ambiguous(entry);continue
      }
      const code=d.error?.code
      entry.outcome=noDispatch.has(code)?'not-dispatched':
        indeterminate.has(code)?'unknown':
        d.message?.isError===true?'failed-unverified':
        entry.started&&d.message?.isError===false?'completed':'unknown'
    }
  }
  return [...calls.values(),...unmatched].reverse().map(x=>({id:x.id,name:x.name,
    outcome:x.ambiguous||!x.outcome?'unknown':x.outcome,...x.unmatchable?{unmatchable:true}:{}}))
}

export function toolEvidence(events, turn) {
  const all=collectTools(events,turn)
  const needsReview=all.filter(x=>uncertain.has(x.outcome))
  const known=all.filter(x=>!uncertain.has(x.outcome))
  return {needsReview:needsReview.length,unknown:needsReview.filter(x=>x.outcome==='unknown').length,
    failedUnverified:needsReview.filter(x=>x.outcome==='failed-unverified').length,
    notDispatched:known.filter(x=>x.outcome==='not-dispatched').length,
    completed:known.filter(x=>x.outcome==='completed').length,total:all.length,
    entries:[...needsReview,...known].slice(0,30)}
}

export function describeTools(events, turn) {
  return toolEvidence(events,turn).entries.map(({id,name,outcome})=>({id,name,status:outcomes[outcome]}))
}

export function handoffText(id, events, turn, profile='generic', override='', waitForInstruction=true) {
  return handoffFromEvidence(id,toolEvidence(events,turn),profile,override,waitForInstruction)
}

function handoffFromEvidence(id,evidence,profile,override,waitForInstruction=true) {
  return [
    '[DSH Relay ' + id + '] The user confirmed resuming this interrupted task on the selected route.',
    templateText(profile,override,false,waitForInstruction),
    'Tool evidence from the interrupted turn: '+evidence.needsReview+' need verification, '+
      evidence.completed+' recorded successful, '+evidence.notDispatched+' not dispatched.',
    ...evidence.entries.map(x => '- ' + outcomes[x.outcome] + ': ' + x.name + ' (' + x.id + ')'),
    ...(evidence.total>evidence.entries.length?['Showing '+evidence.entries.length+' of '+evidence.total+' actions. The omitted actions are not clearance to replay.']:[]),
    waitForInstruction?templateStop:autoTemplateStop,
  ].join('\n')
}

// Preview uses the production renderer with invented records and no live session.
export function templatePreview(profile,override,waitForInstruction=true) {
  return handoffFromEvidence('preview', {
    needsReview:1,completed:1,notDispatched:1,total:3,
    entries:[
      {id:'example-read',name:'read',outcome:'completed'},
      {id:'example-test',name:'exec',outcome:'unknown'},
      {id:'example-write',name:'write',outcome:'not-dispatched'},
    ],
  },profile,override,waitForInstruction)
}

export function allowRetryOverride(provider, settings) {
  return typeof provider==='string' && typeof settings.retryProviders==='string' &&
    settings.retryProviders.split(/[,，\n]/).some(x=>x.trim()!=='' && x.trim()===provider)
}

export function retryOverride(failure, settings) {
  const isQuota = quota.has(failure.code)
  if (!isQuota && !transient.has(failure.code)) return undefined
  if (!isQuota && !settings.customTransient) return undefined
  if (isQuota && !settings.quotaRetries) return undefined
  const count = isQuota ? settings.quotaRetries : settings.transientRetries
  const interval = (isQuota ? settings.quotaSeconds : settings.transientSeconds) * 1000
  const hint = Number(failure.providerRetryAfterMs)
  if (Number.isFinite(hint) && hint > 86_400_000) return undefined
  // The native retry owner honors Retry-After when within maxDelayMs. Its own
  // retry counter remains the only timer and maxRetries stays bounded.
  return { mode: 'normal', maxRetries: count, retryableCodes: [failure.code], initialDelayMs: interval,
    maxDelayMs: Math.max(interval, Number.isFinite(hint) ? hint : 0), jitterRatio: 0 }
}

const same = (a,b) => a?.provider===b?.provider && a?.model===b?.model && a?.reasoningEffort===b?.reasoningEffort
const statusKind = reason => typeof reason === 'string' ? reason : reason?.kind
const errorCode = reason => reason?.error?.code ?? reason?.failure?.code
const result = (ok, reason) => ({ok,reason})

/** Per-session controller. Explicit trusted host actions are the only write paths. */
export function makeRelay(host, config, now=Date.now) {
  let phase='idle', offer, seen, latestTurn, lastEnd, takeoverTurn, packet, noteMessage
  let closeReason,packetOverride=''
  const retain = actionable => {
    phase='retained';offer=undefined
    if(packet)packet={...packet,actionId:actionable?randomUUID():null}
  }
  // Auto-mode tool effects may have been committed since the original handoff.
  // Never discard that evidence when a replacement route fails.
  function mergeEvidence(previous,current) {
    const entries=[...current.entries,...previous.entries]
    entries.sort((a,b)=>Number(uncertain.has(b.outcome))-Number(uncertain.has(a.outcome)))
    return {
      needsReview:previous.needsReview+current.needsReview,
      unknown:previous.unknown+current.unknown,
      failedUnverified:previous.failedUnverified+current.failedUnverified,
      notDispatched:previous.notDispatched+current.notDispatched,
      completed:previous.completed+current.completed,
      total:previous.total+current.total,
      entries:entries.slice(0,30),
    }
  }
  function publish(kind, turn, code, fields={}) {
    const old=offer?.turn===turn ? offer : null
    offer={id:randomUUID(),kind,turn,code,promptUntil:old?.promptUntil ?? now()+config().promptSeconds*1000,dismissed:old?.dismissed ?? false,evidence:toolEvidence(host.events(),turn),...fields}
    phase='offered'
  }
  function failure(turn,failure) {
    if (canOffer(failure?.code)) seen={turn,code:failure.code, retryAfterMs:failure.providerRetryAfterMs}
    else if (seen?.turn===turn) seen=undefined
  }
  function observe(e) {
    const d=e.data
    if (e.type==='turn/start') {
      latestTurn=d.turn
      seen=undefined
      if(phase==='queued') { phase='resuming'; return }
      if(phase!=='taking') { phase='idle'; offer=undefined; noteMessage=undefined }
      return
    }
    if (e.type==='llm/retry' && !['taking','queued','resuming'].includes(phase) && canOffer(d.failure?.code)) {
      latestTurn ??= d.turn
      failure(d.turn,d.failure)
      publish('waiting', d.turn, d.failure.code, {retry:d.retry, retryId:d.retryId, retryAt:now()+d.delayMs})
      return
    }
    if (e.type==='llm/retry-started' && phase==='offered' && offer?.turn===d.turn && offer.retryId===d.retryId && offer.retry===d.retry) {
      phase='attempt-running'
      return
    }
    if ((e.type==='tool/call'||e.type==='tool/result'||e.type==='assistant/message') &&
        phase==='offered' && offer?.turn===d.turn) {
      offer.evidence=toolEvidence(host.events(),d.turn)
    }
    if(e.type!=='turn/end') return
    lastEnd=d.turn
    if(phase==='taking' && d.turn===takeoverTurn) return
    if(phase==='queued' || phase==='resuming') {
      phase=statusKind(d.reason)==='completed' ? 'complete':'retained'
      closeReason=errorCode(d.reason)
      offer=undefined
      if(phase==='complete'){noteMessage=undefined;packet=undefined}
      else {
        if(packet?.waitForInstruction===false && phase==='retained'){
          const evidence=mergeEvidence(packet.evidence,toolEvidence(host.events(),d.turn))
          packet={...packet,evidence,text:handoffFromEvidence(packet.id,evidence,packet.profile,packetOverride,packet.waitForInstruction)}
        }
        retain(true)
      }
      return
    }
    const stopped=seen?.turn===d.turn ? seen : {code:errorCode(d.reason)}
    if(statusKind(d.reason)==='error' && canOffer(stopped?.code)) {
      latestTurn ??= d.turn
      publish('failed',d.turn,stopped.code,{
        retryAt: Number.isFinite(stopped.retryAfterMs) && stopped.retryAfterMs>0 ? now()+stopped.retryAfterMs : null,
      })
    } else { phase='idle';offer=undefined }
    seen=undefined
  }
  const snapshot=()=>({
    phase, closeReason,
    offer:offer ? {...offer, promptVisible:phase==='offered' && !offer.dismissed && now()<offer.promptUntil} : null,
    packet:phase==='retained' ? packet : undefined,
  })
  function dismiss(id) {
    if(offer?.id!==id || phase!=='offered') return false
    offer.dismissed=true;return true
  }
  async function confirm(id,target,{retrySame=false,template='auto',waitForInstruction:requestedWait}={}) {
    if(!config().enabled || phase!=='offered' || offer?.id!==id) return result(false,'stale')
    const current=host.route()
    if(!target || (!retrySame && same(current,target)) || (retrySame && !same(current,target))) return result(false,'invalid-route')
    if(retrySame && offer.kind!=='failed') return result(false,'already-retrying')
    if(retrySame && offer.retryAt && offer.retryAt>now()) return result(false,'retry-after')
    if(host.pending().length) return result(false,'queued-human')
    const profile=selectTemplate(target,template)
    const override=retrySame?'':configuredTemplate(profile,config())
    if(profile==='custom'&&!override)return result(false,'invalid-template')
    const waitForInstruction=retrySame || (typeof requestedWait==='boolean'?requestedWait:config().waitForInstruction!==false)
    const selected=offer, before=latestTurn, beforeEnd=lastEnd
    takeoverTurn=selected.turn
    phase='taking'
    const key=randomUUID()
    let starting=false
    const noNewerWork=()=>config().enabled && !host.pending().length && latestTurn===before &&
      (lastEnd===beforeEnd || lastEnd===takeoverTurn) && host.isIdle()
    const settlePacket=()=>{
      const events=host.events()
      const evidence=toolEvidence(events,selected.turn)
      packetOverride=override
      packet={id:key,target,evidence,profile,waitForInstruction,text:handoffFromEvidence(key,evidence,profile,override,waitForInstruction)}
    }
    try {
      settlePacket()
      if(selected.kind==='waiting') host.cancel()
      await host.idle()
      if(!noNewerWork()) {
        retain(false);return result(false,'newer-work')
      }
      // Build from the settled journal; cancel may have committed a final
      // receipt after this offer was shown.
      settlePacket()
      if(!retrySame) host.select(target)
      offer=undefined
      noteMessage=host.message(packet.text,{waitForInstruction,noticeId:key,actionId:id,evidence:packet.evidence})
      phase='queued'
      starting=true
      host.start(noteMessage)
      return result(true,'queued')
    } catch {
      if(phase!=='resuming' && phase!=='complete' && phase!=='retained') {
        // A thrown dispatch can already have queued or consumed the message.
        // Only an unequivocal pre-dispatch failure may offer another route.
        if(!starting)noteMessage=undefined
        retain(!starting && noNewerWork())
      }
      return result(false,'host-rejected')
    }
  }
  async function resumeRetained(id,target,{template='auto',waitForInstruction:requestedWait}={}) {
    if(!config().enabled || phase!=='retained' || !packet?.actionId || packet.actionId!==id || !target) return result(false,'stale')
    const p=host.pending()
    if(p.length>1 || (p.length===1 && p[0].id!==noteMessage?.id)) return result(false,'queued-human')
    if(!host.isIdle()) return result(false,'busy')
    if(same(packet.target,target) || same(host.route(),target)) return result(false,'invalid-route')
    const profile=selectTemplate(target,template)
    const override=configuredTemplate(profile,config())
    if(profile==='custom'&&!override)return result(false,'invalid-template')
    const waitForInstruction=typeof requestedWait==='boolean'?requestedWait:config().waitForInstruction!==false
    const prior=noteMessage, previous=packet, before=latestTurn, beforeEnd=lastEnd
    phase='taking'
    packet={...packet,actionId:null}
    let starting=false, canRetry=true
    try {
      const text=handoffFromEvidence(previous.id,previous.evidence,profile,override,waitForInstruction)
      const created=host.message(text,{waitForInstruction,noticeId:previous.id,actionId:id,evidence:previous.evidence})
      if(p.length===1){
        canRetry=false
        if(!host.take(prior.id)) {retain(false);return result(false,'stale')}
        canRetry=true
      }
      host.select(target)
      packetOverride=override
      packet={...previous,target,profile,text,waitForInstruction,actionId:null}
      noteMessage=created
      phase='queued'
      starting=true
      host.start(created)
      return result(true,'queued')
    } catch {
      if(phase!=='resuming' && phase!=='complete' && phase!=='retained') {
        noteMessage=undefined
        retain(canRetry && !starting && latestTurn===before && lastEnd===beforeEnd &&
          !host.pending().length && host.isIdle())
      }
      return result(false,'host-rejected')
    }
  }
  return { snapshot, failure, observe, dismiss, confirm, resumeRetained }
}
