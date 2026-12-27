(() => {
  const ask = data => chrome.runtime.sendMessage({...data, to:'host'})
  let auto = true, box, label, ring, hideTimer, last, hidden, pop, metrics, latest, floating=true, skip=[], types=[], pause, cancel, confirmTimer
  const direct = /\.(?:zip|7z|rar|tar|gz|bz2|xz|tgz|zst|iso|img|bin|dmg|pkg|deb|rpm|apk|msi|exe|msix|whl|cab|vhdx?|ova|vmdk|crx|jar|gguf|safetensors)$/i

  ask({cmd:'prefs'}).then(config).catch(() => {})
  window.addEventListener('pageshow', e => {
    if (e.persisted && chrome.runtime?.id) {
      box?.remove()
      ask({cmd:'prefs'}).then(config).catch(() => {})
    }
  })

  window.addEventListener('click', e => {
    if (!auto || !chrome.runtime?.id || !e.isTrusted || e.defaultPrevented ||
        e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
    const link = e.composedPath().find(x => x instanceof HTMLAnchorElement)
    if (!link || !link.getAttribute('href')?.trim() || link.hasAttribute('onclick') ||
        !/^https?:$/.test(link.protocol) || link.username || link.password ||
        link.hasAttribute('data-bdm-ignore') || link.href.includes('#') ||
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
    if(!floating) box?.remove()
  }

  function mount() {
    box=document.createElement('div')
    box.style.cssText='all:initial!important;position:fixed!important;right:18px!important;bottom:20px!important;z-index:2147483647!important;display:block!important;width:max-content!important;height:auto!important'
    const shadow=box.attachShadow({mode:'closed'})
    shadow.innerHTML='<style>'+BDM.css+
      'section,aside{font:14px Arial,"Microsoft YaHei",sans-serif;background:rgba(22,22,22,.89);color:white;border-radius:8px;box-shadow:0 2px 16px #0002;direction:ltr}'+
      'aside{display:flex;align-items:center;height:35px;padding:0 4px}button{position:relative;overflow:hidden;border:0;border-radius:5px;background:none;color:inherit;cursor:pointer;font:inherit;height:31px;padding:0 10px}button:hover{background:#ffffff12}'+
      'aside button{display:flex;align-items:center;gap:8px;font-size:13px}aside span{white-space:pre}i.ring{background:conic-gradient(#1677E5 var(--p,0%),#fff3 0);width:17px;height:17px;border-radius:50%;mask:radial-gradient(transparent 48%,black 52%)}'+
      'section{width:min(552px,calc(100vw - 32px));max-height:calc(100vh - 42px);overflow:auto;background:#262626;box-shadow:0 5px 28px #0004}header{font-size:13px;line-height:36px;text-align:left;padding-left:17px;background:#303030;position:relative}'+
      'header button{position:absolute;right:5px;top:2px}.metrics{margin:13px 18px 16px}'+
      'svg{width:16px;height:16px;display:block}[hidden]{display:none!important}@media(max-width:550px){.metrics{margin:12px}}'+
      '</style><aside><button title="下载统计"><i class="ring"></i><span></span></button><button aria-label="隐藏进度"></button></aside>'+
      '<section hidden><header>BDM 下载进度<button aria-label="收起"></button></header><footer><button>管理下载</button></footer></section>'
    const mini=shadow.querySelector('aside')
    pop=shadow.querySelector('section')
    label=mini.querySelector('span')
    ring=mini.querySelector('.ring')
    metrics=BDM.create()
    pop.insertBefore(metrics,pop.lastElementChild)
    BDM.ripple(shadow)
    const [expand,hide,collapse]=shadow.querySelectorAll('button')
    const manage=pop.querySelector('footer button')
    pause=document.createElement('button')
    cancel=document.createElement('button')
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
      clearTimeout(confirmTimer)
      confirmTimer=setTimeout(()=>{cancel.textContent='取消';cancel.dataset.confirm=''},3000)
    }
    hide.innerHTML=collapse.innerHTML='<svg viewBox="0 0 16 16"><path d="m2 2 12 12M2 14 14 2" stroke="currentColor" stroke-width="1.7"/></svg>'
    expand.onclick=()=>{
      if(!['running','pausing','paused'].includes(latest?.state)) return ask({cmd:'show'})
      mini.hidden=true
      pop.hidden=false
      BDM.render(metrics,latest)
    }
    hide.onclick=()=>{hidden=last;box.remove()}
    collapse.onclick=()=>{pop.hidden=true;mini.hidden=false}
    manage.onclick=e=>{if(e.isTrusted)ask({cmd:'show'}).catch(()=>{})}
  }

  chrome.runtime.onMessage.addListener(m=>{
    if(m.kind==='config')config(m.prefs)
    if(m.kind!=='pill'||!floating||!document.documentElement||hidden===m.id)return
    if(m.state==='removed'&&m.id!==last)return
    clearTimeout(hideTimer)
    if(m.state==='removed')return box?.remove()
    if(!box)mount()
    latest=m.stats
    last=m.id
    pause.textContent=m.state==='paused'?'继续':'暂停'
    pause.disabled=m.state==='pausing'
    const done=['failed','complete'].includes(m.state)
    if(!pop.hidden) {
      if(['running','paused','pausing','queued'].includes(m.state))BDM.render(metrics,latest)
      else {pop.hidden=true;pop.parentNode.querySelector('aside').hidden=false}
    }
    label.textContent=m.state!=='running' ? BDM.status[m.state] :
      latest.progress?.checking ? '校验中' :
      [m.percent==null?'':m.percent+'%',m.speed?BDM.size(m.speed)+'/s':'正在连接'].join('   ').trim()
    ring.style.setProperty('--p',(m.state==='complete'?100:(m.percent??0))+'%')
    if(!box.isConnected)document.documentElement.append(box)
    if(done)hideTimer=setTimeout(()=>box.remove(),m.state==='complete'?2300:7500)
  })
})()
