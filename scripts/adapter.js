// 每个任务独立持有文件分块，不写入来源网站的存储空间。
function createFile() {
  let parts = [], size = 0, blob
  const writer = {
    truncate() { parts = []; size = 0; blob = null },
    write(data, {at}) {
      if (!data.length) return 0
      parts.push({at, data:new Blob([data])})
      size = Math.max(size, at + data.length)
      return data.length
    },
    getSize() { return size },
    flush() {
      if (blob) return
      parts.sort((a,b) => a.at - b.at)
      let end = 0
      const ordered = []
      for (const part of parts) {
        if (part.at > end) throw Error('文件分段不完整')
        const data = part.at < end ? part.data.slice(end - part.at) : part.data
        ordered.push(data)
        end += data.size
      }
      if (end !== size) throw Error('文件长度不符')
      blob = new Blob(ordered, {type:'application/octet-stream'})
      parts = []
    },
    async read(target, {at}) {
      const bytes = await blob.slice(at, at + target.length).arrayBuffer()
      target.set(new Uint8Array(bytes))
      return bytes.byteLength
    },
    close() {}
  }
  return {createSyncAccessHandle:() => writer, getFile:() => blob}
}

// 复用扩展的任务调度。网络请求始终留在脚本管理器的隔离环境内。
class Transfer {
  constructor() {
    const channel = this.channel = {}
    const storage = {
      getDirectory:() => ({getFileHandle:createFile}),
      estimate:() => ({quota:Infinity, usage:0})
    }
    installTransfer(channel, data => queueMicrotask(() => {
      if (this.channel) this.onmessage?.({data})
    }), {storage})
  }
  postMessage(data) { this.channel?.onmessage({data}) }
  terminate() {
    this.postMessage({type:'pause'})
    this.channel = null
  }
}

// 仅在交给浏览器的瞬间创建临时地址。
class FileURL extends URL {
  static createObjectURL(blob) { return blob }
  static revokeObjectURL() {}
}

function handoff(file, name) {
  const link = document.createElement('a')
  if (typeof file === 'string') {
    link.href = file
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
  } else {
    link.href = URL.createObjectURL(file)
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
  }
  link.download = cleanName(name)
  link.click()
}

let prefs = {...defaults}, sequence = 0
let overlay, panelReady, lastPill, focusPanel, previousFocus
const listeners = new Map()
function syncCapture() {
  const visible = prefs.floating && !overlay?.isConnected
  const receive = listeners.get('capture')
  receive({kind:'config',prefs:{...prefs, floating:visible}})
  if (visible && lastPill) receive(lastPill)
}
function endpoint(name) {
  return {runtime:{
    id:'bdm',
    getManifest:() => ({version}),
    onMessage:{addListener:fn => listeners.set(name,fn)},
    sendMessage:message => send(message)
  }}
}

function engine(data) {
  return new Promise((resolve, reject) => {
    try { listeners.get('engine')({...data,to:'engine'}, {id:'bdm'}, resolve) }
    catch (error) { reject(error) }
  })
}

function submit(input, options) {
  const url = httpUrl(input)
  if (!url || url.length > 32768) return {error:'请输入有效的文件直链'}
  const {suggested, overrideName, sha256, startAt, paused, speedLimit} = options
  return engine({cmd:'add', url, tab:1, ...prefs, suggested, overrideName, sha256, startAt, paused,
    speedLimit:speedLimit ?? prefs.speedLimit})
}

async function send(m) {
  if (m.to === 'panel') return listeners.get('panel')?.(m)
  switch (m.cmd) {
    case 'prefs': return prefs
    case 'prefsSet':
    case 'reset': {
      prefs = m.cmd === 'reset' ? {...defaults} : {...prefs,...readSettings(m)}
      syncCapture()
      await engine({cmd:'config',prefs})
      return prefs
    }
    case 'list': return engine(m)
    case 'page': return collectPageLinks()
    case 'show': return openPanel()
    case 'capture': return prefs.auto ? submit(m.url,m) : {}
    case 'add': return submit(m.url,m)
    case 'batch': {
      if (m.urls.length > 100) return {error:'每批最多 100 个链接'}
      for (const url of m.urls) {
        const item = await submit(url,m)
        if (item.error) return item
      }
      return {ok:true}
    }
    case 'inline':
    case 'control': {
      const result = await engine({...m,cmd:'control'})
      if (result.native) {
        handoff(result.native, filename(result.native,''))
        return engine({cmd:'control',id:m.id,action:'remove'})
      }
      return result
    }
    case 'notify': {
      const pill = {kind:'pill', ...m.pill}
      lastPill = ['complete','failed','removed'].includes(pill.state) ? null : pill
      if (!overlay?.isConnected) listeners.get('capture')(pill)
      return
    }
    case 'export':
      handoff(m.url,m.name)
      return {id:++sequence}
    case 'check': return {state:'complete'}
    case 'idle':
      if ((await engine({cmd:'idle'})).idle) await engine({cmd:'control',action:'clear'})
      return
  }
}

function openPanel() {
  if (!overlay) {
    overlay = document.createElement('div')
    overlay.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;display:block!important'
    const root = overlay.attachShadow({mode:'closed'})
    const css = document.createElement('style')
    css.textContent = panelCSS
    const panel = document.createElement('div')
    panel.className = 'panel'
    panel.setAttribute('role','dialog')
    panel.setAttribute('aria-modal','true')
    panel.setAttribute('aria-label','BDM')
    panel.innerHTML = panelHTML
    root.append(css,panel)
    const manager = root.querySelector('#manager')
    const settings = root.querySelector('#prefs')
    focusPanel = () => {
      const target = !settings.hidden ? settings.querySelector('[aria-pressed=true]') :
        !root.querySelector('#picker').hidden ? root.querySelector('#find') :
        manager.querySelector('nav [aria-pressed=true]')
      target?.focus({preventScroll:true})
    }
    settings.hidden = true
    settings.querySelector('[data-group=files]').hidden = true
    function exitSettings() {
      settings.hidden = true
      manager.hidden = false
      root.querySelector('#settings').focus({preventScroll:true})
    }
    const close = () => {
      overlay.remove()
      if (previousFocus?.isConnected) previousFocus.focus?.({preventScroll:true})
      previousFocus = null
      syncCapture()
    }
    panel.addEventListener('click',e => { if (e.target === panel) close() })
    for (const type of ['keyup','keydown','keypress','paste','copy','input','click','submit']) {
      root.addEventListener(type,e => {
        e.stopPropagation()
        if (type === 'keydown' && e.key === 'Tab') {
          const controls = Array.from(root.querySelectorAll('button,input,select,textarea,summary'))
            .filter(el => el.tabIndex >= 0 && !el.disabled && el.checkVisibility({visibilityProperty:true}))
          if (controls.length && root.activeElement === (e.shiftKey ? controls[0] : controls.at(-1))) {
            e.preventDefault()
            controls.at(e.shiftKey ? -1 : 0).focus()
          }
        }
        if (type === 'keydown' && !e.isComposing && e.key === 'Escape') {
          if (!settings.hidden) { e.preventDefault(); exitSettings() }
          else if (root.querySelector('#picker').hidden) close()
        }
      })
    }
    const doc = {
      head:root, documentElement:panel,
      addEventListener:(...args) => root.addEventListener(...args),
      querySelector:s => root.querySelector(s), querySelectorAll:s => root.querySelectorAll(s),
      getElementById:id => root.getElementById(id),
      createElement:tag => document.createElement(tag),
      importNode:node => document.importNode(node,true),
      createDocumentFragment:() => document.createDocumentFragment()
    }
    const api = endpoint('panel')
    api.inPage = true
    api.extension = {getViews:() => []}
    api.tabs = {getCurrent:async() => ({}),remove:close}
    let settingsReady
    api.runtime.openOptionsPage = async () => {
      settingsReady ??= mountSettings(settings,{version,close:exitSettings,send})
      manager.hidden = true
      settings.hidden = false
      settings.scrollTop = 0
      settings.querySelector('[aria-pressed=true]').focus({preventScroll:true})
      return settingsReady
    }
    root.querySelector('#reset').title = '恢复当前页面的默认设置'
    panelReady = installPanel(doc,api)
  }
  if (!overlay.isConnected) {
    previousFocus = document.activeElement
    document.documentElement.append(overlay)
  }
  syncCapture()
  return panelReady.then(() => { if (overlay.isConnected) focusPanel() })
}

installEngine(endpoint('engine'), Transfer, {storage:{getDirectory:() => ({removeEntry() {}})}},
  {randomUUID:() => String(++sequence)}, FileURL)
installCapture(endpoint('capture'))
GM_registerMenuCommand('BDM 下载管理', openPanel)
