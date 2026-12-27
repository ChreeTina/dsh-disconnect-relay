const eventCodes=Object.freeze({
  'request-failed':new Set(['RATE_LIMIT','QUOTA','ACCOUNT_QUOTA','TIMEOUT','TRANSPORT','SERVER','EMPTY_RESPONSE','STREAM_CLOSED','AUTH','MISSING_CREDENTIAL','INVALID_CREDENTIAL','ABORTED']),
  'host-retry':new Set(['RATE_LIMIT','QUOTA','ACCOUNT_QUOTA','TIMEOUT','TRANSPORT','SERVER','EMPTY_RESPONSE','STREAM_CLOSED']),
  'retry-policy':new Set(['quota','transient']),
  'catalog-failed':new Set(['settings-sources','providers','models','switch-validation']),
  'handoff':new Set(['queued','invalid-template','invalid-route','stale','queued-human','already-retrying','retry-after','busy','newer-work','host-rejected']),
  'read-only-block':new Set(['blocked']),
})
const count=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max?n:null
const version=x=>typeof x==='string' && /^v?\d{1,4}\.\d{1,4}\.\d{1,4}(?:-(?:alpha|beta|rc|preview)\.\d{1,4})?$/i.test(x)?x.replace(/^v/i,''):null
const os=new Set(['win32','linux','darwin','freebsd','openbsd','android'])
const arch=new Set(['x64','arm64','ia32','arm','riscv64','ppc64','s390x'])
const sourceCount=x=>Array.isArray(x)?Math.min(x.length,500):null
const MAX_EVENTS=30

export function createDiagnostics(now=()=>Date.now()) {
  const events=[]
  function record(event,code){
    if(!Object.hasOwn(eventCodes,event))return
    const normalized=eventCodes[event].has(code)?code:'other'
    if(events.length>=MAX_EVENTS)events.shift()
    events.push({event,code:normalized,at:now()})
  }
  function report({relay,dsh,node,platform,cpu,settings={},hasCustomTemplate=false}={}){
    const at=now()
    return {
      schema:'dsh-disconnect-relay/diagnostics-v1',
      relay:version(relay),dsh:version(dsh),node:version(node),
      platform:os.has(platform)?platform:null,arch:arch.has(cpu)?cpu:null,
      settings:{
        waitForInstruction:settings.waitForInstruction!==false,enabled:settings.enabled===true,showComposerButton:settings.showComposerButton===true,
        promptSeconds:count(settings.promptSeconds,600),
        favoriteSourceCount:sourceCount(settings.favoriteProviders),
        retrySourceCount:typeof settings.retryProviders==='string'?Math.min(500,new Set(settings.retryProviders.split(/[,，\n]/).map(x=>x.trim()).filter(Boolean)).size):null,
        customTransient:settings.customTransient===true,
        transientRetries:count(settings.transientRetries,20),transientSeconds:count(settings.transientSeconds,3600),
        quotaRetries:count(settings.quotaRetries,20),quotaSeconds:count(settings.quotaSeconds,86400),
        hasCustomTemplate:hasCustomTemplate===true,
      },
      recentEvents:events.map(x=>({
        event:x.event,code:x.code,minutesAgo:Math.max(0,Math.min(1440,Math.floor((at-x.at)/60_000))),
      })),
    }
  }
  return {record,report,clear:()=>{events.length=0}}
}
