import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source=readFileSync(new URL('../scripts/file.js', import.meta.url),'utf8')
function file() {
  let blobs=0
  const createFile=runInNewContext(source+'\ncreateFile',{
    Blob:class extends Blob {
      constructor(parts,options){ super(parts,options); blobs++ }
    }
  })
  const handle=createFile()
  return {writer:handle.createSyncAccessHandle(), get:handle.getFile, blobs:()=>blobs}
}

test('低速分段写入时，临时 Blob 数量随文件大小增长',async()=>{
  const {writer,get,blobs}=file()
  const data=Buffer.alloc(512*1024+31)
  for(let i=0;i<data.length;i++)data[i]=i%251
  const ranges=[1,106845,215491,324009,442356,data.length]
  writer.write(data.subarray(0,1),{at:0})
  for(let offset=0;offset<120000;offset+=13) {
    for(const index of [3,2,0,4,1]){
      const at=ranges[index]+offset
      if(at>=ranges[index+1])continue
      const value=data.subarray(at,Math.min(at+13,ranges[index+1]))
      assert.equal(writer.write(value,{at}),value.length)
    }
  }
  assert.equal(writer.getSize(),data.length)
  writer.flush()
  writer.flush()
  assert.equal(blobs(),5)
  assert.deepEqual(Buffer.from(await get().arrayBuffer()),data)
  const tail=Buffer.alloc(100)
  assert.equal(await writer.read(tail,{at:data.length-31}),31)
  assert.deepEqual(tail.subarray(0,31),data.subarray(-31))
})

test('单路重试会清空旧缓冲，支持空文件和无序的大块数据',async()=>{
  const {writer,get}=file()
  writer.write(new Uint8Array(120),{at:4})
  writer.truncate(0)
  writer.flush()
  assert.equal(get().size,0)
  writer.truncate(0)
  const original=Buffer.alloc(1024*1024+5,33)
  for(let i=0;i<original.length;i+=119)original[i]=i%251
  const copy=Buffer.from(original)
  writer.write(copy.subarray(322448),{at:322448})
  writer.write(copy.subarray(0,322448),{at:0})
  copy.fill(0)
  writer.flush()
  assert.deepEqual(Buffer.from(await get().arrayBuffer()),original)
})

test('无论漏掉一整块还是一个字节，都不能交付不完整文件',()=>{
  for(const at of [1,12345,128*1024,300000]){
    const {writer}=file()
    writer.write(new Uint8Array(at),{at:0})
    writer.write(new Uint8Array(409600),{at:at+1})
    assert.throws(()=>writer.flush(),/不完整/)
  }
})
