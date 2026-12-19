'use strict';
const a=require('node:assert/strict'),dp=require('./dispatch'),api=require('./transfer'),load=require('./transfer-open');
const flags=['--demo-balance','--verified=A:L2:1','--verified=A:L7:1'];
const demo=load(flags),seq=load([...flags,'--strategy=sequence']).report;
a.equal(seq.summary.verified,2);
a.deepEqual(seq.verifiedMoves.map(m=>m.to),['B','B']);
a.equal(demo.report.summary.verified,3);
a.deepEqual(demo.report.verifiedMoves.map(m=>m.to),['C','D']);
a.equal(demo.report.comparison.verified.optimal,true);
a.equal(demo.query({scope:'lots',lot:'B'}).items[0].sequenceVerified,1);
a.equal(load(['--demo-balance']).report.summary.verified,1);
a.equal(load(['--demo-balance','--verified=A:L7:1']).report.summary.verified,2);
a.equal(load(['--strategy=capacity','--demo-fill']).report.comparison,null);
for(const flags of [['--demo-balance','--demo-balance'],['--strategy=cheap'],['--strategy=sequence','--strategy=capacity'],
  ['--demo-balance','--filled=foo'],['--demo-balance','--batch=F:4'],['--demo-balance','--demo-fill']])a.throws(()=>load(flags));
let seed=24123;
const random=n=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return Math.floor(seed/4294967296*n)};
function plan(counts,bps,materials){
  let line=1;
  const groups=materials.map(([perBoard])=>({perBoard}));
  const items=materials.map(([rate,sizes],index)=>{
    const sources=sizes.map(available=>({available,line:++line,location:'S'+line}));
    const available=sizes.reduce((n,x)=>n+x,0);
    return {index,sku:'M'+index,mpn:'P'+index,need:0,moq:1,pack:1,sources,available};
  });
  const draft={status:'ready',groups,batch:{basisPoints:bps,boards:counts.reduce((n,x)=>n+x)},summary:{total:0}};
  return require('./queue').plan({schema:'boarddelta.stock/1',status:'ready',draft,items},counts.map((boards,i)=>({lot:'T'+i,boards})),'whole').report;
}
const audit=(q,counts)=>dp.check(q,'a'.repeat(64),counts);
const fills=q=>new Map(q.picks.map(t=>[dp.key(t),t.take]));
// Independent oracle. Enumerate integer moves on individual physical rows,
// then count complete boards by direct threshold arithmetic, including spares.
let leaves=0,beyond=0,less=0,guarded=0,impossible=0,guardLeaves=0;
function brute(q,r,checks,minimum){
  const rows=r.rows,edges=[],pool=rows.map(t=>Number(t.lot.slice(1))*q.items.length+Number(t.sku.slice(1)));
  const have=Array(q.items.length*q.lots.length).fill(0),target=have.slice(),supply=[],room=[];
  for(const [i,t] of rows.entries()){
    have[pool[i]]+=t.actual;target[pool[i]]+=t.take;
    supply[i]=Math.max(0,Math.min(t.delta,checks?(checks.get(dp.key(t))||0):t.delta));room[i]=-t.delta;
  }
  for(let i=0;i<rows.length;i++)if(supply[i]&&have[pool[i]]>target[pool[i]])
    for(let j=0;j<rows.length;j++)if(rows[i].line===rows[j].line&&room[j]>0&&have[pool[j]]<target[pool[j]])edges.push([i,j]);
  let best={total:-1};
  function walk(k,qty){
    if(k===edges.length){
      if(minimum)guardLeaves++;else leaves++;
      const x=q.lots.map((t,i)=>{
        let b=t.pick;
        while(b&&q.items.some((m,j)=>have[i*q.items.length+j]*10000<m.perBoard*b*(10000+q.batch.basisPoints)))b--;
        return b;
      });
      if(minimum&&x.some((n,i)=>n<(minimum.get(q.lots[i].lot)??0)))return;
      const total=x.reduce((n,t)=>n+t),diff=x.findIndex((n,i)=>n!==best.x?.[i]);
      if(total>best.total||total===best.total&&(qty<best.qty||qty===best.qty&&diff>=0&&x[diff]>best.x[diff]))best={total,qty,x};
      return;
    }
    const [i,j]=edges[k],u=pool[i],v=pool[j],cap=Math.min(supply[i],room[j],have[u]-target[u],target[v]-have[v]);
    for(let z=0;z<=cap;z++){
      supply[i]-=z;room[j]-=z;have[u]-=z;have[v]+=z;
      walk(k+1,qty+z);
      supply[i]+=z;room[j]+=z;have[u]+=z;have[v]-=z;
    }
  }
  walk(0,0);return best;
}
function compare(q,values,checks){
  const raw=audit(q,values),saved=JSON.stringify(raw.report),r=api.build(q,raw,checks,'capacity').report;
  a.ok(!r.summary.blocked);
  for(const scope of ['verified','estimate']){
    const oracle=brute(q,raw.report,scope==='verified'?checks:null),c=r.comparison[scope];
    a.equal(c.optimal,true);
    a.equal(c.upper,oracle.total);
    a.deepEqual({x:r.lots.map(j=>j[scope]??0),total:r.summary[scope],qty:r.summary[scope+'Qty']},oracle);
    if(c.sequence<oracle.total)beyond++;
    if(c.sequence===oracle.total&&c.sequenceQty>oracle.qty)less++;
    const projected=new Map(values);
    for(const m of r[scope+'Moves']){
      const from=m.from+':'+m.line,to=m.to+':'+m.line;
      a.equal(projected.get(from),m.fromBefore);a.equal(projected.get(to),m.toBefore);
      projected.set(from,m.fromBefore-m.qty);projected.set(to,m.toBefore+m.qty);
      if(scope==='verified')a.ok(values.get(from)-projected.get(from)<=checks.get(from));
    }
    a.equal(audit(q,projected).report.summary.capacity,oracle.total);
  }
  const minimum=new Map(),jobs=q.lots.filter(j=>j.pick);
  for(const [i,t] of jobs.entries())if(i===guarded%jobs.length||(guarded+i)%4===1)minimum.set(t.lot,1+(guarded+i)%t.pick);
  const protectedRun=api.build(q,raw,checks,'capacity',minimum).report;
  for(const scope of ['verified','estimate']){
    const oracle=brute(q,raw.report,scope==='verified'?checks:null,minimum);
    const p=protectedRun.protection[scope];
    a.equal(p.feasible,oracle.total>=0);
    a.equal(p.unrestricted,r.summary[scope]);
    if(oracle.total>=0){
      a.equal(protectedRun.comparison[scope].optimal,true);
      a.equal(protectedRun[scope+'Gaps'].length,0);
      a.deepEqual({x:protectedRun.lots.map(j=>j[scope]??0),total:protectedRun.summary[scope],qty:protectedRun.summary[scope+'Qty']},oracle);
    }else{
      impossible++;
      a.equal(protectedRun.summary[scope],null);a.equal(protectedRun.summary[scope+'Qty'],null);
      a.deepEqual(protectedRun[scope+'Moves'],[]);
      a.equal(protectedRun.comparison[scope],null);
      a.ok(p.missing>0&&p.gapCount>0&&protectedRun.lots.every(j=>j[scope]===null));
      a.ok(protectedRun[scope+'Gaps'].every(g=>g.required===g.missing+g.available&&g.missing>0));
    }
  }
  guarded++;
  a.equal(saved,JSON.stringify(raw.report));return r;
}
// Four lots, two independently scarce parts. Include ties and the two-for-one trap.
let cases=0;
const small=plan([1,1,1,1],500,[[1,[8]],[1,[8]]]);
for(let i=1;i<=7;i++)for(let j=1;j<=7;j++){
  const c=fills(small);
  for(const [mask,line] of [[i,2],[j,3]]){
    c.set('T0:'+line,3);
    for(let k=1;k<=3;k++)if(mask&(1<<(k-1)))c.set('T'+k+':'+line,1);
  }
  for(let mask=0;mask<4;mask++){
    compare(small,c,new Map([['T0:2',mask&1],['T0:3',mask>>1]]));cases++;
  }
}
// At the centre lot two shared boundary bins are both overfilled but the
// middle bin is short. Both rows draw on the SAME one-piece net surplus.
const split=plan([3,3,3],0,[[1,[4,1,4]],[1,[9]]]);
const sc=fills(split).set('T0:2',2).set('T1:2',2).set('T1:3',0).set('T1:4',2).set('T2:4',2);
const sm=new Map([['T1:2',1],['T1:4',1]]);
a.deepEqual(compare(split,sc,sm).lots.map(j=>j.verified),[3,3,2]);
const shared=api.build(split,audit(split,sc),sm,'capacity',new Map([['T0',3],['T2',3]])).report;
a.equal(shared.verifiedGaps[0].missing,1);a.equal(shared.verifiedGaps[0].shared,true);
a.equal(shared.verifiedGaps[0].available,1);a.equal(shared.verifiedGaps[0].targets.length,2);
sc.set('T0:5',1);a.deepEqual(compare(split,sc,sm).lots.map(j=>j.verified),[1,3,3]);
for(let t=0;t<2200;t++){
  const counts=Array.from({length:3+random(3)},()=>1+random(3)),bps=[0,1,500,1250,3333,10000][random(6)];
  const materials=[1,1+random(3),1+random(2)].map(rate=>{
    const total=counts.reduce((n,b)=>n+Math.ceil(rate*b*(10000+bps)/10000),0);
    const first=1+random(total-2);
    return [rate,random(2)?[total]:[first,total-first]];
  });
  const q=plan(counts,bps,materials),c=fills(q);
  for(const row of q.picks)if(random(3)===0){
    const peers=q.picks.filter(x=>x.line===row.line&&x.lot!==row.lot);
    const n=Math.min(c.get(dp.key(row)),1+random(2));
    c.set(dp.key(row),c.get(dp.key(row))-n);
    if(peers.length&&random(6)){
      const to=dp.key(peers[random(peers.length)]);c.set(to,c.get(to)+n);
    }
  }
  const s=api.build(q,audit(q,c)).report.sources,checks=new Map();
  for(const row of s)if(random(6))checks.set(dp.key(row),random(2)?row.limit:random(row.limit+1));
  compare(q,c,checks);cases++;
}
a.ok(beyond&&less);
// 100,000 boards with competing requests. A bounded search may not claim a proof.
const huge=plan([12000,...Array(11).fill(8000)],0,[[1,[100000]]]),hc=fills(huge);
hc.set('T0:2',56000);for(let i=1;i<12;i++)hc.set('T'+i+':2',0);
const large=api.build(huge,audit(huge,hc),new Map([['T0:2',44000]]),'capacity').report;
a.equal(large.comparison.verified.optimal,true);a.equal(large.summary.verified,56000);
a.equal(large.comparison.verified.visited,0);
const hard=plan([12000,...Array(11).fill(8000)],0,[[2,[200000]]]),h=fills(hard);
h.set('T0:2',112000);for(let i=1;i<12;i++)h.set('T'+i+':2',0);
const capped=api.build(hard,audit(hard,h),new Map([['T0:2',88000]]),'capacity').report;
a.equal(capped.comparison.verified.optimal,false);
a.ok(capped.comparison.verified.upper>=capped.summary.verified);
a.ok(capped.comparison.verified.visited<=30000);
const hardProtected=api.build(hard,audit(hard,h),new Map([['T0:2',88000]]),'capacity',new Map([['T11',8000]])).report;
a.equal(hardProtected.lots[11].verified,8000);a.equal(hardProtected.summary.verified,56000);
a.equal(hardProtected.comparison.verified.optimal,false);
console.log('ok protected search: '+guarded+' scenarios x 2, '+guardLeaves+' independent allocations, '+impossible+' infeasible outcomes, shared split-bin cap, 100k search retains late order');
console.log('ok balance: '+(cases+2)+' scenarios in both modes, '+leaves+' independent allocations, '+beyond+' board gains, '+less+' equal-output savings, split bins, 100k-board search limit');
