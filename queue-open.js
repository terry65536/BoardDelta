'use strict';
const stock=require('./stock-open'),queue=require('./queue');
module.exports=function load(args){
  const params=[],jobs=[];let mode;
  for(const arg of args){
    if(arg.startsWith('--batch=')){
      const match=/^--batch=([^:]+):([1-9]\d{0,5})$/.exec(arg);
      if(!match)throw Error('请按 --batch=批次号:板数 指定每一批');
      jobs.push({lot:match[1],boards:+match[2]});
    }else if(arg.startsWith('--mode=')){
      if(mode!==undefined)throw Error('分批策略重复');
      mode=arg.slice(7);
    }else params.push(arg);
  }
  const snapshot=stock(params,true).report;
  return {...queue.plan(snapshot,jobs.length?jobs:undefined,mode),stock:snapshot};
};
