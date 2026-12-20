'use strict';
const assert=require('node:assert/strict'),{optimize}=require('./pool-solver');
let seed=5904;
function random(n){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed%n}
function reference(r,quantity,priority){
  // Enumerate complete assignments in priority order. Use a rational ceil
  // independent of bounds(), draft.quantity() and the DP implementation.
  const map=new Map(),order=r.lots.slice().sort((a,b)=>+(b.lot===priority)-+(a.lot===priority));
  function search(i,split){
    if(i<order.length){
      const {lot,goal}=order[i];
      for(let x=goal;x>=0;x--)search(i+1,{...split,[lot]:x});
      return;
    }
    let cost=0,total=0;
    const assigned=[];
    for(const {lot,goal} of r.lots){
      const x=split[lot];total+=x;
      for(const t of r.rows.filter(t=>t.lot===lot)){
        const count=t.before*(goal-x)+t.after*x;
        const need=Math.ceil(count*(10000+r.basisPoints)/10000);
        const gap=Math.max(0,need-t.available);
        if(t.sku!=='P'){if(gap)return}
        else{cost+=gap;assigned.push([lot,x,gap])}
      }
    }
    let best=map.get(total);
    if(!best||cost<best.cost)map.set(total,{cost,ways:1,assigned});
    else if(cost===best.cost)best.ways++;
  }
  search(0,{});
  const points=[...map.keys()].sort((a,b)=>a-b);
  const goal=r.lots.reduce((s,t)=>s+t.goal,0);
  const curve=points.map(next=>{
    const {cost,ways}=map.get(next);
    return {next,old:goal-next,cost,gap:Math.max(0,cost-quantity),ways:String(ways)};
  });
  const best=curve.filter(t=>!t.gap).at(-1);
  const upgrade=curve.filter(t=>!best||t.next>best.next).sort((a,b)=>a.cost-b.cost||b.next-a.next)[0]??null;
  return {curve,best,upgrade,assigned:best?map.get(best.next).assigned:null};
}
let feasible=0,impossible=0,short=0,ties=0;
for(let test=0;test<1600;test++){
  const lots=Array.from({length:1+random(4)},(_,i)=>({lot:'Lot'+i,goal:random(7)}));
  const sku='P',rows=[],basisPoints=[0,1,125,500,3333,10000][random(6)];
  const materials=['P','B','C'].map(sku=>({sku,before:random(5),after:random(6)}));
  for(const {goal,lot} of lots)for(const m of materials){
    const extra=random(3),actual=m.sku==='P'||random(5)<2?random(4*goal+3):goal*12;
    rows.push({...m,lot,actual,extra,available:actual+extra});
  }
  const r={rows,lots,basisPoints,summary:{sourceStatus:'match'}},quantity=random(23),priority=test%3?lots[random(lots.length)].lot:null;
  const expect=reference(r,quantity,priority),a=optimize(r,{sku,quantity,priority}),s=a.summary;
  assert.deepEqual(a.curve,expect.curve);
  assert.equal(s.next,expect.best?.next??null);
  assert.deepEqual(s.upgrade,expect.upgrade);
  if(s.feasible){
    assert.deepEqual(a.lots.map(t=>[t.lot,t.next,t.give]),expect.assigned);
    assert.equal(s.spent+s.left,quantity);
    feasible++;if(BigInt(s.ways)>1n)ties++;
  }else if(a.curve.length)short++;else impossible++;
}
assert(feasible>300&&impossible>30&&short>20&&ties>20);
console.log('ok pool exhaustive comparison: 1600 scenarios,',feasible,'feasible,',ties,'ties,',impossible,'blocked,',short,'short');
function make(n,goal,before,after,actual=0,extra=0,basisPoints=0){
  const lots=Array.from({length:n},(_,i)=>({lot:String(i),goal}));
  return {lots,basisPoints,summary:{sourceStatus:'match'},rows:lots.map(({lot})=>({lot,sku:'P',before,after,actual,extra,available:actual+extra}))};
}
const solve=(r,quantity=0,priority=null)=>optimize(r,{sku:'P',quantity,priority});
const a=make(4,1,0,1,0,0,500),d=solve(a,5,'3');
assert.deepEqual(d.lots.map(t=>t.give),[2,0,0,2]);
assert.equal(d.summary.ways,'6');assert.equal(d.summary.upgrade.gap,1);
assert.equal(solve(make(2,3,2,1),5).summary.upgrade.next,6);
assert.equal(solve(make(2,3,2,1),6).summary.next,6);
assert.deepEqual(solve(make(2,2,0,1,0,0,500),3).lots.map(t=>t.next),[2,0]);
assert.equal(solve(make(1,100000,0,100000),1e10).summary.ceiling,9999);
assert.equal(solve(make(1,1,1,0,0,999999999),0).summary.next,1);
assert.equal(solve(make(1,1,0,1),0).summary.next,0);
assert.equal(solve(make(1,100000,0,1),99888).summary.next,99888);
assert.equal(solve(make(12,100,0,1),600).summary.ways.length>16,true);
assert.throws(()=>solve(make(2,5000,0,1)),/精确计算/);
for(const v of [-1,null,NaN,1.3,1e12,'3'])assert.throws(()=>solve(a,v),/整数/);
assert.throws(()=>solve(a,1,'X'),/优先/);
assert.throws(()=>optimize(a,{sku:'X',quantity:1}),/料号/);
console.log('ok pool edge cases: tie priority, rounded spares, decreasing demand, 100000 boards, BigInt, limits, invalid inputs');
