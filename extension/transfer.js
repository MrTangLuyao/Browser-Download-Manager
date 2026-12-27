import { cleanName, filename } from './meta.js'
import { Sha256 } from './sha256.js'

const MiB = 1048576
const bins = 72
const timeout = 30000
const fatal = message => Object.assign(new Error(message), { hard: true })
const changed = () => fatal('文件版本或分段支持已变化，请重新下载')
const invalid = () => fatal('服务器返回的分段与请求不符，已停止合并')
let job, file, writer, group, output, source, validator, total = null, received = 0
let cursor = 0, queued = [], limit, retries = 0, active = 0, running = false
let mode = 'probe', nextSize, cooldown = 0, lastIncrease = 0
let siteBusyAt = 0, traffic = false, reschedule = false
let slotChange
let previous, speed = 0
let elapsedMs = 0
let assembled = false, checking = false, verified = 0, hash
let bytesPerMs = 0, budget = 0, updated = 0, throttleTimer
const waiting = []
let counters, rates
const samples = []
const coverage = new Float64Array(bins)
const routes = new Map()

self.onmessage = ({ data }) => {
  if (data.type === 'pause') {
    reschedule = false
    group?.abort()
  }
  if (data.type === 'siteBusy') siteBusyAt = performance.now()
  if (data.type === 'speed') setSpeed(data.speedLimit)
  if (data.type === 'start' && !running) {
    job = data
    counters ??= new Float64Array(job.limit)
    rates ??= new Float64Array(job.limit)
    job.maxRetries = Number.isInteger(data.maxRetries) ? Math.min(8, Math.max(0, data.maxRetries)) : 3
    run()
  }
}

// 同一个任务的所有请求共用一份额度。网络停顿后最多攒下 250 毫秒的额度。
function setSpeed(kib, initial = false) {
  const next = Number.isFinite(kib) && kib > 0 ? kib * 1024 / 1000 : 0
  if (!initial && next === bytesPerMs) return
  const now = performance.now()
  const slower = next && (!bytesPerMs || next < bytesPerMs)
  budget = initial || !next ? 0 : budget + (now-updated)*bytesPerMs
  updated = now
  bytesPerMs = next
  if (!initial && slower && mode === 'multi' && !group.signal.aborted && routes.size) {
    let outstanding = 0
    for (const p of routes.values()) outstanding += p.end-p.at
    // 仅在大幅降速时重新分配尚未写入的区间，小幅调速保留原连接。
    if (outstanding > 2 * readAhead() * laneLimit()) {
      reschedule = true
      group.abort()
      return
    }
  }
  distribute()
  wakeLanes()
}

// 限速时按每路约 48 KB/s 分配请求，避免脚本管理器一次预读数十个大分段。
function laneLimit() {
  return bytesPerMs ? Math.min(limit, Math.ceil(bytesPerMs * 1000 / (48 * 1024))) : limit
}

function readAhead() {
  return bytesPerMs ? Math.max(32768, Math.floor(bytesPerMs * 5000 / laneLimit())) : Infinity
}

function distribute(scheduled = false) {
  clearTimeout(throttleTimer)
  throttleTimer = null
  if (group?.signal.aborted) {
    for (const w of waiting.splice(0)) w.reject(group.signal.reason)
    return
  }
  const now = performance.now()
  budget = Math.min(Math.max(1, bytesPerMs * 250), budget + (now - updated) * bytesPerMs)
  updated = now
  while (waiting.length) {
    if (bytesPerMs && budget < 1) break
    if (!scheduled && budget < Math.min(bytesPerMs * 20, waiting[0].want)) break
    const share = bytesPerMs ? Math.max(1, Math.floor(budget / waiting.length)) : Infinity
    const w = waiting.shift()
    const amount = Math.min(w.want, share)
    if (bytesPerMs) budget -= amount
    w.resolve(amount)
  }
  if (waiting.length) throttleTimer = setTimeout(distribute, 40, true)
}

function allowance(want) {
  group.signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    waiting.push({want, resolve, reject})
    if (!throttleTimer) distribute()
  })
}

function startMeter() {
  previous = performance.now()
  speed = 0
  rates.fill(0)
  samples.length = 0
  samples.push({at:previous,received,counts:Array.from(counters)})
}

function stopMeter() {
  const now = performance.now()
  if (!assembled) elapsedMs += now - previous
  previous = now
  speed = 0
  rates.fill(0)
}

function report() {
  const now = performance.now()
  const elapsed = now - previous
  const counts = Array.from(counters)
  if (!assembled && elapsed >= 200) {
    // 复用各路统计快照，避免把几秒一次的数据包当成一次刷新的瞬时速度。
    while (samples.length>1 && samples[1].at <= now-6000) samples.shift()
    const first = samples[0]
    const scale = 1000 / (now-first.at)
    elapsedMs += elapsed
    for (let i = 0; i < job.limit; i++) {
      rates[i] = (counts[i] - first.counts[i]) * scale
    }
    speed = (received-first.received) * scale
    samples.push({at:now,received,counts})
    previous = now
  }
  postMessage({type:'progress', received, total, speed, mode, retries, active, checking, verified,
    traffic:traffic || waiting.length>0,
    average:elapsedMs ? received * 1000 / elapsedMs : 0,
    counts,
    busy:Array.from({length:job.limit},(_,i)=>routes.has(i)),
    open:Array.from({length:job.limit},(_,i)=>!!routes.get(i)?.open),
    rates:Array.from(rates.subarray(0, mode === 'multi' ? job.limit : 1)),
    limit: mode === 'multi' ? laneLimit() : 1,
    map: total ? Array.from(coverage, x => Math.min(100, Math.round(x * bins * 100 / total))) : [],
    lanes: Array.from({length:mode === 'multi' ? job.limit : 1}, (_,i) => {
      const p = routes.get(i) || (group.signal.aborted && queued.find(part=>part.id===i))
      return p?.end ? (p.at - p.start) / (p.end - p.start) : 0
    })
  })
  traffic = false
}

function deposit(bytes, at) {
  if (!bytes.length) return
  let n = 0
  try {
    while (n < bytes.length) {
      const done = writer.write(bytes.subarray(n), {at: at + n})
      if (!done) throw new Error()
      n += done
    }
  } catch {
    throw fatal('无法写入临时文件，请检查可用磁盘空间')
  }
  received += n
  if (!total) return
  const width = total / bins
  const end = at + n
  for (let i = Math.floor(at / width); i < bins && i * width < end; i++) {
    coverage[i] += Math.max(0, Math.min(end, (i + 1) * width) - Math.max(at, i * width))
  }
}

function delay(ms, signal) {
  signal.throwIfAborted()
  if (ms <= 0) return
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)
    function stop() { clearTimeout(timer); reject(signal.reason) }
    signal.addEventListener('abort', stop, {once:true})
  })
}

function checkStatus(r) {
  if (r.status === 412 || r.status === 416) throw changed()
  if ([408,425,429,500,502,503,504].includes(r.status)) {
    const after = r.headers.get('Retry-After')
    const ms = /^\d+$/.test(after) ? Number(after) * 1000 : Date.parse(after) - Date.now()
    if (ms > 120000) throw fatal('服务器要求稍后再试')
    if (r.status === 429 || r.status === 503) {
      // 同一批已经发出的请求可能一起被限流。等待期内只延长截止时间。
      const now = performance.now()
      if (now >= cooldown) limit = Math.max(1, Math.ceil(laneLimit() / 2))
      cooldown = Math.max(cooldown, now + (ms > 0 ? ms : 800))
      lastIncrease = cooldown
    }
    throw new Error('服务器暂不可用 ' + r.status)
  }
  if (r.status === 401 || r.status === 403) throw fatal('访问被拒绝，请检查登录状态或链接有效期')
  if (![200,206].includes(r.status)) throw fatal('服务器响应异常 ' + r.status)
  if (/^(text\/html|application\/xhtml\+xml)\b/i.test(r.headers.get('Content-Type') || '') &&
      !/^attachment\b/i.test(r.headers.get('Content-Disposition') || '')) {
    throw fatal('链接返回了网页，请使用文件直链')
  }
}

function length(r) {
  const raw = r.headers.get('Content-Length')
  if (raw === null) return null
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(+raw)) throw invalid()
  return +raw
}

function identity(r) {
  return !r.headers.has('Content-Encoding') || /^identity$/i.test(r.headers.get('Content-Encoding'))
}

function version(r) {
  const tag = r.headers.get('ETag')
  if (/^"[^"]*"$/.test(tag || '')) return ['ETag', tag]
  if (tag) return null
  const date = r.headers.get('Last-Modified')
  const age = Date.parse(r.headers.get('Date')) - Date.parse(date)
  return age >= 60000 ? ['Last-Modified', date] : null
}

function checkRange(r, from, end, size) {
  if (r.status !== 206 || !identity(r)) throw changed()
  const m = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(r.headers.get('Content-Range') || '')
  if (!m || +m[1] !== from || +m[2] !== end - 1 || +m[3] < end ||
      !Number.isSafeInteger(+m[3]) || (size != null && +m[3] !== size) ||
      (length(r) ?? end - from) !== end - from) throw invalid()
  return +m[3]
}

function waitForSlot() {
  group.signal.throwIfAborted()
  slotChange ??= Promise.withResolvers()
  return slotChange.promise
}

function wakeLanes() {
  slotChange?.resolve()
  slotChange = null
}

// 只在网络无响应时计时，等待本地限速额度不算超时。
async function request(headers, consume, part) {
  for (;;) {
    group.signal.throwIfAborted()
    const wait = cooldown - performance.now()
    if (wait > 0) await delay(wait, group.signal)
    else if (active >= laneLimit()) await waitForSlot()
    else break
  }
  const local = new AbortController()
  const signal = AbortSignal.any([group.signal, local.signal])
  let last = performance.now(), timer, throttled = false, pending = true
  function check() {
    // 排队的请求还没拿到响应头。开始接收后只根据自身数据判断是否超时。
    const since = pending ? Math.max(last,siteBusyAt) : last
    const left = throttled ? timeout : timeout - (performance.now() - since)
    if (left <= 0) local.abort()
    else timer = setTimeout(check, left)
  }
  check()
  active++
  try {
    if (part) headers = rangeHeaders(part)
    const r = await fetch(mode === 'multi' ? source : job.url, {
      signal, headers, cache:'no-store', credentials:'include', referrerPolicy:'no-referrer',
      onProgress() {
        pending = false
        if (part) part.open = true
        traffic = true
        last = performance.now()
      }
    })
    signal.throwIfAborted()
    pending = false
    last = performance.now()
    return await consume(r, (waiting = false) => {
      throttled = waiting
      last = performance.now()
    })
  } catch (e) {
    if (local.signal.aborted) throw new Error('等待数据超时')
    throw e
  } finally {
    if (part) part.open = false
    active--
    wakeLanes()
    clearTimeout(timer)
    local.abort()
  }
}

// 分段取左闭右开区间。收到正常结束信号后才写入最后一个字节，
// 这样尾端断流只需从原偏移继续，随机写入和顺序拼接都不会重复计数。
async function copy(r, p, tick) {
  const reader = r.body?.getReader()
  if (!reader && p.end === 0) return
  if (!reader) throw invalid()
  p.open=true
  const buf = new Uint8Array(256 * 1024)
  let used = 0, lastByte, flushedAt = performance.now()
  function flush() {
    if (!used) return
    const count = used
    used = 0
    deposit(buf.subarray(0, count), p.at)
    counters[p.id] += count
    p.at += count
    flushedAt = performance.now()
  }
  function append(value) {
    if (p.at + used + value.length === p.end) {
      lastByte = value[value.length - 1]
      value = value.subarray(0, -1)
    }
    if (value.length >= buf.length) {
      flush()
      deposit(value, p.at)
      counters[p.id] += value.length
      p.at += value.length
    } else {
      if (used + value.length > buf.length) flush()
      buf.set(value, used)
      used += value.length
      const threshold = bytesPerMs ? Math.min(65536, bytesPerMs * 180 / Math.max(1, active)) : 65536
      if (used >= threshold || performance.now()-flushedAt >= 300) flush()
    }
  }
  try {
    for (;;) {
      const {done, value} = await reader.read()
      group.signal.throwIfAborted()
      if (done) {
        if (lastByte !== undefined) buf[used++] = lastByte
        break
      }
      if (!value.length) continue
      traffic = true
      if (lastByte !== undefined || (p.end !== null && p.at + used + value.length > p.end)) throw invalid()
      if (!bytesPerMs) append(value)
      else {
        // 每个流只保留当前读取块，分配完额度后才读取下一块。
        tick(true)
        for (let i = 0; i < value.length;) {
          const n = await allowance(value.length - i)
          group.signal.throwIfAborted()
          append(value.subarray(i, i + n))
          i += n
        }
      }
      tick()
    }
  } finally {
    p.open=false
    reader.releaseLock()
    flush()
  }
  if (p.end !== null && p.at !== p.end) throw new Error('网络连接提前中断')
}

async function retry(action) {
  for (let i = 0; ; i++) {
    group.signal.throwIfAborted()
    try {
      return await action()
    } catch (e) {
      group.signal.throwIfAborted()
      if (e.hard || i >= job.maxRetries || e.name === 'QuotaExceededError') throw e
      retries++
      await delay(450 * 2 ** i + Math.random() * 180, group.signal)
    }
  }
}

function nameOf(r) {
  output = job.overrideName?.trim() ? cleanName(job.overrideName) :
    filename(r.url, r.headers.get('Content-Disposition'), job.suggested)
  postMessage({type:'name', name:output})
}

async function checkSpace() {
  if (!total) return
  const {usage, quota} = await navigator.storage.estimate()
  if (total > quota - usage) throw fatal('浏览器临时空间不足，请使用原生下载')
}

async function begin() {
  const probe = mode !== 'single' && job.limit !== 1
  mode = probe ? 'probe' : 'single'
  received = 0
  elapsedMs = 0
  counters.fill(0)
  startMeter()
  coverage.fill(0)
  writer.truncate(0)
  total = null
  const useFull = await request(probe ? {Range:'bytes=0-0'} : {}, async (r, tick) => {
    if (probe && [400,416].includes(r.status)) return true
    checkStatus(r)
    if (r.status === 206) {
      if (!probe) throw invalid()
      if (!identity(r)) return true
      total = checkRange(r, 0, 1)
      validator = version(r)
      if (!validator || total < MiB || job.limit === 1) return true
      nameOf(r)
      source = r.url
      await checkSpace()
      const p = {id:0, at:0, end:1}
      await copy(r, p, tick)
      cursor = 1
      nextSize = Math.max(MiB / 4, Math.min(4 * MiB, Math.ceil(total / (limit * 3))))
      mode = 'multi'
      report()
      return false
    }
    if (r.headers.has('Content-Range')) throw invalid()
    mode = 'single'
    nameOf(r)
    total = identity(r) ? length(r) : null
    await checkSpace()
    const p = {start:0, at:0, end:total, id:0}
    routes.set(0, p)
    report()
    try { await copy(r, p, tick) } finally { routes.clear() }
    if (total === null) coverage.fill(received / bins)
    total = received
    return false
  })
  if (useFull) {
    mode = 'single'
    return begin()
  }
}

function take() {
  if (queued.length) return queued.shift()
  if (cursor >= total) return
  const lanes = laneLimit()
  const start = cursor
  const share = Math.ceil((total - start) / Math.max(1, lanes - routes.size))
  const size = Math.min(readAhead(), nextSize, Math.max(256 * 1024, share))
  cursor = Math.min(total, start + size)
  return {start, at:start, end:cursor}
}

function rangeHeaders(p) {
  const end = p.at + readAhead()
  if (end < p.end) {
    queued.unshift({start:end,at:end,end:p.end})
    p.end = end
  }
  return {Range:'bytes=' + p.at + '-' + (p.end - 1), 'If-Range':validator[1]}
}

async function lane(id) {
  while (!group.signal.aborted) {
    if (id >= laneLimit()) {
      if (cursor === total && !queued.length) return
      await waitForSlot()
      continue
    }
    const p = take()
    if (!p) return
    p.id = id
    routes.set(id, p)
    try {
      await retry(async () => {
        const from = p.at
        const then = performance.now()
        await request(null, async (r, tick) => {
          checkStatus(r)
          if (r.url !== source) throw changed()
          checkRange(r, from, p.end, total)
          if (r.headers.get(validator[0]) !== validator[1]) throw changed()
          await copy(r, p, tick)
        }, p)
        const now = performance.now()
        const target = (p.end - from) * 900 / Math.max(1, now - then)
        nextSize = Math.round(Math.min(8 * MiB, Math.max(MiB / 4, nextSize * 0.75 + target * 0.25)))
        if (limit < job.limit && now - lastIncrease > 4000) {
          lastIncrease = now
          limit++
          wakeLanes()
        }
      })
    } catch (err) {
      if (p.at < p.end) queued.push(p)
      throw err
    } finally {
      routes.delete(id)
    }
  }
}

function release() {
  try { writer?.close() } finally { writer = null }
}

async function verify() {
  checking = true
  hash ??= new Sha256()
  const block = new Uint8Array(Math.min(MiB, total))
  let lastYield = performance.now()
  report()
  while (verified < total) {
    group.signal.throwIfAborted()
    const count = writer.read(block, {at:verified})
    if (count <= 0 || count > total - verified) throw fatal('无法读取临时文件进行校验')
    hash.update(block.subarray(0, count))
    verified += count
    if (performance.now() - lastYield >= 35) {
      await delay(1, group.signal)
      lastYield = performance.now()
    }
  }
  group.signal.throwIfAborted()
  const actual = hash.finish()
  checking = false
  if (actual !== job.sha256.toLowerCase()) throw fatal('SHA-256 校验不匹配，已停止保存')
}

function startGroup() {
  group = new AbortController()
  group.signal.addEventListener('abort', distribute, {once:true})
  group.signal.addEventListener('abort', wakeLanes, {once:true})
}

async function run() {
  running = true
  startGroup()
  setSpeed(job.speedLimit,true)
  limit ??= job.limit
  startMeter()
  const timer = setInterval(report, 300)
  let lanes = []
  try {
    if (job.sha256 && !/^[0-9a-f]{64}$/i.test(job.sha256)) throw fatal('SHA-256 应为 64 位十六进制值')
    if (!assembled && !writer) {
      const root = await navigator.storage.getDirectory()
      file = await root.getFileHandle(job.path, {create:true})
      writer = await file.createSyncAccessHandle()
    }
    if (!assembled && mode !== 'multi') await retry(begin)
    if (!assembled && mode === 'multi') {
      for (;;) {
        lanes = Array.from({length:job.limit}, (_, i) => lane(i))
        try { await Promise.all(lanes) }
        catch (err) { if (!reschedule) throw err }
        if (!reschedule) break
        await Promise.allSettled(lanes)
        if (!reschedule) break
        reschedule = false
        startGroup()
      }
    }
    group.signal.throwIfAborted()
    if (!assembled) {
      if (received !== total || writer.getSize() !== total || queued.length) throw invalid()
      stopMeter()
      writer.flush()
      assembled = true
    }
    if (job.sha256 && writer) await verify()
    release()
    const result = await file.getFile()
    group.signal.throwIfAborted()
    report()
    postMessage({type:'ready', file:result, name:output})
  } catch (err) {
    const paused = group.signal.aborted
    group.abort()
    await Promise.allSettled(lanes)
    if (!paused) checking = false
    stopMeter()
    report()
    if (paused) {
      postMessage({type:'paused'})
    } else {
      try { release() } catch {}
      const reason = err.name === 'QuotaExceededError' ? '临时空间不足' :
        err instanceof TypeError ? '无法连接，请检查网络与下载链接' : err.message
      postMessage({type:'failed', error:reason || '下载失败'})
    }
  } finally {
    clearInterval(timer)
    running = false
  }
}
