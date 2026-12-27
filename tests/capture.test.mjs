import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { setImmediate } from 'node:timers/promises'

const source = name => readFileSync(new URL('../extension/'+name+'.js',import.meta.url),'utf8')
const capture = source('capture')
const stats = source('stats')

function page() {
  const events = {}, requests = []
  let resolvePrefs, receive
  class Anchor extends URL {
    getAttribute(name) { return this[name] }
    hasAttribute(name) { return name==='download' && this.download!==undefined }
  }
  class Area extends Anchor {}
  const runtime = {
    id:'test', onMessage:{addListener:listener=>{receive=listener}},
    sendMessage(message) {
      if (message.cmd==='prefs') return new Promise(resolve=>{resolvePrefs=resolve})
      requests.push(message)
      return Promise.resolve({ok:true})
    }
  }
  const location = new URL('https://files.example.org/')
  runInNewContext(capture, {
    chrome:{runtime}, location, HTMLAnchorElement:Anchor, HTMLAreaElement:Area, clearTimeout,
    window:{addEventListener:(name,fn)=>{events[name]=fn}}
  })
  return {
    requests,
    async load(options={}) {
      resolvePrefs({auto:true,floating:true,...options})
      await setImmediate()
    },
    configure(options={}) { receive({kind:'config',prefs:{auto:true,floating:true,...options}}) },
    restore() { events.pageshow({persisted:true}) },
    click(path, attributes={}, event={}) {
      const link=Object.assign(new Anchor(path,location),attributes)
      let intercepted=false
      events.click({isTrusted:true,button:0,composedPath:()=>[link],
        preventDefault:()=>{intercepted=true},...event})
      return intercepted
    }
  }
}

test('加载配置和恢复缓存页面时优先保留浏览器的原始点击', async () => {
  const p=page()
  assert.equal(p.click('/a.zip'),false)
  await p.load({skip:'example.org'})
  assert.equal(p.click('/a.zip'),false)
  p.configure()
  assert.equal(p.click('/a.zip'),true)
  p.restore()
  assert.equal(p.click('/a.zip'),false)
  await p.load({auto:false})
  assert.equal(p.click('/a.zip'),false)
  assert.equal(p.requests.length,1)
})

test('识别直链、自定义后缀和下载文件名，保留网页自有事件及组合键', async () => {
  const p=page()
  await p.load({types:'.PDF mp4',skip:'cdn.example.com'})
  assert.equal(p.click('/test.BIN'),true)
  assert.equal(p.click('/test.pdf?x=1'),true)
  assert.equal(p.click('/file',{download:'自定义.zip'}),true)
  assert.equal(p.requests.at(-1).suggested,'自定义.zip')
  assert.equal(p.click('/test.zip',{onclick:()=>{}}),false)
  assert.equal(p.click('/script.user.js',{download:''}),false)
  assert.equal(p.click('https://static.cdn.example.com/file.zip'),false)
  for(const e of [{isTrusted:false},{defaultPrevented:true},{button:1},{ctrlKey:true},{shiftKey:true}]){
    assert.equal(p.click('/test.zip',{},e),false)
  }
  assert.equal(p.requests.length,3)
})

test('单路仅在传输尚未结束时提示重新下载', () => {
  const context={}
  runInNewContext(stats,context)
  const {restartNotice}=context.BDM
  const single={mode:'single',received:1,total:3}
  assert.match(restartNotice(single),/从头下载/)
  assert.match(restartNotice({...single,total:null}),/从头下载/)
  assert.equal(restartNotice({...single,received:3}),'')
  assert.equal(restartNotice({...single,checking:true}),'')
  assert.equal(restartNotice({mode:'multi'}),'')
  assert.equal(restartNotice(), '')
})
