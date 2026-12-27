import { httpUrl } from './meta.js'

export function downloadLinks(input) {
  const batch = Array.isArray(input)
  if (batch && (!input.length || input.length>100)) return {error:'每批请添加 1 至 100 个链接'}
  const urls = (batch ? input : [input]).map(httpUrl)
  if (urls.some(url=>!url || url.length>32768)) return {error:'请输入有效的 HTTP 或 HTTPS 文件链接'}
  return batch ? {cmd:'batch',urls} : {cmd:'add',url:urls[0]}
}

// 会单独传入网页执行，只读取已有元素。
export function collectPageLinks() {
  const links = new Map()
  function mediaType(name) {
    const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]
    if (/^(mp4|m4v|mkv|webm|mov|avi|wmv|flv|mpeg|mpg|ts|m2ts|mts|3gp|ogv|vob)$/i.test(ext)) return '视频'
    if (/^(mp3|flac|aac|wav|ogg|opus|m4a|m4b|wma|aiff|alac|oga|ape|weba|amr)$/i.test(ext)) return '音频'
    if (/^(png|apng|jpe?g|jfif|gif|svg|bmp|webp|avif|tiff?|ico|heic|heif|jxl)$/i.test(ext)) return '图片'
  }
  function detect(el, name) {
    const mime = el.getAttribute('type')?.split(';', 1)[0].trim().toLowerCase() || ''
    if (mime.startsWith('image/')) return '图片'
    if (mime.startsWith('audio/')) return '音频'
    if (mime.startsWith('video/')) return '视频'
    const media = mediaType(el.getAttribute('download')) || mediaType(name)
    if (media) return media
    if (el.hasAttribute('download') || (mime.startsWith('application/') && mime !== 'application/xhtml+xml')) return '文件'
    if (mime === 'text/html' || mime === 'application/xhtml+xml') return '网页'
    const ext = /\.([a-z0-9]{1,16})$/i.exec(name)?.[1]
    return ext && !/^(s?html?|xhtml|php\d*|aspx?|jsp|do|action|cgi)$/i.test(ext) ? '文件' : '网页'
  }
  function add(raw, el, hint) {
    if (!raw || links.size >= 500 || raw.length > 32768) return
    raw = raw.trim()
    if (!raw || raw.startsWith('#') || /^(?:null|undefined|about:blank)$/i.test(raw) || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\\]|\{\{|\$\{/u.test(raw)) return
    let u
    try { u = new URL(raw, el.baseURI || document.baseURI) } catch { return }
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return
    u.hash = ''
    const url = u.href
    if (url.length > 32768) return
    let name = u.pathname.split('/').pop()
    try { name = decodeURIComponent(name) } catch {}
    const kind = hint || detect(el, name)
    const old = links.get(url)
    if (old && (old.kind === kind || kind === '网页' || (old.kind !== '网页' && kind === '文件'))) return
    const title = el.getAttribute('download') || el.getAttribute('alt') || el.getAttribute('title') ||
      el.getAttribute('aria-label') || (el.localName === 'a' && el.textContent) || ''
    const label = title.slice(0, 256).replace(/\s+/g, ' ').trim() || old?.label || name || u.hostname
    const safeLabel = label.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trim() || u.hostname
    links.set(url, {url, label:safeLabel.slice(0, 160).toWellFormed(), kind})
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
  const expanded = new Set()
  const range = /\[(\d+)-(\d+)\]/
  const tooMany = '每次最多添加 100 个链接'
  for (const [i, raw] of String(text ?? '').split(/\r\n?|\n/).entries()) {
    const line = raw.split('#', 1)[0].trim()
    if (!line) continue
    const where = '第 ' + (i + 1) + ' 行'
    if (line.length > 32768 || /\shttps?:\/\//i.test(line)) throw new Error(where + '的链接无效')
    if (/\[(?:\d+-|-\d+)\]/.test(line)) throw new Error(where + '的数字范围不完整')
    function add(value) {
      const url = httpUrl(value)
      if (!url || url.length > 32768) throw new Error(where + '的链接无效')
      links.add(url)
      if (links.size > 100) throw new Error(tooMany)
    }
    const match = range.exec(line)
    if (!match) { add(line); continue }
    if (expanded.has(line)) continue
    expanded.add(line)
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
  压缩包:'zip rar 7z tar gz tgz bz2 tbz tbz2 xz txz zst tzst lz lzma lz4 cab iso',
  程序:'exe msi msix msixbundle appx appxbundle apk deb rpm dmg pkg crx jar appimage whl',
  视频:'mp4 m4v mkv webm mov avi wmv flv mpeg mpg ts m2ts mts 3gp ogv vob',
  音频:'mp3 flac aac wav ogg opus m4a m4b wma aiff alac oga ape weba amr',
  图片:'png apng jpg jpeg jfif gif svg bmp webp avif tif tiff ico heic heif jxl',
  文档:'pdf doc docx docm xls xlsx xlsm xlsb ppt pptx pptm rtf txt csv tsv md odt ods odp epub mobi azw3'
})) {
  for (const ext of names.split(' ')) types.set(ext, type)
}

export function category(name) {
  const path = /^https?:\/\//i.test(name) ? String(name).split(/[?#]/, 1)[0] : String(name).split('?', 1)[0]
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]
  return types.get(ext?.toLowerCase()) || '其他'
}
