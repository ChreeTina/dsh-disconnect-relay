window.__ModuleLoader__.load({
  id:'dsh-disconnect-relay',
  factory(require) {
    const R=require('react')
    const h=R.createElement
    const label='var(--dsw-alias-label-primary, var(--color-fg, CanvasText))'
    const secondary='var(--dsw-alias-label-secondary, var(--color-fg-muted, GrayText))'
    const surface='var(--dsw-alias-bg-layer-2, var(--color-bg-elevated, Canvas))'
    const line='color-mix(in srgb, currentColor 12%, transparent)'
    const accent='var(--dsw-alias-button-primary-fill, CanvasText)'
    const primary={background:accent,color:'var(--dsw-alias-label-primary-foreground, Canvas)',fontWeight:600}
    const chip={minHeight:32,padding:'5px 10px',font:'inherit',fontSize:13,lineHeight:1.4,border:0,borderRadius:10,
      background:'color-mix(in srgb, currentColor 7%, transparent)',color:label,cursor:'pointer',boxSizing:'border-box'}
    const form={...chip,borderRadius:7,width:'100%',minWidth:0,textOverflow:'ellipsis',fontSize:14}
    const panel={position:'absolute',bottom:'calc(100% + 9px)',right:0,width:'min(344px,calc(100vw - 20px))',
      padding:12,borderRadius:13,border:'1px solid '+line,background:surface,color:label,
      boxShadow:'0 1px 4px #0000000d,0 10px 30px #0000001f',zIndex:50,display:'grid',gap:9,
      fontSize:14,lineHeight:1.45,gridTemplateColumns:'minmax(0,1fr)',overflowWrap:'anywhere',
      boxSizing:'border-box',maxHeight:'min(560px,70dvh)',overflowY:'auto',overscrollBehavior:'contain',
      transform:'translateX(var(--relay-shift,0px))'}
    const muted={fontSize:12.5,lineHeight:1.5,color:secondary}
    const sectionLabel={display:'grid',alignItems:'center',minWidth:0,gridTemplateColumns:'66px minmax(0,1fr)',gap:8,fontSize:13}
    const closeButton={...chip,padding:0,width:28,minHeight:28,borderRadius:14,fontSize:18,color:secondary}
    const cardCss=`
      [data-dsh-relay] [role=dialog] :is(button,select,input):focus-visible {outline:2px solid var(--dsw-focus-ring-color,#4180ed);outline-offset:1px}
      [data-dsh-relay] [role=dialog] :is(select,input,button):disabled {cursor:default;opacity:.55}
      [data-dsh-relay] [role=dialog] :is(button,select):enabled:hover {box-shadow:inset 0 0 0 1px color-mix(in srgb,currentColor 32%,transparent)}
      [data-dsh-relay] .relay-fields select {display:block;max-width:100%}
      [data-dsh-relay] .relay-fields option {background:var(--dsw-alias-bg-layer-2,Canvas);color:var(--dsw-alias-label-primary,CanvasText)}
      [data-dsh-relay] .relay-actions {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}
      [data-dsh-relay] .relay-actions button:disabled {cursor:default}
      [data-dsh-relay] .relay-actions button:last-child:nth-child(odd) {grid-column:1/-1}
      [data-dsh-relay] .relay-fields {display:grid;gap:6px}
      @media (forced-colors:active) {
        [data-dsh-relay] [role=dialog] :is(button,select,input) {outline:1px solid ButtonText}
      }
    `
    const IDLE_MS=1350, ACTIVE_MS=750, UNAVAILABLE_MS=1750
    const templates=[['generic','通用（默认）'],['auto','按模型自动选（实验）'],['gpt','GPT / Codex'],['claude','Claude'],
      ['deepseek','DeepSeek'],['gemini','Gemini'],
      ['grok','Grok'],['kimi','Kimi'],['mimo','MiMo'],['glm','GLM'],['qwen','Qwen'],['doubao','豆包 / Doubao'],['minimax','MiniMax']]
    const editableProfiles=templates.filter(([id])=>id!=='auto').concat([['custom','自定义']])
    const promptKeys={generic:'templateGeneric',gpt:'templateGpt',claude:'templateClaude',
      deepseek:'templateDeepseek',gemini:'templateGemini',custom:'templateCustom',
      'grok':'templateGrok','kimi':'templateKimi','mimo':'templateMimo','glm':'templateGlm','qwen':'templateQwen','doubao':'templateDoubao','minimax':'templateMinimax'}
    const maxPrompt=2000
    const labels={RATE_LIMIT:'限流',QUOTA:'额度用尽',ACCOUNT_QUOTA:'账户额度用尽',TIMEOUT:'请求超时',TRANSPORT:'连接中断',SERVER:'服务端错误',EMPTY_RESPONSE:'空响应',STREAM_CLOSED:'响应流中断',AUTH:'认证失败',MISSING_CREDENTIAL:'没有可用凭据',INVALID_CREDENTIAL:'凭据不可用'}
    const errors={'invalid-template':'这套自定义模板已不可用，请重新选择。','stale':'这次等待已结束或变化，请按当前状态操作。','queued-human':'还有排队消息，未取消或提交任何内容。','retry-after':'服务商给出的重试时间还没到。','catalog-unavailable':'暂时无法读取模型列表。','invalid-route':'该模型不可选，或者不支持本会话内容。','same-route':'请选择另一个模型。','no-queued-message':'原接力消息已不在队列，可复制说明后手动续跑。','host-rejected':'DSH 未能提交接力，已保留说明。','newer-work':'会话已有新活动，未提交旧接力。'}
    const routeError=code=>errors[code]||'操作没有完成，请看当前的会话状态。'
    async function request(session, query={}, action, signal, catalog=false) {
      const url=new URL('api/dsh-disconnect-relay',document.baseURI)
      if(session)url.searchParams.set('session',session)
      for(const [key,v] of Object.entries(query))url.searchParams.set(key,v)
      const init=action?{method:'POST',headers:{'content-type':'application/json','x-dsh-relay':'action'},body:JSON.stringify(action)}:{}
      const fetcher=window.__DSH_TRANSPORT__?.fetch?.bind(window.__DSH_TRANSPORT__)||window.fetch.bind(window)
      const response=await fetcher(url,{...init,signal,credentials:'same-origin',cache:'no-store'})
      if(!catalog)return response.json()
      let body
      try{body=await response.json()}catch{body=null}
      return {body,status:response.status}
    }
    const catalogPause=(ms,signal)=>new Promise(resolve=>{
      if(signal.aborted){resolve();return}
      const done=()=>{clearTimeout(timer);signal.removeEventListener('abort',done);resolve()}
      const timer=setTimeout(done,ms)
      signal.addEventListener('abort',done,{once:true})
    })
    function abortableRead(signal,load){
      // Some transports may ignore AbortSignal. Bound the complete read, including JSON parsing.
      return new Promise((resolve,reject)=>{
        if(signal.aborted){reject(signal.reason);return}
        const cleanup=()=>signal.removeEventListener('abort',aborted)
        const aborted=()=>{cleanup();reject(signal.reason)}
        signal.addEventListener('abort',aborted,{once:true})
        Promise.resolve().then(()=>{if(signal.aborted)throw signal.reason;return load()}).then(
          value=>{cleanup();resolve(value)},error=>{cleanup();reject(error)},
        )
      })
    }
    async function readCatalog(session,query,field,lifetime){
      for(let attempt=0;attempt<2;attempt++){
        if(lifetime.aborted)return null
        let transient=true
        try{
          // Model directories can come from a remote adapter. Give only its second read a longer window.
          const ms=field==='models' && attempt===1?9000:3000
          const signal=AbortSignal.any([lifetime,AbortSignal.timeout(ms)])
          const {body,status}=await abortableRead(signal,()=>request(session,query,null,signal,true))
          if(signal.aborted)throw signal.reason
          if(status>=200 && status<300 && body?.ok && Array.isArray(body[field]))
            return field==='models'?{list:body.models,hasQuotaTool:body.hasQuotaTool===true}:body[field]
          transient=(status>=200 && status<300 && !body) || status===408 || status===429 || status>=500 ||
            (status===404 && body?.reason==='session-not-live')
        }catch{
          // A timeout or transport error is retryable; an abandoned UI read is not.
        }
        if(lifetime.aborted || !transient || attempt===1)return null
        await catalogPause(350,lifetime)
      }
      return null
    }
    const uniqueIds=ids=>[...new Set((Array.isArray(ids)?ids:[]).filter(x=>typeof x==='string'&&x.length>0))]
    const retryIds=text=>uniqueIds(text.split(/[,，\n]/).map(x=>x.trim()))
    const validRetryId=id=>id.trim()===id && !/[,，\r\n\0]/.test(id)
    const sourceMatches=(x,needle)=>!needle||[x.id,x.name].some(v=>String(v||'').toLowerCase().includes(needle))
    const sourceList=list=>[...new Map(list.filter(x=>typeof x?.id==='string'&&x.id.length>0)
      .map(x=>[x.id,{id:x.id,name:typeof x.name==='string'&&x.name||x.id}])).values()]
    const localSources=signal=>readCatalog(null,{action:'settings-sources'},'providers',signal)
      .then(list=>list&&sourceList(list))
    // Keep the native model-source selector. Favorites change visibility/order only;
    // selecting an unstarred route never writes settings or selects a model.
    function RoutePicker({providers,favorites,provider,providerState,modelState,onSelect,pin}){
      const [expanded,setExpanded]=R.useState(false),[query,setQuery]=R.useState('')
      const starred=new Set(uniqueIds(favorites))
      const first=providers.filter(x=>starred.has(x.id)), rest=providers.filter(x=>!starred.has(x.id))
      const needle=query.trim().toLowerCase()
      R.useEffect(()=>{
        if(provider && (modelState==='empty'||modelState==='error')) setExpanded(true)
      },[provider,modelState])
      const grouped=first.length>0&&rest.length>0
      const showAll=!grouped||expanded||!!needle
      const visible=[...first,...rest.filter(x=>showAll||x.id===provider)]
        .filter(x=>x.id===provider||sourceMatches(x,needle))
      const names=new Map()
      for(const x of providers)names.set(x.name,(names.get(x.name)||0)+1)
      const optionName=x=>(starred.has(x.id)?'★ ':'')+x.name+(names.get(x.name)>1?' · '+x.id:'')
      return h('div',{style:{display:'grid',gap:5,minWidth:0}},
        providers.length>5||grouped||query?h('input',{type:'search',style:form,'aria-label':'搜索全部来源',placeholder:'搜索全部来源',value:query,
          onFocus:pin,onChange:e=>{pin();setQuery(e.target.value)}}):null,
        h('label',{style:sectionLabel},'服务商',h('select',{'aria-label':'服务商',style:form,value:provider,disabled:providerState!=='loaded',
          onFocus:pin,onChange:e=>{pin();onSelect(e.target.value)}},
          h('option',{value:''},providerState==='loading'?'加载服务商…':providerState==='empty'?'没有可用服务商':'选择服务商'),
          ...visible.map(x=>h('option',{key:x.id,value:x.id},optionName(x))))),
        needle&&!providers.some(x=>sourceMatches(x,needle))?h('div',{role:'status',style:muted},'没有匹配的来源。'):null,
        grouped&&!needle?h('button',{type:'button','aria-expanded':expanded,style:{...chip,justifySelf:'start',fontSize:'0.85em'},
          onFocus:pin,onClick:()=>{pin();setExpanded(x=>!x)}},expanded?'其他来源（展开）':'其他来源（折叠）'):null,
        !first.length&&starred.size>0&&providers.length&&providerState==='loaded'
          ?h('div',{style:muted},'常用来源暂不可用，已显示其他来源。'):null)
    }
    function View({sessionId}) {
      const [prefs,setPrefs]=R.useState(null)
      const [data,setData]=R.useState(null),[open,setOpen]=R.useState(false),[selection,setSelection]=R.useState({id:'',mode:'auto'})
      const [providers,setProviders]=R.useState([]),[models,setModels]=R.useState([]),[provider,setProvider]=R.useState(''),[model,setModel]=R.useState('')
      const [quotaHint,setQuotaHint]=R.useState(null)
      const [busy,setBusy]=R.useState(false),[error,setError]=R.useState(''),[notice,setNotice]=R.useState('')
      const [providerState,setProviderState]=R.useState('idle'),[modelState,setModelState]=R.useState('idle')
      const [providerRead,setProviderRead]=R.useState(0),[modelRead,setModelRead]=R.useState(0)
      const [template,setTemplate]=R.useState('generic'), templateTurn=R.useRef()
      const [waitChoice,setWaitChoice]=R.useState(null)
      const active=R.useRef(null), actionPending=R.useRef(false), chipRef=R.useRef(null), panelRef=R.useRef(null), manualFocus=R.useRef(false)
      const panelId=R.useId()
      R.useEffect(()=>{
        const lifetime=new AbortController()
        active.current=lifetime
        let timer=null, running=null, wakePending=false
        const stopTimer=()=>{if(timer!==null){clearTimeout(timer);timer=null}}
        const plan=delay=>{
          stopTimer()
          if(!lifetime.signal.aborted&&!document.hidden)timer=setTimeout(tick,delay)
        }
        async function tick(){
          if(lifetime.signal.aborted||document.hidden||running)return
          stopTimer()
          const poll=new AbortController()
          running=poll
          const timeout=setTimeout(()=>poll.abort(),5000)
          let next=UNAVAILABLE_MS
          try{
            const r=await request(sessionId,sessionId?{}:{action:'prefs'},null,poll.signal)
            if(lifetime.signal.aborted||poll.signal.aborted)return
            const snapshot=r.ok&&r.enabled?r:null
            if(r.ok){
              const pinned=snapshot?.showComposerButton===true
              setPrefs(old=>old===pinned?old:pinned)
            }
            const hasNotice=!!(snapshot?.state?.offer||snapshot?.state?.packet)
            const seconds=snapshot?.promptSeconds
            const idle=Number.isFinite(seconds)?Math.min(IDLE_MS,Math.max(350,seconds*1000-250)):IDLE_MS
            next=hasNotice?ACTIVE_MS:!sessionId?3000:snapshot?idle:UNAVAILABLE_MS
            // No card means no countdown UI or model picker. Don't rerender while idle.
            setData(hasNotice?snapshot:null)
          }catch{
            // Keep the last card across a transient status failure; explicit actions still
            // validate their offer on the host before making any change.
          }finally{
            clearTimeout(timeout)
            running=null
            plan(wakePending?0:next)
            wakePending=false
          }
        }
        const visibility=()=>{
          if(document.hidden){stopTimer();running?.abort();return}
          if(running?.signal.aborted)wakePending=true
          else void tick()
        }
        void tick()
        document.addEventListener('visibilitychange',visibility)
        return()=>{
          lifetime.abort();running?.abort();stopTimer()
          document.removeEventListener('visibilitychange',visibility)
        }
      },[sessionId])
      const state=data?.state, card=state?.offer, packet=state?.packet, phase=state?.phase
      const id=card?.id||packet?.actionId||''
      // Never carry an override from an older action or another session.
      const waitForInstruction=waitChoice?.id===id?waitChoice.value:
        (data?.waitForInstruction!==false)
      const retainedAction=R.useRef(null)
      R.useEffect(()=>{
        if(packet?.actionId && retainedAction.current && retainedAction.current!==packet.actionId){
          setProvider('');setModel('');setError('');setNotice('')
        }
        if(packet?.actionId)retainedAction.current=packet.actionId
        else if(!packet && phase==='idle')retainedAction.current=null
      },[packet?.actionId,phase])
      const evidence=card?.evidence??packet?.evidence
      const unverified=evidence?.entries?.filter(x=>x.outcome==='unknown'||x.outcome==='failed-unverified')??[]
      const idlePinned=!card&&!packet&&prefs===true
      const key=card?'turn:'+card.turn:packet?'handoff:'+packet.id:idlePinned?'idle':''
      const genuinelyOpen=!!key&&open
      R.useEffect(()=>{
        if(card?.turn!==undefined&&card.turn!==templateTurn.current){
          templateTurn.current=card.turn
          setTemplate('generic')
        }
      },[card?.turn])
      R.useLayoutEffect(()=>{
        if(!genuinelyOpen||!panelRef.current)return
        const el=panelRef.current
        let shift=parseFloat(el.style.getPropertyValue('--relay-shift'))||0
        const fit=()=>{
          const box=el.getBoundingClientRect(), edge=10
          const left=box.left-shift, right=box.right-shift
          const next=left<edge?edge-left:Math.min(0,window.innerWidth-edge-right)
          if(next!==shift){
            shift=next
            el.style.setProperty('--relay-shift',shift+'px')
          }
        }
        fit()
        if(manualFocus.current){manualFocus.current=false;el.focus({preventScroll:true})}
        // The composer can reflow after a breakpoint change or sidebar transition.
        const observer=typeof ResizeObserver==='function'?new ResizeObserver(fit):null
        for(let owner=el.parentElement;owner;owner=owner.parentElement)observer?.observe(owner)
        window.addEventListener('resize',fit)
        return()=>{observer?.disconnect();window.removeEventListener('resize',fit)}
      },[genuinelyOpen,key])
      // The prompt auto-opens only on a fresh wait or terminal error, never after dismissal.
      R.useEffect(()=>{
        if(!key){if(selection.id){setOpen(false);setSelection({id:'',mode:'auto'});setProvider('');setModel('');setError('');setNotice('')}return}
        if(idlePinned){
          if(selection.id && selection.id!=='idle'){setOpen(false);setSelection({id:'',mode:'auto'});setProvider('');setModel('');setError('');setNotice('')}
          return
        }
        if(phase==='offered' && card?.promptVisible && selection.id!==key){setSelection({id:key,mode:'auto'});setProvider('');setModel('');setError('');setNotice('');setOpen(true)}
        if(selection.id===key && selection.mode==='auto' && !card?.promptVisible && !packet)setOpen(false)
      },[key,phase,card?.promptVisible,selection,idlePinned])
      R.useEffect(()=>{
        if(!genuinelyOpen||idlePinned)return
        const ctl=new AbortController()
        setProviderState('loading')
        readCatalog(sessionId,{action:'providers'},'providers',ctl.signal).then(list=>{
          if(ctl.signal.aborted)return
          if(!list){setProviders([]);setProviderState('error');return}
          setProviders(sourceList(list));setProviderState(list.length?'loaded':'empty')
          setProvider(current=>current && !list.some(p=>p.id===current)?'':current)
        })
        return()=>ctl.abort()
      // Choosing a provider must not reread the provider catalogue.
      },[sessionId,genuinelyOpen,providerRead,idlePinned])
      R.useEffect(()=>{
        setModels([]);setModelState('idle');setQuotaHint(null)
        if(!provider){setModel('');return}
        if(!genuinelyOpen)return
        const ctl=new AbortController()
        setModelState('loading')
        readCatalog(sessionId,{action:'models',provider},'models',ctl.signal).then(result=>{
          if(ctl.signal.aborted)return
          if(!result){setModelState('error');return}
          const {list,hasQuotaTool}=result
          if(hasQuotaTool)setQuotaHint({sessionId,provider,modelRead})
          setModels(list);setModelState(list.length?'loaded':'empty')
          setModel(current=>list.some(m=>m.id===current)?current:'')
        })
        return()=>ctl.abort()
      },[sessionId,provider,genuinelyOpen,modelRead])
      if(!card&&!packet){
        if(!idlePinned)return null
        const close=()=>{
          if(panelRef.current?.contains(document.activeElement))chipRef.current?.focus({preventScroll:true})
          setOpen(false)
        }
        return h('div',{'data-dsh-relay':'idle',style:{position:'relative',display:'inline-flex',flexShrink:0}},
          h('button',{type:'button',ref:chipRef,'aria-label':'断线接力','aria-expanded':genuinelyOpen,
            'aria-controls':genuinelyOpen?panelId:undefined,'aria-haspopup':'dialog',
            style:{...chip,display:'inline-flex',alignItems:'center',gap:5,minHeight:30,padding:'3px 8px',whiteSpace:'nowrap',
              color:secondary,background:'transparent'},
            onClick:()=>{if(genuinelyOpen){close();return}manualFocus.current=true;setSelection({id:'idle',mode:'manual'});setOpen(true)}},
            h('svg',{width:14,height:14,viewBox:'0 0 16 16',fill:'none','aria-hidden':true,stroke:'currentColor',strokeWidth:1.4},
              h('path',{d:'M2.5 5h10.7M10.5 2.3 13.2 5l-2.7 2.7M13.5 11H2.8m2.7-2.7L2.8 11l2.7 2.7',strokeLinecap:'round',strokeLinejoin:'round'})),
            '断线接力'),
          genuinelyOpen?h('section',{id:panelId,ref:panelRef,tabIndex:-1,'aria-label':'断线接力',role:'dialog',
            style:{...panel,width:'min(300px,calc(100vw - 20px))'},
            onKeyDown:e=>{if(e.key==='Escape'){e.stopPropagation();close()}}},
            h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}},
              h('strong',null,'断线接力'),
              h('button',{type:'button',style:closeButton,'aria-label':'收起断线接力',onClick:close},'×')),
            h('div',{style:muted},'当前没有待接力的请求。模型请求失败后，可以在这里继续等待或切换模型。')):null)
      }
      const actionable=(phase==='offered'&&card)||!!packet?.actionId
      const serverNow=data?.now??Date.now()
      const seconds=card?.retryAt?Math.max(0,Math.ceil((card.retryAt-serverNow)/1000)):0
      const reason=packet?'续跑未完成，接力已保留':labels[card?.code]||'模型请求失败'
      const sub=packet?(packet.actionId?'可以改选其他模型，先继续核对。':'这次不能直接接力。可复制说明，在会话中核对任务状态。'):phase==='attempt-running'?'当前模型正在重试。':
        phase==='taking'||phase==='queued'?'正在交接，请稍候。':
        card?.retryAt&&seconds>0?seconds+' 秒后'+(card.kind==='failed'?'可手动重试':'重试'):'不会自动切换模型。'
      const targetIsCurrent=provider===data?.current?.provider&&model===data?.current?.model
      const disabledSwitch=(template==='custom'&&data?.customTemplateAvailable!==true)||busy||!provider||!model||!actionable||targetIsCurrent||
        providerState!=='loaded'||modelState!=='loaded'
      const catalogBusy=providerState==='loading'||modelState==='loading'
      const catalogError=providerState==='error'?'暂时无法读取服务商列表。':modelState==='error'?'暂时无法读取这个服务商的模型列表。':''
      const refreshCatalog=()=>{
        if(catalogBusy)return
        setError('');setNotice('')
        if(providerState==='error'||!provider){setProviderState('loading');setProviderRead(n=>n+1)}
        else {setModelState('loading');setModelRead(n=>n+1)}
      }
      const perform=async action=>{
        if(actionPending.current)return
        actionPending.current=true
        setBusy(true);setError('');setNotice('')
        const signal=active.current?.signal
        try{
          const r=await request(sessionId,{}, {id,...action},signal)
          if(signal?.aborted)return
          if(!r.ok){setError(routeError(r.reason));return}
          if(action.action!=='dismiss'){setOpen(false);setProvider('');setModel('')}
        }catch{if(!signal?.aborted)setError('无法和 DSH 通信。')}
        finally{actionPending.current=false;if(!signal?.aborted)setBusy(false)}
      }
      const pin=()=>setSelection(old=>old.id===key&&old.mode==='manual'?old:{id:key,mode:'manual'})
      const retain=()=>{
        if(panelRef.current?.contains(document.activeElement))chipRef.current?.focus({preventScroll:true})
        setSelection({id:key,mode:'manual'});setOpen(false)
        if(card&&phase==='offered')void perform({action:'dismiss'})
      }
      return h('div',{style:{position:'relative',display:'inline-flex'},'data-dsh-relay':''},
        h('button',{ref:chipRef,type:'button',style:chip,'aria-expanded':genuinelyOpen,'aria-haspopup':'dialog',
          'aria-controls':genuinelyOpen?panelId:undefined,onClick:()=>{
            if(genuinelyOpen){retain();return}
            manualFocus.current=true;setSelection({id:key,mode:'manual'});setOpen(true)
          }},packet?'断线接力：待处理':seconds>0?'断线接力 · '+seconds+' 秒':'断线接力'),
        !genuinelyOpen?null:h('section',{ref:panelRef,id:panelId,tabIndex:-1,'aria-label':'断线接力',role:'dialog',
          style:panel,onPointerDownCapture:pin,onKeyDown:e=>{if(e.key==='Escape'){e.stopPropagation();retain()}}},
          h('style',null,cardCss),
          h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}},
            h('div',{style:{flex:1,display:'flex',alignItems:'baseline',flexWrap:'wrap',gap:'2px 10px'}},h('strong',{style:{fontSize:15,fontWeight:650}},reason),h('div',{style:muted},sub)),
            h('button',{type:'button',style:closeButton,'aria-label':'收起断线接力',onClick:retain},'×')),
          evidence?.needsReview?h('div',{style:{fontSize:13,padding:10,background:'color-mix(in srgb,#e8a024 12%,transparent)',borderRadius:10}},
            h('strong',null,evidence.needsReview+' 项工具操作需要核对'),
            h('div',null,'可能已经执行。先核对实际结果，不会自动重做结果未知的操作。'),
            h('ul',{style:{paddingLeft:18,margin:'4px 0'}},...unverified.slice(0,3).map((x,i)=>
              h('li',{key:i},x.name+'：'+(x.outcome==='unknown'?'结果未知':'报错，实际影响待核对')))),
            evidence.needsReview>3?h('div',null,'另有 '+(evidence.needsReview-3)+' 项待核对。'):null):null,
          h('div',{className:'relay-fields'},
            h(RoutePicker,{key,providers,provider,providerState,modelState,pin,favorites:data?.favoriteProviders,
              onSelect:value=>{if(value===provider)return;setProvider(value);setModels([]);setModel('');setError('')}}),
            h('label',{style:sectionLabel},'模型',h('select',{'aria-label':'模型',style:form,value:model,disabled:!provider,
              onFocus:pin,onChange:e=>{pin();setModel(e.target.value)}},
              h('option',{value:''},modelState==='loading'?'加载模型…':modelState==='empty'?'没有可用模型':'选择模型'),
              ...models.map(m=>h('option',{key:m.id,value:m.id},m.name||m.id)))),
            h('label',{style:sectionLabel},'接力模板',h('select',{'aria-label':'接力模板',style:form,value:template,
              onFocus:pin,onChange:e=>{pin();setTemplate(e.target.value)}},
              ...templates.map(([id,label])=>h('option',{key:id,value:id},label)),
              data?.customTemplateAvailable||template==='custom'?h('option',{value:'custom',disabled:!data?.customTemplateAvailable},'自定义'):null))),
          h('div',{style:{display:'grid',gap:4,paddingInline:2}},
            h('label',{style:{display:'flex',alignItems:'center',gap:8,minWidth:0,cursor:'pointer',fontWeight:550}},
              h('input',{type:'checkbox',style:{width:16,height:16,margin:0,accentColor:accent,cursor:'pointer'},'aria-label':'核对后等待指令',checked:waitForInstruction,disabled:!actionable||busy,
                onChange:e=>{pin();setWaitChoice({id,value:e.target.checked})}}),'核对后等待指令'),
            h('div',{style:{...muted,paddingLeft:24,textWrap:'pretty'}},waitForInstruction?'仅在你确认后切换。接手模型先只读核对，再等你发出下一条指令。':
              '仅在你确认后切换。核对通过后在本轮继续原任务；不能确认的操作仍会停下来。')),
          error||catalogError?h('div',{role:'alert',style:{...muted,color:'var(--dsw-alias-state-error-primary,CanvasText)'}},error||catalogError):null,
          notice?h('div',{role:'status',style:muted},notice):null,
          !disabledSwitch&&quotaHint?.sessionId===sessionId&&quotaHint?.provider===provider&&quotaHint?.modelRead===modelRead&&
            models.some(m=>m.id===model)?h('div',{'data-relay-quota-hint':'',style:muted},
              waitForInstruction?'接力首轮暂不能调用「查额度」，界面上的额度显示不受影响。':'核对通过前暂不能调用「查额度」；界面上的额度显示不受影响。'):null,
          h('div',{className:'relay-actions'},
            h('button',{type:'button',style:chip,disabled:catalogBusy||busy,onClick:refreshCatalog},'重新获取列表'),
            h('button',{type:'button',style:chip,onClick:retain},packet?'稍后处理':'继续等待'),
            card?.kind==='failed'&&seconds===0?h('button',{type:'button',style:chip,disabled:busy||!actionable,onClick:()=>perform({action:'retry'})},'重试当前模型'):null,
            packet?h('button',{type:'button',style:chip,onClick:async()=>{
              setNotice('');setError('')
              try{
                if(!navigator.clipboard?.writeText)throw new Error('Clipboard unavailable')
                await navigator.clipboard.writeText(packet.text);setNotice('已复制接力说明。')
              }catch{setError('不能访问剪贴板。')}
            }},'复制接力说明'):null,
            h('button',{type:'button',style:{...chip,...primary,opacity:disabledSwitch?0.52:1},
              disabled:!!disabledSwitch,onClick:()=>perform({action:packet?'resume-retained':'switch',provider,model,template,waitForInstruction})},'换模型继续'))))
    }
    function RelaySlot(props){return h(View,{key:props.sessionId??'draft',sessionId:props.sessionId})}
    function saveSettings(scope, fields, revision){
      const ops=Object.entries(fields).map(([key,value])=>({op:'set',path:[key],value}))
      return ops.length?scope.mutate(ops,revision):Promise.resolve(true)
    }
    const settingFields=[
      ['enabled','启用断线接力','bool',true,null,null,'检测到可接力的失败时提示，由你决定是否换模型。'],
      ['showComposerButton','输入框常驻显示','bool',true,null,null,'关闭后只隐藏空闲时的入口，真正失败或有待处理的接力时仍会显示。'],
      ['waitForInstruction','核对后等待指令','bool',true,null,null,'开启：核对后等你发下一条指令。关闭：核对通过后直接继续原任务，不确定的操作仍会停下来。'],
      ['promptSeconds','提示展开时长（秒）','num',30,1,600,'提示到期只会收起，不切换模型。'],
      ['favoriteProviders','常用来源','list',[]],
      ['retryProviders','重试来源','text',''],
      ['customTransient','自定义临时失败重试','bool',false,null,null,'关闭时沿用 DSH 默认设置。'],
      ['transientRetries','最多重试次数','num',5,0,20,'0 表示不为临时错误重试。'],
      ['transientSeconds','临时失败重试间隔（秒）','num',5,1,3600],
      ['quotaRetries','额外重试次数','num',0,0,20,'填 0 沿用 DSH 或订阅插件的原有设置。'],
      ['quotaSeconds','额度用完重试间隔（秒）','num',300,5,86400],
      ...Object.values(promptKeys).map(key=>[key,key,'prompt','']),
    ]
    const settingsCss=`
      [data-dsh-relay-settings] {
        --relay-label:var(--dsw-alias-label-primary, var(--color-fg, CanvasText));
        --relay-sub:var(--dsw-alias-label-secondary, var(--color-fg-muted, GrayText));
        --relay-card:var(--dsw-alias-bg-layer-2, var(--color-bg-elevated, Canvas));
        --relay-border:color-mix(in srgb,var(--relay-label) 10%,transparent);
        --relay-hover:var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, currentColor 8%, transparent));
        --relay-primary:var(--dsw-alias-button-primary-fill, CanvasText);
        --relay-primary-text:var(--dsw-alias-label-primary-foreground, #fff);
        --relay-focus:var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary, #6699ff));
        color:var(--relay-label);display:grid;grid-template-columns:minmax(0,1fr);min-width:0;gap:12px;padding:4px 0;line-height:1.4
      }
      [data-dsh-relay-settings] .relay-settings-card > .relay-settings-row:first-child {border-top:none}
      [data-dsh-relay-settings] .relay-sources-scroll {display:grid;gap:2px;max-height:202px;grid-template-columns:minmax(0,1fr);overflow:auto;overscroll-behavior:contain}
      [data-dsh-relay-settings] .relay-sources-line,[data-dsh-relay-settings] .relay-sources-option {display:flex;gap:10px;align-items:center;justify-content:space-between;overflow-wrap:anywhere;min-width:0}
      [data-dsh-relay-settings] .relay-retry-title {flex-wrap:wrap;gap:6px 12px;margin-block-end:8px}
      [data-dsh-relay-settings] .relay-retry-badge {
        max-width:100%;box-sizing:border-box;overflow-wrap:anywhere;line-height:1.5;
        color:var(--relay-label);font-size:12px;font-weight:500;padding:2px 8px;border-radius:8px;
        background:color-mix(in srgb, var(--dsw-alias-brand-primary, var(--relay-primary)) 10%, var(--relay-card));
        border:1px solid color-mix(in srgb, var(--dsw-alias-brand-primary, var(--relay-primary)) 24%, var(--relay-border))
      }
      [data-dsh-relay-settings] .relay-sources-option {font:inherit;font-size:13px;color:inherit;border:0;background:transparent;text-align:left;cursor:pointer;padding:5px 2px;border-radius:5px}
      [data-dsh-relay-settings] .relay-sources-option:hover {background:var(--relay-hover)}
      [data-dsh-relay-settings] .relay-sources-option:focus-visible {outline-offset:-2px}
      [data-dsh-relay-settings] .relay-settings-row[data-relay-wide] {grid-template-columns:minmax(0,1fr)}
      [data-dsh-relay-settings] .relay-settings-head {display:grid;gap:4px}
      [data-dsh-relay-settings] h3,[data-dsh-relay-settings] h4,[data-dsh-relay-settings] p {margin:0;color:inherit}
      [data-dsh-relay-settings] h3 {font-size:18px;font-weight:650;letter-spacing:-.02em}
      [data-dsh-relay-settings] h4 {font-size:14px;font-weight:620}
      [data-dsh-relay-settings] .relay-settings-sub {color:var(--relay-sub);font-size:12px;overflow-wrap:anywhere}
      [data-dsh-relay-settings] .relay-settings-card {
        min-width:0;border:1px solid var(--relay-border);border-radius:9px;
        background:var(--relay-card)
      }
      [data-dsh-relay-settings] .relay-settings-title,
      [data-dsh-relay-settings] .relay-settings-summary {padding:7px 10px}
      [data-dsh-relay-settings] .relay-settings-summary {
        display:list-item;font-size:14px;font-weight:620;cursor:pointer;border-radius:9px
      }
      [data-dsh-relay-settings] .relay-settings-summary:hover {background:var(--relay-hover)}
      [data-dsh-relay-settings] .relay-settings-row {
        box-sizing:border-box;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;
        gap:5px 12px;padding:7px 10px;border-top:1px solid var(--relay-border)
      }
      [data-dsh-relay-settings] .relay-settings-row[data-relay-wide] {display:grid;gap:8px}
      [data-dsh-relay-settings] .relay-settings-label {display:grid;flex:1 1 150px;gap:1px;min-width:0;overflow-wrap:anywhere}
      [data-dsh-relay-settings] .relay-settings-label-text {font-size:13px;font-weight:570}
      [data-dsh-relay-settings] .relay-settings-input,[data-dsh-relay-settings] .relay-settings-action {
        box-sizing:border-box;font:inherit;font-size:13px;min-height:32px;color:var(--relay-label);
        background:var(--dsw-alias-bg-layer-3, var(--relay-card));border:1px solid var(--relay-border);
        border-radius:var(--dsw-radius-md,8px);padding:4px 9px
      }
      [data-dsh-relay-settings] .relay-prompt-code {
        margin:0;min-width:0;box-sizing:border-box;max-height:180px;overflow:auto;overscroll-behavior:contain;white-space:pre-wrap;overflow-wrap:anywhere;
        padding:12px;border-radius:10px;background:color-mix(in srgb,var(--relay-label) 5%,transparent);font:12.5px/1.55 ui-monospace,monospace;scroll-margin-block-end:70px
      }
      [data-dsh-relay-settings] .relay-prompt-editor {resize:vertical;min-height:110px;line-height:1.5}
      [data-dsh-relay-settings] .relay-settings-input {width:100%;min-width:0}
      [data-dsh-relay-settings] .relay-settings-number {width:76px;text-align:center;font-variant-numeric:tabular-nums}
      [data-dsh-relay-settings] .relay-settings-action {
        padding-inline:12px;cursor:pointer;background:color-mix(in srgb,var(--relay-label) 6%,transparent);border-color:transparent
      }
      [data-dsh-relay-settings] .relay-settings-action:not(:disabled):hover {background:var(--relay-hover)}
      [data-dsh-relay-settings] .relay-support-link {
        display:inline-flex;align-items:center;justify-content:center;text-decoration:none
      }
      [data-dsh-relay-settings] .relay-support-link:focus-visible {
        outline:2px solid var(--relay-focus);outline-offset:2px
      }
      [data-dsh-relay-settings] .relay-settings-primary {
        background:var(--relay-primary);color:var(--relay-primary-text);border-color:transparent;font-weight:620
      }
      [data-dsh-relay-settings] .relay-settings-primary:not(:disabled):hover {
        background:var(--dsw-alias-button-primary-hover, var(--relay-primary))
      }
      [data-dsh-relay-settings] .relay-settings-switch {
        box-sizing:border-box;position:relative;flex:0 0 auto;min-width:38px;width:38px;height:22px;padding:3px;border:0;
        border-radius:999px;corner-shape:round;cursor:pointer;text-align:left;
        background:var(--dsw-alias-border-l3, #858b96)
      }
      [data-dsh-relay-settings] .relay-settings-switch[aria-checked="true"] {
        background:var(--dsw-alias-brand-primary, var(--relay-primary))
      }
      [data-dsh-relay-settings] .relay-settings-thumb {
        display:block;width:16px;height:16px;border-radius:50%;corner-shape:round;
        background:var(--dsw-alias-switch-thumb,#fff)
      }
      [data-dsh-relay-settings] .relay-settings-switch[aria-checked="true"] .relay-settings-thumb {
        transform:translateX(16px);background:var(--relay-primary-text)
      }
      [data-dsh-relay-settings] :is(button,input,summary,select,textarea):focus-visible {
        outline:2px solid var(--relay-focus);outline-offset:2px
      }
      [data-dsh-relay-settings] :is(button,input):disabled {cursor:default;opacity:.54}
      [data-dsh-relay-settings] .relay-settings-bar {
        position:sticky;bottom:0;z-index:1;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;
        gap:8px;padding:9px 6px;border-top:1px solid var(--relay-border);background:var(--relay-card);box-shadow:0 28px 0 var(--relay-card)
      }
      [data-dsh-relay-settings] .relay-settings-bar-buttons {display:flex;gap:8px;flex-wrap:wrap}
      [data-dsh-relay-settings] .relay-settings-message {flex:1 1 140px;min-width:0}
      [data-dsh-relay-settings] .relay-settings-error {color:var(--dsw-alias-state-error-primary,#d24b56)}
      [data-dsh-relay-settings] .relay-settings-success {color:var(--dsw-alias-state-success-primary,#2da66e)}
      [data-dsh-relay-settings] .relay-settings-row > :is(button,input,label,div) {scroll-margin-block-end:72px}
      [data-dsh-relay-settings] .relay-sources-line {flex-wrap:wrap}
      [data-dsh-relay-settings] .relay-sources-option {scroll-margin-block-end:68px}
      [data-dsh-relay-settings] .relay-settings-input[type=search] {background:color-mix(in srgb,var(--relay-label) 5%,transparent);border-color:transparent;padding-inline:12px}
      [data-dsh-relay-settings] .relay-sources-option > span:first-child {display:flex;flex-wrap:wrap;align-items:baseline;gap:0 12px}
      [data-dsh-relay-settings] .relay-settings-title,[data-dsh-relay-settings] .relay-settings-summary {background:color-mix(in srgb,var(--relay-label) 4%,transparent);border-radius:8px}
      [data-dsh-relay-settings] .relay-settings-label-text {font-weight:600}
      [data-dsh-relay-settings] .relay-settings-switch {transform:scale(.9);transform-origin:right}
      @media (prefers-reduced-motion:no-preference) {
        [data-dsh-relay-settings] .relay-settings-switch {transition:background-color 140ms linear}
        [data-dsh-relay-settings] .relay-settings-thumb {transition:transform 150ms ease,background-color 140ms linear}
      }
      @media (forced-colors:active) {
        [data-dsh-relay-settings] .relay-settings-switch {border:1px solid ButtonText}
        [data-dsh-relay-settings] .relay-settings-thumb {background:ButtonText}
        [data-dsh-relay-settings] .relay-settings-switch[aria-checked="true"] {background:Highlight}
        [data-dsh-relay-settings] .relay-settings-switch[aria-checked="true"] .relay-settings-thumb {background:HighlightText}
      }
    `
    function normalizeRelaySettings(value) {
      const normalized={}
      for(const [key,,kind,def] of settingFields){
        if(kind==='list'){normalized[key]=uniqueIds(value?.[key]);continue}
        const expected=kind==='bool'?'boolean':kind==='num'?'number':'string'
        normalized[key]=typeof value?.[key]===expected?value[key]:def
      }
      return normalized
    }
    function relayFieldResult(field,raw) {
      const [,,kind,,min,max]=field
      if(kind==='list')return {value:uniqueIds(raw)}
      if(kind==='bool')return {value:raw===true}
      if(kind==='prompt'){
        if(raw.length>maxPrompt||/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(raw))
          return {error:'提示词最多 2,000 个字符，不能包含不可见控制字符。'}
        return {value:raw.replace(/\r\n?/g,'\n').trim()}
      }
      if(kind==='text')return raw.length<=512?{value:raw}:{error:'已选的来源 ID 合计超过 512 个字符，请减少选择。'}
      const value=Number(raw)
      if(String(raw).trim()===''||!Number.isInteger(value)||value<min||value>max)
        return {error:'请输入 '+min+' 到 '+max+' 之间的整数。'}
      return {value}
    }
    const sameSetting=(a,b)=>Array.isArray(a)?Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>v===b[i]):a===b
    function SourcePicker({title,list,status,selected,onChange,disabled,reload,retry=false,error}){
      const [query,setQuery]=R.useState(''),[typed,setTyped]=R.useState(''),[problem,setProblem]=R.useState('')
      const needle=query.trim().toLowerCase(), checked=new Set(selected)
      const cached=list!==null, entries=list??[]
      const activeIds=new Set(entries.map(x=>x.id)), ready=status==='ready'
      const options=entries.filter(x=>sourceMatches(x,needle))
      const missing=ready?selected.filter(id=>!activeIds.has(id)):[]
      function toggle(id){
        setProblem('')
        onChange(checked.has(id)?selected.filter(x=>x!==id):[...selected,id])
      }
      function add(){
        const id=typed.trim()
        if(!ready||!activeIds.has(id)||!validRetryId(id)){
          setProblem('找不到这个来源。请填写 DSH 已配置的来源 ID，不是模型名、网址或密钥。')
          return
        }
        if(!checked.has(id))toggle(id)
        setProblem('');setTyped('')
      }
      const sub=text=>h('div',{className:'relay-settings-sub'},text)
      return h('div',{role:'group','aria-label':title,className:'relay-settings-row','data-relay-wide':''},
        h('div',{className:'relay-sources-line'},
          h('strong',{style:{fontSize:14}},title+' · 已选 '+selected.length),
          h('button',{type:'button',className:'relay-settings-action',disabled:status==='loading'||disabled,onClick:reload},'重新获取列表')),
        sub(retry?'只选要自定义重试的普通 API。订阅来源请保留原来的重试设置。':'常用来源排在接力列表前面。其他来源可以展开选择。这里不会改变重试设置。'),
        h('input',{type:'search',className:'relay-settings-input',placeholder:'搜索来源名称或 ID','aria-label':'搜索'+title,value:query,
          onKeyDown:e=>{if(e.key==='Enter')e.preventDefault()},onChange:e=>setQuery(e.target.value)}),
        status==='error'?h('div',{role:'alert'},cached?'刷新失败，下方是上次成功读取的列表，已选项仍保留。':'来源列表暂时无法读取，已选项仍保留。'):
          !ready?sub('正在读取 DSH 来源…'):null,
        !cached?null:!entries.length?sub(ready?'DSH 暂无可用来源。':'上次读取时没有可用来源。'):!options.length?sub('没有匹配的来源。'):
          h('div',{className:'relay-sources-scroll'},...options.map(x=>{
            const unsupported=retry&&!validRetryId(x.id)
            return h('button',{key:x.id,type:'button',role:'switch','aria-checked':checked.has(x.id),
              'aria-label':x.name===x.id?x.id:x.name+' · '+x.id,disabled:disabled||unsupported||(!ready&&!checked.has(x.id)),
              className:'relay-sources-option',onClick:()=>toggle(x.id)},
              h('span',{style:{minWidth:0,overflowWrap:'anywhere'}},x.name,x.name!==x.id?sub(x.id):null,unsupported?sub('此 ID 不支持自定义重试。'):null),
              h('span',{className:'relay-settings-switch','aria-hidden':true,'aria-checked':checked.has(x.id)},h('span',{className:'relay-settings-thumb'})))
          })),
        ...missing.map(id=>h('div',{key:id,className:'relay-sources-line'},
          sub(id+' · 当前不可用'),h('button',{type:'button',disabled,className:'relay-settings-action','aria-label':'移除 '+id,onClick:()=>toggle(id)},'移除'))),
        retry?h('details',null,h('summary',{style:{cursor:'pointer'}},'手动添加已有来源 ID'),
          h('div',{className:'relay-sources-line',style:{marginTop:6}},
            h('input',{type:'text',autoComplete:'off',className:'relay-settings-input',maxLength:512,disabled:disabled||!ready,
              placeholder:'填写 DSH 来源 ID','aria-label':'DSH 来源 ID',value:typed,style:{flex:1},
              onKeyDown:e=>{if(e.key==='Enter'){e.preventDefault();if(!e.nativeEvent.isComposing)add()}},
              onChange:e=>{setTyped(e.target.value);setProblem('')}}),
            h('button',{type:'button',className:'relay-settings-action',disabled:disabled||!ready||!typed.trim(),onClick:add},'添加')),
          problem?h('div',{className:'relay-settings-error',role:'alert'},problem):null):null,
        error?h('div',{className:'relay-settings-error',role:'alert'},error):null)
    }
    function PromptEditor({value,onChange,disabled,fieldErrors}) {
      const [profile,setProfile]=R.useState('generic'),[edit,setEdit]=R.useState('')
      const [opened,setOpened]=R.useState(false),[retry,setRetry]=R.useState(0)
      const [loaded,setLoaded]=R.useState(null),[preview,setPreview]=R.useState(null)
      const previewRequest=R.useRef(null)
      const key=promptKeys[profile], body=value(key), waitForInstruction=value('waitForInstruction')!==false
      R.useEffect(()=>{
        if(!opened||loaded?.presets)return
        const ctl=new AbortController()
        setLoaded(null)
        request(null,{action:'settings-templates'},null,AbortSignal.any([ctl.signal,AbortSignal.timeout(4000)]))
          .then(x=>{if(!ctl.signal.aborted)setLoaded(x?.ok&&x.presets&&x.editable?x:{error:true})})
          .catch(()=>{if(!ctl.signal.aborted)setLoaded({error:true})})
        return()=>ctl.abort()
      },[opened,retry])
      R.useEffect(()=>()=>previewRequest.current?.abort(),[])
      const clearPreview=()=>{previewRequest.current?.abort();setPreview(null)}
      const change=next=>{clearPreview();onChange(key,next)}
      async function showPreview(){
        clearPreview()
        const ctl=new AbortController()
        previewRequest.current=ctl
        setPreview({profile,body,waitForInstruction,pending:true})
        try{
          const response=await request(null,{action:'settings-template-preview'},{profile,override:body.trim(),waitForInstruction},AbortSignal.any([ctl.signal,AbortSignal.timeout(4000)]))
          if(!ctl.signal.aborted)setPreview({profile,body,waitForInstruction,text:response?.ok&&typeof response.text==='string'?response.text:null})
        }catch{if(!ctl.signal.aborted)setPreview({profile,body,waitForInstruction,text:null})}
      }
      const visiblePreview=preview?.profile===profile&&preview?.body===body&&preview?.waitForInstruction===waitForInstruction?preview:null
      const button=(label,click,off=false)=>h('button',{type:'button',className:'relay-settings-action',disabled:off,onClick:click},label)
      const sub=text=>h('div',{className:'relay-settings-sub'},text)
      const pre=(label,text)=>h('pre',{'aria-label':label,className:'relay-prompt-code',tabIndex:0},text)
      return h('details',{className:'relay-settings-card',onToggle:e=>{
        const open=e.currentTarget.open
        setOpened(open)
        if(!open)clearPreview()
      }},
        h('summary',{className:'relay-settings-summary'},'高级：接力提示词'),
        !opened?null:h('div',{className:'relay-settings-row','data-relay-wide':'',role:'group','aria-label':'接力提示词设置'},
          sub('可改接手指令。工具记录由插件填入，核对前的只读限制不变。预览按当前「核对后等待指令」设置生成。修改后统一保存。'),
          h('label',{className:'relay-settings-label',style:{fontSize:13}},'模板',h('select',{className:'relay-settings-input','aria-label':'查看哪套模板',value:profile,
            onChange:e=>{clearPreview();setProfile(e.target.value);setEdit('')}},
            ...editableProfiles.map(([id,label])=>h('option',{key:id,value:id},label)))),
          !loaded?sub('正在读取模板…'):loaded.error?
            h('div',{role:'alert'},'暂时无法读取模板。 ',button('重新读取模板',()=>setRetry(x=>x+1))):h(R.Fragment,null,
            edit===profile?h('textarea',{className:'relay-settings-input relay-prompt-editor','aria-label':'接力指令',value:body,
              maxLength:maxPrompt,disabled,onChange:e=>change(e.target.value),rows:5}):
              body.trim()?pre('当前接力指令',body):profile==='custom'?sub('还没有自定义模板。保存后可在接力卡上选择「自定义」。'):
                pre('内置接力模板',waitForInstruction?loaded.presets[profile]:loaded.editable[profile]),
            fieldErrors[key]?h('div',{className:'relay-settings-error',role:'alert'},fieldErrors[key]):null,
            edit===profile?sub(String(body.length)+' / '+maxPrompt+' 字符'):null,
            h('div',{className:'relay-settings-bar-buttons'},
              edit!==profile?button(body.trim()?'编辑':profile==='custom'?'新建自定义模板':'复制并编辑',()=>{
                if(!body&&profile!=='custom')change(loaded.editable[profile]);setEdit(profile)
              },disabled):null,
              body&&profile!=='custom'?button('恢复内置模板',()=>{change('');setEdit('')},disabled):null,
              body&&profile==='custom'?button('清除自定义模板',()=>{change('');setEdit('')},disabled):null,
              button('预览发送内容',showPreview,!!fieldErrors[key]||!!visiblePreview?.pending||profile==='custom'&&!body.trim())),
            body&&profile!=='custom'?h('details',null,h('summary',null,'查看内置原文'),pre('内置原文',waitForInstruction?loaded.presets[profile]:loaded.editable[profile])):null,
            visiblePreview?h('div',{role:'region','aria-label':'接力预览'},
              sub('模拟工具记录 · '+(waitForInstruction?'核对后等待指令':'核对后直接继续')+'。不会发送给模型。'),
              visiblePreview.pending?sub('生成预览中…'):visiblePreview.text?pre('模拟接力通知',visiblePreview.text):
                h('div',{role:'alert'},'预览生成失败，请重试。')):null)))
    }
    const relayVersion='0.3.14-rc.1'
    const backendReportSchema='dsh-disconnect-relay/diagnostics-v1'
    const localReportSchema='dsh-disconnect-relay/diagnostics-local-v1'
    function diagnosticAttempt(signal){
      return abortableRead(signal,()=>request(null,{action:'support-diagnostics'},null,signal,true))
    }
    async function loadDiagnostic(lifetime){
      const attempts=[]
      for(let n=0;n<2;n++){
        if(lifetime.aborted)return null
        const deadline=AbortSignal.timeout(5000)
        const signal=AbortSignal.any([lifetime,deadline])
        let failure, retryable=false
        try{
          const {status,body}=await diagnosticAttempt(signal)
          if(lifetime.aborted)return null
          if(status>=200&&status<300&&body?.ok===true&&body.report?.schema===backendReportSchema)
            return {report:body.report}
          failure=status>=200&&status<300?{kind:'invalid-response'}:{kind:'http',status}
          retryable=status===408||status===429||status>=500
        }catch{
          if(lifetime.aborted)return null
          failure={kind:deadline.aborted?'timeout':'transport'}
          retryable=true
        }
        attempts.push(failure)
        if(!retryable||n===1)return {attempts}
        await catalogPause(350,lifetime)
      }
      return null
    }
    function localDiagnostic(attempts,settings){
      const count=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max?x:null
      // Never include values from the draft, names, request errors, or free text in the fallback.
      const bool=x=>typeof x==='boolean'?x:null
      return {
        schema:localReportSchema,
        relay:relayVersion,
        complete:false,
        unavailable:['dsh','node','platform','arch','recentEvents',...(!settings?['settings']:[])],
        attempts,
        settings:settings?{
          enabled:bool(settings.enabled),showComposerButton:bool(settings.showComposerButton),
          waitForInstruction:bool(settings.waitForInstruction),
          promptSeconds:count(settings.promptSeconds,1,600),
          favoriteSourceCount:Array.isArray(settings.favoriteProviders)?Math.min(500,uniqueIds(settings.favoriteProviders).length):null,
          retrySourceCount:typeof settings.retryProviders==='string'?Math.min(500,retryIds(settings.retryProviders).length):null,
          customTransient:bool(settings.customTransient),
          transientRetries:count(settings.transientRetries,0,20),transientSeconds:count(settings.transientSeconds,1,3600),
          quotaRetries:count(settings.quotaRetries,0,20),quotaSeconds:count(settings.quotaSeconds,5,86400),
          hasCustomTemplate:typeof settings.templateCustom==='string'?!!settings.templateCustom.trim():null,
        }:null,
      }
    }
    const feedbackUrl='https://github.com/ChreeTina/dsh-disconnect-relay/issues/new'
    function SupportDiagnostics({formScope}) {
      const [report,setReport]=R.useState(null),[busy,setBusy]=R.useState(false),[status,setStatus]=R.useState('')
      const running=R.useRef(null), mounted=R.useRef(true)
      R.useEffect(()=>{
        mounted.current=true
        return()=>{mounted.current=false;running.current?.abort()}
      },[])
      async function generate(){
        if(running.current)return
        const ctl=new AbortController()
        running.current=ctl
        setStatus('');setBusy(true);setReport(null)
        try{
          const result=await loadDiagnostic(ctl.signal)
          if(ctl.signal.aborted||!result)return
          let saved
          if(!result.report){
            try{const snap=formScope.getSnapshot();if(snap?.status==='ready')saved=snap.value}catch{}
          }
          const payload=result.report??localDiagnostic(result.attempts,saved)
          setReport(JSON.stringify(payload,null,2)+'\n')
          setStatus(result.report?'诊断已生成。':'未能读取后端诊断。已生成简要报告，不含 DSH 运行环境和近期故障记录。')
        }catch{if(!ctl.signal.aborted)setStatus('暂时无法生成诊断，请重试。')}
        finally{if(running.current===ctl){running.current=null;if(!ctl.signal.aborted)setBusy(false)}}
      }
      async function copy(){
        try{
          await navigator.clipboard.writeText(report)
          if(mounted.current)setStatus('诊断已复制。')
        }catch{if(mounted.current)setStatus('剪贴板不可用。可下载报告，或选中下方内容手动复制。')}
      }
      function download(){
        const url=URL.createObjectURL(new Blob([report],{type:'application/json;charset=utf-8'}))
        const link=document.createElement('a')
        link.href=url;link.download='dsh-disconnect-relay-diagnostics.json'
        document.body.appendChild(link)
        try{link.click()}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
      }
      const btn=(label,onClick,disabled=false)=>h('button',{type:'button',className:'relay-settings-action',onClick,disabled},label)
      return h('section',{className:'relay-settings-card','aria-label':'支持诊断'},
        h('div',{className:'relay-settings-row','data-relay-wide':''},
          h('div',{className:'relay-settings-head'},h('h4',null,'支持诊断'),
            h('p',{className:'relay-settings-sub'},'生成报告后可以先查看，再复制或下载。报告只含版本、设置摘要和近期故障状态，不含账号、密钥、对话或文件路径。')),
          h('div',{className:'relay-settings-bar-buttons'},
            btn(busy?'生成中…':'生成诊断',generate,busy),
            h('a',{href:feedbackUrl,target:'_blank',rel:'noopener noreferrer',className:'relay-settings-action relay-support-link'},'反馈问题'),
            report?btn('复制报告',copy):null,report?btn('下载报告',download):null),
          h('p',{className:'relay-settings-sub'},'反馈问题会打开 GitHub，不会自动上传报告。'),
          status?h('p',{role:'status',className:'relay-settings-sub'},status):null,
          report?h('pre',{'aria-label':'诊断报告',className:'relay-prompt-code',tabIndex:0},report):null))
    }
    function Settings({formScope}) {
      const subscribe=R.useCallback(listener=>formScope.subscribe(listener),[formScope])
      const snapshot=R.useCallback(()=>formScope.getSnapshot(),[formScope])
      const snap=R.useSyncExternalStore(subscribe,snapshot,snapshot)
      const [draft,setDraft]=R.useState(null),[busy,setBusy]=R.useState(false),[message,setMessage]=R.useState(null)
      const pending=R.useRef(false),generation=R.useRef(0),sectionId=R.useId()
      R.useEffect(()=>{
        setDraft(null);setMessage(null);setBusy(false);pending.current=false
        return()=>{generation.current++}
      },[formScope])
      const [catalog,setCatalog]=R.useState(null)
      const [revision,setRevision]=R.useState(0)
      const reload=()=>setRevision(x=>x+1)
      const check=R.useRef(null)
      R.useEffect(()=>{
        const ctl=new AbortController()
        setCatalog(old=>({scope:formScope,list:old?.scope===formScope?old.list:null,status:'loading'}))
        localSources(ctl.signal).then(list=>{
          if(!ctl.signal.aborted)setCatalog(old=>({
            scope:formScope,list:list??(old?.scope===formScope?old.list:null),status:list?'ready':'error',
          }))
        })
        return()=>ctl.abort()
      },[formScope,revision])
      R.useEffect(()=>()=>check.current?.abort(),[formScope])
      const baseline=draft?.base??normalizeRelaySettings(snap?.value)
      const raw=draft?.raw??{}
      const fieldMap={},fieldErrors={}
      for(const field of settingFields){
        const key=field[0]
        if(!Object.hasOwn(raw,key))continue
        const parsed=relayFieldResult(field,raw[key])
        if(parsed.error)fieldErrors[key]=parsed.error
        else if(!sameSetting(parsed.value,baseline[key]))fieldMap[key]=parsed.value
      }
      const issues=Object.keys(fieldErrors).length,changed=Object.keys(fieldMap).length
      const edited=!!draft
      const ready=snap?.status==='ready'&&snap.writable===true&&Number.isFinite(snap.revision)
      const stale=edited&&Number.isFinite(snap?.revision)&&draft.revision!==snap.revision
      const disabled=!ready||busy
      const update=(field,value)=>{
        if(disabled)return
        const key=field[0]
        setMessage(null)
        setDraft(old=>{
          const base=old?.base??normalizeRelaySettings(snap.value)
          const next={...(old?.raw??{}),[key]:value}
          const parsed=relayFieldResult(field,value)
          if(!parsed.error&&sameSetting(parsed.value,base[key]))delete next[key]
          return Object.keys(next).length===0?null:{base,raw:next,revision:old?.revision??snap.revision}
        })
      }
      const discard=()=>{
        if(pending.current)return
        setDraft(null);setMessage(null)
      }
      const save=async event=>{
        event.preventDefault()
        if(pending.current||disabled||stale||issues||!changed)return
        // Keep the initial revision as the fence, including when another tab writes
        // between the latest render and this handler or while the write is queued.
        const latest=formScope.getSnapshot()
        if(latest.status!=='ready'||!latest.writable||latest.revision!==draft.revision){
          setMessage({type:'error',text:'设置已在别处更新。请放弃更改，重新编辑后再保存。'})
          return
        }
        pending.current=true
        const run=generation.current
        setBusy(true);setMessage(null)
        try{
          // Re-check additions against the local registry at save time. Missing
          // historical choices and unrelated edits must survive offline reads.
          const beforeRetry=new Set(retryIds(baseline.retryProviders))
          const added=[...(fieldMap.favoriteProviders||[]).filter(x=>!baseline.favoriteProviders.includes(x)),
            ...retryIds(fieldMap.retryProviders||'').filter(x=>!beforeRetry.has(x))]
          if(added.length){
            const ctl=new AbortController()
            check.current=ctl
            const list=await localSources(ctl.signal)
            if(ctl.signal.aborted||generation.current!==run)return
            check.current=null
            if(!list||added.some(id=>!list.some(x=>x.id===id))){
              setMessage({type:'error',text:list?'新选的来源已不可用。请重新获取列表，草稿仍保留。':'无法核对来源，尚未保存。请重新获取列表后重试。'})
              return
            }
            const latest=formScope.getSnapshot()
            if(latest.status!=='ready'||!latest.writable||latest.revision!==draft.revision){
              setMessage({type:'error',text:'设置已在别处更新。请放弃更改，重新编辑后再保存。'})
              return
            }
          }
          const ok=await saveSettings(formScope,fieldMap,draft.revision)
          if(generation.current!==run)return
          if(ok===false||ok?.ok===false){
            const conflict=formScope.getSnapshot().revision!==draft.revision
            setMessage({type:'error',text:conflict?'设置已在别处更新。草稿仍保留，请放弃更改后重新编辑。':'未保存，草稿仍保留。请重试。'})
            return
          }
          setDraft(null);setMessage({type:'success',text:'已保存设置'})
        }catch{
          if(generation.current===run)setMessage({type:'error',text:'保存结果未确认，草稿仍保留。请先刷新核对设置是否已生效。'})
        }finally{
          if(generation.current===run){pending.current=false;setBusy(false)}
        }
      }
      const value=key=>Object.hasOwn(raw,key)?raw[key]:baseline[key]
      const ids=retryIds(value('retryProviders'))
      const configuresRetries=value('enabled') && ids.length>0 && (value('customTransient') || Number(value('quotaRetries'))>0)
      const currentCatalog=catalog?.scope===formScope?catalog:{list:null,status:'loading'}
      const pick=(key,title,retry=false)=>h(SourcePicker,{title,list:currentCatalog.list,status:currentCatalog.status,disabled,reload,retry,key:sectionId+key,
        selected:retry?ids:value(key),onChange:xs=>update(settingFields.find(x=>x[0]===key),retry?xs.join(','):xs),error:fieldErrors[key]})
      const field=(item)=>{
        const [key,label,kind,,min,max,description]=item
        const current=Object.hasOwn(raw,key)?raw[key]:baseline[key]
        const id=sectionId+'-'+key,detail=id+'-detail',invalid=fieldErrors[key]
        const inactive=key==='transientRetries'&&!value('customTransient')||
          key==='transientSeconds'&&(!value('customTransient')||!Number(value('transientRetries')))||
          key==='quotaSeconds'&&!Number(value('quotaRetries'))
        const common={id,disabled:disabled||(inactive&&!invalid),'aria-describedby':description||invalid?detail:undefined}
        const control=kind==='bool'
          ?h('button',{...common,type:'button',role:'switch','aria-labelledby':id+'-label','aria-checked':current===true,
            className:'relay-settings-switch',onClick:()=>update(item,!current)},h('span',{'aria-hidden':true,className:'relay-settings-thumb'}))
          :h('input',{...common,type:kind==='text'?'text':'number',value:current,
            ...kind==='text'?{maxLength:512,placeholder:'例如 deepseek-api, local-api'}:{min,max,step:1,inputMode:'numeric'},
            'aria-invalid':invalid?true:undefined,className:'relay-settings-input'+(kind==='num'?' relay-settings-number':''),
            onChange:event=>update(item,event.target.value)})
        return h('div',{key,className:'relay-settings-row','data-relay-wide':kind==='text'?'':undefined},
          h('div',{className:'relay-settings-label'},
            h('label',{htmlFor:id,id:id+'-label',className:'relay-settings-label-text'},label),
            description||invalid?h('div',{id:detail,className:'relay-settings-sub'+(invalid?' relay-settings-error':'')},invalid??description):null),
          control)
      }
      const state=busy?'正在保存…':message?.text??(stale?'设置已在别处更新，当前草稿尚未保存。':
        !ready?(snap?.status==='loading'?'正在加载设置…':'当前设置不可写。'):
          issues?'有设置未通过校验。':changed?changed+' 项更改待保存':'没有未保存的更改')
      const type=!busy&&(message?.type??(stale||issues?'error':''))
      const live=normalizeRelaySettings(snap?.value)
      const customProviders=new Set(live.retryProviders.split(/[,，\n]/).map(x=>x.trim()).filter(Boolean)).size
      const policyHint=!live.enabled||!customProviders||(!live.customTransient&&!live.quotaRetries)
        ?'当前沿用 DSH 或订阅插件的重试策略'
        :customProviders+' 个服务商使用自定义重试'
      const mode=(on,count,secs)=>!value('enabled')||!ids.length||!on?'沿用 DSH 默认设置':
        !Number(count)?'不重试':'最多 '+count+' 次，间隔 '+secs+' 秒'
      const retryTitle=(title,hint)=>h('div',{className:'relay-sources-line relay-retry-title'},
        h('h4',null,title),h('span',{className:'relay-retry-badge'},hint))
      return h('section',{className:'relay-settings','data-dsh-relay-settings':'','aria-label':'断线接力设置'},
        h('style',null,settingsCss),
        h('header',{className:'relay-settings-head'},h('h3',null,'断线接力'),
          h('p',{className:'relay-settings-sub'},'管理输入框入口、失败提示和指定服务商的重试策略。')),
        h('form',{onSubmit:save,noValidate:true,style:{display:'grid',gridTemplateColumns:'minmax(0,1fr)',gap:8,minWidth:0},'aria-busy':busy},
          h('section',{className:'relay-settings-card','aria-labelledby':sectionId+'-basic'},
            h('div',{className:'relay-settings-title'},h('h4',{id:sectionId+'-basic'},'基础设置')),
            ...settingFields.slice(0,4).map(field)),
          h('section',{className:'relay-settings-card'},
            pick('favoriteProviders','常用来源')),
          h('details',{className:'relay-settings-card'},
            h('summary',{className:'relay-settings-summary'},'高级：模型请求重试',
              h('span',{className:'relay-settings-sub',style:{display:'block',paddingInlineStart:12,marginTop:3}},policyHint)),
            pick('retryProviders','重试来源',true),
            configuresRetries?h('p',{className:'relay-settings-title relay-settings-sub'},
              '同一个服务商的重试次数和间隔只在一个插件里设置。若已在其他插件中设置，请从这里取消选择。'):null,
            ids.length?null:h('div',{className:'relay-settings-title relay-settings-sub'},'未选择来源，所有来源都沿用 DSH 默认设置。'),
            h('div',{className:'relay-settings-title'},retryTitle('临时失败时重试',mode(value('customTransient'),value('transientRetries'),value('transientSeconds'))),
              h('p',{className:'relay-settings-sub'},'因网络异常、请求超时或回复中途断开等原因失败时，系统会等待一段时间后自动重试，无需手动重新发送消息。')),
            ...settingFields.slice(6,9).map(field),
            h('div',{className:'relay-settings-title'},retryTitle('额度用完时重试',mode(Number(value('quotaRetries'))>0,value('quotaRetries'),value('quotaSeconds'))),
              h('p',{className:'relay-settings-sub'},'API 或订阅额度耗尽后，系统会按当前重试设置等待并自动重试。若部分「订阅接入插件」已安排重试，接力卡只显示剩余等待时间，不另行重试。')),
            ...settingFields.slice(9,11).map(field)),
          h(PromptEditor,{key:sectionId+'-prompts',value,disabled,fieldErrors,onChange:(key,body)=>update(settingFields.find(x=>x[0]===key),body)}),
          h(SupportDiagnostics,{key:sectionId+'-support',formScope}),
          h('footer',{className:'relay-settings-bar'},
            h('div',{role:'status',className:'relay-settings-message relay-settings-sub'+(type?' relay-settings-'+type:'')},state),
            h('div',{className:'relay-settings-bar-buttons'},
              h('button',{type:'button',className:'relay-settings-action',disabled:busy||!edited,onClick:discard},'放弃更改'),
              h('button',{type:'submit',className:'relay-settings-action relay-settings-primary',
                disabled:disabled||stale||issues>0||changed===0},'保存设置')))))
    }
    const apply=ctx=>{
      ctx.slots.inject('conversation.input.right',()=>ctx.slots.register(
        {name:'conversation.input.right',id:'disconnect-relay',order:24,label:'断线接力'},RelaySlot))
      ctx.inject(['configForms'],fctx=>{
        const forms=fctx.configForms, scope=forms.get('disconnect-relay')
        const render=()=>h(Settings,{formScope:scope})
        fctx.effect(()=>forms.whileServed(['disconnect-relay'],()=>{
          const pluginPage=fctx.slots.inject('plugins.bundle.config',()=>fctx.slots.register(
            {name:'plugins.bundle.config',key:'dsh-disconnect-relay'},render))
          const settingsPage=fctx.slots.inject('settings.section',()=>fctx.slots.register(
            {name:'settings.section',id:'disconnect-relay',order:48,label:()=> '断线接力'},render))
          return ()=>{settingsPage();pluginPage()}
        }), 'disconnect-relay: shared settings')
      })
    }
    return {name:'dsh-disconnect-relay',inject:['slots'],apply}
  },
})
