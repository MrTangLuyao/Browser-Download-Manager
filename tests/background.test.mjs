import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { defaults, readSettings } from '../extension/defaults.js'
import { cleanName } from '../extension/meta.js'
import { downloadLinks, collectPageLinks } from '../extension/links.js'

const source=readFileSync(new URL('../extension/background.js',import.meta.url),'utf8').replace(/^import .*$/gm,'')

function setup(){
  const prefix='chrome-extension://test/'
  const sent=[],changed=[],session={},timers=[]
  const event={addListener(){}}
  let receive, open=false, created=0, id=0
  const chrome={
    runtime:{
      id:'test',getURL:name=>prefix+name,
      onInstalled:event,onStartup:event,onMessage:{addListener:f=>receive=f},
      getContexts:async()=>open?[{}]:[],
      sendMessage:async m=>{
        sent.push(structuredClone(m))
        return m.cmd==='list'?{items:[]}:{ok:true}
      }
    },
    offscreen:{async createDocument(){created++;open=true}},
    storage:{session:{
      async get(obj){return Object.fromEntries(Object.keys(obj).map(k=>[k,session[k]??obj[k]]))},
      async set(obj){Object.assign(session,obj)}
    }},
    tabs:{
      async create(){return {id:++id}},
      async query(){return [{id:7}]},
      async sendMessage(id,m){changed.push(structuredClone({id,...m}))}
    },
    contextMenus:{onClicked:event},downloads:{onChanged:event}
  }
  runInNewContext(source,{chrome,downloadLinks,collectPageLinks,cleanName,defaults,readSettings,setTimeout:fn=>timers.push(fn)})
  function send(data,tab,url=prefix+'panel.html'){
    const sender={id:'test',url,tab:tab?{id:tab}:undefined,frameId:0}
    return new Promise(resolve=>receive({...data,to:'host'},sender,m=>resolve(structuredClone(m))))
  }
  return {send,sent,changed,session,created:()=>created,expire:()=>timers.forEach(fn=>fn())}
}

test('批量链接一次入队，格式错误时不提交任何任务',async()=>{
  const s=setup()
  const urls=Array.from({length:100},(_,i)=>'https://example.com/'+i+'.bin')
  assert.ok((await s.send({cmd:'batch',urls:[...urls,urls[0]]})).error)
  assert.ok((await s.send({cmd:'batch',urls:[urls[0],'bad']})).error)
  assert.equal(s.created(),0)
  await Promise.all([s.send({cmd:'batch',urls}),s.send({cmd:'add',url:urls[1]})])
  assert.equal(s.created(),1)
  assert.equal(s.sent.length,2)
  assert.deepEqual(s.sent[0].urls,urls)
  assert.equal(s.sent[0].limit,32)
})

test('工具栏草稿仅交给新开标签页一次，不写入设置，未领取时过期',async()=>{
  const s=setup()
  const draft={fields:{urls:'https://example.com/dl?token=temporary'}}
  const list={cmd:'list',initial:true}
  const opening=s.send({cmd:'expand',draft})
  assert.equal((await s.send(list,2)).draft,undefined)
  await opening
  assert.deepEqual((await s.send(list,1)).draft,draft)
  assert.equal((await s.send(list,1)).draft,undefined)
  await s.send({cmd:'expand',draft})
  s.expire()
  assert.equal((await s.send(list,2)).draft,undefined)
  assert.deepEqual(s.session,{})
})

test('网页只接收接管相关的设置，修改下载目录和连接数不广播到网页',async()=>{
  const s=setup()
  await s.send({cmd:'prefsSet',folder:'work',limit:7})
  assert.equal(s.changed.length,0)
  await s.send({cmd:'prefsSet',auto:false})
  const prefs={auto:false,floating:true,skip:'',types:''}
  assert.deepEqual(s.changed,[{id:7,kind:'config',prefs}])
  assert.deepEqual(await s.send({cmd:'prefs'},7,'https://example.com/'),prefs)
  assert.equal((await s.send({cmd:'prefs'})).folder,'work')
  assert.ok((await s.send({cmd:'capture',url:'https://example.com/file'},7,'https://example.com/')).error)
  assert.equal(s.created(),0)
})
