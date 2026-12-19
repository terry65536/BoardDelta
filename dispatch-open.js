'use strict';
const fs=require('node:fs'),path=require('node:path'),api=require('./dispatch');
module.exports=function load(args){
  const params=[];let demo=false,file;
  for(const arg of args){
    if(arg==='--demo-fill'){
      if(demo)throw Error('演练参数重复');
      demo=true;
    }else if(arg.startsWith('--filled=')){
      if(file||!arg.slice(9))throw Error('请指定一份跨批实领文件');
      file=arg.slice(9);
    }else params.push(arg);
  }
  if(demo&&(file||params.length))throw Error('模拟回填仅用于内置示例');
  const {report:q,stock}=require('./queue-open')(params);
  const id=api.id(q,stock);
  let counts;
  if(demo)counts=api.example(q);
  if(file){
    const stat=fs.lstatSync(file),name=path.basename(file);
    if(!stat.isFile()||!/\.(xlsx|json)$/i.test(name))throw Error('请选择本地跨批实领 XLSX 或 JSON');
    require('./receipt').checkSize(name,stat.size);
    counts=/\.json$/i.test(name)?api.fromJSON(q,id,fs.readFileSync(file,'utf8')):
      api.fromSheet(q,id,require('./xlsx').openSync(name,fs.readFileSync(file)).sheet('分批回填'));
  }
  return {...api.check(q,id,counts),queue:q};
};
