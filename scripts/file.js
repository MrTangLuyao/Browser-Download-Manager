// 每个任务独立持有文件分块，不写入来源网站的存储空间。
function createFile() {
  const blockSize = 128 * 1024
  let parts = [], size = 0, blob
  // 低速时每次可能只收到几个字节。只为尚未填满的块保留可写缓冲。
  function append(index, offset, bytes) {
    if (!parts[index] && !offset && bytes.length === blockSize) {
      parts[index] = new Blob([bytes])
      return
    }
    const part = parts[index] ??= {data:new Uint8Array(blockSize), spans:[]}
    if (!part.spans) throw Error('文件分段重复')
    const spans = part.spans
    let i = 0
    while (i < spans.length && spans[i].end <= offset) i++
    const end = offset + bytes.length
    if (spans[i]?.start < end) throw Error('文件分段重复')
    if (i && spans[i-1].end === offset) spans[--i].end = end
    else spans.splice(i,0,{start:offset,end})
    if (spans[i+1]?.start === end) spans[i].end = spans.splice(i+1,1)[0].end
    part.data.set(bytes,offset)
    if (spans[0].start === 0 && spans[0].end === blockSize) parts[index] = new Blob([part.data])
  }
  const writer = {
    truncate() { parts = []; size = 0; blob = null },
    write(data, {at}) {
      if (!data.length) return 0
      for (let i=0; i<data.length;) {
        const offset = at % blockSize
        const count = Math.min(blockSize - offset, data.length - i)
        append(Math.floor(at / blockSize),offset,data.subarray(i,i+count))
        at += count
        i += count
      }
      size = Math.max(size, at)
      return data.length
    },
    getSize() { return size },
    flush() {
      if (blob) return
      for (let i=0; i<parts.length; i++) {
        const part = parts[i]
        if (part instanceof Blob) continue
        if (!part || i !== parts.length-1 || part.spans.length !== 1 || part.spans[0].start !== 0) {
          throw Error('文件分段不完整')
        }
        parts[i] = part.data.subarray(0,part.spans[0].end)
      }
      blob = new Blob(parts, {type:'application/octet-stream'})
      if (blob.size !== size) throw Error('文件长度不符')
      parts = []
    },
    async read(target, {at}) {
      const bytes = await blob.slice(at, at + target.length).arrayBuffer()
      target.set(new Uint8Array(bytes))
      return bytes.byteLength
    },
    close() {}
  }
  return {createSyncAccessHandle:() => writer, getFile:() => blob}
}
