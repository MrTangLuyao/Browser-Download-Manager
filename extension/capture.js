(() => {
  const ask = data => chrome.runtime.sendMessage({...data, to:'host'})
  let auto = false, box, mini, label, speed, ring, hideTimer, last, hidden, pop, metrics, latest, floating=true, skip=[], types=[], pause, cancel, confirmTimer
  const direct = /\.(?:zip|7z|rar|tar|gz|bz2|xz|tgz|zst|iso|img|bin|dmg|pkg|deb|rpm|apk|msi|exe|msix|whl|cab|vhdx?|ova|vmdk|crx|jar|gguf|safetensors)$/i

  ask({cmd:'prefs'}).then(config).catch(() => {})
  window.addEventListener('pageshow', e => {
    if (e.persisted && chrome.runtime?.id) {
      auto=false
      dismiss()
      ask({cmd:'prefs'}).then(config).catch(() => {})
    }
  })

  window.addEventListener('click', e => {
    if (!auto || !chrome.runtime?.id || !e.isTrusted || e.defaultPrevented ||
        e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
    const link = e.composedPath().find(x => x instanceof HTMLAnchorElement || x instanceof HTMLAreaElement)
    if (!link || !link.getAttribute('href')?.trim() || link.hasAttribute('onclick') || link.onclick ||
        !/^https?:$/.test(link.protocol) || link.username || link.password ||
        link.hasAttribute('data-bdm-ignore') || link.href.includes('#') || /\.user\.js$/i.test(link.pathname) ||
        (!link.hasAttribute('download') && !direct.test(link.pathname) && !types.some(x=>link.pathname.toLowerCase().endsWith('.'+x)))) return
    if (link.hostname === 'github.com' && link.pathname.includes('/blob/')) return
    if (skip.some(x=>[location.hostname,link.hostname].some(h=>h===x||h.endsWith('.'+x)))) return
    e.preventDefault()
    const url = link.href
    const suggested = link.download
    function fallback() {
      const a = document.createElement('a')
      a.href = url
      if (link.hasAttribute('download')) a.download = suggested
      a.target = link.target
      a.rel = 'noopener'
      a.click()
    }
    ask({cmd:'capture', url, suggested}).then(r => { if (!r?.ok) fallback() }, fallback)
  })


  function config(p) {
    auto=p.auto
    floating=p.floating
    const split=s=>String(s||'').toLowerCase().split(/[\s,，]+/).map(x=>x.replace(/^\./,'')).filter(Boolean)
    skip=split(p.skip)
    types=split(p.types)
    if(!floating) dismiss()
  }

  function resetCancel(){
    clearTimeout(confirmTimer)
    if(!cancel)return
    cancel.textContent='取消'
    delete cancel.dataset.confirm
  }

  function collapse(){
    resetCancel()
    if(!pop)return
    pop.hidden=true
    mini.hidden=false
  }

  function dismiss(){
    clearTimeout(hideTimer)
    collapse()
    box?.remove()
  }

  function mount() {
    box=document.createElement('div')
    box.style.cssText='all:initial!important;position:fixed!important;right:min(18px,4vw)!important;bottom:min(20px,4dvh)!important;z-index:2147483647!important;display:block!important;width:max-content!important;height:auto!important;direction:ltr!important;unicode-bidi:isolate!important'
    const shadow=box.attachShadow({mode:'closed'})
    shadow.innerHTML='<style>'+BDM.css+`
      :host::before,:host::after{display:none!important;content:none!important}
      *{box-sizing:border-box}
      section,aside{font:14px "Segoe UI","Microsoft YaHei UI",sans-serif;background:#191919f5;color:white;border-radius:12px;box-shadow:0 3px 18px #0003;color-scheme:dark;direction:ltr}
      aside{display:flex;align-items:center;width:min(216px,92vw);height:36px;padding:0 4px}
      button{position:relative;overflow:hidden;border:0;border-radius:8px;background:none;color:inherit;cursor:pointer;font:inherit;height:30px;padding:0 9px}
      button:hover{background:#ffffff12}
      aside button{display:flex;align-items:center;gap:8px;font-size:13px;font-variant-numeric:tabular-nums}
      aside button:first-child{flex:1;min-width:0}
      aside span{white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
      aside .rate{margin-left:auto;color:#ddd}
      i.ring{flex:none;background:conic-gradient(#1677E5 var(--p,0%),#fff3 0);width:17px;height:17px;border-radius:50%;mask:radial-gradient(transparent 48%,black 52%)}
      section{width:min(552px,92vw);max-height:92dvh;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;background:#262626;box-shadow:0 5px 28px #0004}
      header{position:sticky;top:0;z-index:1;font-size:13px;line-height:36px;text-align:left;padding-left:17px;background:#303030}
      header button{position:absolute;right:5px;top:3px}
      .metrics{margin:13px 18px 16px}
      .metrics .bar .cancel{min-width:76px}
      svg{width:16px;height:16px;display:block}
      [hidden]{display:none!important}
      @media(max-width:550px),(max-height:550px){.metrics{margin:12px}.metrics .table{max-height:clamp(84px,calc(92dvh - 378px),191px)}}
      </style><aside><button title="下载统计"><i class="ring"></i><span></span><span class="rate"></span></button><button aria-label="隐藏进度"></button></aside>
      <section hidden><header>BDM 下载进度<button aria-label="收起"></button></header></section>`
    mini=shadow.querySelector('aside')
    pop=shadow.querySelector('section')
    label=mini.querySelector('span')
    speed=mini.querySelector('.rate')
    ring=mini.querySelector('.ring')
    metrics=BDM.create()
    pop.append(metrics)
    BDM.ripple(shadow)
    const [expand,hide]=mini.querySelectorAll('button')
    const close=pop.querySelector('header button')
    const manage=document.createElement('button')
    manage.textContent='管理下载'
    pause=document.createElement('button')
    cancel=document.createElement('button')
    cancel.className='cancel'
    cancel.textContent='取消'
    metrics.querySelector('.bar').append(manage,pause,cancel)
    pause.onclick=e=>{
      if(e.isTrusted)ask({cmd:'inline',id:last,action:latest.state==='paused'?'resume':'pause'}).catch(()=>{})
    }
    cancel.onclick=e=>{
      if(!e.isTrusted)return
      if(cancel.dataset.confirm===last){
        ask({cmd:'inline',id:last,action:'remove'}).catch(()=>{})
        return
      }
      cancel.dataset.confirm=last
      cancel.textContent='确认取消'
      confirmTimer=setTimeout(resetCancel,3000)
    }
    hide.innerHTML=close.innerHTML='<svg viewBox="0 0 16 16"><path d="m2 2 12 12M2 14 14 2" stroke="currentColor" stroke-width="1.7"/></svg>'
    expand.onclick=()=>{
      if(!['running','pausing','paused','queued'].includes(latest?.state))return ask({cmd:'show'}).catch(()=>{})
      mini.hidden=true
      pop.hidden=false
      BDM.render(metrics,latest)
      close.focus({preventScroll:true})
    }
    hide.onclick=()=>{hidden=last;dismiss()}
    function closeDetails(){
      collapse()
      expand.focus({preventScroll:true})
    }
    close.onclick=closeDetails
    manage.onclick=e=>{if(e.isTrusted)ask({cmd:'show'}).catch(()=>{})}
    shadow.addEventListener('keydown',e=>{
      if(e.key==='Enter'&&e.repeat&&e.target.closest('button'))e.preventDefault()
      if(e.key==='Escape'&&!pop.hidden){
        e.preventDefault()
        closeDetails()
      }
    })
    for(const type of ['keydown','keyup','keypress','click'])shadow.addEventListener(type,e=>e.stopPropagation())
  }

  chrome.runtime.onMessage.addListener(m=>{
    if(m.kind==='config')config(m.prefs)
    if(m.kind!=='pill'||!floating||!document.documentElement)return
    if(m.state==='removed'&&m.id!==last)return
    // 当前任务结束后，调度器可能重新选中此前被隐藏的任务。
    if(hidden===m.id){
      if(box?.isConnected)dismiss()
      return
    }
    clearTimeout(hideTimer)
    if(m.state==='removed')return dismiss()
    if(!box)mount()
    if(m.id!==last)resetCancel()
    latest=m.stats
    last=m.id
    const caption=m.state==='paused'?'继续':'暂停'
    if(pause.textContent!==caption)pause.textContent=caption
    pause.disabled=m.state==='pausing'
    pause.title=BDM.restartNotice(latest?.progress)
    const done=['failed','complete'].includes(m.state)
    if(!pop.hidden) {
      if(latest&&['running','paused','pausing','queued'].includes(m.state))BDM.render(metrics,latest)
      else collapse()
    }
    const running=m.state==='running'&&!latest?.progress?.checking
    label.textContent=running?(m.percent==null?'下载中':m.percent+'%'):m.state==='running'?'校验中':
      m.state==='paused'&&latest?.progress?.checking?'校验已暂停':BDM.status[m.state]
    speed.textContent=running?(m.speed?BDM.size(m.speed)+'/s':'正在连接'):''
    ring.style.setProperty('--p',(m.state==='complete'?100:(m.percent??0))+'%')
    if(!box.isConnected)document.documentElement.append(box)
    if(done)hideTimer=setTimeout(dismiss,m.state==='complete'?2300:7500)
  })
})()
