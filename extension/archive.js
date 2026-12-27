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

async function collect(stream, size, signal) {
  const data = new Uint8Array(size)
  const reader = stream.getReader()
  let pos = 0
  try {
    while (true) {
      signal.throwIfAborted()
      const {done, value} = await reader.read()
      if (done) break
      requireZip(pos + value.length <= size, '文件超出声明大小')
      data.set(value, pos)
      pos += value.length
    }
    requireZip(pos === size, '文件长度不符，请重新读取')
    return data
  } finally {
    reader.cancel().catch(() => {})
  }
}

// 首次读取尾部，后续只接受相同版本、相同来源的精确范围。
async function read(a, start, size, signal, inflateSize) {
  const first = start === null
  const headers = {Range:first ? 'bytes=-' + tailSize : 'bytes=' + start + '-' + (start + size - 1)}
  if (!first) headers['If-Range'] = a.version
  const stop = new AbortController()
  const abort = AbortSignal.any([stop.signal, AbortSignal.timeout(90000), ...(signal ? [signal] : [])])
  try {
    const r = await fetch(a.url, {headers, signal:abort, cache:'no-store', credentials:'include', referrerPolicy:'no-referrer'})
    requireZip(r.status === 206, first ? '服务器不支持预览所需的分段读取' : changed)
    const h = r.headers
    requireZip(!h.has('Content-Encoding') || h.get('Content-Encoding') === 'identity', changed)
    const range = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(h.get('Content-Range'))
    requireZip(range, changed)
    if (first) {
      a.total = +range[3]
      requireZip(a.total < 0xffffffff, '不支持超过 4 GiB 的 ZIP')
      requireZip(a.total >= 22)
      size = Math.min(a.total, tailSize)
      start = a.total - size
      const tag = h.get('ETag')
      const date = h.get('Last-Modified')
      if (/^"[^"]*"$/.test(tag || '')) {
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
    requireZip(r.url === a.url && h.get(a.header) === a.version &&
      +range[1] === start && +range[2] === start + size - 1 && +range[3] === a.total &&
      (!h.has('Content-Length') || +h.get('Content-Length') === size), changed)
    if (inflateSize === undefined) return await collect(r.body, size, abort)
    let remaining = size
    const limited = r.body.pipeThrough(new TransformStream({
      transform(bytes, controller) {
        remaining -= bytes.length
        requireZip(remaining >= 0, changed)
        controller.enqueue(bytes)
      },
      flush() { requireZip(!remaining, changed) }
    }))
    return await collect(limited.pipeThrough(new DecompressionStream('deflate-raw')), inflateSize, abort)
  } catch (e) {
    if (signal?.aborted) signal.throwIfAborted()
    if (abort.aborted) throw new Error('预览请求超时')
    if (e instanceof TypeError) throw new Error('网络或解压异常，请下载完整 ZIP')
    throw e
  } finally { stop.abort() }
}

function checkExtra(bytes, start, size) {
  const [word] = fields(bytes)
  const end = start + size
  requireZip(end <= bytes.length)
  for (let p = start; p < end;) {
    requireZip(p + 4 <= end)
    requireZip(word(p) !== 1, '暂不支持 ZIP64')
    p += 4 + word(p+2)
    requireZip(p <= end)
  }
}

function entryPath(raw, utf8) {
  let path
  try { path = new TextDecoder('utf-8', {fatal:true}).decode(raw) }
  catch {
    requireZip(!utf8, 'ZIP 文件名编码无效')
    path = new TextDecoder('gb18030').decode(raw)
  }
  const parts = path.split(/[\\/]/).filter(s => s && s !== '..' && s !== '.')
  requireZip(parts.length && parts.length <= 128)
  return parts.map(cleanName)
}

export async function inspectZip(url, signal) {
  const a = {url:httpUrl(url), entries:[]}
  requireZip(a.url, '请提供 ZIP 文件直链')
  const tail = await read(a, null, tailSize, signal)
  const [u16,u32] = fields(tail)
  let pos = tail.length - 22
  while (pos >= 0 && (u32(pos) !== 0x06054b50 || pos+22+u16(pos+20) !== tail.length)) pos--
  requireZip(pos >= 0)
  requireZip(!u16(pos+4) && !u16(pos+6) && u16(pos+8) === u16(pos+10), '不支持分卷 ZIP')
  const count = u16(pos+10), length = u32(pos+12)
  a.directory = u32(pos+16)
  requireZip(count !== 65535 && length !== 0xffffffff && a.directory !== 0xffffffff &&
    (pos < 20 || u32(pos-20) !== 0x07064b50), '暂不支持 ZIP64')
  requireZip(count <= 5000 && length <= 4*1024*1024, 'ZIP 目录超过 4 MB 或 5000 项')
  requireZip(a.directory + length === a.total - tail.length + pos)
  const dir = length <= pos ? tail.subarray(pos-length,pos) : await read(a, a.directory, length, signal)
  const [word,dword] = fields(dir)
  let p = 0
  for (let i = 0; i < count; i++) {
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
    requireZip(offset+30+nameSize+compressed <= a.directory && (method || compressed === size))
    checkExtra(dir,p+46+nameSize,extra)
    const raw = dir.subarray(p+46,p+46+nameSize)
    if (raw.at(-1) !== 47 && raw.at(-1) !== 92 && !(dword(p+38) & 0x10)) {
      const parts = entryPath(raw, flags & 0x800)
      a.entries.push({name:parts.at(-1), path:parts.join('/'), size, compressed, flags, method, offset, crc, raw})
    }
    p = next
  }
  requireZip(p === dir.length)
  return a
}

const table = Uint32Array.from({length:256}, (_, c) => {
  for (let i = 0; i < 8; i++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0)
  return c
})

export async function extractEntry(a, entry, signal) {
  requireZip(a.entries.includes(entry))
  const {size, compressed, flags, method, offset, crc, raw} = entry
  requireZip(size <= fileLimit && compressed <= fileLimit, '单个文件提取上限为 64 MB')
  const header = await read(a, offset, 30, signal)
  const [word,dword] = fields(header)
  requireZip(dword(0) === 0x04034b50 && word(6) === flags && word(8) === method && word(26) === raw.length)
  for (const [field,value] of [[14,crc],[18,compressed],[22,size]]) {
    requireZip(dword(field) === value || ((flags & 8) && !dword(field)))
  }
  const headerSize = raw.length+word(28)
  const start = offset+30+headerSize
  requireZip(start+compressed <= a.directory)
  const meta = await read(a, offset+30, headerSize, signal)
  requireZip(raw.every((v,i) => meta[i] === v))
  checkExtra(meta,raw.length,word(28))
  requireZip(compressed || (!method && !size))
  const data = compressed ? await read(a,start,compressed,signal,method ? size : undefined) : new Uint8Array()
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) c = table[(c ^ data[i]) & 255] ^ (c >>> 8)
  requireZip((~c >>> 0) === crc, '文件校验失败，已停止提取')
  return new Blob([data], {type:'application/octet-stream'})
}
