import {test} from 'node:test'
import assert from 'node:assert/strict'
import {cleanName, filename, httpUrl} from '../extension/meta.js'

const url = 'https://example.test/files/report%20v2.zip?file=wrong#note'

test('只接受完整且不含凭据的 HTTP 链接，保留签名参数', () => {
  for (const bad of ['data:123', 'file:///a', 'http:example.test', 'https:///a', '//host', '/file',
    'https://user:a@host', 'http://a@host', 'https://@host/', 'https://x/a\nb', 'https://x/\0',
    'http://x/\u202ea', 'https://x:999999', 'http://1.2.3.999', 'http://\\a', null]) {
    assert.equal(httpUrl(bad), '', String(bad))
  }
  assert.equal(httpUrl(' HTTPS://EXAMPLE.test:443/中文?k=a%2Fb&x=3+2#anchor '),
    'https://example.test/%E4%B8%AD%E6%96%87?k=a%2Fb&x=3+2')
  assert.equal(httpUrl('http://[::1]:80/#x'), 'http://[::1]/')
})

test('清理路径、Windows 保留设备名、控制字符和尾部空格', () => {
  for (const bad of [null, undefined, '', '.', '..', '/x/', '  .. .', '\r\n\u202e']) {
    assert.equal(cleanName(bad), 'download')
  }
  assert.equal(cleanName('..\\path/to/文件.rar.  '), '文件.rar')
  assert.equal(cleanName('...Con .jpg'), '_Con .jpg')
  assert.equal(cleanName('LPT¹.txt'), '_LPT¹.txt')
  assert.equal(cleanName('com2'), '_com2')
  assert.equal(cleanName('auxiliary.txt'), 'auxiliary.txt')
  assert.equal(cleanName('a\u202e\x01b\u200b:x?<>*|"'), 'ab_x______')
})

test('超长文件名按照 UTF8 字节截断，保留复合后缀和完整字符', () => {
  for (const suffix of ['.tar.gz', '.中文', '.iso', '']) {
    const name = cleanName('𠮷'.repeat(201) + suffix)
    assert.ok(Buffer.byteLength(name) <= 180 && name.endsWith(suffix) && name.isWellFormed())
    assert.equal(cleanName(name), name)
  }
})

test('优先选用有效的 filename*，失败时依次回退到普通名称、建议名称和 URL', () => {
  const plain = 'attachment; filename="文件; x.pdf"'
  assert.equal(filename(url, plain + "; FILENAME*=UTF-8'zh'%E5%9B%BE+a.pdf", 'other'), '图+a.pdf')
  assert.equal(filename(url, plain + "; filename*=UTF-8''%ff.pdf"), '文件; x.pdf')
  assert.equal(filename(url, plain + "; filename*=UTF-8''..%2F.."), '文件; x.pdf')
  assert.equal(filename(url, "attachment; filename*=ISO-8859-1''caf%E9.pdf"), 'café.pdf')
  assert.equal(filename(url, 'attachment; other="a;filename=fake"; filename=real'), 'real')
  assert.equal(filename(url, "attachment; filename*=utf-8''..%2Faux.txt"), '_aux.txt')
  assert.equal(filename(url, 'attachment; filename="../"', '本地.zip'), '本地.zip')
  assert.equal(filename(url, '', '   '), 'report v2.zip')
  assert.equal(filename('https://example.test/'), 'download')
})

test('普通 filename 兼容原始 UTF8 字节及 URL 编码，不重复解码', () => {
  const name = '报告 2025.pdf'
  const raw = Buffer.from(name).toString('latin1')
  const headers = new Headers({'Content-Disposition':'attachment; filename="' + raw + '"'})
  assert.equal(filename(url, headers.get('Content-Disposition')), name)
  assert.equal(filename(url, 'attachment; filename=' + encodeURIComponent(name)), name)
  assert.equal(filename(url, "attachment; filename*=UTF-8''100%2520.pdf"), '100%20.pdf')
  assert.equal(filename(url, 'attachment; filename="café 50%.pdf"'), 'café 50%.pdf')
  assert.equal(filename(url, 'attachment; filename="%2F..%2FNUL.txt"'), '_NUL.txt')
})
