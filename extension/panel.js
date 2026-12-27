import { parseLinks } from './links.js'
import { cleanName } from './meta.js'
import { inspectZip, extractEntry } from './archive.js'
import { defaults } from './defaults.js'

const $=(s,root=document)=>root.querySelector(s)
const rt=chrome.runtime
$('#version').textContent=rt.getManifest().version
const popup=chrome.extension.getViews({type:'popup'}).includes(window)
if(popup) document.documentElement.classList.add('popup')
$('#expand').hidden=!popup
$('#grab').hidden=!popup
const style=document.createElement('style')
style.textContent=BDM.css
document.head.append(style)
BDM.ripple(document)
const tasks=$('#tasks'), items=new Map(), rows=new Map()
const busyStates=['running','paused','pausing']
let view, pickerAbort, entries=[], archive, pending=[], prefs={}
let fitTimer
function fitPopup(){
  if(!popup||view!=='home')return
  clearTimeout(fitTimer)
  fitTimer=setTimeout(()=>{
    if(view!=='home'||innerWidth<300)return
    const root=document.documentElement
    if(root.scrollWidth>innerWidth)root.style.setProperty('--task-width',innerWidth+'px')
    if(root.scrollHeight>innerHeight+1){
      const space=innerHeight-$('header').offsetHeight-$('footer').offsetHeight
      if(space>150)root.style.setProperty('--task-height',space+'px')
    }
  },100)
}
if(popup)window.addEventListener('resize',fitPopup)
const show=(message='')=>{
  $('#message').hidden=!message
  $('#message').textContent=message
  if(message) $('#scroll').scrollTop=0
}
async function call(cmd,options={}) {
  try {
    const result=await rt.sendMessage({...options,to:'host',cmd})
    if(result?.error) throw new Error(result.error)
    return result
  } catch(err) {show(err.message || '请重新打开扩展')}
}

function change(next) {
  if(next!=='add') hidePicker()
  show()
  view=next
  fitPopup()
  for(const id of ['home','prefs','add']) $('#'+id).hidden=id!==view
  $('#homeBtn').hidden=!items.size
  $('#homeBtn').classList.toggle('active',view==='home')
  $('#addBtn').classList.toggle('active',view==='add')
  $('#settings').classList.toggle('active',view==='prefs')
  $('h1').textContent=view==='prefs'?'BDM 设置':view==='add'?'BDM 新建下载':'BDM 下载管理'
  $('#scroll').scrollTop=0
  if(next==='prefs' && navigator.storage?.estimate) navigator.storage.estimate().then(({quota,usage})=>{
    $('#space').textContent='可用临时空间约 '+BDM.size(quota-usage)
  })
}
function back() {change(items.size?'home':'add')}
$('#back').onclick=back
$('#settings').onclick=()=>view==='prefs'?back():change('prefs')
$('#addBtn').onclick=()=>{change('add');$('#urls').focus()}
$('#homeBtn').onclick=back
$('#close').onclick=()=>{
  if(view==='prefs'||(view==='add'&&items.size))back()
  else if(popup)window.close()
  else chrome.tabs.getCurrent().then(t=>chrome.tabs.remove(t.id))
}
$('#expand').onclick=()=>chrome.tabs.create({url:rt.getURL('panel.html')})
$('#library').onclick=()=>call('downloads')
function tab(id) {
  for (const b of document.querySelectorAll('nav button')){
    b.setAttribute('aria-pressed',String(b.dataset.group===id))
    b.classList.toggle('active',b.dataset.group===id)
    $('#'+b.dataset.group).hidden=b.dataset.group!==id
  }
}
for(const b of document.querySelectorAll('nav button')) b.onclick=()=>tab(b.dataset.group)
tab('general')
const marks=defaults
$('#limit').max=defaults.limit
function paintSlider(el) {
  const span=+el.max- +el.min
  const at=(+el.value- +el.min)/span
  const mark=(marks[el.id]- +el.min)/span
  const track=el.parentNode
  track.style.setProperty('--origin',mark)
  track.style.setProperty('--left',Math.min(at,mark))
  track.style.setProperty('--right',1-Math.max(at,mark))
  track.parentElement.classList.toggle('changed',at!==mark)
  $('output[for="'+el.id+'"]').textContent=el.value
}
function applyPrefs(obj) {
  if(!obj)return
  prefs=obj
  for(const [key,value] of Object.entries(obj)){
    const input=document.getElementById(key)
    if(!input)continue
    if(typeof value==='boolean') input.checked=value
    else input.value=value
    if(input.type==='range')paintSlider(input)
  }
}
$('#reset').onclick=async()=>applyPrefs(await call('reset'))
for(const el of document.querySelectorAll('#prefs input')){
  if(el.type==='range') {
    const track=document.createElement('div')
    track.className='rail'
    el.replaceWith(track)
    track.append(document.createElement('i'),el)
    el.oninput=()=>paintSlider(el)
    el.title='默认值 '+marks[el.id]
  }
  el.onchange=async()=>{
    if(!el.reportValidity())return
    const value=el.type==='checkbox'?el.checked:el.type==='text'?el.value:+el.value
    applyPrefs(await call('prefsSet',{[el.id]:value}))
  }
}
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='session')call('prefs').then(applyPrefs)
})

const control=(action,id,options)=>call('control',{action,id,...options})
function rowFor(id) {
  const row=document.importNode($('#task').content.firstElementChild,true)
  const find=sel=>$(sel,row)
  const metrics=BDM.create()
  row.prepend(metrics)
  const buttons=Array.from(find('.actions').children)
  row.placeActions=busy=>{
    const target=find(busy?'.bar':'.actions')
    if(buttons[0].parentNode!==target)target.append(...buttons)
    find('.actions').hidden=!!busy
  }
  const confirm=find('.confirm')
  const limit=find('.limitBox')
  find('.cmd').onclick=async()=>{
    const j=items.get(id)
    if(j.state==='complete')return call('folder',{id:j.downloadId})
    await control(({paused:'resume',failed:'retry',scheduled:'now'})[j.state]||'pause',id)
  }
  find('.cancel').onclick=()=>{
    if(['complete','failed'].includes(items.get(id).state))control('remove',id)
    else confirm.hidden=!confirm.hidden
  }
  $('button',confirm).onclick=()=>confirm.hidden=true
  $('.danger',confirm).onclick=()=>control('remove',id)
  find('.native').onclick=()=>control('native',id)
  find('.front').onclick=async()=>{
    await control('first',id)
    const current=items.get(id)
    const rest=Array.from(items).filter(([key])=>key!==id)
    if(!current)return
    items.clear()
    items.set(id,current)
    for(const [key,j] of rest)items.set(key,j)
    layout()
  }
  find('.copy').onclick=async()=>{
    try{
      const url=(await control('urls',id,{ids:[id]}))?.urls?.[0]
      if(!url)throw new Error()
      await navigator.clipboard.writeText(url)
      find('.copy').textContent='已复制'
      setTimeout(()=>find('.copy').textContent='复制链接',1200)
    }catch{show('复制失败，请检查剪贴板权限')}
  }
  find('.speedBtn').onclick=()=>{
    limit.hidden=!limit.hidden
    $('input',limit).value=items.get(id).speedLimit||0
  }
  $('button',limit).onclick=async()=>{
    const input=$('input',limit)
    if(input.reportValidity()&&await control('speed',id,{value:+input.value}))limit.hidden=true
  }
  rows.set(id,row)
  return row
}
function draw(j) {
  const row=rows.get(j.id)||rowFor(j.id)
  const find=sel=>$(sel,row)
  const s=j.state, progress=j.progress
  const done=s==='complete', failed=s==='failed', busy=busyStates.includes(s)&&j.progress.mode
  const locked=['saving','stopping'].includes(s)
  row.dataset.state=s
  row.placeActions(busy)
  find('.brief').hidden=!!busy
  find('.metrics').hidden=!busy
  if(busy)BDM.render(find('.metrics'),j)
  else{
    find('b').textContent=j.name
    find('b').title=j.name
    find('.brief span').textContent=done?(j.checked?'校验通过，已保存 ':'已保存 ')+BDM.size(progress.total):
      s==='scheduled'?new Date(j.startAt).toLocaleString('zh-CN',{hour12:false}):BDM.status[s]
  }
  find('.cmd').textContent=done?'打开文件夹':failed?(j.cached?'重新保存':'重试'):
    s==='paused'?'继续':s==='scheduled'?'立即开始':'暂停'
  find('.cmd').hidden=locked
  find('.cmd').disabled=s==='pausing'
  find('.cmd').title=progress.mode==='single'&&busy?'单路任务继续时从头下载':''
  find('.front').hidden=s!=='queued'
  find('.native').hidden=!failed || j.checked
  find('.error').hidden=!failed
  if(failed)find('.error').textContent=j.error
  find('.cancel').hidden=locked
  find('.cancel').textContent=done||failed?'移除':'取消'
  find('.speedBtn').hidden=locked||failed||done
  find('.speedBtn').textContent=j.speedLimit?j.speedLimit+' KB/s':'限速'
  if(done||failed||locked){
    find('.confirm').hidden=true
    find('.limitBox').hidden=true
  }
}
const order={running:0,pausing:0,saving:1,failed:2,paused:3,queued:4,scheduled:5,complete:6,stopping:7}
function visible() {
  const query=$('#search').value.trim().toLowerCase(),type=$('#category').value,state=$('#state').value
  return Array.from(items.values()).filter(j=>(!query||(j.name+' '+j.site).toLowerCase().includes(query))&&
    (!type||type===j.category)&&(!state||(state==='waiting'?['scheduled','queued'].includes(j.state):state===j.state)))
    .sort((a,b)=>order[a.state]-order[b.state])
}
function layout() {
  fitPopup()
  const sorted=visible()
  const ids=new Set(sorted.map(x=>x.id))
  for(const [id,row] of rows)if(!ids.has(id))row.remove()
  sorted.forEach((j,i)=>{
    const row=rows.get(j.id)
    if(tasks.children[i]!==row)tasks.insertBefore(row,tasks.children[i]||null)
  })
  $('#none').hidden=sorted.length>0
  $('#filters').hidden=items.size<2&&sorted.length===items.size
  $('#bulk').hidden=items.size<2
  $('#clear').hidden=!Array.from(items.values()).some(j=>j.state==='complete')
  $('#homeBtn').hidden=!items.size
  if(!items.size&&view==='home')change('add')
}
for(const name of ['search','category','state'])$('#'+name).oninput=layout
function update(m){
  if(m.reset){
    for(const [id,j] of items)if(j.state==='complete')update({id})
    return
  }
  const {id,item}=m
  const old=items.get(id)
  if(!item){items.delete(id);rows.get(id)?.remove();rows.delete(id)}
  else {items.set(id,item);draw(item)}
  if(old?.state!==item?.state||old?.category!==item?.category||old?.name!==item?.name)layout()
}
$('#clear').onclick=()=>control('clear')
$('#pauseAll').onclick=()=>control('allPause')
$('#resumeAll').onclick=()=>control('allResume')
$('#saveList').onclick=async()=>{
  const response=await control('urls',null,{ids:visible().map(j=>j.id)})
  if(response?.urls?.length)downloadBlob(new Blob([response.urls.join('\r\n')],{type:'text/plain'}),'BDM.txt')
}
function downloadBlob(blob,name) {
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  a.download=cleanName(name)
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}

function hidePicker(){
  pickerAbort?.abort()
  $('#picker').hidden=true
  entries=[]
  archive=null
  $('#choices').replaceChildren()
  $('#zip').disabled=false
}
function filterPicker(){
  const query=$('#find').value.trim().toLowerCase()
  const kind=$('#kind').value
  for(const {node,data} of entries){
    node.hidden=!!((kind&&kind!==data.kind)||!node.title.toLowerCase().includes(query))
  }
}
$('#kind').oninput=filterPicker
$('#find').oninput=filterPicker
$('#dismiss').onclick=hidePicker
$('#selectAll').onclick=()=>{
  const subset=entries.filter(x=>!x.node.hidden)
  const value=!subset.every(x=>x.check.checked)
  for(const e of subset)e.check.checked=value
}
$('#pick').onclick=()=>{
  const links=entries.filter(x=>x.check.checked).map(x=>x.data.url)
  if(!links.length)return show('请先选择链接')
  if(links.length>100)return show('每批最多 100 个链接')
  $('#urls').value=[$('#urls').value.trim(),...links].filter(Boolean).join('\n')
  hidePicker()
  show()
}
function picker(data,zip=false) {
  $('#picker').hidden=false
  $('#find').value=''
  $('#kind').value=''
  for(const id of ['kind','pick','selectAll'])$('#'+id).hidden=zip
  const fragment=document.createDocumentFragment()
  entries=data.map(data=>{
    const node=document.createElement(zip?'button':'label')
    const check=document.createElement('input')
    check.type='checkbox'
    const label=document.createElement('span')
    if(zip){
      node.type='button'
      node.title=label.textContent=data.path
      node.append(label,BDM.size(data.size))
      node.onclick=async()=>{
        const signal=pickerAbort.signal
        try{
          show('正在提取，请保持面板打开')
          node.disabled=true
          const blob=await extractEntry(archive,data,signal)
          if(!signal.aborted){downloadBlob(blob,data.name);show('已提交保存 '+data.name)}
        }catch(err){if(!signal.aborted)show(err.message)}
        finally{node.disabled=false}
      }
    }else{
      node.title=data.label+' '+data.url
      label.textContent=data.label
      node.append(check,label,data.kind)
    }
    fragment.append(node)
    return {data,check,node}
  })
  $('#choices').replaceChildren(fragment)
}
$('#grab').onclick=async()=>{
  hidePicker()
  show()
  const entries=await call('page')
  if(!entries)return
  if(!entries.length)return show('当前页面没有可用直链')
  picker(entries)
}
$('#zip').onclick=async()=>{
  hidePicker()
  try {
    const urls=parseLinks($('#urls').value)
    if(urls.length!==1)throw new Error('请输入一个 ZIP 直链')
    pickerAbort=new AbortController()
    $('#zip').disabled=true
    show('正在读取 ZIP 目录')
    archive=await inspectZip(urls[0],pickerAbort.signal)
    picker(archive.entries,true)
    show(archive.entries.length?'点击文件即可单独保存':'压缩包为空')
  }catch(e){if(e.name!=='AbortError')show(e.message)}
  finally{$('#zip').disabled=false}
}
$('#import').onclick=()=>$('#textfile').click()
$('#textfile').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  e.target.value=''
  if(file.size>4*1024*1024)return show('文本文件过大')
  $('#urls').value=await file.text()
}
$('#when').onchange=()=>$('#date').required=!($('#date').hidden=$('#when').value!=='timer')
$('form').onsubmit=async e=>{
  e.preventDefault()
  const submit=$('.primary')
  try{
    show()
    const urls=parseLinks($('#urls').value)
    const sha256=$('#hash').value.trim()
    const name=$('#filename').value.trim()
    const rate=$('#rate').value
    if((sha256||name)&&urls.length>1)throw new Error('自定义文件名和校验值仅适用于单个任务')
    if(sha256&&!/^[a-f0-9]{64}$/i.test(sha256))throw new Error('请输入 64 位 SHA256 校验值')
    const timer=$('#when').value==='timer'
    const startAt=timer?Date.parse($('#date').value):0
    if(timer&&!(startAt>Date.now()))throw new Error('请选择未来的开始时间')
    const options={sha256,startAt,overrideName:name?cleanName(name):'',folder:$('#subdir').value.trim(),
      speedLimit:rate===''?null:+rate,paused:$('#when').value==='hold'}
    submit.disabled=true
    const result=urls.length===1?await call('add',{url:urls[0],...options}):await call('batch',{urls,...options})
    if(result?.ok){
      $('form').reset()
      $('#date').hidden=true
      $('#date').required=false
      $('#options').open=false
      for(const id of ['state','category','search'])$('#'+id).value=''
      change('home')
      layout()
    }
  }catch(err){show(err.message)}
  finally{submit.disabled=false}
}

rt.onMessage.addListener(m=>{
  if(m?.to!=='panel')return
  if(pending)pending.push(m)
  else update(m)
})
const [settings,initial]=await Promise.all([call('prefs'),call('list')])
applyPrefs(settings)
for(const item of initial?.items||[])update({id:item.id,item})
for(const m of pending)update(m)
pending=null
back()
layout()
