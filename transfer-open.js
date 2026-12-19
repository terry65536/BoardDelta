'use strict';
const fs=require('node:fs'),dp=require('./dispatch'),api=require('./transfer');
module.exports=function load(args){
  const params=[],edits=new Map();let checksFile;
  for(const arg of args){
    if(arg.startsWith('--checks=')){
      if(checksFile||!arg.slice(9))throw Error('请指定一份复点 JSON');
      checksFile=arg.slice(9);
    }else if(arg.startsWith('--verified=')){
      const m=/^--verified=([^:]+):L([1-9]\d{0,6}):(\d{1,9})$/.exec(arg);
      if(!m||edits.has(m[1]+':'+m[2]))throw Error('复点重复或格式不符，请使用 --verified=批次号:L7:1');
      edits.set(m[1]+':'+m[2],Number(m[3]));
    }else params.push(arg);
  }
  if(checksFile&&edits.size)throw Error('复点存档与逐行复点参数请二选一');
  const original=require('./dispatch-open')(params),q=original.queue;
  // Seed only the built-in example. Custom plans with no returns stay blocked.
  const audit=params.length?original:dp.check(q,original.report.planId,api.example(q));
  let checks=edits;
  if(checksFile){
    const stat=fs.lstatSync(checksFile);
    if(!stat.isFile()||stat.size>67108864||!/\.json$/i.test(checksFile))throw Error('请选择 64 MiB 以内的本地复点 JSON');
    checks=api.restore(q,audit,fs.readFileSync(checksFile,'utf8'));
  }
  return api.build(q,audit,checks);
};
