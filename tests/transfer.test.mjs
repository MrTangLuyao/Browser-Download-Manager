import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import { setImmediate } from 'node:timers/promises'
import { cleanName, filename } from '../extension/meta.js'
import { Sha256 } from '../extension/sha256.js'

const MiB = 1024 * 1024
const source = readFileSync(new URL('../extension/transfer.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '')

// 每次运行单独的工作线程环境。虚拟时钟可以直接跳过重试、超时和限速等待。
function transfer({size = MiB + 17, limit = 4, network = () => ({}), ...options} = {}) {
  const input = Buffer.alloc(size, Buffer.from('0123456789abcdefg'))
  if (size) input[size-1] = 0
  const output = Buffer.alloc(size)
  const timers = new Set(), requests = [], messages = [], self = {}
  let now = 0, length = 0, written = 0, reads = 0, exports = 0
  const schedule = (fn, ms, repeat=0, args=[]) => {
    const t = {fn, at:now + ms, repeat, args}
    timers.add(t)
    return t
  }
  const sleep = ms => new Promise(resolve => schedule(resolve, ms, 0, []))
  const file = {
    getFileHandle:() => file, createSyncAccessHandle:() => file,
    truncate:n => { length = written = n }, getSize:() => length, flush() {}, close() {},
    async getFile() { exports++; await sleep(10); return output },
    write(bytes,{at}) {
      output.set(bytes, at)
      written += bytes.length
      length = Math.max(length, at + bytes.length)
      return bytes.length
    },
    read(bytes,{at}) {
      reads++
      now += 40
      return output.copy(bytes, 0, at, at + bytes.length)
    }
  }
  async function fetch(url, {headers, signal, onProgress}) {
    const match = /^bytes=(\d+)-(\d+)$/.exec(headers.Range)
    const from = match ? +match[1] : 0, end = match ? +match[2]+1 : size
    const req = {from, end, at:now, headers}
    requests.push(req)
    const rule = network(req, requests.length) || {}
    if (rule.buffered) {
      for (let i=0;i<8;i++) {
        await sleep(4000)
        signal.throwIfAborted()
        onProgress()
      }
    }
    if (rule.stall) return new Promise((_,reject) => signal.addEventListener('abort',()=>reject(signal.reason)))
    if (rule.delay) await sleep(rule.delay)
    const body = input.subarray(from, rule.cut ? from + rule.cut : end)
    let offset = 0
    const reader = {
      async read() {
        if (rule.gap) await sleep(rule.gap)
        signal.throwIfAborted()
        if (offset < body.length) {
          const value = body.subarray(offset, offset+(rule.packet||body.length))
          offset += value.length
          return {value, done:false}
        }
        if (rule.failEnd) throw Error('流结束异常')
        if (rule.extra && offset++===body.length) return {value:Buffer.from([1]), done:false}
        return {done:true}
      },
      releaseLock() {}
    }
    return {url, status:rule.status ?? (match ? 206 : 200), body:rule.noBody ? null : {getReader:()=>reader},
      headers:new Headers({
        ...(!rule.unknown ? {'Content-Length':String(end-from)} : {}), ETag:'"v1"',
        ...(match ? {'Content-Range':'bytes '+from+'-'+(end-1)+'/'+size} : {}),
        ...rule.headers
      })}
  }
  runInNewContext(source, {
    self, postMessage:m=>messages.push({...m, at:now}), fetch, filename, cleanName, Sha256,
    navigator:{storage:{getDirectory:()=>file, estimate:()=>({quota:1e9, usage:0})}},
    performance:{now:()=>now}, Date:class extends Date { static now() {return now} },
    AbortSignal, AbortController, Uint8Array,
    setTimeout:(fn,ms,...args)=>schedule(fn,ms,0,args), clearTimeout:t=>timers.delete(t),
    setInterval:(fn,ms)=>schedule(fn,ms,ms,[]), clearInterval:t=>timers.delete(t)
  })
  const send = data => self.onmessage({data})
  const start = overrides => send({type:'start', url:'https://files.invalid/test.bin', limit,
    sha256:createHash('sha256').update(input).digest('hex'), ...options, ...overrides})
  const progress = () => messages.filter(m=>m.type==='progress')
  async function until(predicate) {
    for (let i=0; i<8000; i++) {
      await setImmediate()
      if (predicate(messages.at(-1))) return messages.at(-1)
      const timer = [...timers].sort((a,b)=>a.at-b.at)[0]
      assert(timer, '没有待处理的事件，最近状态为 '+messages.at(-1)?.type)
      now = Math.max(now,timer.at)
      if (timer.repeat) timer.at=now+timer.repeat
      else timers.delete(timer)
      timer.fn(...timer.args)
    }
    assert.fail('工作线程未结束')
  }
  async function verify() {
    const event = await until(m=>['ready','failed'].includes(m?.type))
    assert.equal(event.type,'ready',event.error)
    assert(input.equals(event.file))
    for (const m of progress()) {
      assert.equal(m.counts.reduce((a,b)=>a+b,0),m.received)
      assert(m.rates.every(n=>Number.isFinite(n) && n>=0))
    }
    const last = progress().at(-1)
    assert.equal(last.received,size)
    assert(last.map.every(x=>x===100))
    assert.equal(last.verified,size)
    assert.equal(written,size)
    assert.equal(timers.size,0)
    return last
  }
  start()
  return {send, start, until, requests, progress, verify, schedule, get reads(){return reads}, get exports(){return exports}}
}

test('分段结束时断流只重取最后一字节，各路计数与实际写入字节数一致', async () => {
  const job = transfer({network:(_,i)=>i===2 && {failEnd:true}})
  const last = await job.verify()
  assert.equal(last.retries,1)
  const {end} = job.requests[1]
  assert(job.requests.some(r=>r.from===end-1 && r.end===end))
})

test('同一批 429 和 503 只退避一次，等待重试窗口后逐步恢复并发', async () => {
  const job = transfer({size:12*MiB+17, network:(_,i)=>{
    if (i===1) return
    if (i<=5) return {status:i%2?429:503, headers:{'Retry-After':'1'}}
    return {delay:2100}
  }})
  const last = await job.verify()
  assert.equal(last.retries,4)
  assert(job.requests[5].at>=1000)
  const history = job.progress()
  assert(history.some(p=>p.at<1000 && p.limit===2))
  assert(history.filter(p=>p.at>=1000 && p.at<5000).every(p=>p.active<=2))
  assert(history.some(p=>p.at>5000 && p.active>=3))
})

test('低速时限制预读，等待额度不误报超时，取消限速后恢复 32 路', async () => {
  const job = transfer({size:8*MiB+23, limit:32, speedLimit:2})
  const m = await job.until(p=>p.at>=31000)
  assert.equal(m.active,1)
  const requested=job.requests.reduce((n,r)=>n+r.end-r.from,0)
  assert(requested-m.received<=32768,'提前请求 '+(requested-m.received)+' 字节')
  assert.equal(m.retries,0)
  assert(m.received>57000 && m.received<=m.at*2048/1000)
  job.send({type:'pause'})
  await job.until(p=>p.type==='paused')
  job.start()
  job.send({type:'speed',speedLimit:0})
  const last = await job.verify()
  assert.equal(last.counts.length,32)
  assert(last.counts.every(n=>n>0))
})

test('32 路请求共用整份限速，调高速率后等待中的通道立即参与',async()=>{
  const job=transfer({size:8*MiB+23,limit:32,speedLimit:2})
  await job.until(m=>m?.received>1000)
  job.send({type:'speed',speedLimit:2048})
  const start=await job.until(m=>m?.active===32)
  const later=await job.until(m=>m?.at>=start.at+1200)
  const speed=(later.received-start.received)*1000/(later.at-start.at)
  assert(speed>1.4*MiB && speed<2.4*MiB)
  assert.equal(later.active,32)
  await job.verify()
})

test('暂停后调低限速，旧的未完成分段也会按新额度拆分',async()=>{
  const job=transfer({size:9*MiB+3,limit:4,network:()=>({gap:125})})
  await job.until(m=>m?.active===4 && m.received>1000)
  job.send({type:'pause'})
  await job.until(m=>m.type==='paused')
  const n=job.requests.length
  job.start({speedLimit:3})
  await job.until(m=>m?.type==='progress' && m.active>0 && job.requests.length>n)
  assert(job.requests.slice(n).every(r=>r.end-r.from<=32768))
  job.send({type:'speed',speedLimit:0})
  await job.verify()
})

test('大幅降速时收回多余的在途请求，按新的预读量继续',async()=>{
  const job=transfer({size:8*MiB+91,limit:32,network:(_,i)=>i>1&&{delay:450}})
  const first=await job.until(m=>m?.at>=300)
  assert.equal(first.active,32)
  job.send({type:'speed',speedLimit:2})
  const later=await job.until(m=>m?.at>=31000)
  assert.equal(later.active,1)
  assert.equal(later.retries,0)
  assert(later.received>58000)
  assert(job.requests.filter(r=>r.at>first.at).every(r=>r.end-r.from<=32768))
  job.send({type:'speed',speedLimit:0})
  await job.verify()
})

test('大幅降速与手动暂停相遇时，等待用户继续',async()=>{
  const job=transfer({size:4*MiB,limit:8,network:(_,i)=>i>1&&{delay:500}})
  await job.until(m=>m?.active===8)
  job.send({type:'speed',speedLimit:1})
  job.send({type:'pause'})
  await job.until(m=>m?.type==='paused')
  assert.equal(job.exports,0)
  job.start()
  await job.verify()
})

test('频繁切换限速不丢弃尚未分配的下载额度',async()=>{
  const job=transfer({size:512*1024,limit:1,speedLimit:64})
  const first=await job.until(m=>m?.received>5000)
  for(let n=1;n<=120;n++) job.schedule(()=>job.send({type:'speed',speedLimit:n%2?64:65}),25*n)
  const later=await job.until(m=>m?.at>=first.at+3000)
  assert(later.received-first.received>160000)
  await job.verify()
})

test('缓冲模式持续报告已读字节数时不误报超时',async()=>{
  const job=transfer({size:32768,limit:1,maxRetries:0,network:()=>({buffered:true})})
  const last=await job.verify()
  assert.equal(last.retries,0)
  assert(last.at>=32000)
})

test('请求超时和未收满的分段按剩余范围重试', async () => {
  const job = transfer({network:(_,i)=>i===2?{stall:true}:i===3?{cut:12345}:null})
  const last = await job.verify()
  assert.equal(last.retries,2)
  assert(job.requests.some(r=>r.from===job.requests[2].from+12345))
})

test('校验期间暂停继续，保留校验偏移并停止计算网速', async () => {
  const job = transfer({network:()=>({delay:250})})
  await job.until(()=>job.reads===1)
  job.send({type:'pause'})
  await job.until(p=>p.type==='paused')
  const previous = job.progress().at(-1)
  assert.equal(previous.verified,MiB)
  assert.equal(previous.speed,0)
  const count = job.requests.length
  job.start()
  const last = await job.verify()
  assert.equal(job.reads,2)
  assert.equal(count,job.requests.length)
  assert.equal(previous.average,last.average)
})

test('获取最终文件期间暂停，不导出、不重复校验或下载', async () => {
  const job = transfer({limit:1})
  await job.until(()=>job.exports===1)
  job.send({type:'pause'})
  await job.until(p=>p.type==='paused')
  job.start()
  await job.verify()
  assert.equal(job.reads,2)
  assert.equal(job.requests.length,1)
})

test('文件版本变更时立即停止，禁止导出', async () => {
  const job=transfer({network:(_,i)=>i===2 && {headers:{ETag:'"v2"'}}})
  const result=await job.until(p=>p.type==='failed')
  assert.match(result.error,/文件版本/)
  assert.equal(job.exports,0)
})

test('未知长度、空文件和弱 ETag 均可按单路保存', async () => {
  for (const size of [0,MiB+13]) {
    const job = transfer({size, network:(_,i)=>i===1 ?
      (size ? {headers:{ETag:'W/"v1"'}} : {status:416}) : {unknown:true}})
    const last = await job.verify()
    assert.equal(last.mode,'single')
    assert.equal(last.total,size)
    assert.equal(job.requests.length,2)
    assert.equal(job.requests[1].headers.Range,undefined)
  }
})

test('零至两字节的文件可限速、逐字节读取和校验，只有明确空文件可省略响应体', async () => {
  for (const size of [0,1,2]) {
    for (const limit of [1,32]) {
      const job=transfer({size,limit,speedLimit:1,network:({headers})=>
        !size && headers.Range ? {status:416} : {packet:1,noBody:!size && limit===1}})
      const last=await job.verify()
      assert.equal(last.mode,'single')
      assert.equal(last.counts[0],size)
      assert.equal(job.reads,size?1:0)
    }
  }
  const missing=transfer({limit:1,size:1,network:()=>({noBody:true})})
  await missing.until(m=>m.type==='failed')
  assert.equal(missing.exports,0)
})

test('单路限速下载暂停后从头下载，重置已写入量及分路统计', async () => {
  const job=transfer({size:16385,limit:1,speedLimit:1})
  const m=await job.until(m=>m.received>1000)
  assert(m.received<=m.at*1024/1000)
  job.send({type:'pause'})
  await job.until(m=>m.type==='paused')
  job.start()
  job.send({type:'speed',speedLimit:8})
  const last=await job.verify()
  assert(last.at>=m.at+2000 && last.at<m.at+2500)
  assert.equal(job.requests.length,2)
  assert(job.requests.every(r=>r.from===0 && !r.headers.Range))
})

test('相邻数据包间隔低于超时阈值，整个响应耗时超过一分钟仍可正常结束', async () => {
  const job=transfer({size:2,limit:1,speedLimit:1,network:()=>({packet:1,gap:29000})})
  const last=await job.verify()
  assert.equal(last.retries,0)
  assert(last.at>=87000)
})

test('慢速下载不用等到积累 64 KiB 才显示进度',async()=>{
  const job=transfer({size:32768,limit:1,network:()=>({packet:4096,gap:1200})})
  const sample=await job.until(m=>m?.at>=3000)
  assert.equal(sample.received,8192)
  assert(sample.speed>0)
  await job.verify()
})

test('间歇到达的数据按实际耗时计算，不能显示为瞬时峰值',async()=>{
  const job=transfer({size:24576,limit:1,network:()=>({packet:4096,gap:5700})})
  const first=await job.until(m=>m?.received===4096)
  assert(first.speed>600 && first.speed<810,'首次速度 '+first.speed)
  const later=await job.until(m=>m?.at>10500)
  assert(later.speed>500 && later.speed<810,'间隔期速度 '+later.speed)
  await job.verify()
})

test('同站下载占满连接时延长排队等待，不延长已连上却断流的请求',async()=>{
  for(const waiting of [true,false]) {
    const job=transfer({size:3,limit:1,maxRetries:0,network:()=>waiting?{delay:45000}:{gap:45000}})
    await job.until(m=>m?.at>=20000)
    job.send({type:'siteBusy'})
    if(waiting) {
      const last=await job.verify()
      assert.equal(last.retries,0)
    } else {
      const result=await job.until(m=>m?.type==='failed')
      assert.match(result.error,/超时/)
    }
  }
})

test('暂停发生在服务器退避期，恢复后仍等待服务器指定的时间', async () => {
  const job=transfer({network:(_,i)=>i===2 && {status:503,headers:{'Retry-After':'4'}}})
  await job.until(m=>m.retries===1)
  job.send({type:'pause'})
  await job.until(m=>m.type==='paused')
  const count=job.requests.length
  job.start()
  await job.verify()
  assert(job.requests[count].at>=4000)
})

test('无效分段、超长退避和摘要不符均禁止导出', async () => {
  for (const [rule, reason] of [
    [{extra:true},/分段/],
    [{headers:{'Content-Range':'bytes 2-8/100'}},/分段/],
    [{status:429,headers:{'Retry-After':'999'}},/稍后再试/],
    [null,/校验不匹配/]
  ]) {
    const job = transfer({network:(_,i)=>i===2 && rule, sha256:'f'.repeat(64)})
    const result = await job.until(p=>p.type==='failed')
    assert.match(result.error,reason)
    assert.equal(job.exports,0)
    const last=job.progress().at(-1)
    assert.equal(last.retries,0)
    assert.equal(last.checking,false)
    assert.equal(last.active,0)
    assert.equal(last.speed,0)
    assert(last.rates.every(v=>v===0))
  }
})
