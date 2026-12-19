'use strict';
// Read only the requested OOXML parts in memory. Never extract paths to disk.
const BoardArchive=(()=>{
  const requireOk=(v,m='工作簿目录或数据损坏')=>{if(!v)throw Error(m)};
  const crcTable=Uint32Array.from({length:256},(_,c)=>{
    for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;
    return c;
  });
  function crc32(bytes){
    let c=0xffffffff;
    for(const v of bytes)c=(c>>>8)^crcTable[(c^v)&255];
    return (~c)>>>0;
  }
  async function inflate(data,length){
    let stream;
    try{stream=new DecompressionStream('deflate-raw')}
    catch{throw Error('浏览器缺少工作簿解压功能，请改用新版浏览器、命令行或 CSV')}
    const reader=new Blob([data]).stream().pipeThrough(stream).getReader(),out=new Uint8Array(length);
    let at=0;
    try{
      for(;;){
        const {value,done}=await reader.read();
        if(done)return out.subarray(0,at);
        requireOk(at+value.length<=length);
        out.set(value,at);at+=value.length;
      }
    }catch{await reader.cancel().catch(()=>{});throw Error('工作簿解压失败或大小不符')}
  }
  function archive(input){
    const bytes=new Uint8Array(input.buffer??input,input.byteOffset??0,input.byteLength);
    const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const u16=i=>dv.getUint16(i,true),u32=i=>dv.getUint32(i,true);
    const decode=b=>new TextDecoder('utf-8',{fatal:true}).decode(b);
    const size=bytes.length,files=new Map();
    requireOk(size<=8388608,'工作簿最多 8 MiB');
    let end=size-22;
    while(end>=Math.max(0,size-65557)&&(u32(end)!==0x06054b50||end+22+u16(end+20)!==size))end--;
    requireOk(end>=Math.max(0,size-65557),'请提供未加密的 .xlsx 工作簿');
    const n=u16(end+10);
    requireOk(!u32(end+4)&&u16(end+8)===n&&n>0&&n<=2048,'不支持多卷或超过 2048 个条目的工作簿');
    let p=u32(end+16);
    requireOk(p+u32(end+12)===end);
    for(let j=0;j<n;j++){
      requireOk(p+46<=end&&u32(p)===0x02014b50);
      const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),compressed=u32(p+20),length=u32(p+24);
      const count=u16(p+28),pos=u32(p+42),next=p+46+count+u16(p+30)+u16(p+32);
      requireOk(next<=end&&count>0&&count<=1024&&!(flags&1),'工作簿已加密或目录异常');
      const name=decode(bytes.subarray(p+46,p+46+count));
      requireOk(!files.has(name)&&!name.includes('\\')&&!name.includes('\0'),'工作簿内路径重复或异常');
      files.set(name,{pos,method,compressed,length,crc});p=next;
    }
    requireOk(p===end);
    function get(name,asyncMode){
      const f=files.get(name);
      requireOk(f,'工作簿缺少 '+name);
      const {pos,method,compressed,length,crc}=f;
      requireOk(length<=16*1024*1024,'工作簿单个 XML 部件解压后不能超过 16 MiB');
      requireOk(pos+30<=end&&u32(pos)===0x04034b50&&u16(pos+8)===method&&!(u16(pos+6)&1));
      const a=pos+30+u16(pos+26),start=a+u16(pos+28);
      requireOk(start+compressed<=u32(end+16)&&decode(bytes.subarray(pos+30,a))===name);
      const chunk=bytes.subarray(start,start+compressed);
      function verify(out){
        requireOk(out.length===length&&crc32(out)===crc,'工作簿内容校验失败，请检查原文件');
        return decode(out);
      }
      if(method===0)return verify(chunk);
      requireOk(method===8,'暂不支持当前工作簿压缩方式');
      if(asyncMode)return inflate(chunk,length).then(verify);
      return verify(require('node:zlib').inflateRawSync(chunk,{maxOutputLength:length||1}));
    }
    return {get,has:key=>files.has(key)};
  }
  archive.crc32=crc32;
  return archive;
})();
if(typeof module!=='undefined')module.exports=BoardArchive;
