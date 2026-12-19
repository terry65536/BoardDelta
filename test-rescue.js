'use strict';
const a=require('node:assert/strict'),fix=require('./correct'),api=require('./rescue'),run=require('./rescue-open');
const core=require('./correct-open')(['--case=wrong']);
const baseline=JSON.stringify(core.report),start=run(['--case=wrong']),zero=run(['--case=wrong','--reserve=L7:0']);
const ready=run(['--case=wrong','--reserve=L7:1']);
a.equal(start.report.status,'check');a.equal(start.report.summary.bestMissing,0);
a.equal(start.report.summary.missing,1);a.equal(start.report.summary.withdrawn,null);
a.equal(start.report.rows[0].checked,null);a.deepEqual(start.report.steps,[]);
a.equal(zero.report.status,'short');a.equal(zero.report.summary.bestMissing,1);a.deepEqual(zero.report.steps,[]);
a.deepEqual(zero.archive.reserves,[[7,0]]);a.equal(ready.report.status,'ready');
a.deepEqual(ready.report.steps,[{step:1,kind:'stock',from:null,to:'B',qty:1,line:7,location:'B02',sku:'P-8812',fromBefore:1,fromAfter:0,toBefore:1,toAfter:2}]);
a.deepEqual(ready.report.lots.map(j=>[j.count,j.projected,j.restore]),[[1,1,1],[0,1,1],[1,1,1],[1,1,0]]);
a.equal(ready.report.summary.finalCount,56);a.equal(ready.report.summary.projected,4);a.equal(ready.report.summary.remaining,1);
a.equal(ready.query({scope:'steps',lot:'D'}).total,0);
a.equal(ready.query({scope:'sources',lot:'D'}).items[0].diff,1);
a.equal(ready.query({scope:'lots',limit:1}).nextOffset,1);
for(const invalid of [{scope:'x'},{scope:'materials',lot:'A'},{line:0},{limit:51},{limit:-1},{lot:'???'},{offset:1.1}])a.throws(()=>ready.query(invalid));
for(const other of ['over','pending','blank','match','spare'])a.throws(()=>run(['--case='+other]));
for(const arg of ['L7:2','L8:0','L7:-1','L7:1.1','7:1','L7:01','L0:0',''])a.throws(()=>run(['--case=wrong','--reserve='+arg]));
a.throws(()=>run(['--case=wrong','--reserve=L7:1','--reserve=L7:0']));
a.throws(()=>run(['--case=wrong','--reserve=L7:0','--reserves=a.json']));
const mixed=run(['--case=mixed','--reserve=L7:1']).report;
a.equal(mixed.summary.transferred,1);a.equal(mixed.summary.withdrawn,1);
a.deepEqual(mixed.steps.map(t=>[t.from,t.to,t.qty,t.toBefore,t.toAfter]),[['A','B',1,0,1],[null,'B',1,1,2]]);
const restricted=run(['--case=mixed','--reserve=L7:1','--cap=A:L7:0']).report;
a.equal(restricted.status,'short');a.equal(restricted.summary.gap,2);a.equal(restricted.summary.missing,1);
a.equal(restricted.summary.withdrawn,null);a.deepEqual(restricted.steps,[]);
const locked=run(['--case=wrong','--reserve=L7:1','--cap=D:L7:0']);
a.equal(locked.report.summary.projected,4);a.equal(locked.report.summary.restore,null);
const decode=record=>api.analyze(core,core.observed,api.restore(core.report,JSON.stringify(record))).report;
for(const x of [start,zero,ready])a.deepEqual(decode(x.archive),x.report);
for(const bad of [mixed,restricted,ready.report,locked.archive])a.throws(()=>decode(bad));
for(const change of [t=>t.planId='x',t=>t.proposalId='x',t=>t.schema='x',t=>t.counts[0][2]++,t=>t.caps[0][2]=0,
    t=>t.reserves.push([7,1]),t=>t.reserves[0][1]=null,t=>t.reserves[0][1]=2,t=>t.reserves=[[9,0]],t=>t.reserves.pop()&&delete t.reserves]){
  const input=structuredClone(ready.archive);change(input);a.throws(()=>decode(input));
}
a.equal(JSON.stringify(core.report),baseline);
const damaged=structuredClone(core.observed);damaged.rows[0].count++;
a.throws(()=>api.analyze(core,damaged));
const {q,observed:r}=core;
// Another SKU remains short, with an unmatched line total. Do not use
// unbalanced stock, infer a receipt or release a partial transfer.
const reconstruct=require('./reconcile'),parent=require('./transfer-open')(['--demo-shelf','--shelf=L2:1'],true);
const plan=reconstruct.plan(q,parent.audit,parent.report);
const off=reconstruct.check(plan,reconstruct.example(plan,'wrong').set('A:3',1)).report;
const mismatch=api.analyze(fix.compare(q,off),off,new Map([[7,1]])).report;
a.equal(mismatch.summary.excluded,1);a.equal(mismatch.summary.bestMissing,1);
a.equal(mismatch.summary.feasible,false);a.deepEqual(mismatch.steps,[]);
// Independently enumerate assignments on two original stock lines with
// overlapping lots, line-specific spare, relays, competing receivers and caps.
function product(limits,cb,p=[]){
  if(p.length===limits.length){cb(p);return}
  for(let i=0;i<=limits[p.length];i++)product(limits,cb,[...p,i]);
}
let checked=0,allocations=0,feasible=0,preferDonor=0;
const names='ABCD';
product([2,2,2,2],initial=>{
  const net=initial.map(n=>n-1);
  product([1,1,1,1,1,1],([a0,a1,b0,b1,s0,s1])=>{
    const groups=net.map((value,i)=>({lot:names[i],net:value}));
    const row=(line,lot,diff,limit)=>({line,lot,diff,limit});
    const inputs=[[row(1,'A',1,a0),row(1,'C',1,a1),row(1,'B',-1),row(1,'D',-1)],
      [row(2,'A',1,b0),row(2,'B',1,b1),row(2,'C',-1),row(2,'D',-1)]];
    const budget=new Map([[1,s0],[2,s1]]),output=fix.route(groups,inputs,budget);
    let minGap=Infinity,best=Infinity,minCost=Infinity,cheap=Infinity;
    product([a0,a1,b0,b1,s0,s1],([u,v,w,z,x,y])=>{
      const first=u+v+x,second=w+z+y;
      if(first>2||second>2)return;
      for(let toB=Math.max(0,first-1);toB<=Math.min(1,first);toB++)
        for(let toC=Math.max(0,second-1);toC<=Math.min(1,second);toC++){
          const end=[net[0]-u-w,net[1]+toB-z,net[2]-v+toC,net[3]+first+second-toB-toC];
          const gap=end.reduce((k,j)=>k+Math.max(0,-j),0);allocations++;
          minGap=Math.min(minGap,gap);
          if(gap)continue;
          cheap=Math.min(cheap,u+v+w+z);
          if(x+y<best||(x+y===best&&u+v+w+z<minCost)){best=x+y;minCost=u+v+w+z}
        }
    });
    a.equal(output.missing,minGap);
    if(!minGap){
      const stock=output.moves.filter(m=>m.from===null).reduce((n,t)=>n+t.qty,0);
      const moved=output.moves.filter(m=>m.from!==null).reduce((n,t)=>n+t.qty,0);
      a.equal(stock,best);a.equal(moved,minCost);feasible++;
      if(minCost>cheap)preferDonor++;
    }else a.deepEqual(output.moves,[]);
    checked++;
  });
});
a.ok(preferDonor>0);a.equal(checked,5184);
console.log('ok rescue: '+checked+' cases, '+allocations+' independent assignments, '+feasible+' feasible, '+preferDonor+' prefer stock conservation, no partial release, cap and observation binding, mixed moves and stock');
