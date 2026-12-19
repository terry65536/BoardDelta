'use strict';
const a=require('node:assert/strict'),api=require('./transfer'),dp=require('./dispatch');
const load=require('./transfer-open'),queue=require('./queue-open');
const {report:q,stock}=queue([]),id=dp.id(q,stock),example=api.example(q);
const before=dp.check(q,id,example),raw=JSON.stringify(before.report),checks=new Map([['YJ-02:7',1]]);
const first=api.build(q,before),checked=api.build(q,before,checks);
a.deepEqual(first.report,load([]).report);
a.deepEqual(checked.report,load(['--verified=YJ-02:L7:1']).report);
a.deepEqual(first.report.summary,{blocked:false,pending:0,over:0,boards:6,deferred:4,counted:60,
  current:5,estimate:6,verified:5,candidates:1,checked:0,estimateQty:1,verifiedQty:0});
a.equal(checked.report.summary.verified,6);
a.equal(checked.report.verifiedMoves[0].fromAfter,4);
a.equal(checked.report.verifiedMoves[0].toAfter,4);
a.equal(load(['--verified=YJ-02:L7:0']).report.summary.checked,1);
a.equal(load(['--verified=YJ-02:L7:0']).report.summary.verified,5);
a.equal(load(['--demo-fill']).report.summary.blocked,true);
a.equal(load(['--mode=best']).report.summary.blocked,true);
a.equal(checked.query({scope:'sources',line:7}).items[0].verifiedUsed,1);
a.equal(checked.query({scope:'verified',lot:'YJ-03'}).items[0].qty,1);
a.equal(checked.query({scope:'estimate',lot:'YJ-02'}).items[0].qty,1);
a.equal(checked.query({scope:'lots',offset:2}).items[0].lot,'YJ-03');
a.equal(JSON.stringify(before.report),raw);
for(const args of [['--verified=YJ-02:L7:2'],['--verified=YJ-03:L7:1'],['--verified=YJ-02:L7:1','--verified=YJ-02:L7:0'],
  ['--verified=YJ-02:L7:1.5'],['--verified=YJ-02:L7:-1'],['--verified=B:1:0'],['--demo-fill','--verified=YJ-02:L7:0']])a.throws(()=>load(args));
for(const invalid of [null,undefined,-1,2,0.5,true,'1'])a.throws(()=>api.build(q,before,new Map([['YJ-02:7',invalid]])));
const snap=api.archive(before,checks);
const restore=value=>api.restore(q,before,JSON.stringify(value));
a.deepEqual(restore(snap),checks);
for(const edit of [s=>s.schema='wrong',s=>s.input.entries[0][2]=0,s=>s.input.planId='other',s=>s.checks.push(s.checks[0]),s=>s.checks[0][0]='bad',s=>s.checks[0][1]=2]){
  const copy=JSON.parse(JSON.stringify(snap));edit(copy);a.throws(()=>restore(copy));
}
const counts=new Map(q.picks.map(t=>[dp.key(t),t.take]));
a.equal(api.build(q,dp.check(q,id,counts)).report.summary.candidates,0);
for(const x of [null,6]){
  const t=api.build(q,dp.check(q,id,new Map(example).set('YJ-02:7',x)));
  a.ok(t.report.summary.blocked);a.equal(t.report.summary.estimate,null);a.equal(t.report.estimateMoves.length,0);
}
const one=[];
for(let extra=0;extra<=4;extra++)for(let got=0;got<=4-extra;got++)for(let ok=0;ok<=extra;ok++)one.push([extra,got,ok]);
let n=0;
// Enumerate all feasible transfers of two parts. Prefer most boards then fewest units.
const cap=(x,y,z)=>[1,2,3].filter(b=>[x,y,z].every(v=>100*v>=105*b)).length;
for(const [a1,x,v1] of one)for(const [a2,y,v2] of one)for(let z=0;z<=4;z++){
  const fill=new Map(counts).set('YJ-02:2',4+a1).set('YJ-03:2',x).set('YJ-02:7',4+a2).set('YJ-03:7',y).set('YJ-03:4',z);
  const map=new Map();if(a1)map.set('YJ-02:2',v1);if(a2)map.set('YJ-02:7',v2);
  const audit=dp.check(q,id,fill),r=api.build(q,audit,map).report;
  a.equal(r.summary.current,3+cap(x,y,z));
  for(const [left,right,kind] of [[a1,a2,'estimate'],[v1,v2,'verified']]){
    let best=-1,qty=Infinity;
    for(let l=0;l<=left;l++)for(let h=0;h<=right;h++){
      const boards=cap(x+l,y+h,z);
      if(boards>best||boards===best&&l+h<qty){best=boards;qty=l+h}
    }
    a.equal(r.summary[kind],3+best);a.equal(r.summary[kind+'Qty'],qty);
    for(const m of r[kind+'Moves']){
      a.equal(m.fromBefore+m.toBefore,m.fromAfter+m.toAfter);
      a.ok(m.fromAfter>=4&&m.toAfter<=4&&m.qty>0);
    }
  }
  n++;
}
// Two locations of the same material. One apparent donor is short elsewhere.
const split=queue(['--mode=split']),sq=split.report,sk=dp.id(sq,split.stock);
const multi=new Map(sq.picks.map(t=>[dp.key(t),t.take])).set('YJ-01:5',8).set('YJ-01:6',5).set('YJ-02:6',5);
const calc=()=>api.build(sq,dp.check(sq,sk,multi)).report;
a.equal(calc().summary.candidates,0);
multi.set('YJ-01:5',9);a.equal(calc().sources[0].limit,1);
a.equal(calc().summary.estimateQty,0);
multi.set('YJ-01:5',10);a.equal(calc().summary.estimateQty,2);
// Twelve lots use the same bin. Do not spend one donor twice or consume parts for a blocked lot.
const d=require('./draft-open')(['--boards=36','--spare=5']).report;
const csv='SKU,Location,Available\n'+d.groups.map((g,i)=>g.values.sku+',LOC'+i+','+12*(3*g.perBoard+1)).join('\n');
const s=require('./stock').plan(d,require('./bom-table').parse({name:'mixed.csv',raw:csv})).report;
const plan=require('./queue').plan(s,Array.from({length:12},(_,i)=>({lot:'B'+i,boards:3}))).report;
const c=new Map(plan.picks.map(t=>[dp.key(t),t.take])).set('B0:2',8).set('B1:2',3).set('B2:2',2).set('B3:2',3).set('B4:2',3).set('B1:3',0);
const twelve=api.build(plan,dp.check(plan,dp.id(plan,s),c),new Map([['B0:2',3]])).report;
a.deepEqual(twelve.verifiedMoves.map(m=>[m.to,m.qty,m.fromAfter]),[['B2',2,6],['B3',1,5]]);
a.equal(twelve.summary.verified-twelve.summary.current,3);
a.equal(twelve.summary.estimate-twelve.summary.current,4);
a.equal(c.get('B0:2'),8);
console.log('ok transfer: '+n+' scenarios vs exhaustive allocation, 12 shared lots, same SKU across bins, held surplus, no wasted moves, blocked inputs, original counts intact');
