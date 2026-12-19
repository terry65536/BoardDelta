'use strict';
// Project-limited material feasibility only. No inventory is written or reserved.
const BoardKit=(()=>{
  const {quantity}=typeof module==='undefined'?BoardBomDraft:require('./bom-draft');
  const ok=(v,m)=>{if(!v)throw Error(m)};
  const ordering=new Intl.Collator('en',{numeric:true,sensitivity:'variant'});
  function limit(perBoard,available,target,bps){
    // Search only feasible project sizes. Do not multiply huge on-hand totals.
    let lo=0,hi=target;
    while(lo<hi){
      const mid=Math.floor((lo+hi+1)/2);
      if(quantity(perBoard,mid,bps).total<=available)lo=mid;
      else hi=mid-1;
    }
    return lo;
  }
  function lotCode(v=''){
    ok(typeof v==='string'&&(!v||/^[A-Za-z0-9\u3400-\u9fff][A-Za-z0-9\u3400-\u9fff._-]{0,39}$/.test(v)),'批次号限 1–40 位汉字、字母、数字、点、短横线或下划线，首位不能为符号');
    return v;
  }
  function plan(stock,requested,lot=''){
    lotCode(lot);
    ok(stock?.schema==='boarddelta.stock/1','请先载入工程和库存表');
    const {draft}=stock,{boards:target,basisPoints:bps}=draft.batch;
    const hasPick=requested!==undefined;
    if(hasPick)ok(['string','number'].includes(typeof requested)&&/^[1-9]\d{0,5}$/.test(String(requested))&&+requested<=target,'领料板数须为目标范围内的正整数');
    const items=[],picks=[];
    const summary={state:'unknown',target,capacity:null,remaining:null,pick:null,net:null,spare:null,total:null,
      next:null,nextGap:null,blockers:null,lines:0,unlocated:0};
    if(stock.status==='ready'){
      ok(stock.items.length>0&&stock.items.length===draft.groups.length,'物料分组不完整');
      let capacity=target;
      const limits=stock.items.map((x,i)=>{
        const g=draft.groups[i];
        ok(x.index===i&&x.sku===g.values.sku&&x.need===g.total&&Number.isSafeInteger(x.available)&&x.available>=0,'库存与工程分组不一致');
        const n=limit(g.perBoard,x.available,target,bps);
        capacity=Math.min(capacity,n);
        return n;
      });
      ok(!hasPick||+requested<=capacity,'库存仅够 '+capacity+' 块，不能超量领料');
      const pick=hasPick?+requested:capacity,next=capacity<target?capacity+1:null;
      Object.assign(summary,{state:capacity===0?'none':capacity===target?'full':'partial',
        capacity,remaining:target-capacity,pick,net:0,spare:0,total:0,next,nextGap:next?0:null,blockers:0});
      const seen=new Set();
      for(const x of stock.items){
        const {index,sku,mpn,available}=x,{perBoard}=draft.groups[index];
        const {net,spare,total:need}=quantity(perBoard,pick,bps);
        const nextNeed=next?quantity(perBoard,next,bps).total:null;
        const nextGap=next?Math.max(0,nextNeed-available):null;
        if(nextGap){summary.blockers++;summary.nextGap+=nextGap}
        summary.net+=net;summary.spare+=spare;summary.total+=need;
        items.push({index,sku,mpn,perBoard,available,limit:limits[index],net,spare,need,after:available-need,
          nextNeed,nextGap,targetNeed:x.need,targetGap:x.gap});
        // Allocate by source order within a SKU, then group the pick list by bin.
        let outstanding=need;
        for(const s of x.sources){
          ok(!seen.has(s.line),'同一库存行被重复引用');
          seen.add(s.line);
          const take=Math.min(outstanding,s.available);
          if(!take)continue;
          picks.push({index,sku,mpn,location:s.location,line:s.line,available:s.available,take,after:s.available-take});
          if(!s.location)summary.unlocated++;
          outstanding-=take;
        }
        ok(outstanding===0,'库存明细不足，请复核原表');
      }
      picks.sort((a,b)=>Number(!a.location)-Number(!b.location)||ordering.compare(a.location,b.location)||a.line-b.line);
      summary.lines=picks.length;
    }
    const status=summary.pick?'ready':'review';
    const report={schema:'boarddelta.kit/1',...(lot?{lot}:{}),status,summary,stock,items,picks};
    function query({scope='groups',sku,location,offset=0,limit=12}={}){
      ok(['groups','blockers','picks','short'].includes(scope),'齐套分类无效');
      ok(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'分页无效');
      ok(sku===undefined||typeof sku==='string'&&sku.trim(),'料号无效');
      ok(location===undefined||scope==='picks'&&typeof location==='string'&&location.trim(),'库位只可用于领料行筛选');
      const rows=(scope==='picks'?picks:items).filter(x=>(scope!=='blockers'||x.nextGap>0)&&(scope!=='short'||x.targetGap>0)&&
        (sku===undefined||x.sku===sku)&&(location===undefined||x.location===location));
      const page=rows.slice(offset,offset+limit);
      return {status,state:summary.state,scope,total:rows.length,offset,items:page.map(x=>({...x,
        refs:draft.groups[x.index].indices.slice(0,8).map(i=>draft.records[i].ref),refCount:draft.groups[x.index].indices.length})),
        nextOffset:offset+limit<rows.length?offset+limit:null};
    }
    return {report,query};
  }
  return {plan,limit,lotCode};
})();
if(typeof module!=='undefined')module.exports=BoardKit;
