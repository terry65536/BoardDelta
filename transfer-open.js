'use strict';
const fs=require('node:fs'),dp=require('./dispatch'),api=require('./transfer');
module.exports=function load(args,context=false){
  const params=[],edits=new Map();let checksFile,strategy,demo=false,minima=new Map();
  let shelfChecks,seed=false,preset=false;
  for(const arg of args){
    if(arg==='--shelf'){
      if(preset)throw Error('仓余试算参数重复');
      preset=true;shelfChecks??=new Map();
    }else if(arg.startsWith('--shelf=')){
      const m=/^--shelf=L([1-9]\d{0,6}):(\d{1,9})$/.exec(arg);
      shelfChecks??=new Map();
      if(!m||shelfChecks.has(+m[1]))throw Error('仓余行号重复或格式不符，请使用 --shelf=L2:1');
      shelfChecks.set(+m[1],+m[2]);
    }else if(arg==='--demo-shelf'){
      if(demo)throw Error('补领演练参数重复');
      seed=demo=true;shelfChecks??=new Map();
    }else if(arg==='--demo-balance'){
      if(demo)throw Error('四批演练参数重复');
      demo=true;
    }else if(arg.startsWith('--protect=')){
      const m=/^--protect=([^:]+):([1-9]\d{0,5})$/.exec(arg);
      if(!m||minima.has(m[1]))throw Error('急单重复或格式不符，请使用 --protect=批次号:最低板数');
      minima.set(m[1],Number(m[2]));
    }else if(arg.startsWith('--strategy=')){
      if(strategy!==undefined)throw Error('调剂策略重复');
      strategy=arg.slice(11);
    }else if(arg.startsWith('--checks=')){
      if(checksFile||!arg.slice(9))throw Error('请指定一份复点 JSON');
      checksFile=arg.slice(9);
    }else if(arg.startsWith('--verified=')){
      const m=/^--verified=([^:]+):L([1-9]\d{0,6}):(\d{1,9})$/.exec(arg);
      if(!m||edits.has(m[1]+':'+m[2]))throw Error('复点重复或格式不符，请使用 --verified=批次号:L7:1');
      edits.set(m[1]+':'+m[2],Number(m[3]));
    }else params.push(arg);
  }
  if(checksFile&&edits.size)throw Error('复点存档与逐行复点参数请二选一');
  let q,audit;
  if(demo){
    if(params.length)throw Error('四批演练请单独使用，不可混入其他实领或排料');
    const balance=require('./balance'),s=require('./stock-open')([],true,4).report;
    q=require('./queue').plan(s,balance.jobs()).report;
    audit=dp.check(q,dp.id(q,s),balance.example(q));
    strategy??='capacity';
  }else{
    const original=require('./dispatch-open')(params);
    q=original.queue;
    audit=params.length?original:dp.check(q,original.report.planId,api.example(q));
  }
  let checks=edits;
  if(seed){
    if(checksFile||edits.size||minima.size)throw Error('补领演练已内置模拟余料复点和保底，请勿重复指定');
    ({checks,minima}=require('./shelf').demo());
  }
  if(checksFile){
    const stat=fs.lstatSync(checksFile);
    if(!stat.isFile()||stat.size>67108864||!/\.json$/i.test(checksFile))throw Error('请选择 64 MiB 以内的本地复点 JSON');
    const saved=api.session(q,audit,fs.readFileSync(checksFile,'utf8'));
    checks=saved.checks;
    if(saved.shelfChecks){
      if(shelfChecks!==undefined)throw Error('带仓余的复点存档不能叠加仓余参数');
      shelfChecks=saved.shelfChecks;
    }
    if(saved.minima.size){
      if(minima.size)throw Error('已含保底的复点存档不能再叠加 --protect');
      minima=saved.minima;
    }
  }
  if(minima.size)strategy??='capacity';
  const result=api.build(q,audit,checks,strategy,minima,shelfChecks);
  return context?{q,audit,report:result.report}:result;
};
