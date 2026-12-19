'use strict';
const fs=require('node:fs'),api=require('./rescue');
module.exports=function load(args){
  const params=[],checks=new Map();let file;
  for(const arg of args){
    if(arg.startsWith('--reserves=')){
      if(file||!arg.slice(11))throw Error('请指定一份保产复点 JSON');
      file=arg.slice(11);continue;
    }
    if(!arg.startsWith('--reserve=')){params.push(arg);continue}
    const m=/^--reserve=L([1-9]\d*):(0|[1-9]\d{0,8})$/.exec(arg);
    if(!m||checks.has(+m[1]))throw Error('请按 --reserve=L原行:件数 指定复点量，不可重复');
    checks.set(+m[1],+m[2]);
  }
  const core=require('./correct-open')(params);
  const resolve=values=>({plan:core.plan,...api.analyze(core,core.observed,values)});
  if(file){
    if(checks.size||!file.toLowerCase().endsWith('.json'))throw Error('请仅用一份保产复点 JSON，不要叠加手填仓余');
    const stat=fs.lstatSync(file);
    if(!stat.isFile()||stat.size>67108864)throw Error('请选择不超过 64 MiB 的本机保产复点 JSON');
    return resolve(api.restore(core.report,fs.readFileSync(file,'utf8')));
  }
  return resolve(checks);
};
