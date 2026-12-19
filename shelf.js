'use strict';
// Separate simulation. Never mark a counted part as issued or relax a minimum.
const BoardShelf=(()=>{
  const browser=typeof module==='undefined';
  const dp=browser?BoardDispatch:require('./dispatch');
  const flow=browser?BoardBalance:require('./balance');
  const ok=(condition,msg)=>{if(!condition)throw Error(msg)};
  const sum=values=>values.reduce((n,x)=>n+x,0);
  function demo(){
    return {checks:new Map([['A:2',1],['A:7',1]]),minima:new Map([['B',1],['C',1]])};
  }
  function plan(q,audit,state,minima,checks,original){
    ok(original.protection&&!original.protection.verified.feasible,'仅在已设保底且按复点调剂仍有缺口时试算补领');
    ok(checks instanceof Map,'请按原库存行录入仓余复点');
    const {r,start,need,nets}=flow.prepare(audit,state,true,minima);
    const gapBySku=new Map(original.verifiedGaps.map(g=>[g.sku,g.missing]));
    const byLine=new Map(r.bins.map(b=>[b.line,b])),eligible=new Map();
    const materials=[],parts=[],book=new Map(),confirmed=new Map();
    // One shelf budget per original line, even if several receivers share it.
    for(const n of nets){
      const amounts=n.targets.map(({g,i})=>need(g,start[i])),required=sum(amounts);
      if(!required)continue;
      const gap=gapBySku.get(n.sku)||0;
      if(gap)for(const [i,t] of n.targets.entries()){
        if(!amounts[i])continue;
        t.rows=t.g.rows.filter(row=>row.delta<0);
        for(const row of t.rows){
          const {line,sku,mpn,location,available,counted,balance}=byLine.get(row.line);
          if(!n.lines.has(line))n.lines.set(line,{donors:[],sum:0});
          if(!location?.trim()||balance<=0||eligible.has(line))continue;
          const verified=checks.has(line)?checks.get(line):null;
          ok(!checks.has(line)||Number.isSafeInteger(verified)&&verified>=0&&verified<=balance,
            'L'+line+' 仓余可用量须为 0 至 '+balance+' 的整数');
          book.set(line,verified??balance);if(verified!==null)confirmed.set(line,verified);
          eligible.set(line,{line,sku,mpn,location,available,counted,balance,verified,used:0});
        }
      }
      const missing=flow.route(n,amounts,required,parts,true,confirmed);
      const bestMissing=gap?flow.route(n,amounts,required,null,true,book):0;
      ok(bestMissing<=missing&&missing<=gap,'原行仓余可达量复核失败');
      materials.push({sku:n.sku,required,donor:required-gap,gap,covered:gap-missing,missing,bestMissing});
    }
    const rows=[...eligible.values()].sort((a,b)=>a.line-b.line);
    ok(rows.filter(x=>x.verified!==null).length===checks.size,'仓余复点包含不适用或未标库位的库存行');
    const missing=sum(materials.map(g=>g.missing)),feasible=missing===0;
    const summary={feasible,current:r.summary.capacity,targets:minima.size,candidates:rows.length,checked:checks.size,
      gap:sum(materials.map(g=>g.gap)),missing,bestMissing:sum(materials.map(g=>g.bestMissing)),
      transferred:null,withdrawn:null,projected:null};
    const steps=[];
    let result=null;
    if(feasible){
      const order=new Map(r.lots.map((j,i)=>[j.lot,i]));
      parts.sort((a,b)=>Number(!a.donor)-Number(!b.donor)||order.get(a.t.lot)-order.get(b.t.lot)||a.t.line-b.t.line);
      const after=new Map(r.rows.map(x=>[dp.key(x),x.actual]));
      const spent=new Map();
      let transferred=0,withdrawn=0;
      for(const {donor,t,qty} of parts){
        const {sku,mpn,line,location}=t,b=dp.key(t);
        const toBefore=after.get(b),toAfter=toBefore+qty;
        ok(Number.isSafeInteger(qty)&&qty>0&&toAfter<=t.take,'超出接收行原始缺口');
        let fromBefore,fromAfter;
        if(donor){
          const a=dp.key(donor),pool=state.groups.get(donor.lot).get(sku);
          fromBefore=after.get(a);fromAfter=fromBefore-qty;
          spent.set(pool,(spent.get(pool)||0)+qty);
          ok(donor.line===line&&donor.sku===sku&&donor.lot!==t.lot&&donor.verified!==null&&
            donor.actual-fromAfter<=donor.verified&&fromAfter>=donor.take&&spent.get(pool)<=pool.actual-pool.need,
            '超出调出批次的复点或净多领量');
          after.set(a,fromAfter);transferred+=qty;
        }else{
          const stock=eligible.get(line);
          ok(stock?.verified>0&&stock.sku===sku&&stock.used+qty<=stock.verified,'超出仓余复点量');
          fromBefore=stock.verified-stock.used;fromAfter=fromBefore-qty;
          stock.used+=qty;withdrawn+=qty;
        }
        after.set(b,toAfter);
        steps.push({kind:donor?'transfer':'shelf',sku,mpn,line,location,from:donor?.lot??null,to:t.lot,
          qty,fromBefore,fromAfter,toBefore,toAfter});
      }
      // Replay against the original allocation and original bin availability.
      result=dp.check(q,r.planId,after).report;
      ok(result.bins.every(b=>b.counted===byLine.get(b.line).counted+(eligible.get(b.line)?.used||0)&&b.balance>=0),
        '补领试算库存行不守恒');
      ok(result.lots.every((j,i)=>(j.capacity??0)===start[i])&&result.summary.counted===r.summary.counted+withdrawn,
        '补领试算板数或件数复核失败');
      ok(withdrawn===summary.gap&&transferred===sum(materials.map(g=>g.donor)),'未按最少补领量完成试算');
      Object.assign(summary,{transferred,withdrawn,projected:result.summary.capacity});
    }
    const lots=r.lots.filter(j=>j.pick).map(j=>({lot:j.lot,pick:j.pick,current:j.capacity,minimum:minima.get(j.lot)??null,
      projected:result?.lots.find(t=>t.lot===j.lot).capacity??null}));
    return {summary,rows,materials,steps,lots};
  }
  return {plan,demo};
})();
if(typeof module!=='undefined')module.exports=BoardShelf;
