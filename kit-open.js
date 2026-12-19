'use strict';
const kit=require('./kit'),open=require('./stock-open');
module.exports=function load(args){
  let pick;
  const params=[];
  for(const p of args){
    if(!p.startsWith('--pick=')){params.push(p);continue}
    if(pick!==undefined)throw Error('领料板数重复');
    pick=p.slice(7);
  }
  return kit.plan(open(params,true).report,pick);
};
