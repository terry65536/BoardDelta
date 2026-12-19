'use strict';
// Only read the data block, never run code found in an input page.
const fs=require('node:fs'),api=require('./replay');
module.exports=function open(args){
  if(args.length!==1||!(/\.(html|json)$/i.test(args[0])))throw Error('请指定一个本地复盘 HTML 或 JSON 文件');
  const stat=fs.lstatSync(args[0]);
  if(!stat.isFile()||stat.size>18*1024*1024)throw Error('请选择不超过 18 MiB 的本地复盘文件');
  const doc=api.parse(fs.readFileSync(args[0],'utf8'));
  return {...api.open(doc),doc};
};
