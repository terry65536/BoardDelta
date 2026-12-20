'use strict';
const a=require('node:assert/strict'),api=require('./final-count'),sheet=require('./final-sheet');
const ex=require('./exchange'),rep=require('./replay'),rescue=require('./rescue-open');
const source=rescue(['--case=mixed','--reserve=L7:1']);
const x=ex.open(rep.save(source.plan,source));
const make=(p,q,r,s)=>ex.save(x,[[1,p,q],[2,r,s]],'YJ-032');
const slip=make(1,1,1,1),before=JSON.stringify(slip),ctx=api.open(slip);
a.equal(ctx.report.status,'pending');a.equal(ctx.report.summary.pending,25);
a.ok(ctx.counts.every(t=>t[2]===null));
const fill=(values,c=ctx)=>c.report.rows.map(t=>[t.lot,t.line,t.line===7?values['ABCD'.indexOf(t.lot)]:t.plan]);
const planned=fill([2,2,2,2]),swapped=fill([3,1,2,2]);
const sample=api.analyze(ctx,swapped),s=sample.report.summary;
a.equal(s.actual,56);a.equal(s.plan,56);a.equal(s.reported,56);a.equal(s.lost,1);a.equal(s.boards,3);
a.equal(s.offsetLines,1);a.equal(s.exchangeStatus,'match');
a.deepEqual(sample.report.gaps,[{lot:'B',sku:'P-8812',perBoard:1,goal:1,net:1,spare:1,need:2,actual:1,missing:1}]);
a.deepEqual(sample.query({scope:'differences',line:7}).items.map(t=>[t.lot,t.planDelta,t.recordDelta]),[['A',1,1],['B',-1,-1]]);
a.equal(sample.query({scope:'bins',sku:'P-8812'}).items[0].cancelled,1);
a.equal(sample.query({scope:'steps',lot:'B'}).total,2);
a.equal(sample.query({scope:'lots',lot:'B'}).items[0].boards,0);
a.equal(sample.query({limit:4}).nextOffset,4);a.equal(sample.query({offset:24}).nextOffset,null);
for(const q of [{limit:0},{limit:51},{offset:-1},{scope:'sku'},{lot:'?'},{scope:'bins',lot:'A'},
  {scope:'gaps',line:7},{scope:'lots',sku:'R'},{sku:''},{line:0}])a.throws(()=>sample.query(q));
let cases=0,blocked=0,pending=0,offset=0;
const vals=[null,0,1,2,3,4,5];
for(const A of vals)for(const B of vals)for(const C of vals)for(const D of vals){
  const v=[A,B,C,D],sum=v.reduce((n,q)=>n+(q??0),0),total=v.includes(null)?null:sum;
  const over=sum>8,ok=!over&&total!==null;
  const caseset=api.analyze(ctx,fill(v)),r=caseset.report,z=r.summary;
  const boards=v.filter(t=>t!==null&&t>=2).length;
  a.equal(z.actual,total===null?null:48+total);
  a.equal(z.over,+over);a.equal(z.pending,v.filter(t=>t===null).length);
  a.equal(z.boards,ok?boards:null);a.equal(z.lost,ok?4-boards:null);
  a.equal(z.missing,ok?v.reduce((n,t)=>n+Math.max(0,2-t),0):null);
  a.equal(z.offsetLines,+(total===8&&boards<4));
  a.equal(r.status,over?'blocked':total===null?'pending':boards===4?'match':'review');
  a.deepEqual(r.lots.map(t=>t.boards),v.map(t=>over||t===null?null:+(t>=2)));
  if(over)blocked++;else if(!ok)pending++;
  if(z.offsetLines)offset++;
  cases++;
}
const changes=[null,0,1,2,4];
let pairs=0;
for(const a1 of changes)for(const b1 of changes)for(const a2 of changes)for(const b2 of changes){
  const test=api.open(make(a1,b1,a2,b2)),r=api.analyze(test,planned).report;
  const rows=r.rows.filter(t=>t.line===7);
  const alpha=a1===null?null:3-a1,beta=b1===null||b2===null?null:b1+b2;
  a.deepEqual(rows.map(t=>t.reported),[alpha,beta,2,2]);
  a.equal(r.summary.unknown,Number(alpha===null)+Number(beta===null));
  a.equal(r.summary.boards,4);
  a.equal(r.status,[a1,b1,a2,b2].every(v=>v===1)?'match':'review');
  if(a2>1||a1>3)a.equal(r.summary.impossible,1);
  pairs++;
}
const deferred={...ctx,run:{...ctx.run,checkCounts:m=>{const r=ctx.run.checkCounts(m);r.lots.push({pick:0,lot:'WAIT'});return r}}};
a.deepEqual(api.analyze(deferred,planned).report,api.analyze(ctx,planned).report);
const two=planned.map(([l,k,n])=>[l,k,l==='C'&&(k===6||k===7)?0:n]);
const mult=api.analyze(ctx,two).report;
a.deepEqual(mult.gaps.map(t=>[t.sku,t.need,t.actual,t.missing]),[['R-2100',4,2,2],['P-8812',2,0,2]]);
a.equal(mult.summary.lost,1);a.equal(mult.summary.missing,4);
const saved=api.save(ctx,swapped),blank=sheet.template(sample.report);
a.deepEqual(api.open(saved).report,sample.report);
a.deepEqual(sheet.read('终盘.xlsx',blank,sample.report),ctx.counts);
a.throws(()=>sheet.read('终盘.xlsx',blank,api.open(make(1,0,1,2)).report));
a.throws(()=>sheet.read('终盘.xlsx',sheet.report(sample.report),sample.report));
const corrupt=[v=>v.counts[0][2]++,v=>v.counts.reverse(),v=>v.counts.pop(),v=>v.exchange.ticket='x',v=>v.exchange.entries[0][1]=0,
 v=>v.exchange=make(1,0,1,2),v=>v.exchange.source.input.title='x',v=>v.checksum='x',v=>v.extra=true];
for(const bad of corrupt){const t=structuredClone(saved);bad(t);a.throws(()=>api.open(t))}
for(const bad of [1.2,-1,1000000000,undefined,'2',{},true,NaN,Infinity]){
  const t=structuredClone(planned);t[0][2]=bad;a.throws(()=>api.save(ctx,t));
}
for(const z of [planned.slice(1),planned.toReversed(),[...planned,planned[0]],[[...planned[0],4],...planned.slice(1)]])a.throws(()=>api.analyze(ctx,z));
a.throws(()=>api.open(x.source));
const raw=api.page('@@FINAL_DATA@@',{title:'</script><img src=x>'});a.ok(!raw.includes('<img'));
a.equal(before,JSON.stringify(slip));a.ok(ctx.counts.every(t=>t[2]===null));
console.log('ok final: '+cases+' count distributions ('+blocked+' blocked, '+pending+' partial, '+offset+' offset), '+pairs+' independent handover combinations, spare rounding, multi-bin shortages, deferred lot, stale workbook and damaged records');
