import { filename } from './meta.js'
import { category } from './links.js'

const rt = chrome.runtime
const jobs = new Map()
const host = data => rt.sendMessage({...data, to:'host'})
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const active = j => ['running','pausing'].includes(j.state)
const busy = j => active(j) || ['queued','scheduled','saving','paused','stopping'].includes(j.state)
const list = () => Array.from(jobs.values())
const idle = () => !list().some(j => j.state !== 'complete')
let idleTimer, alarm, simultaneous=2, perSite=2, globalLimit=0

function view(j) {
  const {id, name, state, progress, history, error, downloadId, limit} = j
  return {id, name, state, progress, history, error, downloadId, limit,
    averages:j.averages, cached:!!j.blob, site:new URL(j.url).hostname,
    startAt:j.startAt, speedLimit:j.speedLimit, checked:!!j.sha256, category:category(name)}
}

function notify(j, removed = false) {
  if (!removed && !jobs.has(j.id)) return
  const items = list()
  const running = items.filter(busy)
  const errors = items.some(t => t.state === 'failed')
  const badge = running.length ? String(running.length) : errors ? '!' : ''
  const current = running.filter(t => t.tab === j.tab).at(-1)
  const t = current || j
  const {received, total, speed} = t.progress
  host({cmd:'notify', badge, tab:j.tab,
    pill:{id:t.id, state:removed && !current ? 'removed' : t.state,
      speed, percent:total ? Math.floor(received * 100 / total) : null,
      stats:t.tab == null ? null : view(t)}
  }).catch(() => {})
  if (!removed || !jobs.has(j.id)) {
    rt.sendMessage({to:'panel', id:j.id, item:removed ? null : view(j)}).catch(() => {})
  }
  clearTimeout(idleTimer)
  if (idle()) idleTimer = setTimeout(() => host({cmd:'idle'}), jobs.size ? 120000 : 1000)
}

function add(m) {
  const existing = list().find(j => j.url === m.url && busy(j))
  if (existing) {
    if (m.sha256 && m.sha256.toLowerCase()!==existing.sha256?.toLowerCase()) {
      return {error:'已有同一链接的任务，请先移除旧任务再指定校验值'}
    }
    if (m.tab != null && m.tab !== existing.tab) {
      const old = existing.tab
      existing.tab = m.tab
      if (old != null) notify({...existing, tab:old}, true)
    }
    notify(existing)
    return {ok:true, id:existing.id}
  }
  if (jobs.size >= 150) {
    const old = list().find(j => j.state === 'complete')
    if (old) remove(old)
    else return {error:'任务已满，请先清理任务'}
  }
  const id = crypto.randomUUID()
  simultaneous = m.simultaneous
  globalLimit = m.globalLimit || 0
  perSite = m.perSite
  const {speedLimit,sha256,overrideName,maxRetries,folder,sortFiles,saveAs,startAt}=m
  const j = {id, url:m.url, suggested:m.suggested, name:overrideName||filename(m.url, '', m.suggested),
    speedLimit,sha256,overrideName,maxRetries,folder,sortFiles,saveAs,startAt,host:new URL(m.url).hostname,
    limit:m.limit, tab:m.tab, path:'rf-' + id + '.part',
    state:startAt>Date.now()?'scheduled':m.paused?'paused':'queued', history:[], averages:[], progress:{}}
  jobs.set(id, j)
  notify(j)
  pump()
  return {ok:true, id}
}

function distributeRates() {
  const running=list().filter(active).sort((a,b)=>(a.speedLimit||Infinity)-(b.speedLimit||Infinity))
  let left=globalLimit
  running.forEach((j,i)=>{
    const cap=globalLimit?Math.min(j.speedLimit||Infinity,left/(running.length-i)):j.speedLimit
    left-=cap
    if(j.worker&&j.applied!==cap)j.worker.postMessage({type:'speed',speedLimit:cap})
    j.applied=cap
  })
}

function pump() {
  clearTimeout(alarm)
  let next=Infinity
  for (const j of jobs.values()) {
    if(j.state!=='scheduled') continue
    if(j.startAt<=Date.now()){j.state='queued';notify(j)}
    else next=Math.min(next,j.startAt)
  }
  if(next!==Infinity) alarm=setTimeout(pump,Math.min(2147483640,Math.max(1,next-Date.now())))
  let slots = simultaneous - list().filter(active).length
  for (const j of jobs.values()) {
    if (slots<=0) break
    if (j.state !== 'queued' || list().filter(x=>x.host===j.host && active(x)).length>=perSite) continue
    slots--
    j.state = 'running'
    notify(j)
    if (!j.worker) {
      const w = j.worker = new Worker('transfer.js', {type:'module'})
      w.onmessage = ({data:m}) => {
        if (j.worker !== w || !active(j)) return
        switch (m.type) {
          case 'name': j.name = m.name; break
          case 'progress':
            j.progress = m
            j.history.push(m.speed)
            j.averages.push(m.average)
            if (j.averages.length > 90) j.averages.shift()
            if (j.history.length > 90) j.history.shift()
            notify(j)
            break
          case 'paused':
            j.state = 'paused'
            j.progress.speed = 0
            notify(j)
            pump()
            break
          case 'ready':
            stopWorker(j)
            j.name = m.name
            j.blob = URL.createObjectURL(m.file.slice(0, m.file.size, 'application/octet-stream'))
            save(j)
            pump()
            break
          case 'failed': fail(j, m.error); break
        }
      }
      w.onerror = () => { if (j.worker === w) fail(j, '下载进程异常结束') }
    }
    j.applied=j.speedLimit
    j.worker.postMessage({type:'start', url:j.url, path:j.path, limit:j.limit, suggested:j.suggested,
      speedLimit:j.applied,sha256:j.sha256,maxRetries:j.maxRetries,overrideName:j.overrideName})
  }
  distributeRates()
}

function stopWorker(j) {
  j.worker?.terminate()
  j.worker = null
}

async function discard(j) {
  stopWorker(j)
  clearTimeout(j.expiry)
  if (j.blob) URL.revokeObjectURL(j.blob)
  j.blob = null
  const path = j.path
  for (let i = 0; i < 6; i++) {
    try {
      await (await navigator.storage.getDirectory()).removeEntry(path)
      return
    } catch (err) {
      if (err.name === 'NotFoundError') return
      await wait(80 * 2 ** i)
    }
  }
}

async function fail(j, error) {
  j.state = 'stopping'
  await discard(j)
  if (!jobs.has(j.id)) return
  j.state = 'failed'
  j.error = error
  notify(j)
  pump()
}

function saveFailed(j) {
  j.state = 'failed'
  j.error = '保存失败，30 分钟内可重新保存'
  j.expiry = setTimeout(() => {
    if (j.state !== 'failed') return
    discard(j)
    j.error = '临时文件已清理，请重新下载'
    notify(j)
  }, 1800000)
  notify(j)
}

async function save(j) {
  clearTimeout(j.expiry)
  j.state = 'saving'
  j.downloadId = null
  j.progress.speed = 0
  j.error = ''
  notify(j)
  try {
    const result = await host({cmd:'export', name:j.name, url:j.blob,
      folder:j.folder,category:j.sortFiles?category(j.name):'',saveAs:j.saveAs})
    if (result?.id == null) throw new Error(result?.error || '浏览器未接受文件')
    j.downloadId = result.id
    // The completion event can precede the download ID for small files.
    while (j.state === 'saving' && j.downloadId === result.id) {
      const item = await host({cmd:'check', id:result.id}).catch(() => null)
      if (item?.state && item.state !== 'in_progress') {
        saved(result.id, item.state, item.error)
        break
      }
      await wait(4000)
    }
  } catch {
    if (j.state === 'saving') saveFailed(j)
  }
}

async function saved(id, state, error) {
  const j = list().find(t => t.downloadId === id && t.state === 'saving')
  if (!j) return
  if (state === 'interrupted') {
    if (error === 'USER_CANCELED') return remove(j)
    if (['FILE_FAILED','FILE_ACCESS_DENIED','FILE_NO_SPACE','FILE_TRANSIENT_ERROR','FILE_NAME_TOO_LONG'].includes(error)) return saveFailed(j)
    return fail(j, '浏览器保存中断，请检查下载列表与磁盘空间')
  }
  if (state !== 'complete') return
  j.state = 'complete'
  notify(j)
  await discard(j)
}

function remove(j) {
  jobs.delete(j.id)
  notify(j, true)
  discard(j)
  pump()
}

function control(m) {
  const j = jobs.get(m.id)
  if (m.tab!=null && j?.tab!==m.tab) return {error:'任务已结束'}
  if(m.action==='urls') return {urls:list().filter(x=>!m.ids||m.ids.includes(x.id)).map(x=>x.url)}
  if(m.action==='allPause'||m.action==='allResume'){
    for(const x of jobs.values()){
      if(m.action==='allPause'){
        if(x.state==='running'){x.state='pausing';x.worker.postMessage({type:'pause'})}
        else if(x.state==='queued') x.state='paused'
        else continue
      }else if(x.state==='paused') x.state='queued'
      else continue
      notify(x)
    }
    pump()
    return {}
  }
  if (m.action === 'clear') {
    for (const x of list()) if (x.state === 'complete') remove(x)
    return {}
  }
  if (!j) return {error:'任务已结束'}
  if(m.action==='speed' && Number.isInteger(m.value) && m.value>=0 && m.value<=1048576) {
    j.speedLimit=m.value
  }
  if(m.action==='first'&&j.state==='queued'){
    const rest=list().filter(t=>t!==j)
    jobs.clear()
    jobs.set(j.id,j)
    for(const t of rest) jobs.set(t.id,t)
  }
  if(m.action==='now'&&j.state==='scheduled') j.state='queued'
  if (m.action === 'native' && j.state === 'failed') return {native:j.url}
  if (m.action === 'remove' && !['saving','stopping'].includes(j.state)) {
    remove(j)
    return {}
  }
  if (m.action === 'pause') {
    if (j.state === 'running') {
      j.state = 'pausing'
      j.worker.postMessage({type:'pause'})
    } else if (j.state === 'queued') j.state = 'paused'
  }
  if (m.action === 'resume' && j.state === 'paused') j.state = 'queued'
  if (m.action === 'retry' && j.state === 'failed') {
    if (j.blob) { save(j); return {} }
    Object.assign(j, {state:'queued', path:'rf-' + crypto.randomUUID() + '.part',
      history:[], averages:[], progress:{}, error:'', downloadId:null})
  }
  notify(j)
  pump()
  return {}
}

rt.onMessage.addListener((m, sender, reply) => {
  if (m?.to !== 'engine' || sender.id !== rt.id || sender.tab) return
  try {
    switch (m.cmd) {
      case 'add': reply(add(m)); break
      case 'control': reply(control(m)); break
      case 'config':
        simultaneous=m.prefs.simultaneous
        globalLimit=m.prefs.globalLimit||0
        perSite=m.prefs.perSite
        pump()
        reply({})
        break
      case 'list': reply({items:list().map(view)}); break
      case 'saved': saved(m.downloadId, m.state, m.error); reply({}); break
      case 'idle':
        if (idle()) rt.sendMessage({to:'panel',reset:true}).catch(() => {})
        reply({idle:idle()})
        break
    }
  } catch (e) { reply({error:e.message}) }
})
