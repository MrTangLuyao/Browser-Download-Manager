import { cleanName } from './meta.js'
import { collectPageLinks, downloadLinks } from './links.js'
import { defaults, readSettings } from './defaults.js'

const rt = chrome.runtime
const engine = rt.getURL('engine.html')
const panel = rt.getURL('panel.html')
const optionsPage = rt.getURL('settings.html')
const settings = () => chrome.storage.session.get(defaults)
const pageKeys = ['auto','floating','skip','types']
const pagePrefs = prefs => Object.fromEntries(pageKeys.map(key=>[key,prefs[key]]))
const drafts = new Map()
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
  const request = downloadLinks(input)
  if (request.error) return request
  return serialize(async () => {
    if (!await available()) {
      await chrome.offscreen.createDocument({
        url:'engine.html', reasons:['BLOBS','WORKERS'],
        justification:'在后台分段下载并将临时文件交给浏览器保存'
      })
    }
    const prefs = await settings()
    const {overrideName,sha256,startAt,paused,folder,speedLimit}=options
    return relay({...request,
      suggested:suggested ? cleanName(suggested) : '', tab,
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

async function setPrefs(changes) {
  await chrome.storage.session.set(changes)
  const prefs=await settings()
  if (pageKeys.some(key=>key in changes)) {
    const config = {kind:'config',prefs:pagePrefs(prefs)}
    for (const t of await chrome.tabs.query({})) tabMessage(t.id,config)
  }
  if (['simultaneous','globalLimit','perSite'].some(key=>key in changes) && await available()) {
    await relay({cmd:'config',prefs})
  }
  return prefs
}

async function handle(msg, sender) {
  if (msg.cmd === 'prefs') return sender.url === panel || sender.url === optionsPage ?
    settings() : chrome.storage.session.get(pagePrefs(defaults))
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
      case 'batch': return submit(msg.urls,'',null,msg)
      case 'page': {
        const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
        if(!tab || tab.url?.startsWith(rt.getURL(''))) throw new Error('请在目标网页点击工具栏中的 BDM')
        try {return (await chrome.scripting.executeScript({target:{tabId:tab.id},func:collectPageLinks}))[0].result}
        catch {throw new Error('请刷新目标网页后，从工具栏打开 BDM')}
      }
      case 'reset': return serialize(()=>setPrefs(defaults))
      case 'prefsSet': return serialize(()=>setPrefs(readSettings(msg)))
      case 'expand': return serialize(async () => {
        const {id} = await chrome.tabs.create({url:panel})
        // 只交给刚打开的标签页，不把下载地址写入网址或浏览器存储。
        drafts.set(id,msg.draft)
        setTimeout(()=>drafts.delete(id),15000)
      })
      case 'list': return serialize(async () => {
        const result = await available() ? await relay(msg) : {items:[]}
        const id = sender.tab?.id
        if (msg.initial && drafts.has(id)) {
          result.draft = drafts.get(id)
          drafts.delete(id)
        }
        return result
      })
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
