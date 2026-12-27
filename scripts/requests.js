function gmHeaders(raw) {
  const result = new Headers()
  for (const line of raw.split(/\r?\n/)) {
    const i = line.indexOf(':')
    if (i <= 0) continue
    const name = line.slice(0, i)
    if (!/^[!#$%&'*+.^_\x60|~a-z0-9-]+$/i.test(name)) continue
    let value = line.slice(i + 1)
    if (/[\x00-\x08\x0a-\x1f\x7f]/.test(value)) continue
    if (/[^\x00-\xff]/.test(value)) {
      if (name.toLowerCase() !== 'content-disposition') continue
      // 部分脚本管理器已解码中文，转回 Headers 接受的单字节字符串。
      const bytes = new TextEncoder().encode(value)
      value = ''
      for (const byte of bytes) value += String.fromCharCode(byte)
    }
    result.append(name, value)
  }
  return result
}

function gmFetch(url, {headers = {}, signal, onProgress} = {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted()
    const streaming = typeof GM_info !== 'undefined' && GM_info?.scriptHandler === 'Tampermonkey'
    const cap = 256 * 1024 * 1024
    const range = new Headers(headers).get('Range')
    const match = /^bytes=(\d*)-(\d+)$/.exec(range)
    const requested = match ? +match[2] - Number(match[1]) + (match[1] ? 1 : 0) : Infinity
    const hard = message => Object.assign(new Error(message), {hard:true})
    const tooLarge = () => hard('当前脚本管理器单次缓冲上限为 256 MiB，请改用浏览器下载')
    let handle, stream, reader, sink, done = false, status, finalUrl, rawHeaders, responseHeaders
    let loaded = false, read = 0, expected, reading = false, endTimer, lastProgress = 0

    function asBytes(data) {
      if (data instanceof Uint8Array) return data
      if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
      if (Object.prototype.toString.call(data) === '[object ArrayBuffer]') return new Uint8Array(data)
      throw hard('脚本管理器未提供二进制数据，请改用浏览器下载')
    }

    function finish(abort) {
      done = true
      clearTimeout(endTimer)
      signal?.removeEventListener('abort', cancel)
      if (abort) {
        const source = reader || stream
        source?.cancel().catch(() => {})
        handle?.abort?.()
      }
      reader?.releaseLock()
    }
    function fail(error) {
      if (done) return
      if (sink) sink.error(error)
      else reject(error)
      finish(true)
    }
    function cancel() { fail(signal.reason) }

    // 部分流在 onload 后不会发出 done。只在未编码响应的字节数完全吻合时收尾。
    function checkEnd() {
      if (!loaded || !reading || read !== expected || endTimer != null) return
      endTimer = setTimeout(() => {
        endTimer = null
        if (done || !reading || read !== expected) return
        sink.close()
        reader.cancel().catch(()=>{})
        finish(false)
      }, 30)
    }

    function receive(r, complete = false) {
      if (done) return
      if (complete) loaded = true
      if (sink) return checkEnd()
      try {
        if (r.status) status = r.status
        if (r.finalUrl) finalUrl = r.finalUrl
        if (r.responseHeaders && r.responseHeaders !== rawHeaders) {
          rawHeaders = r.responseHeaders
          responseHeaders = gmHeaders(rawHeaders)
        }
        if (r.response?.getReader) stream = r.response
        const full = !range || (status === 200 && range === 'bytes=0-0')
        if (!streaming && Math.max(r.loaded || 0, full ? r.total || 0 : 0) > cap) return fail(tooLarge())
        if (!status) {
          if (complete) fail(new Error('下载请求失败'))
          return
        }
        const info = {status, url:finalUrl || url, headers:responseHeaders || new Headers()}
        // 只有第一字节探测可以直接转为单路。其余请求一旦收到整包就停止。
        if ((status === 200 && range && range !== 'bytes=0-0') || status >= 400) {
          resolve({...info, body:new ReadableStream({start(c) { c.close() }})})
          finish(true)
          return
        }
        const rawLength = info.headers.get('Content-Length')
        const length = Number(rawLength)
        if (streaming && /^(?:identity)?$/i.test(info.headers.get('Content-Encoding') || '')) {
          if (/^\d+$/.test(rawLength) && Number.isSafeInteger(length)) expected = length
          else if (status === 206 && rawLength === null) {
            const part = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(info.headers.get('Content-Range') || '')
            if (part && +part[1]<=+part[2] && +part[2]<+part[3] && Number.isSafeInteger(+part[3])) {
              expected = +part[2]-part[1]+1
            }
          }
        }
        if (status === 206 && Math.max(length, r.loaded || 0) > requested) {
          return fail(hard('服务器返回的分段过长，已停止下载'))
        }
        if (!streaming && length > cap) return fail(tooLarge())
        if (!complete && !(stream && responseHeaders)) return
        if (!stream) {
          const data = r.response
          if ((data?.byteLength ?? data?.size) > cap) return fail(tooLarge())
          if (data?.stream) stream = data.stream()
          else {
            const bytes = data == null && rawLength === '0' ? new Uint8Array() : asBytes(data)
            let at = 0
            stream = new ReadableStream({pull(c) {
              if (at >= bytes.length) return c.close()
              c.enqueue(bytes.subarray(at, at + 65536))
              at += 65536
            }})
          }
        }
        reader = stream.getReader()
        info.body = new ReadableStream({
          start(c) { sink = c },
          async pull(c) {
            try {
              reading = true
              checkEnd()
              const chunk = await reader.read()
              reading = false
              if (done) return
              if (chunk.done) { c.close(); finish(false); return }
              const bytes = asBytes(chunk.value)
              read += bytes.byteLength
              if (status === 206 && read > requested) return fail(hard('服务器返回的分段过长，已停止下载'))
              c.enqueue(bytes)
            } catch (error) { fail(error) }
          },
          cancel() { if (!done) finish(true) }
        })
        resolve(info)
      } catch (error) { fail(error) }
    }
    function progress(r) {
      receive(r)
      // 缓冲模式在 onload 前无法读取字节，只有有效的新进度才能重置空闲计时。
      if (!onProgress || streaming || stream || done || r.error || r.status === 0) return
      if (status && status !== 200 && status !== 206) return
      const n = r.loaded
      if (!Number.isSafeInteger(n) || n <= lastProgress || (r.total > 0 && n > r.total)) return
      const length = responseHeaders?.get('Content-Length')
      const max = status === 200 ? cap : Math.min(cap, requested)
      if (n > max || (length != null && !(/^\d+$/.test(length) && n <= +length && +length <= max))) return
      lastProgress = n
      try { onProgress() } catch (error) { fail(error) }
    }
    signal?.addEventListener('abort', cancel, {once:true})
    try {
      handle = GM_xmlhttpRequest({
        method:'GET', url, headers, nocache:true,
        anonymous:new URL(url).origin !== location.origin,
        responseType:streaming ? 'stream' : 'arraybuffer',
        onloadstart:r => receive(r), onprogress:progress,
        onreadystatechange:r => { if (r.readyState >= 2) receive(r) },
        onload:r => receive(r,true),
        onabort:() => fail(new DOMException('请求已取消','AbortError')),
        ontimeout:() => fail(new Error('下载请求超时')),
        onerror:() => fail(new Error('网络请求失败，请检查网络或站点授权'))
      })
      if (done) handle?.abort?.()
    } catch (error) { fail(error) }
  })
}
