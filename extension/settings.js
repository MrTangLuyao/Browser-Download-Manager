import { defaults } from './defaults.js'

export function mountSettings(root, {version, close, send, watch}) {
  const $ = s => root.querySelector(s)
  const tabs = Array.from(root.querySelectorAll('nav button:not([hidden])'))
  const fields = Array.from(root.querySelectorAll('input'))
  const pending = new Set()
  let noticeTimer
  $('#version').textContent = version
  $('#back').onclick = close

  function notify(message) {
    clearTimeout(noticeTimer)
    $('#notice').textContent = message
    $('#notice').hidden = false
    noticeTimer = setTimeout(() => $('#notice').hidden = true, 2600)
  }
  function select(tab) {
    for (const b of tabs) {
      b.setAttribute('aria-pressed',String(b===tab))
      $('#' + b.dataset.group).hidden = b !== tab
    }
    if (tab.dataset.group === 'files' && navigator.storage?.estimate) {
      navigator.storage.estimate().then(({quota,usage}) => {
        $('#space').textContent = '可用临时空间约 ' + BDM.size(quota-usage)
      }).catch(() => {})
    }
  }
  tabs.forEach((b,index) => {
    b.onclick = () => select(b)
    b.onkeydown = e => {
      const step = {ArrowUp:-1,ArrowLeft:-1,ArrowRight:1,ArrowDown:1}[e.key]
      if (!step) return
      e.preventDefault()
      const next = tabs[(index+step+tabs.length)%tabs.length]
      next.focus()
      select(next)
    }
  })
  function paint(el) {
    const span = +el.max - +el.min
    const value = (+el.value - +el.min) / span
    const origin = (defaults[el.id] - +el.min) / span
    const rail = el.parentNode
    rail.style.setProperty('--origin',origin)
    rail.style.setProperty('--left',Math.min(value,origin))
    rail.style.setProperty('--right',1-Math.max(value,origin))
    rail.parentNode.classList.toggle('changed',value !== origin)
    $('output[for="'+el.id+'"]').textContent = el.value
  }
  function apply(values) {
    for (const el of fields) {
      if (!Object.hasOwn(values,el.id) || pending.has(el.id)) continue
      const value = values[el.id] ?? defaults[el.id]
      if (el.type === 'checkbox') el.checked = value
      else if (el.value !== String(value)) el.value = value
      if (el.type === 'range') paint(el)
    }
  }

  async function request(cmd, changes) {
    const result = await send({to:'host',cmd,...changes})
    if (!result || result.error) throw Error(result?.error || '设置不可用')
    return result
  }
  function failed(error) { notify(error.message || '无法保存设置') }
  $('#limit').max = defaults.limit
  for (const el of fields) {
    if (el.type === 'range') el.title = '默认值 ' + defaults[el.id]
    el.oninput = () => {
      pending.add(el.id)
      if (el.type === 'range') paint(el)
    }
    el.onchange = () => {
      if (!el.reportValidity()) return
      const value = el.type==='checkbox' ? el.checked : el.type==='text' ? el.value : +el.value
      pending.delete(el.id)
      request('prefsSet',{[el.id]:value}).catch(failed)
    }
    el.onblur = () => {
      if (el.validity.valid) pending.delete(el.id)
    }
  }
  $('#reset').onclick = async () => {
    try {
      pending.clear()
      apply(await request('reset'))
      notify('已恢复默认设置')
    } catch (e) { failed(e) }
  }
  apply(defaults)
  watch?.(apply)
  return request('prefs').then(apply).catch(failed)
}
