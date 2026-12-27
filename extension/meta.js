export function httpUrl(value) {
  if (typeof value !== 'string' || /[\\\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value)) return '';
  const raw = value.trim();
  const authority = /^https?:\/\/([^/?#]+)/i.exec(raw)?.[1];
  if (!authority || authority.includes('@')) return '';
  try {
    const url = new URL(raw);
    url.hash = '';
    return url.href;
  } catch {
    return '';
  }
}

const reserved = /^(?:con|prn|aux|nul|clock\$|conin\$|conout\$|(?:com|lpt)[0-9¹²³]) *(?:\.|$)/i;
const encoder = new TextEncoder();

export function cleanName(value) {
  return usableName(value) || 'download';
}

function usableName(value) {
  let name = String(value ?? '').split(/[\\/]/).pop().toWellFormed().normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '')
    .replace(/[<>:"|?*]/g, '_').replace(/^[\s.]+|(?<![\s.])[\s.]+$/g, '');
  if (!name) return '';
  if (reserved.test(name)) name = '_' + name;

  // 给浏览器追加的重名序号和临时后缀留出空间。
  if (encoder.encode(name).length <= 180) return name;
  const ext = name.match(/(?:\.[^.\s]{1,12}){1,2}$/u)?.[0] ?? '';
  let stem = '', left = 180 - encoder.encode(ext).length;
  for (const char of name) {
    left -= encoder.encode(char).length;
    if (left < 0) break;
    stem += char;
  }
  name = stem.replace(/[\s.]+$/g, '') + ext;
  return reserved.test(name) ? '_' + name : name;
}

function extendedName(raw) {
  const parts = /^(utf-8|iso-8859-1)'[^']*'(.*)$/i.exec(raw);
  if (!parts || /%(?![a-f0-9]{2})/i.test(parts[2])) return '';
  if (parts[1].toLowerCase() === 'iso-8859-1') {
    return parts[2].replace(/%([a-f0-9]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  }
  try { return decodeURIComponent(parts[2]); } catch { return ''; }
}

function plainName(raw) {
  // 部分站点把 UTF8 字节直接放在 filename 中，Fetch 按单字节返回。
  if (/[\xc2-\xf4][\x80-\xbf]/.test(raw) && !/[^\x00-\xff]/.test(raw)) {
    try {
      const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
      raw = new TextDecoder('utf-8', {fatal:true}).decode(bytes);
    } catch {}
  }
  try { return decodeURIComponent(raw); } catch { return raw; }
}

export function filename(url, disposition, suggested = '') {
  const params = /(?:^|;)\s*([^;=\s]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;"]*))/g;
  let fallback = '';
  for (const [, key, quoted, bare] of String(disposition ?? '').matchAll(params)) {
    const value = quoted?.replace(/\\(["\\])/g, '$1') ?? bare.trim();
    if (key.toLowerCase() === 'filename*') {
      const decoded = usableName(extendedName(value));
      if (decoded) return decoded;
    }
    if (key.toLowerCase() === 'filename') fallback ||= usableName(plainName(value));
  }
  fallback ||= usableName(suggested);
  if (fallback) return fallback;
  const address = httpUrl(url);
  if (!address) return 'download';
  const last = new URL(address).pathname.split('/').pop();
  try { return cleanName(decodeURIComponent(last)); } catch { return cleanName(last); }
}
