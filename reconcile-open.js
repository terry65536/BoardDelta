'use strict';
const fs=require('node:fs'),api=require('./reconcile');
module.exports=function load(args){
  const params=[];let example,file;
  for(const arg of args){
    if(arg.startsWith('--case=')){
      if(example!==undefined||!arg.slice(7))throw Error('演练参数无效或重复');
      example=arg.slice(7);
    }else if(arg.startsWith('--after=')){
      if(file||!arg.slice(8))throw Error('请指定一份复核回填文件');
      file=arg.slice(8);
    }else params.push(arg);
  }
  if(example&&(params.length||file))throw Error('内置复核演练不可混入自有数据');
  const {q,audit,report}=require('./transfer-open')(params.length?params:['--demo-shelf','--shelf=L2:1'],true);
  const p=api.plan(q,audit,report);
  let observed;
  if(example)observed=api.example(p,example);
  if(file){
    const stat=fs.lstatSync(file);
    if(!stat.isFile()||!(/\.(xlsx|json)$/i.test(file)))throw Error('请选择本机复核回填 XLSX 或 JSON');
    require('./receipt').checkSize(file,stat.size);
    if(/\.json$/i.test(file))observed=api.fromJSON(p,fs.readFileSync(file,'utf8'));
    else observed=api.fromSheet(p,require('./xlsx').openSync(require('node:path').basename(file),fs.readFileSync(file)).sheet('复核回填'));
  }
  return {q,plan:p,...api.check(p,observed),blank:!file&&(!example||example==='blank')};
};
