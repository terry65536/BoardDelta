'use strict';
// Shared serialization for exact JSON record matching in Node and the offline viewer.
const BoardDigest=(()=>{
  function canonical(x,depth=0){
    if(depth>100)throw Error('工程记录嵌套超过 100 层');
    if(typeof x==='number'&&!Number.isFinite(x))throw Error('工程记录包含无效数字');
    if(x===null||typeof x!=='object')return JSON.stringify(x);
    if(Array.isArray(x))return '['+x.map(t=>canonical(t,depth+1)).join(',')+']';
    return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k],depth+1)).join(',')+'}';
  }

  function sign(list){
    if(!list.length)return;
    if(typeof module==='undefined')throw Error('请使用页面的异步核对入口');
    const {createHash}=require('node:crypto');
    for(const rec of list)rec.hash=createHash('sha256').update(canonical(rec.value),'utf8').digest('hex');
  }
  async function webSign(list){
    if(!list.length)return;
    if(!globalThis.crypto?.subtle)throw Error('此浏览器无法本地校验工程记录，请使用离线 CLI 或支持 Web Crypto 的本地页面');
    const encoder=new TextEncoder();
    for(let i=0;i<list.length;i+=32)await Promise.all(list.slice(i,i+32).map(async rec=>{
      const sum=await globalThis.crypto.subtle.digest('SHA-256',encoder.encode(canonical(rec.value)));
      rec.hash=Array.from(new Uint8Array(sum),n=>n.toString(16).padStart(2,'0')).join('');
    }));
  }
  return {canonical,sign,webSign};
})();
if(typeof module!=='undefined')module.exports=BoardDigest;
