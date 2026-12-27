import {test} from 'node:test'
import assert from 'node:assert/strict'
import {crc32, deflateRawSync} from 'node:zlib'
import {inspectZip, extractEntry} from '../extension/archive.js'

const url = 'https://example.test/archive.zip'
const data = Buffer.from('分段读取测试'.repeat(6000))

function unicodePath(name, value, crc = crc32(name)) {
  const bytes = Buffer.from(value)
  const record = Buffer.alloc(9)
  record.writeUInt16LE(0x7075)
  record.writeUInt16LE(5 + bytes.length, 2)
  record[4] = 1
  record.writeUInt32LE(crc, 5)
  return Buffer.concat([record, bytes])
}

function zip(files, comment = Buffer.alloc(0)) {
  const local = [], index = []
  let offset = 0
  for (const f of files) {
    const raw = Buffer.from(f.name ?? '../目录/例子.txt')
    const extra = f.extra ?? Buffer.alloc(0)
    const bytes = f.bytes ?? data
    const packed = f.store ? bytes : deflateRawSync(bytes)
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50)
    head.writeUInt16LE(20, 4)
    head.writeUInt16LE(f.flags ?? 0x800, 6)
    head.writeUInt16LE(f.store ? 0 : 8, 8)
    head.writeUInt32LE(f.crc ?? crc32(bytes), 14)
    head.writeUInt32LE(packed.length, 18)
    head.writeUInt32LE(f.size ?? bytes.length, 22)
    head.writeUInt16LE(raw.length, 26)
    head.writeUInt16LE(extra.length, 28)
    const record = Buffer.alloc(46)
    record.writeUInt32LE(0x02014b50)
    head.copy(record, 6, 4)
    record.writeUInt32LE(f.offset ?? offset, 42)
    index.push(record, raw, extra)
    if (f.localMismatch) head[8] ^= 8
    local.push(head, raw, extra, packed)
    offset += head.length + raw.length + extra.length + packed.length
    if (f.flags & 8) {
      local.push(Buffer.from(head.subarray(14, 26)))
      head.fill(0, 14, 26)
      offset += 12
    }
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(Buffer.concat(index).length, 12)
  end.writeUInt32LE(offset, 16)
  end.writeUInt16LE(comment.length, 20)
  return Buffer.concat([...local, ...index, end, comment])
}

// 使用真正的响应流，所有地址仅作为测试数据，不发送网络请求。
function serve(t, bytes, modify = () => {}) {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (input, {headers,signal}) => {
    signal.throwIfAborted()
    const [,left,right] = /^bytes=(\d*)-(\d+)$/.exec(headers.Range)
    const from = left ? +left : Math.max(0, bytes.length - right)
    const to = left ? Math.min(+right, bytes.length - 1) : bytes.length - 1
    const req = {from, to, input, suffix:!left, version:headers['If-Range']}
    requests.push(req)
    const result = {status:206, url:input, body:bytes.subarray(from,to+1), headers:{
      ETag:'"v1"', 'Content-Range':'bytes '+from+'-'+to+'/'+bytes.length,
      'Content-Length':String(to-from+1)
    }}
    modify(result, req, requests.length)
    const response = new Response(result.body, result)
    Object.defineProperty(response,'url',{value:result.url})
    return response
  })
  return requests
}

async function extract(archive, i = 0, signal) {
  const blob = await extractEntry(archive, archive.entries[i], signal)
  return Buffer.from(await blob.arrayBuffer())
}

test('目录只读尾部，提取普通文件只读文件头和目标数据', async t => {
  const calls = serve(t, zip([{name:'first.bin',store:true},{flags:8}]))
  const a = await inspectZip(url)
  assert.equal(a.entries[1].path, '目录/例子.txt')
  assert.equal(calls.length, 1)
  assert.deepEqual(await extract(a, 1), data)
  assert.equal(calls.length, 3)
  assert.ok(calls.slice(1).every(r => r.from >= a.entries[1].offset && r.version === '"v1"'))
})

test('大目录不重复读取已收到的字节', async t => {
  const files = Array.from({length:1200}, (_,i) => ({name:'folder/'+i+'.bin',bytes:Buffer.alloc(0),store:true}))
  const calls = serve(t, zip(files))
  const a = await inspectZip(url)
  assert.equal(a.entries.length, files.length)
  assert.equal(calls.length, 2)
  assert.equal(calls[1].to, calls[0].from-1)
  assert.deepEqual(await extract(a, 1), Buffer.alloc(0))
})

test('多块解压后仍然校验完整数据，受损的压缩流不能导出', async t => {
  const bytes = Buffer.alloc(3*1024*1024+123)
  for (let i=0; i<bytes.length; i++) bytes[i]=(i*i+135)%251
  let truncate = false
  serve(t, zip([{bytes}]), (r,q) => {
    if (truncate && q.version && q.from > 0) r.body=r.body.subarray(0,r.body.length-1)
  })
  const a = await inspectZip(url)
  assert.deepEqual(await extract(a),bytes)
  truncate = true
  await assert.rejects(extract(a))
})

test('识别有效 Unicode 路径，忽略与原始名校验不符的扩展', async t => {
  serve(t, zip([
    {name:'a.txt',flags:0,extra:unicodePath('a.txt','../资料/说明.txt')},
    {name:'b.txt',flags:0,extra:unicodePath('b.txt','wrong.txt', 0)},
    {name:Buffer.from('b2e2cad42e747874','hex'),flags:0},
    {name:'C:/tmp/CON.txt'}
  ]))
  const a = await inspectZip(url)
  assert.deepEqual(a.entries.map(e=>e.name), ['说明.txt','b.txt','测试.txt','_CON.txt'])
  assert.equal(a.entries[0].path, '资料/说明.txt')
  assert.deepEqual(await extract(a), data)
})

test('服务器不支持后缀范围时改用绝对范围，后续请求使用最终地址和日期', async t => {
  const date = 'Thu, 01 Jan 2026 12:00:00 GMT'
  const target = 'https://cdn.example.test/real.zip'
  const calls = serve(t, zip([{store:true}]), (r,q) => {
    if (q.suffix) { r.status=416; r.body=null; return }
    r.url = target
    delete r.headers.ETag
    r.headers['Last-Modified'] = date
    r.headers.Date = 'Thu, 01 Jan 2026 12:30:00 GMT'
    r.headers['Content-Encoding'] = 'Identity'
  })
  assert.deepEqual(await extract(await inspectZip(url)), data)
  assert.ok(calls.slice(2).every(c=>c.input===target && c.version===date))
})

test('区分服务端拒绝与格式问题', async t => {
  serve(t, zip([{}]), r=>{r.status=403})
  await assert.rejects(inspectZip(url), /403|拒绝/)
})

test('不能在版本、地址、范围、长度或编码不匹配时继续提取', async t => {
  const errors = [
    r=>{r.status=200}, r=>{r.url+='?changed'}, r=>{r.headers.ETag='"v2"'},
    r=>{r.headers['Content-Range']='bytes 1-10/23'},
    r=>{r.headers['Content-Length']+='e0'}, r=>{r.headers['Content-Encoding']='gzip'},
    r=>{r.body=r.body.subarray(1)}, r=>{r.body=Buffer.concat([r.body,Buffer.of(0)])}
  ]
  let mutate
  serve(t, zip([{}]), (r,q)=>{if(q.version)mutate(r)})
  const a = await inspectZip(url)
  for (mutate of errors) await assert.rejects(extract(a))
})

test('没有可靠版本时不继续提取', async t => {
  serve(t, zip([{}]), r=>{r.headers.ETag='W/"old"'})
  await assert.rejects(inspectZip(url), /版本/)
})

test('不支持的目录和压缩方式不应进入提取阶段', async t => {
  let content
  serve(t, zip([{}]), r=>{
    r.body=content
    r.headers['Content-Range']='bytes 0-'+(content.length-1)+'/'+content.length
    r.headers['Content-Length']=String(content.length)
  })
  content = zip([{flags:1}])
  await assert.rejects(inspectZip(url), /加密/)
  content = zip([{extra:Buffer.of(1,0,0,0)}])
  await assert.rejects(inspectZip(url), /ZIP64/)
  content = zip([{}])
  content.writeUInt16LE(1,content.length-18)
  await assert.rejects(inspectZip(url), /分卷/)
  content = zip([{}])
  content.writeUInt16LE(99,content.readUInt32LE(content.length-6)+10)
  await assert.rejects(inspectZip(url), /Deflate/)
})

test('拒绝重叠条目', async t => {
  serve(t, zip([{name:'a'},{name:'b',offset:0}]))
  await assert.rejects(inspectZip(url))
})

test('拒绝文件头错误、校验不符、解压越界和超大文件', async t => {
  const calls = serve(t, zip([{localMismatch:true},{crc:0},{size:1},{size:64*1024*1024+1}]))
  const a = await inspectZip(url)
  await assert.rejects(extract(a,0))
  await assert.rejects(extract(a,1), /校验/)
  await assert.rejects(extract(a,2), /大小|长度/)
  const count = calls.length
  await assert.rejects(extract(a,3), /64/)
  assert.equal(calls.length, count)
})

test('ZIP 注释内的伪目录结束标记不会遮蔽真正的目录', async t => {
  const comment = Buffer.alloc(22)
  comment.writeUInt32LE(0x06054b50)
  serve(t, zip([{}], comment))
  assert.deepEqual(await extract(await inspectZip(url)), data)
})

test('正在等待读取时可以立即取消', async t => {
  const controller = new AbortController()
  let cancelled = false, timeout
  serve(t, zip([{}]), r=>{
    r.body = new ReadableStream({
      start(c) {
        setTimeout(()=>controller.abort(), 0)
        timeout = setTimeout(()=>c.close(), 250)
      },
      cancel() { cancelled=true; clearTimeout(timeout) }
    })
  })
  await assert.rejects(inspectZip(url, controller.signal), {name:'AbortError'})
  assert.ok(cancelled)
})

test('损坏的后缀范围不能改用另一个版本拼接', async t => {
  const calls=serve(t,zip([{}]),r=>{
    r.headers['Content-Range']='bytes 0-20/22'
  })
  await assert.rejects(inspectZip(url), /变化/)
  assert.equal(calls.length,1)
})
