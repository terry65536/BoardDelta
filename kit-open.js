'use strict';
const kit=require('./kit'),open=require('./stock-open');
module.exports=function load(args){
  let pick,lot;
  const params=[];
  for(const p of args){
    if(p.startsWith('--lot=')){
      if(lot!==undefined||p.length===6)throw Error('批次号为空或重复');
      lot=kit.lotCode(p.slice(6));continue;
    }
    if(!p.startsWith('--pick=')){params.push(p);continue}
    if(pick!==undefined)throw Error('领料板数重复');
    pick=p.slice(7);
  }
  return kit.plan(open(params,true).report,pick,lot);
};
