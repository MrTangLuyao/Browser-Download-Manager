globalThis.BDM = (() => {
  const css = `
  .metrics{container:bdm-stats/inline-size;min-width:0;font:13px/1.55 "Segoe UI","Microsoft YaHei UI",sans-serif;color:#e7e7e7;text-align:left;font-variant-numeric:tabular-nums}
  .metrics *{box-sizing:border-box}
  .metrics .file,.metrics .server,.metrics dd,.metrics .line span,.metrics .avg,.metrics .bar button{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .metrics .file{display:block;height:23px;line-height:23px;font-size:15px;font-weight:600;color:#fff;unicode-bidi:plaintext}
  .metrics .server{font-size:12px;line-height:19px;height:19px;color:#b6b6b6;margin:1px 0 10px}
  .metrics .info{display:grid;grid-template-columns:minmax(0,1fr) 35%;gap:14px;align-items:center}
  .metrics dl{display:grid;grid-template-columns:76px minmax(0,1fr);margin:0;line-height:22px}
  .metrics dt{color:#b8b8b8}
  .metrics dd{margin:0}
  .metrics .graph{min-width:0;align-self:end;color:#bcbcbc;font-size:12px}
  .metrics .plot{width:100%;height:57px;display:block;border-radius:6px;background:repeating-linear-gradient(0deg,transparent 0 13px,#ffffff0a 13px 14px),repeating-linear-gradient(90deg,#191919 0 22px,#222 22px 23px)}
  .metrics .scale{display:flex;justify-content:space-between;white-space:nowrap;gap:5px;margin-top:3px}
  .metrics .progress{display:flex;align-items:center;gap:12px;margin:9px 0}
  .metrics .total{flex:1;height:9px;background:#414141;border-radius:3px;overflow:hidden}
  .metrics .total i{height:100%;display:block;background:#1677E5;border-radius:inherit}
  .metrics .percent{width:53px;text-align:right;color:#fff;white-space:nowrap}
  .metrics .bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .metrics .bar button{position:relative;cursor:pointer;background:#383838;color:#eee;border:0;border-radius:8px;font:13px/30px "Microsoft YaHei UI",sans-serif;min-width:60px;max-width:100%;height:30px;padding:0 10px}
  .metrics .bar button:disabled{opacity:.55;cursor:default}
  .metrics .bar button:hover:not(:disabled){background:#454545}
  .metrics .bar .toggle{margin-right:auto;display:flex;align-items:center;justify-content:center;gap:7px}
  .metrics .bar .copy{width:76px}
  .metrics .toggle:after{content:"";width:6px;height:6px;border-left:1px solid;border-top:1px solid;transform:rotate(45deg);margin-top:3px}
  .metrics .toggle[aria-expanded=false]:after{transform:rotate(225deg);margin-top:-3px}
  .metrics .strip{display:flex;gap:1px;height:7px;margin:14px 0 10px;overflow:hidden;border-radius:2px}
  .metrics .strip i{flex:1;background:linear-gradient(to right,#ccc var(--v),#ffffff14 var(--v));border-radius:2px}
  .metrics .table{border-radius:8px;max-height:191px;overflow:auto;scrollbar-width:thin;scrollbar-gutter:stable;background:linear-gradient(#343434 26px,#202020 26px)}
  .metrics .line{display:grid;grid-template-columns:12% 23% 24% 22% 19%;line-height:20px;font-size:12px}
  .metrics .line span{padding:0 8px}
  .metrics .heading{position:sticky;top:0;color:#d5d5d5;background:#343434;line-height:26px}
  .metrics .lines{padding:2px 0 3px}
  .metrics .chunk{display:block;align-self:center;height:5px;margin:0 10px 0 8px;border-radius:2px;overflow:hidden;background:#ffffff14}
  .metrics .chunk:before{content:"";display:block;height:100%;width:var(--v,0%);border-radius:inherit;background:#ccc}
  .metrics [hidden]{display:none!important}
  button>.wave{position:absolute;pointer-events:none;border-radius:50%;background:currentColor;opacity:0}
  @container bdm-stats (max-width:445px){
    .metrics .info{grid-template-columns:minmax(0,1fr)}
    .metrics .graph{display:none}
    .metrics dl{grid-template-columns:68px minmax(0,1fr);line-height:21px}
    .metrics .line{grid-template-columns:36px minmax(0,1fr) minmax(0,1.2fr) 19% 49px}
    .metrics .line span{padding:0 4px}
    .metrics .chunk{margin:0 7px 0 4px}
    .metrics .bar:has(.speedBtn){display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
    .metrics .bar:has(.speedBtn) button{min-width:0;width:100%;padding:0 5px}
    .metrics .bar:has(.speedBtn) .toggle{grid-column:1/-1}
  }
  @container bdm-stats (max-width:344px){
    .metrics .bar{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
    .metrics .bar button{width:100%;min-width:0;padding:0 5px}
    .metrics .line{grid-template-columns:34px minmax(0,1fr) minmax(0,1.2fr) 46px}
    .metrics .line>*:nth-child(4){display:none}
  }
  @container bdm-stats (max-width:240px){
    .metrics .line{grid-template-columns:34px minmax(0,1fr) minmax(0,1.2fr)}
    .metrics .line>*:last-child{display:none}
    .metrics .bar,.metrics .bar:has(.speedBtn){grid-template-columns:minmax(0,1fr)}
  }
  `
  const status={queued:'排队中',scheduled:'定时下载',running:'下载中',paused:'已暂停',pausing:'正在暂停',
    failed:'下载失败',saving:'正在保存',complete:'已保存'}
  const $=(el,s)=>el.querySelector(s)
  const set=(el,text)=>{if(el.textContent!==text)el.textContent=text}
  const latest=new WeakMap()
  const receivedAll=p=>p.checking || (p.total!=null && p.received===p.total && !p.active)
  function restartNotice(p){
    return p?.mode==='single'&&!receivedAll(p)?'单路任务继续时从头下载':''
  }
  function size(n){
    if(n==null)return '未知'
    let i=0
    while(n>=1024&&i<4){n/=1024;i++}
    return n.toFixed(!i||n>=100?0:i>=3?2:1)+' '+['B','KB','MB','GB','TB'][i]
  }
  function duration(t){
    if(!Number.isFinite(t)||t<0)return '估算中'
    if(t<60)return Math.max(1,Math.ceil(t))+' 秒'
    if(t<3600)return Math.floor(t/60)+' 分 '+Math.floor(t%60)+' 秒'
    return Math.floor(t/3600)+' 小时 '+Math.floor(t/60%60)+' 分'
  }
  function plot(canvas,data=[]){
    const g=canvas.getContext('2d')
    if(!g)return
    const w=canvas.width,h=canvas.height
    g.clearRect(0,0,w,h)
    const samples=data.slice(-30)
    const step=w/29,peak=Math.max(...samples,1)*1.1
    g.beginPath()
    samples.forEach((v,i)=>g.lineTo(w-(samples.length-1-i)*step,h-3-(h-6)*v/peak))
    g.lineWidth=2.5
    g.lineJoin='round'
    g.strokeStyle='#66aaff'
    g.stroke()
  }
  function create(){
    const root=document.createElement('div')
    root.className='metrics'
    root.innerHTML='<div class="file"></div><div class="server"></div>'+
      '<div class="info"><dl><dt>状态</dt><dd class="state"></dd><dt>文件大小</dt><dd class="size"></dd>'+
      '<dt>已下载</dt><dd class="amount"></dd><dt>传输速度</dt><dd class="speed"></dd>'+
      '<dt>剩余时间</dt><dd class="eta"></dd><dt>断点续传</dt><dd class="resume"></dd></dl>'+
      '<div class="graph"><canvas class="plot" width="360" height="114" aria-label="速度曲线"></canvas>'+
      '<div class="scale"><span>平均速度</span><span class="avg"></span></div></div></div>'+
      '<div class="progress"><div class="total" role="progressbar" aria-label="总进度"><i></i></div><span class="percent"></span></div>'+
      '<div class="bar"><button type="button" class="toggle" aria-expanded="true">连接详情</button></div>'+
      '<div class="connections"><div class="strip" title="文件各位置的下载进度"></div><div class="table">'+
      '<div class="line heading"><span>连接</span><span>已下载</span><span>速度</span><span>分段进度</span><span>状态</span></div>'+
      '<div class="lines"></div></div></div>'
    const toggle=$(root,'.toggle'),details=$(root,'.connections')
    const expand=open=>{
      details.hidden=!open
      toggle.setAttribute('aria-expanded',String(open))
      if(open&&latest.has(root))renderConnections(root,latest.get(root))
    }
    // 首次展示时决定是否收起。进度刷新和窗口尺寸变化不覆盖用户的选择。
    if(matchMedia('(max-width:490px), (max-height:460px)').matches)expand(false)
    toggle.onclick=()=>expand(details.hidden)
    return root
  }
  function render(root,j){
    const p=j.progress||{}, paused=j.state==='paused',single=p.mode==='single',multi=p.mode==='multi'
    const write=(key,text)=>{
      const el=$(root,'.'+key)
      set(el,text)
      if(el.title!==text)el.title=text
    }
    write('file',j.name)
    write('server',j.site)
    const finished=receivedAll(p)
    const open=p.open?.filter(Boolean).length ?? p.active
    const receiving=open===p.active?'正在接收数据，'+open+' 路请求':open+' 路接收，'+(p.active-open)+' 路等待'
    const detail=p.checking?(paused?'校验已暂停 ':'正在校验 ')+size(p.verified):finished?'下载完成':!single&&!multi?'检查链接':
      (single?'单路下载':open?receiving:'正在连接')+(p.retries?'，重试 '+p.retries+' 次':'')
    write('state',j.state==='running'||(paused&&p.checking)?detail:status[j.state])
    write('size',size(p.total))
    write('amount',size(p.received||0))
    write('speed',size(p.speed||0)+'/s')
    write('avg',size(p.average||0)+'/s')
    const failed=j.state==='failed'
    write('eta',failed?'已停止':paused?'已暂停':p.checking?'校验中':finished?'已完成':p.total&&p.speed?duration((p.total-p.received)/p.speed):'估算中')
    write('resume',failed?(j.cached?'可重新保存':'需重新下载'):p.checking?'可继续校验':finished?'无需续传':single?'不支持，继续时从头下载':multi?'支持':'检测中')
    const percent=finished?'100.0':p.total?Math.min(99.9,(p.received||0)/p.total*100).toFixed(1):null
    write('percent',percent==null?'未知':percent+'%')
    $(root,'.total i').style.width=(percent||0)+'%'
    if(percent!=null)$(root,'.total').setAttribute('aria-valuenow',percent)
    else $(root,'.total').removeAttribute('aria-valuenow')
    plot($(root,'.plot'),j.history)
    latest.set(root,j)
    if(!$(root,'.connections').hidden)renderConnections(root,j)
  }
  function renderConnections(root,j) {
    const p=j.progress||{},paused=j.state==='paused'
    const finished=receivedAll(p)
    const n=p.mode==='single'?1:j.limit
    const strip=$(root,'.strip'),map=p.map||[]
    if(strip.children.length!==map.length)strip.replaceChildren(...map.map(()=>document.createElement('i')))
    map.forEach((v,i)=>strip.children[i].style.setProperty('--v',v+'%'))
    const lines=$(root,'.lines')
    if(lines.children.length!==n)lines.replaceChildren(...Array.from({length:n},(_,i)=>{
      const d=document.createElement('div')
      d.className='line'
      d.innerHTML='<span>'+(i+1)+'</span><span></span><span></span><i class="chunk"></i><span></span>'
      return d
    }))
    for(let i=0;i<n;i++){
      const row=lines.children[i].children
      const stopped=j.state==='failed'&&!finished
      const done=finished ? p.counts?.[i]>0||n===1 : !stopped&&!paused&&!p.busy?.[i]&&!p.open?.[i]&&p.counts?.[i]>0
      set(row[1],size(p.counts?.[i]||0))
      set(row[2],size(paused||done?0:p.rates?.[i]||0)+'/s')
      row[3].style.setProperty('--v',done?'100%':Math.round((p.lanes?.[i]||0)*100)+'%')
      set(row[4],done?'已完成':stopped?'已停止':paused?'已暂停':p.open?.[i]?'接收中':p.busy?.[i]?'等待中':'空闲')
    }
  }
  function ripple(root){
    root.addEventListener('pointerdown',e=>{
      const b=e.target.closest('button')
      if(!b||b.disabled||matchMedia('(prefers-reduced-motion: reduce)').matches)return
      const r=b.getBoundingClientRect(),d=Math.hypot(r.height,r.width)*2
      const wave=document.createElement('i')
      wave.className='wave'
      Object.assign(wave.style,{width:d+'px',height:d+'px',left:e.clientX-r.left-d/2+'px',top:e.clientY-r.top-d/2+'px'})
      b.append(wave)
      wave.animate([{transform:'scale(0)',opacity:.25},{transform:'scale(1)',opacity:0}],{duration:380,easing:'ease-out'}).onfinish=()=>wave.remove()
    })
  }
  return {css,status,size,create,render,ripple,restartNotice}
})()
