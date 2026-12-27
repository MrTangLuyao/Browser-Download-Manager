import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { filename } from '../extension/meta.js'
import { category } from '../extension/links.js'
import { defaults } from '../extension/defaults.js'

const source = readFileSync(new URL('../extension/engine.js', import.meta.url),'utf8').replace(/^import .*$/gm,'')
const file = i => 'https://files.example/' + i + '.bin'
const settle = () => new Promise(resolve => setImmediate(resolve))

function setup(overrides={}) {
  const workers = [], messages = [], removed = [], revoked = [], timers = new Set()
  const prefs = {...defaults, ...overrides}
  let receive, next = 0, now = 1_000_000, failStart = false, saveError, lockedUntil = 0
  class Worker {
    constructor() {
      if (failStart) throw new Error('start')
      this.sent = []
      workers.push(this)
    }
    postMessage(m) { this.sent.push({...m}) }
    emit(type, data) { this.onmessage({data:{type,...data}}) }
    terminate() { this.stopped = true }
  }
  const runtime = {
    id:'test',
    onMessage:{addListener:listener=>receive=listener},
    async sendMessage(m) {
      messages.push(structuredClone(m))
      if (m.cmd==='export') return {id:++next}
      if (m.cmd==='check') return saveError ?
        {state:'interrupted',error:saveError} : {state:'complete'}
    }
  }
  class FileURL extends URL {
    static createObjectURL() { return 'blob:' + ++next }
    static revokeObjectURL(url) { revoked.push(url) }
  }
  runInNewContext(source,{
    chrome:{runtime}, Worker, URL:FileURL, category, filename, queueMicrotask,
    crypto:{randomUUID:()=>String(++next)},
    navigator:{storage:{getDirectory:()=>({removeEntry(name) {
      if(now<lockedUntil) throw new Error('locked')
      removed.push(name)
    }})}},
    setTimeout(fn,ms) { const t={fn, due:now+ms}; timers.add(t); return t },
    clearTimeout:t=>timers.delete(t), Date:{now:()=>now}
  })
  function send(cmd, data) {
    let result
    receive({to:'engine',cmd,...data},{id:'test'},reply=>result=structuredClone(reply))
    return result
  }
  return {
    workers, messages, removed, revoked,
    add:(i,opts)=>send('add',{...prefs,url:file(i),...opts}),
    batch:(from,n,opts)=>send('batch',{...prefs,urls:Array.from({length:n},(_,i)=>file(i+from)),...opts}),
    list:()=>send('list').items,
    control:(action,id,opts)=>send('control',{action,id,...opts}),
    config:changes=>send('config',{prefs:{...prefs,...changes}}),
    advance(ms) {
      now+=ms
      for(const timer of [...timers]) if(timer.due<=now && timers.delete(timer))timer.fn()
    },
    blockStart(value) { failStart=value },
    lock(ms) { lockedUntil=now+ms },
    failSave(error) { saveError=error }
  }
}

test('batch admission is atomic, deduplicated and announced together',async()=>{
  const s=setup()
  assert.equal(s.batch(1,100,{paused:true})?.ok,true)
  assert.equal(s.batch(1,100,{paused:true})?.ok,true)
  assert.equal(s.list().length,100)
  assert.match(s.batch(80,100,{paused:true}).error,/任务/)
  assert.equal(s.list().length,100)
  await settle()
  assert.equal(s.messages.filter(m=>m.to==='panel').length,1)
  assert.equal(s.messages.filter(m=>m.cmd==='notify').at(-1).badge,'100')
  s.control('allResume')
  assert.equal(s.workers.length,2)
  assert.equal(s.list().filter(j=>j.state==='queued').length,98)
})

test('a running transfer stays visible if another task is queued on the same page',async()=>{
  const s=setup({simultaneous:1})
  const a=s.add(1,{tab:7}), b=s.add(2,{tab:7})
  s.workers[0].emit('progress',{received:24,total:100,speed:20})
  await settle()
  const last=()=>s.messages.filter(m=>m.cmd==='notify').at(-1).pill
  assert.equal(last().id,a.id)
  assert.equal(last().percent,24)
  s.control('remove',a.id)
  await settle()
  assert.equal(last().id,b.id)
  assert.equal(last().state,'running')
  assert.equal(s.workers[0].stopped,true)
  s.workers[0].emit('ready',{file:new Blob()})
  assert.equal(s.messages.some(m=>m.cmd==='export'),false)
})

test('background jobs do not update the badge on every progress sample',async()=>{
  const s=setup()
  s.add(1)
  await settle()
  for(let i=0;i<5;i++){
    s.workers[0].emit('progress',{received:i,total:10,speed:1})
    await settle()
  }
  assert.equal(s.messages.filter(m=>m.cmd==='notify').length,1)
  assert.equal(s.list()[0].history.length,5)
})

test('worker start failure frees the slot and leaves a retryable job',async()=>{
  const s=setup({simultaneous:1})
  s.blockStart(true)
  const a=s.add(1)
  s.blockStart(false)
  s.add(2)
  await settle()
  assert.equal(a.ok,true)
  assert.deepEqual(s.list().map(j=>j.state),['failed','running'])
  s.control('retry',a.id)
  assert.equal(s.list()[0].state,'queued')
  assert.equal(s.removed.length,1)
})

test('per site limits, priority and live bandwidth redistribution',()=>{
  const s=setup({simultaneous:3,perSite:1,globalLimit:120})
  const a=s.add(1,{speedLimit:20})
  s.add(2)
  const c=s.add(3)
  s.add(4,{url:'https://other.example/a.bin'})
  assert.equal(s.workers.length,2)
  const last=i=>s.workers[i].sent.at(-1).speedLimit
  assert.equal(last(0),20)
  assert.equal(last(1),100)
  s.control('first',c.id)
  s.control('pause',a.id)
  s.workers[0].emit('paused')
  assert.equal(s.list()[0].id,c.id)
  assert.equal(s.list()[0].state,'running')
  assert.equal(last(1),60)
  assert.equal(last(2),60)
  s.config({perSite:2,globalLimit:90})
  assert.equal(s.workers.length,4)
  assert.equal(last(1),30)
  assert.equal(last(2),30)
  assert.equal(last(3),30)
})

test('scheduled jobs start on time, removed timers stay removed',()=>{
  const s=setup()
  const a=s.add(1,{startAt:1_003_000})
  s.add(2,{startAt:1_002_000})
  s.control('remove',a.id)
  s.advance(1999)
  assert.equal(s.workers.length,0)
  s.advance(1)
  assert.equal(s.workers.length,1)
  s.advance(1001)
  assert.equal(s.workers.length,1)
})

test('a failed save can reuse the completed file until expiry',async()=>{
  const s=setup()
  const a=s.add(1)
  s.failSave('FILE_NO_SPACE')
  s.workers[0].emit('ready',{name:'a.bin',file:new Blob(['a'])})
  await settle()
  assert.equal(s.list()[0].cached,true)
  assert.equal(s.removed.length,0)
  s.failSave(null)
  s.control('retry',a.id)
  await settle()
  assert.equal(s.workers.length,1)
  assert.equal(s.list()[0].state,'complete')
  assert.equal(s.revoked.length,1)
  assert.equal(s.removed.length,1)
  s.add(2)
  s.failSave('FILE_NO_SPACE')
  s.workers[1].emit('ready',{name:'b.bin',file:new Blob(['b'])})
  await settle()
  s.advance(1_800_000)
  await settle()
  assert.equal(s.list()[1].cached,false)
  assert.equal(s.revoked.length,2)
  assert.equal(s.removed.length,2)
})

test('retrying an old failure cannot duplicate a newer transfer',async()=>{
  const s=setup()
  const first=s.add(1)
  s.workers[0].emit('failed',{error:'disconnected'})
  await settle()
  s.add(1)
  assert.match(s.control('retry',first.id).error,/同一链接/)
  assert.match(s.control('native',first.id).error,/同一链接/)
  assert.equal(s.workers.length,2)
})

test('resume before the pause acknowledgement preserves queue order',()=>{
  const s=setup({simultaneous:1})
  s.batch(1,2)
  s.control('allPause')
  s.control('allResume')
  s.workers[0].emit('paused')
  assert.deepEqual(s.list().map(j=>j.state),['running','queued'])
  assert.deepEqual(s.workers[0].sent.map(m=>m.type),['start','pause','start'])
})

test('pause while the ready message is in flight delays the browser handoff',async()=>{
  const s=setup()
  const a=s.add(1)
  s.control('pause',a.id)
  s.workers[0].emit('ready',{name:'a.bin',file:new Blob(['a'])})
  await settle()
  assert.equal(s.list()[0].state,'paused')
  assert.equal(s.messages.some(m=>m.cmd==='export'),false)
  s.control('resume',a.id)
  await settle()
  assert.equal(s.list()[0].state,'complete')
  assert.equal(s.workers.length,1)
})

test('the engine stays open until the last temporary file is unlocked',async()=>{
  const s=setup()
  const a=s.add(1)
  s.lock(4000)
  s.control('remove',a.id)
  await settle()
  for(const ms of [80,160,320,640,1280,2560]){
    s.advance(ms)
    await settle()
    assert.equal(s.messages.some(m=>m.cmd==='idle'),false)
  }
  assert.equal(s.removed.length,1)
  s.advance(1000)
  assert.equal(s.messages.at(-1).cmd,'idle')
})

test('a locked failed download does not block the next job',async()=>{
  const s=setup({simultaneous:1})
  s.batch(1,2)
  s.lock(4000)
  s.workers[0].emit('failed',{error:'network'})
  await settle()
  assert.deepEqual(s.list().map(j=>j.state),['failed','running'])
  assert.equal(s.removed.length,0)
})

test('busy connection slots only extend the wait for the same origin',()=>{
  const s=setup({simultaneous:3,perSite:3})
  s.add(1)
  s.add(2)
  s.add(3,{url:'https://files.example:8080/file.bin'})
  const activity=()=>s.workers.map(w=>w.sent.filter(m=>m.type==='siteBusy').length)
  const report=channels=>s.workers[0].emit('progress',{active:32,open:Array(channels).fill(true),traffic:true})
  report(1)
  assert.deepEqual(activity(),[0,0,0])
  report(6)
  report(6)
  assert.deepEqual(activity(),[1,1,0])
})
