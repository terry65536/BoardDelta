'use strict';
const fs=require('node:fs'),api=require('./quote');
function read(f,max,pattern){
  if(!pattern.test(f))throw Error('方案或条件的文件类型不匹配');
  const st=fs.lstatSync(f);
  if(!st.isFile()||st.size>max)throw Error('请检查文件大小或类型');
  return fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'');
}
module.exports=function open(args){
  if(!args.length||args.length>3)throw Error('请指定联合分配存档、报价 CSV 或 TSV、可选条件 JSON，或一份比选存档');
  const doc=api.parse(read(args[0],55*1024*1024,/\.(json|html)$/i));
  if(args.length===1)return api.open(doc);
  const raw=read(args[1],524288,/\.(csv|tsv)$/i);
  const opts=args[2]?JSON.parse(read(args[2],65536,/\.json$/i)):{};
  if(!opts||Array.isArray(opts)||typeof opts!=='object'||Object.keys(opts).some(k=>!['deadline','budget','minimumOnly'].includes(k)))throw Error('比选条件仅支持 deadline、minimumOnly 与 budget');
  return api.open(doc,{raw,...opts});
};
