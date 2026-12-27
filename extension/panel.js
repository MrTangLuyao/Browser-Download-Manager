import { parseLinks } from './links.js'
import { cleanName } from './meta.js'
import { inspectZip, extractEntry } from './archive.js'

const $=(s,root=document)=>root.querySelector(s)
const rt=chrome.runtime
const popup=chrome.extension.getViews({type:'popup'}).includes(window)
if(popup) document.documentElement.classList.add('popup')
$('#expand').hidden=!popup
$('#grab').hidden=!popup && !chrome.inPage
const style=document.createElement('style')
style.textContent=BDM.css
document.head.append(style)
BDM.ripple(document)
const tasks=$('#tasks'), items=new Map(), rows=new Map()
let view, pickerAbort, entries=[], archive, pending=[], messageTimer, pickerVersion=0
function show(message=''){
  const box=$('#message')
  clearTimeout(messageTimer)
  box.hidden=!message
  box.textContent=message
  if(message) messageTimer=setTimeout(()=>box.hidden=true,4800)
}
async function call(cmd,options={}) {
  try {
    const result=await rt.sendMessage({...options,to:'host',cmd})
    if(result?.error) throw new Error(result.error)
    return result
  } catch(err) {show(err.message || '请重新打开扩展')}
}

function change(next) {
  hidePicker()
  show()
  view=next
  if(next==='home'){
    for(const [id,row] of rows)if(row.expanded)draw(items.get(id))
  }
  for(const id of ['home','add']) $('#'+id).hidden=id!==view
  $('#homeBtn').setAttribute('aria-pressed',String(view==='home'))
  $('#addBtn').setAttribute('aria-pressed',String(view==='add'))
}
$('#settings').onclick=()=>rt.openOptionsPage().catch(err=>show(err.message))
$('#addBtn').onclick=()=>{change('add');$('#urls').focus({preventScroll:true})}
$('#homeBtn').onclick=()=>change('home')
$('#close').onclick=()=>{
  if(popup)window.close()
  else chrome.tabs.getCurrent().then(t=>chrome.tabs.remove(t.id))
}
const draftFields=['urls','filename','rate','hash','subdir','when','date','category','search','state']
$('#expand').onclick=()=>{
  const fields=Object.fromEntries(draftFields.map(id=>[id,$('#'+id).value]))
  const expanded=Array.from(rows).filter(([,row])=>row.expanded).map(([id])=>id)
  const draft={view,fields,expanded,options:$('#options').open,top:$('#taskList').scrollTop}
  call('expand',{draft})
}
$('#library').onclick=()=>call('downloads')
$('form').addEventListener('invalid',e=>{
  if(e.target.id==='urls')$('#options').open=false
  if(e.target.id==='rate')$('#options').open=true
},true)
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.defaultPrevented||e.isComposing)return
  if(!$('#picker').hidden){
    e.preventDefault()
    hidePicker()
    show()
  }
})

const control=(action,id,options)=>call('control',{action,id,...options})
function rowFor(id) {
  const row=document.importNode($('#task').content.firstElementChild,true)
  const find=sel=>$(sel,row)
  const details=find('.details')
  details.onclick=()=>{
    row.expanded=!row.expanded
    details.setAttribute('aria-expanded',String(row.expanded))
    if(!row.metrics){
      row.metrics=BDM.create()
      row.append(row.metrics)
    }
    row.metrics.hidden=!row.expanded
    if(row.expanded)draw(items.get(id))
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
  find('.front').onclick=()=>control('first',id)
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
function setText(el,text){
  if(el.firstChild?.nodeType===3) {
    if(el.firstChild.data!==text)el.firstChild.data=text
  } else el.prepend(text)
}
function draw(j) {
  const row=rows.get(j.id)||rowFor(j.id)
  const find=sel=>$(sel,row)
  const {state:s,progress:p}=j
  const done=s==='complete', failed=s==='failed', locked=s==='saving'
  const received=done?p.total:p.received||0
  const full=done || p.total!=null && p.received===p.total && !p.active
  const percent=full?'100':p.total?Math.min(99.9,100*received/p.total).toFixed(1):'0'
  const size=p.total!=null?BDM.size(received)+' / '+BDM.size(p.total):BDM.size(received)
  const status=done?(j.checked?'校验通过，已保存 ':'已保存 ')+BDM.size(p.total):
    s==='scheduled'?new Date(j.startAt).toLocaleString('zh-CN',{hour12:false}):
    s==='running'?(p.checking?'校验中':!p.mode||p.mode==='probe'?'正在连接':BDM.size(p.speed||0)+'/s'):BDM.status[s]
  setText(find('.brief span'),status)
  setText(find('.transfer span'),done||p.total==null&&!received?j.site:size)
  setText(find('.transfer span:last-child'),p.total||full?percent+'%':'')
  find('.meter i').style.width=percent+'%'
  if(row.expanded&&view==='home') BDM.render(row.metrics,j)
  if(row.dataset.name!==j.name){
    row.dataset.name=j.name
    find('b').textContent=j.name
    find('b').title=j.name
  }
  const restart=done||failed||locked?'':BDM.restartNotice(p)
  if(find('.cmd').title!==restart)find('.cmd').title=restart
  if(row.dataset.state===s && row.rate===j.speedLimit && row.mode===p.mode && row.error===j.error && row.cached===j.cached)return
  row.dataset.state=s
  row.rate=j.speedLimit
  row.mode=p.mode
  row.error=j.error
  row.cached=j.cached
  setText(find('.cmd'),done?'打开文件夹':failed?(j.cached?'重新保存':'重试'):
    s==='paused'?'继续':s==='scheduled'?'立即开始':'暂停')
  find('.cmd').hidden=locked
  find('.cmd').disabled=s==='pausing'
  find('.front').hidden=s!=='queued'
  find('.native').hidden=!failed || j.checked
  find('.error').hidden=!failed
  if(failed)find('.error').textContent=j.error
  find('.cancel').hidden=locked
  setText(find('.cancel'),done||failed?'移除':'取消')
  find('.speedBtn').hidden=locked||failed||done
  setText(find('.speedBtn'),'限速')
  find('.speedBtn').toggleAttribute('data-limited',!!j.speedLimit)
  find('.speedBtn').title=j.speedLimit?j.speedLimit+' KB/s':'不限速'
  if(done||failed||locked){
    find('.confirm').hidden=true
    find('.limitBox').hidden=true
  }
}
function visible() {
  const query=$('#search').value.trim().toLowerCase(),type=$('#category').value,state=$('#state').value
  return Array.from(items.values()).filter(j=>(!query||(j.name+' '+j.site).toLowerCase().includes(query))&&
    (!type||type===j.category)&&(!state||(state==='waiting'?['scheduled','queued'].includes(j.state):state===j.state)))
}
function layout() {
  const sorted=visible()
  const ids=new Set(sorted.map(x=>x.id))
  for(const [id,row] of rows)if(!ids.has(id))row.remove()
  sorted.forEach((j,i)=>{
    const row=rows.get(j.id)
    if(tasks.children[i]!==row)tasks.insertBefore(row,tasks.children[i]||null)
  })
  $('#none').hidden=sorted.length>0
  $('#none').textContent=items.size?'没有符合条件的任务':'暂无任务'
  $('#filters').hidden=!items.size
  $('#bulk').hidden=items.size<2
  $('#clear').disabled=!Array.from(items.values()).some(j=>j.state==='complete')
  $('#pauseAll').disabled=![...items.values()].some(j=>j.state==='running'||j.state==='queued')
  $('#resumeAll').disabled=![...items.values()].some(j=>j.state==='paused')
}
for(const name of ['search','category','state'])$('#'+name).oninput=layout
function update(m){
  const updates=m.reset ? Array.from(items.values()).filter(j=>j.state==='complete').map(j=>({id:j.id})) : m.updates
  let changed=false
  for(const {id,item} of updates){
    const old=items.get(id)
    if(!item){items.delete(id);rows.get(id)?.remove();rows.delete(id)}
    else {items.set(id,item);draw(item)}
    if(old?.state!==item?.state||old?.category!==item?.category||old?.name!==item?.name)changed=true
  }
  if(m.first && items.has(m.first)){
    const first=items.get(m.first), all=Array.from(items)
    items.clear()
    items.set(m.first,first)
    for(const [id,item] of all) items.set(id,item)
    changed=true
  }
  if(changed)layout()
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
  const back=archive?'zip':'grab'
  const wasOpen=!$('#picker').hidden
  pickerVersion++
  pickerAbort?.abort()
  pickerAbort=null
  $('#picker').hidden=true
  $('#add').hidden=view!=='add'
  entries=[]
  archive=null
  $('#choices').replaceChildren()
  $('#choices').removeAttribute('aria-busy')
  $('#zip').disabled=false
  $('#grab').disabled=false
  if(wasOpen)$('#'+back).focus({preventScroll:true})
}
if(chrome.inPage) document.addEventListener('bdm-close',()=>{hidePicker();show()})
function refreshSelection(){
  const visible=entries.filter(x=>!x.node.hidden)
  if(archive)$('#count').textContent=visible.length+' 个文件'
  else{
    const selected=entries.filter(x=>x.check.checked).length
    $('#selectAll').disabled=!visible.length
    $('#selectAll').textContent=visible.length&&visible.every(x=>x.check.checked)?'取消全选':'全选'
    $('#pick').disabled=!selected
    $('#count').textContent='已选 '+selected+' 项'
  }
  $('.no-results').hidden=!!visible.length
}
function filterPicker(){
  const query=$('#find').value.trim().toLowerCase()
  const kind=$('#kind').value
  for(const {node,data} of entries){
    node.hidden=!!((kind&&kind!==data.kind)||!node.title.toLowerCase().includes(query))
  }
  $('#choices').scrollTop=0
  refreshSelection()
}
$('#kind').oninput=filterPicker
$('#find').oninput=filterPicker
$('#dismiss').onclick=()=>{hidePicker();show()}
$('#selectAll').onclick=()=>{
  const subset=entries.filter(x=>!x.node.hidden)
  const value=!subset.every(x=>x.check.checked)
  for(const e of subset)e.check.checked=value
  refreshSelection()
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
  $('#add').hidden=true
  $('#picker').hidden=false
  $('#find').value=''
  $('#find').placeholder=zip?'搜索压缩包':'搜索文件名或链接'
  $('#kind').value=''
  for(const id of ['kind','pick','selectAll'])$('#'+id).hidden=zip
  const choices=$('#choices')
  const fragment=document.createDocumentFragment()
  entries=data.map(data=>{
    const node=document.createElement(zip?'button':'label')
    let check
    const label=document.createElement('span')
    const kind=document.createElement('em')
    if(zip){
      node.type='button'
      node.title=label.textContent=data.path
      kind.textContent=BDM.size(data.size)
      node.append(label,kind)
      node.onclick=async()=>{
        if(choices.hasAttribute('aria-busy'))return
        const signal=pickerAbort.signal
        try{
          show('正在提取，请保持面板打开')
          choices.setAttribute('aria-busy','true')
          const blob=await extractEntry(archive,data,signal)
          if(!signal.aborted){downloadBlob(blob,data.name);show('已提交保存 '+data.name)}
        }catch(err){if(!signal.aborted)show(err.message)}
        finally{if(!signal.aborted)choices.removeAttribute('aria-busy')}
      }
    }else{
      check=document.createElement('input')
      check.type='checkbox'
      check.onchange=refreshSelection
      node.title=data.label+' '+data.url
      label.textContent=data.label
      const path=document.createElement('small')
      const u=new URL(data.url)
      path.textContent=u.host+u.pathname
      label.append(path)
      kind.textContent=data.kind
      node.append(check,label,kind)
    }
    fragment.append(node)
    return {data,check,node}
  })
  const empty=document.createElement('p')
  empty.className='no-results'
  empty.textContent='没有符合条件的文件'
  fragment.append(empty)
  choices.replaceChildren(fragment)
  choices.scrollTop=0
  refreshSelection()
  $('#find').focus({preventScroll:true})
}
$('#grab').onclick=async()=>{
  hidePicker()
  show()
  const token=pickerVersion
  $('#grab').disabled=true
  const results=await call('page')
  if(token!==pickerVersion)return
  $('#grab').disabled=false
  if(!results)return
  if(!results.length)return show('当前页面没有可用直链')
  picker(results)
}
$('#zip').onclick=async()=>{
  hidePicker()
  const token=pickerVersion
  try {
    const urls=parseLinks($('#urls').value)
    if(urls.length!==1)throw new Error('请输入一个 ZIP 直链')
    pickerAbort=new AbortController()
    $('#zip').disabled=true
    show('正在读取 ZIP 目录')
    const result=await inspectZip(urls[0],pickerAbort.signal)
    if(token!==pickerVersion)return
    archive=result
    picker(archive.entries,true)
    show(archive.entries.length?'点击文件即可单独保存':'压缩包为空')
  }catch(e){if(token===pickerVersion&&e.name!=='AbortError')show(e.message)}
  finally{if(token===pickerVersion)$('#zip').disabled=false}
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
  const submit=$('form button[type=submit]')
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
      $('#formFields').scrollTop=0
      $('#taskList').scrollTop=0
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
const initial=await call('list',{initial:true})
update({updates:(initial?.items||[]).map(item=>({id:item.id,item}))})
for(const m of pending)update(m)
pending=null
const draft=initial?.draft
if(draft){
  for(const id of draftFields)$('#'+id).value=draft.fields[id]
  $('#when').onchange()
  $('#options').open=draft.options
}
change(draft?.view||(items.size?'home':'add'))
layout()
if(draft){
  for(const id of draft.expanded)rows.get(id)?.querySelector('.details').click()
  $('#taskList').scrollTop=draft.top
}
