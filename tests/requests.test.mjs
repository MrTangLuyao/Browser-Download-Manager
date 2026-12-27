import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {filename} from '../extension/meta.js'

const source = readFileSync(new URL('../scripts/requests.js', import.meta.url), 'utf8')
const remote = 'https://files.test'
const headers = {Range:'bytes=0-0'}
const text = r => new Response(r.body).text()

function setup(streaming, send, origin = 'https://page.test') {
  const record = {aborted:0, count:0}
  const info = {scriptHandler:streaming ? 'Tampermonkey' : 'Violentmonkey'}
  function request(options) {
    record.count++
    record.options = options
    queueMicrotask(() => send(options))
    return {abort() { record.aborted++; options.onabort() }}
  }
  record.fetch = Function('location','GM_info','GM_xmlhttpRequest',source + ';return gmFetch')({origin},info,request)
  return record
}

test('保留中文文件名，跳过格式错误的无关头，保留版本和分段信息', async () => {
  for (const value of ['报告 2025.pdf', Buffer.from('报告 2025.pdf').toString('latin1')]) {
    const opts = setup(false, o => o.onload({
      status:206, response:Uint8Array.of(65).buffer,
      responseHeaders:[
        'HTTP/2 206', 'bad header: invalid', 'X-Bad: x\0y', 'X-Note: 示例',
        'Content-Disposition: attachment; filename="' + value + '"',
        'ETag: "1:2"', 'Content-Range: bytes 0-0/123'
      ].join('\r\n')
    }))
    const response = await opts.fetch(remote,{headers})
    assert.equal(filename(remote,response.headers.get('Content-Disposition')), '报告 2025.pdf')
    assert.equal(response.headers.get('etag'), '"1:2"')
    assert.equal(response.headers.get('Content-Range'), 'bytes 0-0/123')
    assert.equal(response.headers.get('X-Bad'), null)
    assert.equal(await text(response), 'A')
  }
})

test('流式探测返回整包时复用首个请求，结束后释放读取锁', async () => {
  const stream = new Response('hello').body
  const gm = setup(true, o => o.onloadstart({
    status:200, responseHeaders:'Content-Length: 500000000', response:stream, finalUrl:remote+'/redirect'
  }))
  const result = await gm.fetch(remote,{headers})
  assert.equal(gm.options.responseType,'stream')
  assert.equal(gm.options.anonymous,true)
  assert.equal(result.url,remote+'/redirect')
  assert.equal(await text(result),'hello')
  assert.equal(gm.count,1)
  assert.equal(gm.aborted,0)
  assert.equal(stream.locked,false)
})

test('流先到、响应头后到时保留数据，按视图偏移读取字节', async () => {
  const view = new DataView(Uint8Array.of(65,66,67).buffer,1,1)
  for (const streaming of [true,false]) {
    const gm = setup(streaming,o => {
      const response = {status:206,total:900000000,loaded:1,responseHeaders:'Content-Length: 1\r\nContent-Range: bytes 899999999-899999999/900000000'}
      if (streaming) {
        o.onloadstart({response:new ReadableStream({start(c){c.enqueue(view); c.close()}})})
        o.onprogress(response)
      } else {
        o.onprogress(response)
        o.onload({...response,response:view})
      }
    },remote)
    const result = await gm.fetch(remote,{headers:{Range:'bytes=-1'}})
    assert.equal(gm.options.anonymous,false)
    assert.equal(gm.options.responseType,streaming ? 'stream' : 'arraybuffer')
    assert.equal(await text(result),'B')
  }
})

test('脚本管理器已确认完成且长度吻合时，无需等待丢失的流结束信号',async()=>{
  for(const early of [false,true]){
    let feed
    const stream=new ReadableStream({start(c){feed=c}})
    const response={status:200,response:stream,responseHeaders:'Content-Length: 3'}
    const gm=setup(true,o=>o.onloadstart(response))
    const result=await gm.fetch(remote,{headers,signal:AbortSignal.timeout(800)})
    const received=text(result)
    if(early)gm.options.onload(response)
    feed.enqueue(Uint8Array.of(65,66))
    await new Promise(resolve=>setTimeout(resolve,50))
    feed.enqueue(Uint8Array.of(67))
    if(!early)gm.options.onload(response)
    assert.equal(await received,'ABC')
    assert.equal(stream.locked,false)
    assert.equal(gm.aborted,0)
  }
})

test('不能把未完成、长度不足、无长度或压缩响应当作完整的文件',async()=>{
  for(const [length,ready] of [['Content-Length: 1',false],['Content-Length: 2',true],['ETag: "x"',true],
    ['Content-Length: 1\r\nContent-Encoding: gzip',true]]){
    const stream=new ReadableStream({start(c){c.enqueue(Uint8Array.of(65))}})
    const response={status:200,response:stream,responseHeaders:length}
    const gm=setup(true,o=>o.onloadstart(response))
    const controller=new AbortController()
    const body=await gm.fetch(remote,{signal:controller.signal})
    if(ready)gm.options.onload(response)
    const timer=setTimeout(()=>controller.abort(),100)
    try{await assert.rejects(text(body),{name:'AbortError'})}
    finally{clearTimeout(timer)}
  }
})

test('分段省略 Content-Length 时可以依据完整的 Content-Range 收尾',async()=>{
  const gm=setup(true,o=>o.onload({
    status:206,responseHeaders:'Content-Range: bytes 4-5/6',
    response:new ReadableStream({start(c){c.enqueue(Uint8Array.of(65,66))}})
  }))
  const response=await gm.fetch(remote,{headers:{Range:'bytes=4-5'},signal:AbortSignal.timeout(800)})
  assert.equal(await text(response),'AB')
})

test('脚本管理器对空文件不提供响应对象时仍能完成',async()=>{
  for(const streaming of [true,false]){
    const gm=setup(streaming,o=>o.onload({status:200,responseHeaders:'Content-Length: 0'}))
    assert.equal(await text(await gm.fetch(remote)),'')
  }
})

test('后续分段返回整包或服务器拒绝时立即取消源流，保留重试信息', async () => {
  for (const status of [200,503]) {
    let cancelled = 0
    const gm = setup(true,o => o.onloadstart({
      status,responseHeaders:'Retry-After: 5',response:new ReadableStream({cancel(){cancelled++}})
    }))
    const result = await gm.fetch(remote,{headers:{Range:'bytes=14-40'}})
    assert.equal(result.status,status)
    assert.equal(result.headers.get('Retry-After'),'5')
    assert.equal(await text(result),'')
    assert.equal(gm.aborted,1)
    assert.equal(cancelled,1)
  }
})

test('缓冲模式在响应头、进度和结束时都检查容量上限', async () => {
  for (const send of [
    o => o.onreadystatechange({readyState:2,status:200,responseHeaders:'Content-Length: 800000000'}),
    o => o.onprogress({status:200,total:268435457,loaded:1}),
    o => o.onprogress({loaded:268435457}),
    o => o.onload({status:200,response:{byteLength:268435457}})
  ]) {
    const gm = setup(false,send)
    let ticks = 0
    await assert.rejects(gm.fetch(remote,{headers,onProgress:()=>ticks++}),{hard:true,message:/256 MiB/})
    assert.equal(ticks,0)
    assert.equal(gm.aborted,1)
  }
})

test('缓冲模式每 4 秒累计收到 4 KiB，32 秒完成时未触发 30 秒空闲超时', async () => {
  for (const partial of [true,false]) {
    let now = 0, last = 0
    const ticks = []
    const gm = setup(false,o => {
      o.onreadystatechange({readyState:2,status:partial ? 206 : 200,responseHeaders:'Content-Length: 32768'})
      for (now = 4; now < 32; now += 4) o.onprogress({loaded:now*1024,total:32768})
      if (now-last >= 30) o.ontimeout()
      else o.onload({response:new ArrayBuffer(32768)})
    })
    const request = partial ? {Range:'bytes=1024-33791'} : headers
    const result = await gm.fetch(remote,{headers:request,onProgress:()=>ticks.push(last=now)})
    assert.equal((await new Response(result.body).arrayBuffer()).byteLength,32768)
    assert.deepEqual(ticks,[4,8,12,16,20,24,28])
  }
})

test('重复、倒退、异常、超长及流式进度不能延长缓冲模式的等待', async () => {
  for (const streaming of [true,false]) {
    const ticks = []
    let current
    const gm = setup(streaming,o => {
      o.onloadstart({status:200,loaded:1,responseHeaders:'Content-Length: 5'})
      for (current of [0,1,1,0,2,-1,NaN,2.5,'3',6,3]) o.onprogress({loaded:current})
      o.onprogress({loaded:4,error:'failed'})
      o.onprogress({loaded:4,status:0})
      o.onprogress({loaded:4,total:3})
      o.onload({response:streaming ? new Response('hello').body : new TextEncoder().encode('hello')})
      o.onprogress({loaded:5})
    })
    assert.equal(await text(await gm.fetch(remote,{onProgress:()=>ticks.push(current)})),'hello')
    assert.deepEqual(ticks,streaming ? [] : [1,2,3])
  }
})

test('错误状态、越界分段和取消后的回调均不报告进度', async () => {
  let ticks = 0
  const onProgress = () => ticks++
  const tooLong = setup(false,o=>o.onprogress({status:206,loaded:2}))
  await assert.rejects(tooLong.fetch(remote,{headers,onProgress}),{hard:true})
  const failed = setup(false,o=>o.onprogress({status:503,loaded:1}))
  assert.equal((await failed.fetch(remote,{onProgress})).status,503)
  const controller = new AbortController()
  const cancelled = setup(false,o=>{
    controller.abort()
    o.onprogress({status:200,loaded:1})
  })
  await assert.rejects(cancelled.fetch(remote,{signal:controller.signal,onProgress}),{name:'AbortError'})
  assert.equal(ticks,0)
})

test('请求前、中和流式读取时都可以取消，不重复中止', async () => {
  const gm = setup(true,()=>{})
  await assert.rejects(gm.fetch(remote,{signal:AbortSignal.abort()}),{name:'AbortError'})
  assert.equal(gm.count,0)
  const controller = new AbortController()
  const pending = gm.fetch(remote,{signal:controller.signal})
  controller.abort()
  await assert.rejects(pending,{name:'AbortError'})
  assert.equal(gm.aborted,1)
  const stream = new ReadableStream()
  const active = setup(true,o => o.onloadstart({status:200,responseHeaders:'ETag: "a"',response:stream}))
  const current = new AbortController()
  const reading = text(await active.fetch(remote,{signal:current.signal}))
  current.abort()
  await assert.rejects(reading,{name:'AbortError'})
  assert.equal(active.aborted,1)
  assert.equal(stream.locked,false)
})

test('超长分段和中途错误会终止读取，不能作为成功结果导出', async () => {
  const gm = setup(true,o => o.onloadstart({status:206,responseHeaders:'Content-Length: 1',response:new Response('ABC').body}))
  await assert.rejects(text(await gm.fetch(remote,{headers})),{hard:true})
  assert.equal(gm.aborted,1)
  const stream = new ReadableStream()
  const active = setup(true,o => o.onloadstart({status:200,responseHeaders:'Content-Length: 1',response:stream}))
  const reading = text(await active.fetch(remote))
  active.options.onerror()
  active.options.onload({status:200,response:Uint8Array.of(65)})
  await assert.rejects(reading,/网络请求失败/)
  assert.equal(active.aborted,1)
  assert.equal(stream.locked,false)
})

test('拒绝非二进制数据，不把数字字符串当作字节长度分配空白数据', async () => {
  const stream = new ReadableStream({start(c){c.enqueue('123'); c.close()}})
  const active = setup(true,o => o.onloadstart({status:200,responseHeaders:'ETag: "a"',response:stream}))
  await assert.rejects(text(await active.fetch(remote)),{hard:true,message:/二进制/})
  assert.equal(stream.locked,false)
  const buffer = setup(false,o => o.onload({status:200,response:{byteLength:123}}))
  await assert.rejects(buffer.fetch(remote),{hard:true,message:/二进制/})
})
