import {test} from 'node:test'
import assert from 'node:assert/strict'
import {collectPageLinks, parseLinks, category} from '../extension/links.js'

test('批量输入忽略注释、锚点和重复项，按首现次序展开编号', () => {
  const input = [
    ' # comment', '', ' https://HOST:443/p[001-003].zip?a=2#x ', 'https://host/p002.zip?a=2',
    'http://[::1]:88/v[9-10].zip', 'https://host/file#part[0-999]'
  ].join('\r\n')
  assert.deepEqual(parseLinks(input), [
    'https://host/p001.zip?a=2', 'https://host/p002.zip?a=2', 'https://host/p003.zip?a=2',
    'http://[::1]:88/v9.zip', 'http://[::1]:88/v10.zip', 'https://host/file'
  ])
  assert.equal(parseLinks('https://host/[1-100]\n'.repeat(1000)).length, 100)
})

test('拒绝无效链接和过量展开，行号与输入一致', () => {
  for (const arg of ['# foo', '   ', 'file:///x', 'https://u:p@host/x', 'https://host/[3-2]',
    'https://host/[1-5][1-2]', 'https://host/[1-9007199254740992]']) {
    assert.throws(() => parseLinks(arg))
  }
  assert.throws(() => parseLinks('https://host/x\n# note\r\nbad'), /第 3 行/)
  assert.throws(() => parseLinks('https://host/x https://host/y'), /链接无效/)
  assert.throws(() => parseLinks('https://host/f[1-].zip'), /范围不完整/)
  assert.throws(() => parseLinks('https://host/[1-101]'), /100/)
  assert.throws(() => parseLinks('https://host/[1-100]\nhttps://host/101'), /100/)
})

test('按最终后缀分类，保留文件名里的井号', () => {
  const names = ['a.tar.GZ', '安装.MSIXBUNDLE', '第#2集.m2ts', '录音.APE', 'a.jfif', '表格.XLSM',
    'a.pdf.bin', 'https://host/example.mp4?filename=z.pdf#v']
  assert.deepEqual(names.map(category), ['压缩包','程序','视频','音频','图片','文档','其他','视频'])
})

function el(localName, props, parent) {
  return {
    ...props, localName, nodeType:1, parentElement:{localName:parent},
    getAttribute:key => props[key] ?? null, hasAttribute:key => key in props
  }
}

// 模拟浏览器只传入函数本身，不提供模块中的其他符号。
function collect(elements, selection) {
  const run = new Function('document', 'return (' + collectPageLinks.toString() + ')()')
  return run({
    elements, baseURI:'https://example.test/root/',
    getSelection:() => selection && {
      rangeCount:1, isCollapsed:false,
      getRangeAt:() => ({commonAncestorContainer:selection, intersectsNode:() => true})
    },
    createTreeWalker(root) {
      const list = root.elements || []
      let i = 0
      return {nextNode:() => list[i++]}
    }
  })
}

test('合并相对地址、媒体源、海报和延迟加载的图片，跳过无效项', () => {
  const data = collect([
    el('a',{href:'../archive.zip#x',textContent:'  Download   zip '}),
    el('a',{href:'/archive.zip'}), el('a',{href:'//host/p?id=3'}),
    el('video',{src:'/v',poster:'/cover.jpg'}), el('audio',{currentSrc:'https://host/audio'}),
    el('source',{src:'version'},'video'), el('source',{src:'f.mp3'},'audio'),
    el('source',{srcset:'a.png 1x,b.png 2x'},'picture'),
    el('img',{src:'b.png',srcset:'data:image/png;base64,AAAA 1x, c.jpg 2x'}),
    el('img',{'data-src':'/photo.jpg'}), el('a',{href:'#here'}), el('a',{href:'mailto:a@example.test'}),
    el('a',{href:'https://a@host/x'}), el('a',{href:'/x\u202ey'}), el('img',{src:'blob:https://host/id'}),
    el('img',{src:''}), el('img',{'data-lazy':'true'}), el('img',{src:'{{image}}'})
  ])
  assert.deepEqual(data[0],{url:'https://example.test/archive.zip',label:'Download zip',kind:'文件'})
  assert.deepEqual(data.map(x=>x.kind),
    ['文件','网页','视频','图片','音频','视频','音频','图片','图片','图片','图片'])
  assert.equal(data.at(-2).url, 'https://example.test/root/c.jpg')
  assert.equal(data.at(-1).url, 'https://example.test/photo.jpg')
})

test('没有文件后缀时识别 download 属性和 MIME 声明，保留明确的媒体类型', () => {
  const data = collect([
    el('a',{href:'/get?id=1',download:''}), el('a',{href:'/get?id=1',download:'音乐.m4b'}),
    el('area',{href:'/get?id=2',type:'VIDEO/mp4; codecs=avc1'}),
    el('a',{href:'/get?id=3',type:'application/pdf'}),
    el('img',{src:'/img',alt:'示例\u202e照片'}), el('a',{href:'/img',download:''}),
    el('a',{href:'/page.php?id=3'})
  ])
  assert.deepEqual(data.map(x=>x.kind), ['音频','视频','文件','图片','网页'])
  assert.equal(data[0].label, '音乐.m4b')
  assert.equal(data[3].label, '示例照片')
})

test('优先收集选区并访问开放的影子树，最多返回 500 个地址', () => {
  const chosen = el('a',{href:'/chosen.pdf'})
  const shadowRoot = {elements:[el('a',{href:'/shadow.zip'})]}
  const elements = Array.from({length:500},(_,i)=>el('a',{href:String(i)}))
  const links = collect([el('section',{shadowRoot}), ...elements, chosen], chosen)
  assert.equal(links.length, 500)
  assert.equal(links[0].label, 'chosen.pdf')
  assert.equal(links[1].label, 'shadow.zip')
})
