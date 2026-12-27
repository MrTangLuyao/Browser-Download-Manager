import { filename } from './meta.js'
import { category } from './links.js'

const rt = chrome.runtime
const jobs = new Map()
const host = data => rt.sendMessage({...data, to:'host'})
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const active = j => ['running','pausing'].includes(j.state)
const busy = j => active(j) || ['queued','scheduled','saving','paused'].includes(j.state)
const list = () => Array.from(jobs.values())
const idle = () => cleaning === 0 && !list().some(j => j.state !== 'complete')
let idleTimer, alarm, cleaning=0, simultaneous=2, perSite=2, globalLimit=0

function scheduleIdle() {
  clearTimeout(idleTimer)
  if (idle()) idleTimer = setTimeout(() => host({cmd:'idle'}).catch(()=>{}), jobs.size ? 120000 : 1000)
}

function view(j) {
  const {id, name, state, progress, history, error, downloadId, limit} = j
  return {id, name, state, progress, history, error, downloadId, limit,
    cached:!!j.blob, site:j.host,
    startAt:j.startAt, speedLimit:j.speedLimit, checked:!!j.sha256, category:category(name)}
}

// 一次批量操作只刷新一次面板，每个来源页只显示一个任务。
const changes = new Set(), tabs = new Map()
let lastBadge, first
function notify(j) {
  if (!changes.size) queueMicrotask(flush)
  changes.add(j.id)
  if (j.tab != null) tabs.set(j.tab,j)
}

function flush() {
  const items = list(), running = items.filter(busy)
  const badge = running.length ? String(running.length) : items.some(t => t.state === 'failed') ? '!' : ''
  if (!tabs.size && badge !== lastBadge) host({cmd:'notify',badge}).catch(() => {})
  lastBadge = badge
  for (const [tab,last] of tabs) {
    const t = running.findLast(j=>j.tab===tab && active(j)) || running.findLast(j=>j.tab===tab) || last
    const {received, total, speed} = t.progress
    const removed = jobs.get(t.id)?.tab !== tab
    host({cmd:'notify', badge, tab, pill:{
      id:t.id, state:removed ? 'removed' : t.state, speed,
      percent:total ? Math.floor(received * 100 / total) : null,
      stats:removed ? null : view(t)
    }}).catch(() => {})
  }
  const updates = Array.from(changes,id=>({id,item:jobs.has(id) ? view(jobs.get(id)) : null}))
  tabs.clear()
  changes.clear()
  rt.sendMessage({to:'panel',updates,first}).catch(() => {})
  first = undefined
  scheduleIdle()
}

function add(m, urls) {
  const items = list()
  const existing = new Map(items.filter(busy).map(j=>[j.url,j]))
  const completed = items.filter(j=>j.state==='complete')
  const unique = [...new Set(urls)]
  const count = unique.filter(url=>!existing.has(url)).length
  const excess = jobs.size + count - 150
  if (excess > completed.length) return {error:'任务已满，请先清理任务'}
  if (m.sha256 && unique.some(url=>existing.has(url) && m.sha256.toLowerCase()!==existing.get(url).sha256?.toLowerCase())) {
    return {error:'已有同一链接的任务，请先移除旧任务再指定校验值'}
  }
  for (let i=0; i<excess; i++) remove(completed[i])
  simultaneous = m.simultaneous
  globalLimit = m.globalLimit || 0
  perSite = m.perSite
  let id
  for (const url of unique) {
    const j = existing.get(url) || create(m,url)
    if (m.tab != null && m.tab !== j.tab) {
      if (j.tab != null) notify({...j})
      j.tab = m.tab
    }
    id = j.id
    notify(j)
  }
  pump()
  return {ok:true, id, count}
}

function create(m,url) {
  const id = crypto.randomUUID()
  const {hostname:host,origin} = new URL(url)
  const {speedLimit,sha256,overrideName,maxRetries,folder,sortFiles,saveAs,startAt}=m
  const j = {id, url, suggested:m.suggested, name:overrideName||filename(url, '', m.suggested),
    speedLimit,sha256,overrideName,maxRetries,folder,sortFiles,saveAs,startAt,host,origin,
    limit:m.limit, tab:m.tab, path:'rf-' + id + '.part',
    state:startAt>Date.now()?'scheduled':m.paused?'paused':'queued', history:[], progress:{}}
  jobs.set(id, j)
  return j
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
  const sites = new Map()
  const starting = []
  const running = list().filter(active)
  for (const j of running) sites.set(j.host,(sites.get(j.host)||0)+1)
  let slots = simultaneous - running.length
  for (const j of jobs.values()) {
    if (j.state !== 'queued') continue
    if (j.blob) { save(j); continue }
    if (slots<=0) continue
    const used = sites.get(j.host)||0
    if (used>=perSite) continue
    sites.set(j.host,used+1)
    slots--
    j.state = 'running'
    notify(j)
    starting.push(j)
  }
  distributeRates()
  for (const j of starting) {
    try { start(j) }
    catch { fail(j, '无法启动下载进程，请重试') }
  }
}

// 同站 HTTP/1.1 通常只有六个连接，其他请求可能仍在浏览器里排队。
function siteTraffic(j) {
  const now = Date.now()
  if (now - (j.lastTraffic || 0) < 3000) return
  const peers = list().filter(t=>t.origin===j.origin && t.state==='running')
  const open = peers.reduce((n,t)=>n+(t.progress.open?.filter(Boolean).length || 0),0)
  if (open < 6) return
  for (const t of peers) {
    t.lastTraffic = now
    t.worker.postMessage({type:'siteBusy'})
  }
}

function start(j) {
  if (!j.worker) {
    const w = j.worker = new Worker('transfer.js', {type:'module'})
    w.onmessage = ({data:m}) => {
      if (j.worker !== w || !active(j)) return
      switch (m.type) {
        case 'name': j.name = m.name; break
        case 'progress':
          j.progress = m
          if (m.traffic && m.active) siteTraffic(j)
          if (!m.checking) j.history.push(m.speed)
          if (j.history.length > 30) j.history.shift()
          notify(j)
          break
        case 'paused': paused(j); break
        case 'ready':
          stopWorker(j)
          j.name = m.name
          try { j.blob = URL.createObjectURL(m.file.slice(0, m.file.size, 'application/octet-stream')) }
          catch { return fail(j, '无法读取临时文件，请重新下载') }
          if (j.state === 'pausing') return paused(j)
          save(j)
          pump()
          break
        case 'failed': fail(j, m.error); break
      }
    }
    w.onerror = () => { if (j.worker === w) fail(j, '下载进程异常结束') }
  }
  j.worker.postMessage({type:'start', url:j.url, path:j.path, limit:j.limit, suggested:j.suggested,
    speedLimit:j.applied,sha256:j.sha256,maxRetries:j.maxRetries,overrideName:j.overrideName})
}

function stopWorker(j) {
  j.worker?.terminate()
  j.worker = null
}

function paused(j) {
  j.state = j.resumeAfterPause ? 'queued' : 'paused'
  j.resumeAfterPause = false
  j.progress.speed = 0
  notify(j)
  pump()
}

async function discard(j) {
  stopWorker(j)
  clearTimeout(j.expiry)
  if (j.blob) URL.revokeObjectURL(j.blob)
  j.blob = null
  const path = j.path
  cleaning++
  try {
    for (let i = 0; i <= 7; i++) {
      if (i) await wait(80 * 2 ** (i-1))
      try {
        await (await navigator.storage.getDirectory()).removeEntry(path)
        return
      } catch (err) {
        if (err.name === 'NotFoundError') return
      }
    }
  } finally {
    cleaning--
    scheduleIdle()
  }
}

function fail(j, error) {
  discard(j)
  j.state = 'failed'
  j.progress.speed = 0
  j.error = error
  notify(j)
  queueMicrotask(pump)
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
  notify(j)
  if (j.state !== 'complete') discard(j)
}

function toggle(j, pause) {
  if (j.state === 'pausing') j.resumeAfterPause = !pause
  else if (pause && j.state === 'running') {
    j.state = 'pausing'
    j.worker.postMessage({type:'pause'})
  } else if (pause && j.state === 'queued') j.state = 'paused'
  else if (!pause && j.state === 'paused') j.state = 'queued'
  else return
  notify(j)
}

function control(m) {
  const j = jobs.get(m.id)
  if (m.tab!=null && j?.tab!==m.tab) return {error:'任务已结束'}
  if(m.action==='urls') return {urls:list().filter(x=>!m.ids||m.ids.includes(x.id)).map(x=>x.url)}
  if(m.action==='allPause'||m.action==='allResume'){
    for(const x of jobs.values()) toggle(x,m.action==='allPause')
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
    first = j.id
  }
  if(m.action==='now'&&j.state==='scheduled') j.state='queued'
  if (j.state === 'failed' && (m.action === 'retry' || m.action === 'native') &&
      list().some(x=>x.url===j.url && busy(x))) return {error:'同一链接已有未结束的任务'}
  if (m.action === 'native' && j.state === 'failed' && !j.sha256) return {native:j.url}
  if (m.action === 'remove' && j.state !== 'saving') {
    remove(j)
    pump()
    return {}
  }
  if (m.action === 'pause' || m.action === 'resume') toggle(j,m.action==='pause')
  if (m.action === 'retry' && j.state === 'failed') {
    if (j.blob) { save(j); return {} }
    Object.assign(j, {state:'queued', path:'rf-' + crypto.randomUUID() + '.part',
      history:[], progress:{}, error:'', downloadId:null})
  }
  notify(j)
  pump()
  return {}
}

rt.onMessage.addListener((m, sender, reply) => {
  if (m?.to !== 'engine' || sender.id !== rt.id || sender.tab) return
  try {
    switch (m.cmd) {
      case 'add': reply(add(m,[m.url])); break
      case 'batch': reply(add(m,m.urls)); break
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
