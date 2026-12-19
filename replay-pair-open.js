'use strict';
const fs=require('node:fs'),api=require('./replay'),pair=require('./replay-pair');
function read(path,dual){
  if(!/\.(html|json)$/i.test(path))throw Error('请选择本地复盘 HTML 或 JSON');
  const stat=fs.lstatSync(path);
  if(!stat.isFile()||stat.size>(dual?35:18)*1024*1024)throw Error('复盘文件格式或大小不符');
  return api.parse(fs.readFileSync(path,'utf8'),dual);
}
module.exports=function open(args){
  if(args.length===1)return pair.open(read(args[0],true));
  if(args.length===2)return pair.compare(read(args[0],false),read(args[1],false));
  throw Error('请依次指定基准、对照两份单档，或一个双档对照文件');
};
