'use strict';
module.exports=function load(args){
  const caps=new Map(),params=[];
  for(const arg of args){
    if(!arg.startsWith('--cap=')){params.push(arg);continue}
    const m=/^--cap=([^:]+):L([1-9]\d*):(0|[1-9]\d{0,8})$/.exec(arg);
    if(!m)throw Error('请用 --cap=批次:L原行:非负整数 限制调出量');
    const key=m[1]+':'+m[2];
    if(caps.has(key))throw Error('同一批次和原行不能重复指定上限');
    caps.set(key,+m[3]);
  }
  const {q,plan,report}=require('./reconcile-open')(params);
  return {q,plan,observed:report,caps,...require('./correct').compare(q,report,caps)};
};
