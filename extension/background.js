import { httpUrl, cleanName } from './meta.js'
import { collectPageLinks } from './links.js'
import { defaults, readSettings } from './defaults.js'

const rt = chrome.runtime
const engine = rt.getURL('engine.html')
const panel = rt.getURL('panel.html')
const optionsPage = rt.getURL('settings.html')
const settings = () => chrome.storage.session.get(defaults)
const ignore = () => {}
const tabMessage = (id, data) => chrome.tabs.sendMessage(id, data, {frameId:0}).catch(ignore)
const available = async () => (await rt.getContexts({documentUrls:[engine]})).length > 0
let queue = Promise.resolve()
function serialize(action) {
  const result = queue.then(action, action)
  queue = result.catch(ignore)
  return result
}

async function relay(data) {
  return rt.sendMessage({...data, to:'engine'})
}

function submit(input, suggested, tab, options={}) {
  const url = httpUrl(input)
  if (!url || url.length > 32768) return {error:'请输入有效的 HTTP 或 HTTPS 文件链接'}
  return serialize(async () => {
    if (!await available()) {
      await chrome.offscreen.createDocument({
        url:'engine.html', reasons:['BLOBS','WORKERS'],
        justification:'在后台分段下载并将临时文件交给浏览器保存'
      })
    }
    const prefs = await settings()
    const {overrideName,sha256,startAt,paused,folder,speedLimit}=options
    return relay({cmd:'add', url, suggested:suggested ? cleanName(suggested) : '', tab,
      ...prefs, overrideName, sha256, startAt, paused,
      folder:folder || prefs.folder, speedLimit:speedLimit ?? prefs.speedLimit})
  })
}

rt.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll()
  chrome.contextMenus.create({
    id:'rf', title:'使用 BDM 下载', contexts:['link'],
    targetUrlPatterns:['https://*/*','http://*/*']
  })
  chrome.contextMenus.create({id:'media',title:'使用 BDM 下载媒体',contexts:['video','audio','image'],
    targetUrlPatterns:['https://*/*','http://*/*']})
  await cleanup()
})
rt.onStartup.addListener(cleanup)
async function cleanup() {
  await serialize(async () => {
    if (await available()) return
    const root = await navigator.storage.getDirectory()
    for await (const name of root.keys()) {
      if (/^rf-[0-9a-f-]{36}\.part$/.test(name)) await root.removeEntry(name).catch(ignore)
    }
  }).catch(ignore)
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!['rf','media'].includes(info.menuItemId)) return
  try {
    const result = await submit(info.menuItemId==='rf'?info.linkUrl:info.srcUrl, '', tab.id)
    if (result.error) await show()
  } catch { await show() }
})

async function show() {
  try { await chrome.action.openPopup() }
  catch { await chrome.tabs.create({url:panel}) }
}

async function status(id) {
  const [item] = await chrome.downloads.search({id})
  return {state:item?.state || 'interrupted', error:item?.error}
}
chrome.downloads.onChanged.addListener(async delta => {
  const state = delta.state?.current
  if (!['complete','interrupted'].includes(state)) return
  if (await available()) {
    await relay({cmd:'saved', downloadId:delta.id, state, error:delta.error?.current}).catch(ignore)
  }
})

let badge = ''
async function update(data) {
  const next = data.badge
  if (next !== badge || !next) {
    badge = next
    await chrome.action.setBadgeBackgroundColor({color:next==='!'?'#414141':'#1677E5'})
    await chrome.action.setBadgeText({text:next})
  }
  if (data.tab != null) await tabMessage(data.tab, {kind:'pill', ...data.pill})
}

async function handle(msg, sender) {
  if (msg.cmd === 'prefs') return settings()
  if (sender.url === engine) {
    switch (msg.cmd) {
      case 'notify': return update(msg)
      case 'export':
        if (!msg.url.startsWith('blob:' + rt.getURL(''))) throw new Error('临时文件不可用')
        return {id:await chrome.downloads.download({
          url:msg.url, filename:[msg.folder,msg.category,msg.name].filter(Boolean).map(cleanName).join('/'),
          conflictAction:'uniquify', ...(msg.saveAs ? {saveAs:true} : {})
        })}
      case 'check': return status(msg.id)
      case 'idle': return serialize(async () => {
        if (await available() && (await relay({cmd:'idle'}))?.idle) await chrome.offscreen.closeDocument()
      })
    }
  }
  if (sender.url === panel || (sender.url === optionsPage && ['prefsSet','reset'].includes(msg.cmd))) {
    switch (msg.cmd) {
      case 'add': return submit(msg.url, '', null, msg)
      case 'batch': {
        if (!Array.isArray(msg.urls) || msg.urls.length>100 || msg.urls.some(u=>!httpUrl(u)||u.length>32768)) throw new Error('请检查批量链接')
        let count=0
        for (const u of msg.urls) {
          const result=await submit(u,'',null,msg)
          if(result.error) return {error:'已添加 '+count+' 项，'+result.error}
          count++
        }
        return {ok:true,count}
      }
      case 'page': {
        const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
        if(!tab || tab.url?.startsWith(rt.getURL(''))) throw new Error('请在目标网页点击工具栏中的 BDM')
        try {return (await chrome.scripting.executeScript({target:{tabId:tab.id},func:collectPageLinks}))[0].result}
        catch {throw new Error('请刷新目标网页后，从工具栏打开 BDM')}
      }
      case 'reset':
        await chrome.storage.session.set(defaults)
        for (const t of await chrome.tabs.query({})) tabMessage(t.id,{kind:'config',prefs:defaults})
        if(await available()) await relay({cmd:'config',prefs:defaults})
        return defaults
      case 'prefsSet': {
        const changes = readSettings(msg)
        await chrome.storage.session.set(changes)
        const prefs=await settings()
        for (const t of await chrome.tabs.query({})) tabMessage(t.id, {kind:'config',prefs})
        if(await available()) await relay({cmd:'config',prefs})
        return prefs
      }
      case 'list': return serialize(async () => await available() ? relay(msg) : {items:[]})
      case 'control': return serialize(async () => {
        if (!await available()) return {items:[]}
        const result = await relay(msg)
        if (result?.native) {
          const id = await chrome.downloads.download({url:result.native, conflictAction:'uniquify'})
          await relay({cmd:'control', action:'remove', id:msg.id})
          return {id}
        }
        return result
      })
      case 'folder': chrome.downloads.show(msg.id); return
      case 'downloads': await chrome.tabs.create({url:'chrome://downloads/'}); return
    }
  }
  if (sender.tab && sender.frameId === 0 && /^https?:/.test(sender.url)) {
    if (msg.cmd==='inline' && ['pause','resume','remove'].includes(msg.action) && await available()) {
      return relay({cmd:'control',id:msg.id,tab:sender.tab.id,action:msg.action})
    }
    if (msg.cmd === 'show') return show()
    if (msg.cmd === 'capture' && (await settings()).auto) {
      return submit(msg.url, msg.suggested, sender.tab.id)
    }
  }
  return {error:'操作不可用'}
}

rt.onMessage.addListener((msg, sender, answer) => {
  if (sender.id !== rt.id || msg?.to !== 'host') return
  handle(msg, sender).then(x => answer(x ?? {}), err => answer({error:err.message}))
  return true
})
