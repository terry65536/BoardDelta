'use strict';
const fs=require('node:fs'),api=require('./joint');
function read(f,max,pattern){
  if(!pattern.test(f))throw Error('方案或条件的文件类型不匹配');
  const st=fs.lstatSync(f);
  if(!st.isFile()||st.size>max)throw Error('请检查文件大小或类型');
  return fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'');
}
module.exports=function open(args){
  if(args.length!==1&&args.length!==2)throw Error('请指定改版存档和联合条件 JSON，或直接指定限量或联合分配存档');
  const doc=api.parse(read(args[0],51*1024*1024,/\.(json|html)$/i));
  return api.open(doc,args.length===2?JSON.parse(read(args[1],131072,/\.json$/i)):undefined);
};
