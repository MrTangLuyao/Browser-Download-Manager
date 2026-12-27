import { httpUrl } from './meta.js'

// 会单独传入网页执行，只读取已有元素。
export function collectPageLinks() {
  const links = new Map()
  function add(raw, el, hint) {
    if (!raw || links.size >= 500 || raw.length > 32768) return
    raw = raw.trim()
    if (!raw || raw.startsWith('#') || /^(?:null|undefined|about:blank)$/i.test(raw) || /[\p{Cc}\\]|\{\{|\$\{/u.test(raw)) return
    let u
    try { u = new URL(raw, el.baseURI || document.baseURI) } catch { return }
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return
    u.hash = ''
    const url = u.href
    if (url.length > 32768) return
    let name = u.pathname.split('/').pop()
    try { name = decodeURIComponent(name) } catch {}
    const ext = /\.([a-z0-9]{1,16})$/i.exec(name)?.[1] || ''
    const kind = hint ||
      (/^(mp4|m4v|mkv|webm|mov|avi|wmv|flv|mpeg|mpg|ts|3gp|ogv)$/i.test(ext) ? '视频' :
       /^(mp3|flac|aac|wav|ogg|opus|m4a|wma|aiff|alac|oga)$/i.test(ext) ? '音频' :
       /^(png|jpe?g|gif|svg|bmp|webp|avif|tiff?|ico|heic|jxl)$/i.test(ext) ? '图片' :
       el.hasAttribute('download') || (ext && !/^(s?html?|xhtml|php\d*|aspx?|jsp|do|action|cgi)$/i.test(ext)) ? '文件' : '网页')
    const old = links.get(url)
    if (old && (old.kind === kind || (!hint && old.kind !== '网页'))) return
    const title = el.getAttribute('download') || el.getAttribute('alt') || el.getAttribute('title') ||
      el.getAttribute('aria-label') || (el.localName === 'a' && el.textContent) || ''
    const label = title.slice(0, 256).replace(/\s+/g, ' ').trim() || old?.label || name || u.hostname
    links.set(url, {url, label:label.slice(0, 160), kind})
  }
  function alternatives(srcset, el) {
    if (!srcset) return
    const token = /[^\s,]\S*/g
    let m
    while (links.size < 500 && (m = token.exec(srcset))) {
      add(m[0].replace(/,+$/, ''), el, '图片')
      if (!m[0].endsWith(',')) {
        const comma = srcset.indexOf(',', token.lastIndex)
        if (comma < 0) break
        token.lastIndex = comma + 1
      }
    }
  }
  function inspect(el) {
    const tag = el.localName
    if (tag === 'a' || tag === 'area') {
      add(el.getAttribute('href'), el)
      return
    }
    const owner = tag === 'source' ? el.parentElement?.localName : tag
    const hint = owner === 'video' ? '视频' : owner === 'audio' ? '音频' :
      owner === 'img' || owner === 'picture' ? '图片' : ''
    if (!hint || tag === 'picture') return
    add(el.currentSrc, el, hint)
    add(el.getAttribute('src'), el, hint)
    if (tag === 'video') add(el.getAttribute('poster'), el, '图片')
    for (const key of ['data-src','data-lazy-src','data-original','data-original-src','data-actualsrc','data-lazy']) {
      const value = el.getAttribute(key)?.trim()
      if (value && /^(?:https?:\/\/|\.{0,2}\/)|^[^\s:?#]+[/.]/i.test(value)) add(value, el, hint)
    }
    if (hint === '图片') {
      for (const key of ['srcset','data-srcset','data-lazy-srcset']) alternatives(el.getAttribute(key), el)
    }
  }

  // 选区先入列，其余仍按页面顺序收集。只访问当前文档和开放的影子树。
  function scan(root, range) {
    if (!document.createTreeWalker) {
      for (const el of root.querySelectorAll('a[href],area[href],video,audio,img,source')) inspect(el)
      return
    }
    const walkers = [document.createTreeWalker(root, 1)]
    if (root.nodeType === 1) inspect(root)
    while (walkers.length && links.size < 500) {
      const el = walkers.at(-1).nextNode()
      if (!el) { walkers.pop(); continue }
      if (range && !range.intersectsNode(el)) continue
      inspect(el)
      if (el.shadowRoot) walkers.push(document.createTreeWalker(el.shadowRoot, 1))
    }
  }
  const selection = document.getSelection?.()
  if (selection?.rangeCount && !selection.isCollapsed) {
    const range = selection.getRangeAt(0)
    const node = range.commonAncestorContainer
    const root = node.nodeType === 3 ? node.parentElement : node
    if (root) scan(root.closest?.('a[href]') || root, range)
  }
  scan(document)
  return [...links.values()]
}

export function parseLinks(text) {
  const links = new Set()
  const range = /\[(\d+)-(\d+)\]/
  const tooMany = '每次最多添加 100 个链接'
  for (const [i, raw] of String(text ?? '').split(/\r\n?|\n/).entries()) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const where = '第 ' + (i + 1) + ' 行'
    if (line.length > 32768 || /\s+https?:\/\//i.test(line)) throw new Error(where + '的链接无效')
    if (/\[(?:\d+-|-\d+)\]/.test(line)) throw new Error(where + '的数字范围不完整')
    function add(value) {
      const url = httpUrl(value)
      if (!url || url.length > 32768) throw new Error(where + '的链接无效')
      links.add(url)
      if (links.size > 100) throw new Error(tooMany)
    }
    const match = range.exec(line)
    if (!match) { add(line); continue }
    const [part, first, last] = match
    const after = line.slice(match.index + part.length)
    if (range.test(after)) throw new Error(where + '只能使用一个数字范围')
    if (!Number.isSafeInteger(+first) || !Number.isSafeInteger(+last) || +last < +first)
      throw new Error(where + '的数字范围无效')
    if (+last - +first >= 100) throw new Error(tooMany)
    const width = /^0\d/.test(first) || /^0\d/.test(last) ? Math.max(first.length, last.length) : 0
    const before = line.slice(0, match.index)
    for (let n = +first; n <= +last; n++) add(before + String(n).padStart(width, '0') + after)
  }
  if (!links.size) throw new Error('请先输入下载链接')
  return [...links]
}

const types = new Map()
for (const [type, names] of Object.entries({
  压缩包:'zip rar 7z tar gz tgz bz2 tbz2 xz txz zst lz lzma cab iso',
  程序:'exe msi msix appx apk deb rpm dmg pkg crx jar appimage whl',
  视频:'mp4 m4v mkv webm mov avi wmv flv mpeg mpg ts 3gp ogv',
  音频:'mp3 flac aac wav ogg opus m4a wma aiff alac oga',
  图片:'png jpg jpeg gif svg bmp webp avif tif tiff ico heic jxl',
  文档:'pdf doc docx xls xlsx ppt pptx rtf txt csv md odt ods odp epub mobi azw3'
})) {
  for (const ext of names.split(' ')) types.set(ext, type)
}

export function category(name) {
  const ext = /\.([a-z0-9]+)$/i.exec(String(name).split(/[?#]/, 1)[0])?.[1]
  return types.get(ext?.toLowerCase()) || '其他'
}
