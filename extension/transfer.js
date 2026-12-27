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
let previous, previousBytes, speed = 0
let elapsedMs = 0
let assembled = false, checking = false, verified = 0, hash
let bytesPerMs = 0, budget = 0, updated = 0, throttleTimer
const waiting = []
let counters, samples, rates
const coverage = new Float64Array(bins)
const routes = new Map()

self.onmessage = ({ data }) => {
  if (data.type === 'pause') group?.abort()
  if (data.type === 'speed') setSpeed(data.speedLimit)
  if (data.type === 'start' && !running) {
    job = data
    counters ??= new Float64Array(job.limit)
    samples ??= new Float64Array(job.limit)
    rates ??= new Float64Array(job.limit)
    job.maxRetries = Number.isInteger(data.maxRetries) ? Math.min(8, Math.max(0, data.maxRetries)) : 3
    run()
  }
}

// 同一个任务的所有请求共用一份额度。网络停顿后最多攒下 250 毫秒的额度。
function setSpeed(kib) {
  bytesPerMs = Number.isFinite(kib) && kib > 0 ? kib * 1024 / 1000 : 0
  budget = 0
  updated = performance.now()
  distribute()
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

function report() {
  const now = performance.now()
  const elapsed = now - previous
  if (elapsed >= 200) {
    const current = Math.max(0, received - previousBytes) * 1000 / elapsed
    elapsedMs += elapsed
    for (let i = 0; i < job.limit; i++) {
      const rate = (counters[i] - samples[i]) * 1000 / elapsed
      rates[i] = rates[i] ? rates[i] * 0.46 + rate * 0.54 : rate
      samples[i] = counters[i]
    }
    speed = speed ? speed * 0.62 + current * 0.38 : current
    previous = now
    previousBytes = received
  }
  postMessage({type:'progress', received, total, speed, mode, retries, active, checking, verified,
    average:elapsedMs ? received * 1000 / elapsedMs : 0,
    counts:Array.from(counters.subarray(0,job.limit)),
    busy:Array.from({length:job.limit},(_,i)=>routes.has(i)),
    open:Array.from({length:job.limit},(_,i)=>!!routes.get(i)?.open),
    rates:Array.from(rates.subarray(0, mode === 'multi' ? job.limit : 1)),
    limit: mode === 'multi' ? limit : 1,
    map: total ? Array.from(coverage, x => Math.min(100, Math.round(x * bins * 100 / total))) : [],
    lanes: Array.from({length:mode === 'multi' ? job.limit : 1}, (_,i) => {
      const p = routes.get(i)
      return p?.end ? (p.at - p.start) / (p.end - p.start) : 0
    })
  })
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
    let ms = /^\d+$/.test(after) ? Number(after) * 1000 : Date.parse(after) - Date.now()
    if (ms > 120000) throw fatal('服务器要求稍后再试')
    if (r.status === 429 || r.status === 503) {
      limit = Math.max(1, Math.ceil(limit / 2))
      lastIncrease = performance.now()
      cooldown = Math.max(cooldown, Date.now() + (ms > 0 ? ms : 800))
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

// The inactivity deadline follows the last byte, not the age of a healthy stream.
async function request(headers, consume) {
  while (active >= limit || cooldown > Date.now()) {
    await delay(Math.max(75, cooldown - Date.now()), group.signal)
  }
  group.signal.throwIfAborted()
  const local = new AbortController()
  const signal = AbortSignal.any([group.signal, local.signal])
  let last = performance.now(), timer, throttled = false
  function check() {
    const left = throttled ? timeout : timeout - (performance.now() - last)
    if (left <= 0) local.abort()
    else timer = setTimeout(check, left)
  }
  check()
  active++
  try {
    const r = await fetch(mode === 'multi' ? source : job.url, {
      signal, headers, cache:'no-store', credentials:'include', referrerPolicy:'no-referrer'
    })
    signal.throwIfAborted()
    last = performance.now()
    return await consume(r, (waiting = false) => {
      throttled = waiting
      last = performance.now()
    })
  } catch (e) {
    if (local.signal.aborted) throw new Error('等待数据超时')
    throw e
  } finally {
    active--
    clearTimeout(timer)
    local.abort()
  }
}

// Keep file offsets exclusive at the upper bound. Never commit a byte beyond it.
async function copy(r, p, tick) {
  const reader = r.body?.getReader()
  if (!reader) throw invalid()
  p.open=true
  const buf = new Uint8Array(256 * 1024)
  let used = 0
  function flush() {
    deposit(buf.subarray(0, used), p.at)
    if (p.id != null) counters[p.id] += used
    p.at += used
    used = 0
  }
  function append(value) {
    if (value.length >= buf.length) {
      flush()
      deposit(value, p.at)
      if (p.id != null) counters[p.id] += value.length
      p.at += value.length
    } else {
      if (used + value.length > buf.length) flush()
      buf.set(value, used)
      used += value.length
      const threshold = bytesPerMs ? Math.min(65536, bytesPerMs * 180 / Math.max(1, active)) : 65536
      if (used >= threshold) flush()
    }
  }
  try {
    for (;;) {
      const {done, value} = await reader.read()
      group.signal.throwIfAborted()
      if (done) break
      if (p.end !== null && p.at + used + value.length > p.end) throw invalid()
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
    flush()
    p.open=false
    reader.releaseLock()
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
  received = previousBytes = speed = 0
  elapsedMs = 0
  counters.fill(0)
  samples.fill(0)
  rates.fill(0)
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
  const start = cursor
  const share = Math.ceil((total - start) / Math.max(1, limit - routes.size))
  const size = Math.min(nextSize, Math.max(256 * 1024, share))
  cursor = Math.min(total, start + size)
  return {start, at:start, end:cursor}
}

async function lane(id) {
  while (!group.signal.aborted) {
    if (id >= limit) {
      if (cursor === total && !queued.length) return
      await delay(600, group.signal)
      continue
    }
    const p = take()
    if (!p) return
    p.id = id
    routes.set(id, p)
    try {
      await retry(async () => {
        if (p.at === p.end) {
          // All bytes arrived but framing failed. Recheck the final byte.
          p.at--
          received--
          coverage[Math.min(bins - 1, Math.floor(p.at / total * bins))]--
        }
        const from = p.at
        const then = performance.now()
        await request({Range:'bytes=' + from + '-' + (p.end - 1), 'If-Range':validator[1]},
          async (r, tick) => {
            checkStatus(r)
            if (r.url !== source) throw changed()
            checkRange(r, from, p.end, total)
            if (r.headers.get(validator[0]) !== validator[1]) throw changed()
            await copy(r, p, tick)
          })
        const now = performance.now()
        const target = (p.end - from) * 900 / Math.max(1, now - then)
        nextSize = Math.round(Math.min(8 * MiB, Math.max(MiB / 4, nextSize * 0.75 + target * 0.25)))
        if (limit < job.limit && now - lastIncrease > 4000) {
          lastIncrease = now
          limit++
        }
      })
    } catch (err) {
      queued.push(p)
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

async function run() {
  running = true
  group = new AbortController()
  group.signal.addEventListener('abort', distribute, {once:true})
  setSpeed(job.speedLimit)
  limit = job.limit
  previous = performance.now()
  previousBytes = received
  samples.set(counters)
  rates.fill(0)
  speed = 0
  const timer = setInterval(report, 300)
  let lanes = []
  try {
    if (job.sha256 && !/^[0-9a-f]{64}$/i.test(job.sha256)) throw fatal('SHA-256 应为 64 位十六进制值')
    if (!writer) {
      const root = await navigator.storage.getDirectory()
      file = await root.getFileHandle(job.path, {create:true})
      writer = await file.createSyncAccessHandle()
    }
    if (!assembled && mode !== 'multi') await retry(begin)
    if (!assembled && mode === 'multi') {
      lanes = Array.from({length:job.limit}, (_, i) => lane(i))
      await Promise.all(lanes)
    }
    group.signal.throwIfAborted()
    if (received !== total || writer.getSize() !== total || queued.length) throw invalid()
    writer.flush()
    assembled = true
    if (job.sha256) await verify()
    release()
    report()
    postMessage({type:'ready', file:await file.getFile(), name:output})
  } catch (err) {
    const paused = group.signal.aborted
    group.abort()
    await Promise.allSettled(lanes)
    if (paused) {
      report()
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
