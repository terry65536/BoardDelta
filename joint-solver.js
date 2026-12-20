'use strict';
// Exact multiple-SKU allocation under fixed per-lot production goals.
// A state is never compared with a different board count until the target query.
const BoardJointSolver=(()=>{
  const web=typeof module==='undefined',cut=web?BoardCutover:require('./cutover'),
    draft=web?BoardBomDraft:require('./bom-draft');
  const ok=(v,m)=>{if(!v)throw Error(m)};
  const sum=v=>v.reduce((s,n)=>s+n,0);
  const cap=999999999,limit='组合过多，请减少参与分配的料号或缩小批次规模。未返回近似解';
  function normalize(r,options){
    ok(options&&typeof options==='object'&&!Array.isArray(options)&&
      Object.keys(options).every(k=>['supplies','priority','target'].includes(k)),'联合条件只接受 supplies、priority 和 target');
    const {supplies,priority=null,target=null}=options;
    ok(Array.isArray(supplies)&&supplies.length>=1&&supplies.length<=6,'请指定 1 至 6 种待分料');
    const seen=new Set(),known=new Set(r.rows.map(t=>t.sku));
    for(const row of supplies){
      ok(Array.isArray(row)&&row.length===2&&known.has(row[0]),'请使用方案已有的供应商料号及待分件数');
      ok(!seen.has(row[0]),'同一料号不能重复分配');seen.add(row[0]);
      ok(Number.isSafeInteger(row[1])&&row[1]>=0&&row[1]<=999999999999,'每种待分件数须为 0 至 999999999999 的整数');
    }
    ok(priority===null||r.lots.some(t=>t.lot===priority),'优先批次无效');
    ok(target===null||Number.isSafeInteger(target)&&target>=0&&target<=r.summary.goal,'希望达到的新版数量须为 0 到总目标间的整数');
    return {supplies:supplies.map(t=>t.slice()),priority,target};
  }
  function usage(t,goal,x,bps){
    const {net,spare,total}=draft.quantity(1,t.before*(goal-x)+t.after*x,bps);
    return {net,spare,need:total,give:Math.max(0,total-t.available)};
  }
  function prepare(r,skus){
    const map=new Map(r.lots.map(t=>[t.lot,[]]));
    for(const t of r.rows)map.get(t.lot).push(t);
    return r.lots.map(({lot,goal,next})=>{
      const rows=map.get(lot),items=skus.map(k=>rows.find(t=>t.sku===k));
      ok(items.every(Boolean),'方案缺少对应料号');
      const fixed=rows.filter(t=>!skus.includes(t.sku)),other=cut.bounds(goal,r.basisPoints,fixed);
      const range=cut.bounds(goal,r.basisPoints,[...fixed,...items.map(t=>({...t,available:t.actual+cap}))]);
      return {lot,goal,prior:next,items,...range,capped:other.min!==range.min||other.max!==range.max};
    });
  }
  // Compare component by component. 0 means equal, +1 means a dominates,
  // -1 means b dominates and 2 denotes a genuine trade-off.
  function compare(a,b){
    let less=false,more=false;
    for(let i=0;i<a.length;i++){
      if(a[i]<b[i])less=true;
      if(a[i]>b[i])more=true;
      if(less&&more)return 2;
    }
    return less?1:more?-1:0;
  }
  function optimize(r,input){
    const options=normalize(r,input),{supplies,priority}=options;
    const skus=supplies.map(t=>t[0]),stock=supplies.map(t=>t[1]),goal=r.summary.goal;
    const groups=prepare(r,skus),blocked=groups.filter(t=>t.min===null).length;
    const order=groups.map((t,i)=>i).sort((i,j)=>+(groups[j].lot===priority)-+(groups[i].lot===priority)||i-j);
    function preferred(a,b){
      for(const i of order)if(a.split[i]!==b.split[i])return a.split[i]>b.split[i];
      return false;
    }
    function better(a,b){
      return a.next!==b.next?a.next>b.next:a.spent!==b.spent?a.spent<b.spent:preferred(a,b);
    }
    let steps=0,checks=0;
    function insert(list,t,gaps=false){
      for(let i=list.length-1;i>=0;i--){
        ok(++checks<=5000000,limit);
        const a=list[i],d=compare(a.vector,t.vector);
        if(d===2)continue;
        if(d===1)return;
        if(d===0){
          if(gaps){if(better(t,a))list[i]=t}
          else{
            a.ways+=t.ways;
            if(preferred(t,a))a.split=t.split;
          }
          return;
        }
        list.splice(i,1);
      }
      list.push(t);
    }
    let states=blocked?[]:[{next:0,spent:0,vector:stock.map(()=>0),ways:1n,split:[]}];
    if(!blocked)for(const g of groups){
      const width=g.max-g.min+1;
      steps+=states.length*width;
      ok(width<=30000&&steps<=500000,limit);
      const choices=Array.from({length:width},(_,j)=>g.items.map(t=>usage(t,g.goal,g.min+j,r.basisPoints).give));
      const layer=new Map();let retained=0;
      for(const a of states)for(let j=0;j<width;j++){
        const x=g.min+j,next=a.next+x,vector=a.vector.map((q,k)=>q+choices[j][k]);
        if(!layer.has(next))layer.set(next,[]);
        const list=layer.get(next),size=list.length;
        insert(list,{next,vector,split:[...a.split,x],spent:sum(vector),ways:a.ways});
        retained+=list.length-size;ok(retained<=30000,limit);
      }
      states=Array.from(layer.values()).flat();
    }
    let best=null,ways=0n,free=null,ceiling=null;
    for(const a of states){
      ceiling=Math.max(ceiling??0,a.next);
      if(!a.spent)free=Math.max(free??0,a.next);
      if(a.vector.some((v,i)=>v>stock[i]))continue;
      if(!best||a.next>best.next||a.next===best.next&&a.spent<best.spent){best=a;ways=a.ways}
      else if(best.next===a.next&&best.spent===a.spent){
        ways+=a.ways;if(preferred(a,best))best=a;
      }
    }
    // At least target boards. A larger set of additions is dispensable if
    // another reaches the same target without using more of ANY material.
    const target=options.target??(best?Math.min(goal,best.next+1):0),met=!!best&&best.next>=target;
    const list=[];
    if(!met)for(const a of states)if(a.next>=target){
      const vector=a.vector.map((v,i)=>Math.max(0,v-stock[i]));
      insert(list,{next:a.next,spent:a.spent,split:a.split,vector,units:sum(vector)},true);
    }
    ok(list.length<=1000,limit);
    list.sort((a,b)=>a.units-b.units||b.next-a.next||a.spent-b.spent||(preferred(a,b)?-1:preferred(b,a)?1:0));
    const choices=list.map((a,i)=>({id:i+1,units:a.units,next:a.next,old:goal-a.next,split:a.split,
      add:a.vector.map((v,j)=>[skus[j],v]).filter(t=>t[1]>0)}));
    const summary={goal,sourceStatus:r.summary.sourceStatus,priority,blocked,feasible:!!best,free,ceiling,
      next:best?.next??null,old:best?goal-best.next:null,spent:best?.spent??null,ways:ways.toString(),
      target,met,choiceCount:choices.length,minimum:met?0:choices[0]?.units??null};
    const lots=[],rows=[];
    for(const [i,{items,...g}] of groups.entries()){
      const x=best?.split[i]??null;
      let give=0;
      for(const t of items){
        const data=best?usage(t,g.goal,x,r.basisPoints):{need:null,give:null,net:null,spare:null};
        give+=data.give??0;
        rows.push({lot:g.lot,sku:t.sku,actual:t.actual,unlisted:t.unlisted,extra:t.extra,available:t.available,...data});
      }
      lots.push({...g,next:x,old:best?g.goal-x:null,give:best?give:null});
    }
    const materials=supplies.map(([sku,quantity],i)=>{
      const {before,after}=groups[0].items[i],spent=best?.vector[i]??null;
      return {sku,before,after,quantity,spent,left:best?quantity-spent:null};
    });
    return {options,summary,materials,lots,rows,choices};
  }
  return {optimize};
})();
if(typeof module!=='undefined')module.exports=BoardJointSolver;
