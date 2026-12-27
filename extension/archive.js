import {cleanName, httpUrl} from './meta.js'

const tailSize = 65535 + 22
const fileLimit = 64 * 1024 * 1024
const bad = 'ZIP 目录或文件头无效'
const changed = '文件或分段响应已变化，请刷新目录'
function requireZip(ok, message = bad) {
  if (!ok) throw new Error(message)
}

function fields(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  return [p => v.getUint16(p, true), p => v.getUint32(p, true)]
}

const table = Uint32Array.from({length:256}, (_, c) => {
  for (let i = 0; i < 8; i++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0)
  return c
})

function zipCRC(bytes, previous = 0) {
  let c = ~previous
  for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 255] ^ (c >>> 8)
  return ~c >>> 0
}

// 限制每次交给解压器的数据量，避免异常压缩流在校验输出长度前一次膨胀过大。
function inflate(stream, size) {
  requireZip(typeof DecompressionStream === 'function', '当前浏览器不支持 Deflate 解压')
  const reader = stream.getReader()
  let pending
  return new ReadableStream({
    async pull(controller) {
      if (!pending?.length) {
        const {done, value} = await reader.read()
        if (done) {
          requireZip(size === 0, changed)
          controller.close()
          return
        }
        size -= value.length
        requireZip(size >= 0, changed)
        pending = value
      }
      controller.enqueue(pending.subarray(0,8192))
      pending = pending.subarray(8192)
    },
    cancel() { return reader.cancel() }
  }).pipeThrough(new DecompressionStream('deflate-raw'))
}

async function collect(stream, size, signal, entry) {
  signal.throwIfAborted()
  if (entry?.method === 8) {
    stream = inflate(stream, size)
    size = entry.size
  }
  const data = entry ? [] : new Uint8Array(size)
  const reader = stream.getReader()
  const cancel = () => reader.cancel().catch(() => {})
  signal.addEventListener('abort', cancel, {once:true})
  let pos = 0, crc = 0, yielded = performance.now(), flushed = 0
  const parts = []
  try {
    while (true) {
      const {done, value} = await reader.read()
      signal.throwIfAborted()
      if (done) break
      requireZip(pos + value.length <= size, '文件超出声明大小')
      if (!entry) data.set(value, pos)
      pos += value.length
      if (!entry || !value.length) continue
      // 一边读取一边校验并生成文件块，不为原始文件和解压结果各分配一份大数组。
      crc = zipCRC(value, crc)
      parts.push(value)
      if (pos === size || pos - flushed >= 1048576 || parts.length >= 256) {
        data.push(new Blob(parts))
        parts.length = 0
        flushed = pos
        if (performance.now() - yielded >= 32) {
          await new Promise(resolve => setTimeout(resolve, 0))
          signal.throwIfAborted()
          yielded = performance.now()
        }
      }
    }
    requireZip(pos === size, '文件长度不符，请重新读取')
    if (!entry) return data
    requireZip(crc === entry.crc, '文件校验失败，已停止提取')
    return new Blob(data, {type:'application/octet-stream'})
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
  }
}

// 首次读取尾部，后续只接受相同版本、相同来源的精确范围。
async function read(a, start, size, signal, entry) {
  signal?.throwIfAborted()
  const first = !a.version
  const suffix = start === null
  const headers = {Range:suffix ? 'bytes=-' + size : 'bytes=' + start + '-' + (start + size - 1)}
  if (!first) headers['If-Range'] = a.version
  const stop = new AbortController()
  const abort = AbortSignal.any([stop.signal, AbortSignal.timeout(90000), ...(signal ? [signal] : [])])
  try {
    const r = await fetch(a.url, {headers, signal:abort, cache:'no-store', credentials:'include', referrerPolicy:'no-referrer'})
    abort.throwIfAborted()
    const h = r.headers
    if (suffix && ([400,416].includes(r.status) || (r.status === 200 && /^bytes$/i.test(h.get('Accept-Ranges'))))) return null
    if (r.status === 401 || r.status === 403) throw new Error('访问被拒绝，请检查登录状态或链接有效期')
    if (r.status === 404) throw new Error('找不到 ZIP 文件，请检查链接')
    if (r.status === 429) throw new Error('服务器限制了请求频率，请稍后重试')
    if (r.status >= 400 && ![412,416].includes(r.status)) throw new Error('读取 ZIP 失败，服务器响应 ' + r.status)
    requireZip(r.status === 206, first ? '服务器不支持预览所需的分段读取' : changed)
    requireZip(!h.has('Content-Encoding') || /^identity$/i.test(h.get('Content-Encoding')), '服务器对分段进行了额外编码，无法预览')
    const range = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(h.get('Content-Range'))
    requireZip(range, changed)
    if (first) {
      a.total = +range[3]
      requireZip(a.total < 0xffffffff, '不支持超过 4 GiB 的 ZIP')
      requireZip(a.total >= 22)
      if (suffix) {
        size = Math.min(a.total, size)
        start = a.total - size
      }
      const tag = h.get('ETag')
      const date = h.get('Last-Modified')
      if (/^"[!#-~\x80-\xff]*"$/.test(tag || '')) {
        a.header = 'ETag'
        a.version = tag
      } else {
        requireZip(!tag && Date.parse(h.get('Date')) - Date.parse(date) >= 60000, '缺少可靠文件版本，无法预览')
        a.header = 'Last-Modified'
        a.version = date
      }
      a.url = httpUrl(r.url)
      requireZip(a.url, changed)
    }
    const length = h.get('Content-Length')
    requireZip(httpUrl(r.url) === a.url && h.get(a.header) === a.version &&
      +range[1] === start && +range[2] === start + size - 1 && +range[3] === a.total &&
      (length === null || (/^\d+$/.test(length) && +length === size)), changed)
    return await collect(r.body, size, abort, entry)
  } catch (e) {
    if (signal?.aborted) signal.throwIfAborted()
    if (abort.aborted) throw new Error('预览请求超时')
    if (e instanceof TypeError) throw new Error('网络或解压异常，请下载完整 ZIP')
    throw e
  } finally { stop.abort() }
}

function checkExtra(bytes, start, size, raw) {
  if (!size) return
  const [word,dword] = fields(bytes)
  const end = start + size
  requireZip(end <= bytes.length)
  let unicode, nameCRC
  for (let p = start; p < end;) {
    requireZip(p + 4 <= end)
    const type = word(p), n = word(p+2)
    requireZip(type !== 1, '暂不支持 ZIP64')
    p += 4
    requireZip(p+n <= end)
    if (raw && type === 0x7075 && n > 5 && bytes[p] === 1) {
      nameCRC ??= zipCRC(raw)
      if (dword(p+1) === nameCRC) {
        requireZip(n-5 <= 4096)
        unicode = bytes.subarray(p+5,p+n)
      }
    }
    p += n
  }
  return unicode
}

const zipUTF8 = new TextDecoder('utf-8', {fatal:true})
let zipGB
function entryPath(raw, utf8) {
  let path
  try { path = zipUTF8.decode(raw) }
  catch {
    requireZip(!utf8, 'ZIP 文件名编码无效')
    zipGB ??= new TextDecoder('gb18030')
    path = zipGB.decode(raw)
  }
  if (/[\\/]$/.test(path)) return null
  const parts = path.split(/[\\/]/).filter(s => s && s !== '..' && s !== '.')
  requireZip(parts.length && parts.length <= 128)
  return parts.map(cleanName)
}

export async function inspectZip(url, signal) {
  const a = {url:httpUrl(url), entries:[]}
  requireZip(a.url, '请提供 ZIP 文件直链')
  let tail = await read(a, null, tailSize, signal)
  if (!tail) {
    // 有些服务只接受明确的起止位置。先用最小 ZIP 的长度获取总大小和版本。
    await read(a, 0, 22, signal)
    const size = Math.min(a.total, tailSize)
    tail = await read(a, a.total-size, size, signal)
  }
  const [u16,u32] = fields(tail)
  let pos = tail.length - 22
  while (pos >= 0) {
    if (u32(pos) === 0x06054b50 && pos+22+u16(pos+20) === tail.length &&
        (u32(pos+12)+u32(pos+16) === a.total-tail.length+pos ||
         u32(pos+12) === 0xffffffff || u32(pos+16) === 0xffffffff)) break
    pos--
  }
  requireZip(pos >= 0)
  requireZip(!u16(pos+4) && !u16(pos+6) && u16(pos+8) === u16(pos+10), '不支持分卷 ZIP')
  const count = u16(pos+10), length = u32(pos+12)
  a.directory = u32(pos+16)
  requireZip(count !== 65535 && length !== 0xffffffff && a.directory !== 0xffffffff &&
    (pos < 20 || u32(pos-20) !== 0x07064b50), '暂不支持 ZIP64')
  requireZip(count <= 5000 && length <= 4*1024*1024, 'ZIP 目录超过 4 MB 或 5000 项')
  let dir = tail.subarray(Math.max(0,pos-length),pos)
  if (length > pos) {
    const prefix = await read(a, a.directory, length-pos, signal)
    dir = new Uint8Array(length)
    dir.set(prefix)
    dir.set(tail.subarray(0,pos), length-pos)
  }
  const [word,dword] = fields(dir)
  const records = []
  let p = 0, yielded = performance.now()
  for (let i = 0; i < count; i++) {
    if (i % 128 === 0 && performance.now() - yielded >= 32) {
      await new Promise(resolve => setTimeout(resolve, 0))
      signal?.throwIfAborted()
      yielded = performance.now()
    }
    requireZip(p+46 <= dir.length && dword(p) === 0x02014b50)
    const flags = word(p+8), method = word(p+10)
    const crc = dword(p+16), compressed = dword(p+20), size = dword(p+24)
    const nameSize = word(p+28), extra = word(p+30), offset = dword(p+42)
    const next = p+46+nameSize+extra+word(p+32)
    requireZip(nameSize && nameSize <= 4096 && next <= dir.length)
    requireZip(!word(p+34), '不支持分卷 ZIP')
    requireZip(!(flags & 0x2041), '不支持加密 ZIP')
    requireZip(method === 0 || method === 8, '仅支持存储或 Deflate 压缩')
    requireZip(size !== 0xffffffff && compressed !== 0xffffffff && offset !== 0xffffffff, '暂不支持 ZIP64')
    requireZip(method || compressed === size)
    const raw = dir.subarray(p+46,p+46+nameSize)
    const utf8 = flags & 0x800
    const unicode = checkExtra(dir,p+46+nameSize,extra,utf8 ? null : raw)
    const record = {size, compressed, flags, method, offset, crc, raw}
    records.push(record)
    const parts = entryPath(unicode || raw, utf8 || unicode)
    if (parts && !(dword(p+38) & 0x10)) {
      record.name = parts.at(-1)
      record.path = parts.join('/')
      a.entries.push(record)
    }
    p = next
  }
  requireZip(p === dir.length)
  // 目录不一定按物理偏移排列。每个文件头及数据都不得跨过下一条记录。
  records.sort((a,b) => a.offset-b.offset)
  for (let i = 0; i < records.length; i++) {
    const record = records[i]
    record.end = records[i+1]?.offset ?? a.directory
    requireZip(record.offset + 30 + record.raw.length + record.compressed <= record.end)
  }
  return a
}

export async function extractEntry(a, entry, signal) {
  signal?.throwIfAborted()
  requireZip(a.entries.includes(entry))
  const {size, compressed, flags, method, offset, crc, raw} = entry
  requireZip(size <= fileLimit && compressed <= fileLimit, '单个文件提取上限为 64 MiB')
  const header = await read(a, offset, 30+raw.length, signal)
  const [word,dword] = fields(header)
  requireZip(dword(0) === 0x04034b50 && word(6) === flags && word(8) === method && word(26) === raw.length)
  requireZip(raw.every((v,i) => header[30+i] === v))
  for (const [field,value] of [[14,crc],[18,compressed],[22,size]]) {
    requireZip(dword(field) === value || ((flags & 8) && !dword(field)))
  }
  const extra = word(28)
  const start = offset+header.length+extra
  requireZip(start+compressed <= entry.end)
  if (extra) checkExtra(await read(a,start-extra,extra,signal),0,extra)
  if (compressed) return read(a,start,compressed,signal,entry)
  requireZip(!method && !size && !crc)
  return new Blob([], {type:'application/octet-stream'})
}
