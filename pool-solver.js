'use strict';
// Keep measured stock and all prior trial additions in their original lots.
// Only the new pool of a single SKU can be split across lots.
const BoardPoolSolver=(()=>{
  const web=typeof module==='undefined',cut=web?BoardCutover:require('./cutover'),
    draft=web?BoardBomDraft:require('./bom-draft');
  const ok=(v,m)=>{if(!v)throw Error(m)};
  const cap=999999999;
  function usage(t,x){
    const net=(t.goal-x)*t.before+x*t.after;
    const {spare,total}=draft.quantity(1,net,t.basisPoints);
    return {net,spare,need:total,give:Math.max(0,total-t.available)};
  }
  function ranges(r,sku){
    const groups=new Map(r.lots.map(t=>[t.lot,[]]));
    for(const row of r.rows)groups.get(row.lot).push(row);
    return r.lots.map(({lot,goal,next})=>{
      const rows=groups.get(lot),item=rows.find(t=>t.sku===sku);
      ok(item,'请选择改版方案中已有的供应商料号');
      const {before,after,actual,extra,available,unlisted}=item;
      const fixed=cut.bounds(goal,r.basisPoints,rows.filter(t=>t!==item));
      const range=cut.bounds(goal,r.basisPoints,[...rows.filter(t=>t!==item),{...item,available:actual+cap}]);
      return {lot,goal,prior:next,before,after,actual,extra,available,unlisted,basisPoints:r.basisPoints,
        ...range,capped:fixed.min!==range.min||fixed.max!==range.max};
    });
  }
  // Minimum pool required for each exact new-board count. Index totals relative
  // to the sum of lower bounds. Build suffixes so a tied transition can prefer
  // a larger x in the highest-priority lot, without disturbing the count of ways.
  function optimize(r,{sku,quantity,priority=null}){
    ok(Number.isSafeInteger(quantity)&&quantity>=0&&quantity<=999999999999,'待分件数须为 0 到 999999999999 的整数');
    ok(priority===null||r.lots.some(t=>t.lot===priority),'优先批次无效');
    const lots=ranges(r,sku),order=lots.slice().sort((a,b)=>Number(a.lot===priority)-Number(b.lot===priority)||lots.indexOf(b)-lots.indexOf(a));
    const goal=lots.reduce((s,t)=>s+t.goal,0);
    const blocked=lots.filter(t=>t.min===null).length;
    const curve=[],picks=[];
    if(!blocked){
      let low=0,units=[0],ways=[1n],work=0;
      for(const t of order){
        const span=t.max-t.min;
        work+=units.length*(span+1);
        ok(work<=3000000&&units.length+span<=100001,'精确计算超过 300 万次组合或 10 万块跨度，请缩小试算范围');
        low+=t.min;
        const need=Array.from({length:span+1},(_,i)=>usage(t,t.min+i).give);
        const next=new Array(units.length+span).fill(Infinity),counts=next.map(()=>0n),pick=new Int32Array(next.length);
        for(let j=0;j<need.length;j++)for(let i=0;i<units.length;i++){
          const k=i+j,c=units[i]+need[j];
          if(c>next[k])continue;
          counts[k]=c===next[k]?counts[k]+ways[i]:ways[i];
          next[k]=c;pick[k]=j;
        }
        units=next;ways=counts;picks.push(pick);
      }
      for(let i=0;i<units.length;i++)
        curve.push({next:low+i,old:goal-low-i,cost:units[i],gap:Math.max(0,units[i]-quantity),ways:ways[i].toString()});
    }
    let best=null,upgrade=null,free=null;
    for(const t of curve){
      if(!t.gap)best=t;
      if(!t.cost)free=t.next;
    }
    for(const t of curve){
      if(best&&t.next<=best.next)continue;
      if(!upgrade||t.cost<=upgrade.cost)upgrade=t;
    }
    if(best){
      let k=best.next-curve[0].next;
      for(let i=order.length-1;i>=0;i--){
        const t=order[i],j=picks[i][k],next=t.min+j;
        Object.assign(t,{old:t.goal-next,next,...usage(t,next)});k-=j;
      }
      ok(!k&&lots.reduce((s,t)=>s+t.give,0)===best.cost,'分批件数校验失败');
    }
    const summary={sku,quantity,priority,goal,sourceStatus:r.summary.sourceStatus,blocked,
      feasible:!!best,free,ceiling:curve.at(-1)?.next??null,
      next:best?.next??null,old:best?.old??null,spent:best?.cost??null,left:best?quantity-best.cost:null,ways:best?.ways??'0',
      upgrade};
    return {summary,lots,curve};
  }
  return {optimize};
})();
if(typeof module!=='undefined')module.exports=BoardPoolSolver;
