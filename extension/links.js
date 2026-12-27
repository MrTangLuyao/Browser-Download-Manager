import { httpUrl } from './meta.js'

// 会单独传入网页执行，只读取已有元素。
export function collectPageLinks() {
  const links = new Map()
  function add(raw, el, hint) {
    if (!raw || !raw.trim() || raw.trimStart().startsWith('#') || raw.length > 32768) return
    let u
    try { u = new URL(raw, document.baseURI) } catch { return }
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
    if (old && (!hint || old.kind === hint)) return
    const title = el.download || el.alt || el.title || el.getAttribute('aria-label') ||
      (el.localName === 'a' && el.textContent) || ''
    const label = title.slice(0, 256).replace(/\s+/g, ' ').trim() || old?.label || name || u.hostname
    links.set(url, {url, label:label.slice(0, 160), kind})
  }
  for (const el of document.querySelectorAll('a[href],video,audio,img,source')) {
    if (links.size >= 500) break
    const tag = el.localName
    if (tag === 'a') {
      add(el.getAttribute('href'), el)
      continue
    }
    const owner = tag === 'source' ? el.parentElement?.localName : tag
    const hint = owner === 'video' ? '视频' : owner === 'audio' ? '音频' :
      owner === 'img' || owner === 'picture' ? '图片' : ''
    add(el.currentSrc, el, hint)
    if (links.size < 500) add(el.getAttribute('src'), el, hint)
    if (links.size < 500) add(el.getAttribute('poster'), el, '图片')
    const srcset = el.getAttribute('srcset') || ''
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
