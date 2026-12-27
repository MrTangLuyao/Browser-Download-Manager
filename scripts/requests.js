function gmFetch(url, {headers = {}, signal} = {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted()
    const streaming = typeof GM_info !== 'undefined' && GM_info?.scriptHandler === 'Tampermonkey'
    const cap = 256 * 1024 * 1024
    const range = new Headers(headers).get('Range')
    const match = /^bytes=(\d*)-(\d+)$/.exec(range)
    const requested = match ? +match[2] - Number(match[1]) + (match[1] ? 1 : 0) : Infinity
    const hard = message => Object.assign(new Error(message), {hard:true})
    const tooLarge = () => hard('当前脚本管理器单次缓冲上限为 256 MiB，请改用浏览器下载')
    let handle, stream, reader, sink, done = false, status, finalUrl, responseHeaders

    function finish(abort) {
      done = true
      signal?.removeEventListener('abort', cancel)
      if (abort) {
        reader?.cancel().catch(() => {})
        handle?.abort()
      }
    }
    function fail(error) {
      if (done) return
      if (sink) sink.error(error)
      else reject(error)
      finish(true)
    }
    function cancel() { fail(signal.reason) }

    function receive(r, complete = false) {
      if (done || sink) return
      try {
        if (r.status) status = r.status
        if (r.finalUrl) finalUrl = r.finalUrl
        if (r.responseHeaders) {
          responseHeaders = new Headers()
          for (const line of r.responseHeaders.split(/\r?\n/)) {
            const i = line.indexOf(':')
            if (i > 0 && /^[\t\x20-\xff]+$/.test(line)) responseHeaders.append(line.slice(0,i).trim(), line.slice(i+1).trim())
          }
        }
        if (r.response?.getReader) stream = r.response
        if (!streaming && Math.max(r.loaded || 0, range ? 0 : r.total || 0) > cap) return fail(tooLarge())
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
        const length = Number(info.headers.get('Content-Length'))
        if (status === 206 && Math.max(length, r.loaded || 0) > requested) {
          return fail(hard('服务器返回的分段过长，已停止下载'))
        }
        if (!streaming && length > cap) return fail(tooLarge())
        if (!complete && !(stream && responseHeaders)) return
        if (!stream) {
          const data = r.response
          if ((data?.byteLength ?? data?.size) > cap) return fail(tooLarge())
          if (data?.stream) stream = data.stream()
          else if (data?.byteLength != null) {
            const bytes = new Uint8Array(data)
            let at = 0
            stream = new ReadableStream({pull(c) {
              if (at >= bytes.length) return c.close()
              c.enqueue(bytes.subarray(at, at + 65536))
              at += 65536
            }})
          } else return fail(hard('脚本管理器未提供二进制数据，请改用浏览器下载'))
        }
        reader = stream.getReader()
        let read = 0
        info.body = new ReadableStream({
          start(c) { sink = c },
          async pull(c) {
            try {
              const chunk = await reader.read()
              if (done) return
              if (chunk.done) { c.close(); finish(false); return }
              const bytes = chunk.value instanceof Uint8Array ? chunk.value : new Uint8Array(chunk.value)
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
    signal?.addEventListener('abort', cancel, {once:true})
    try {
      handle = GM_xmlhttpRequest({
        method:'GET', url, headers, nocache:true,
        anonymous:new URL(url).origin !== location.origin,
        responseType:streaming ? 'stream' : 'arraybuffer',
        onloadstart:r => receive(r), onprogress:r => receive(r),
        onreadystatechange:r => { if (r.readyState >= 2) receive(r) },
        onload:r => receive(r,true),
        onabort:() => fail(new DOMException('请求已取消','AbortError')),
        ontimeout:() => fail(new Error('下载请求超时')),
        onerror:() => fail(new Error('网络请求失败，请检查网络或站点授权'))
      })
      if (done) handle?.abort()
    } catch (error) { fail(error) }
  })
}
