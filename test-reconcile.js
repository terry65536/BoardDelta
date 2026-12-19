'use strict';
const a=require('node:assert/strict'),api=require('./reconcile'),load=require('./reconcile-open'),source=require('./transfer-open');
const args=['--demo-shelf','--shelf=L2:1'];
function plan(params){
  const {q,audit,report}=source(params,true);
  return api.plan(q,audit,report);
}
const p=plan(args),frozen=JSON.stringify([p.orig,p.expected,[...p.counts]]);
const wrong=load(['--case=wrong']),r=wrong.report;
a.equal(r.summary.sameTotal,true);a.equal(r.summary.sameCapacity,true);
a.equal(r.summary.hidden,1);a.equal(r.summary.floorMiss,1);a.equal(r.status,'review');
a.deepEqual(wrong.query().items.map(x=>[x.lot,x.line,x.diff]),[['B',7,-1],['D',7,1]]);
a.equal(wrong.query({scope:'steps',lot:'A'}).total,2);
a.equal(wrong.query({scope:'lots',lot:'B'}).items[0].floor,'miss');
a.equal(wrong.query({scope:'hidden'}).items[0].offsetQty,1);
a.equal(wrong.query({scope:'rows',limit:2}).nextOffset,2);
for(const param of [{scope:'hidden',lot:'A'},{scope:'lots',sku:'x'},{lot:'Z'},{scope:'approve'},{line:0},{limit:0},{offset:-1}])a.throws(()=>wrong.query(param));
a.equal(load(['--case=match']).report.status,'match');
a.equal(load(['--case=blank']).report.summary.pending,25);
a.equal(load(['--case=pending']).report.summary.floorUnknown,1);
a.equal(load(['--case=over']).report.status,'over');
for(const params of [['--case=bad'],['--case=match','--after=x'],['--case=match','--demo-balance'],['--demo-shelf'],['--demo-fill'],
  ['--demo-balance','--protect=B:1','--protect=C:1','--verified=A:L2:1','--verified=A:L7:1'],['--demo-balance']])a.throws(()=>load(params));
const saved=api.archive(r);
const read=o=>api.fromJSON(p,JSON.stringify(o));
a.deepEqual(api.check(p,read({...saved,entries:[...saved.entries].reverse()})).report,r);
for(const breakIt of [t=>t.proposalId='x',t=>t.planId='other',t=>t.schema='x',t=>t.entries.pop(),t=>t.entries[0]=t.entries[1],
  t=>t.entries[0][2]=1.5,t=>t.entries[0][2]=false,t=>t.entries[0][2]=-1,t=>t.entries[0][2]='1e2']){
  const copy=structuredClone(saved);breakIt(copy);a.throws(()=>read(copy));
}
const standard=['--demo-balance','--verified=A:L2:1','--verified=A:L7:1'];
const x=plan(standard),y=plan([...standard,'--strategy=sequence']),z=plan([...standard,'--protect=C:1']);
a.equal(x.signature.value.original.planId,y.signature.value.original.planId);
a.notEqual(x.signature.hash,y.signature.hash);a.notEqual(x.signature.hash,z.signature.hash);
a.deepEqual(x.steps,z.steps);
a.throws(()=>api.fromJSON(x,JSON.stringify(saved)));
a.throws(()=>api.fromJSON(z,JSON.stringify(api.archive(api.check(x).report))));
a.equal(api.check(x,x.counts).report.status,'match');
a.equal(api.check(y,y.counts).report.summary.boardsCount,2);
const simple=plan(['--verified=YJ-02:L7:1']);
a.equal(api.check(simple,simple.counts).report.summary.boardsCount,6);
a.equal(api.check(simple,simple.counts).report.lots.length,2);
// A row unaffected by a planned movement can still invalidate a protected lot.
const altered=new Map(p.counts).set('C:3',0),unexpected=api.check(p,altered).report;
a.equal(unexpected.status,'review');a.equal(unexpected.summary.floorMiss,1);
a.equal(unexpected.rows.find(t=>t.lot==='C'&&t.line===3).steps.length,0);
// Direct oracle on one complete four-lot shared bin. P-8812 needs two per lot.
// All other parts support one board per lot, and L7 has eight pieces available.
const xs=[null,0,1,2,3,4,5],wanted=[2,2,2,1];
let checked=0,hidden=0,masked=0;
for(const a0 of xs)for(const a1 of xs)for(const a2 of xs)for(const a3 of xs){
  const values=[a0,a1,a2,a3],counts=new Map(p.counts);
  values.forEach((v,i)=>counts.set('ABCD'[i]+':7',v));
  const report=api.check(p,counts).report,s=report.summary;
  const total=values.reduce((n,v)=>n+(v||0),0),over=total>8,missing=values.filter(v=>v===null).length;
  const diffs=values.filter((v,i)=>v!==null&&v!==wanted[i]).length;
  const status=over?'over':missing?'pending':diffs?'review':'match';
  a.equal(report.status,status);a.equal(s.pending,missing);a.equal(s.differences,diffs);
  a.equal(s.count,missing?null:48+total);
  a.equal(s.boardsCount,over||missing?null:values.filter(t=>t>=2).length);
  a.equal(s.floorMiss,over?0:[a1,a2].filter(n=>n!==null&&n<2).length);
  a.equal(s.floorUnknown,over?2:[a1,a2].filter(n=>n===null).length);
  a.equal(s.hidden,Number(!missing&&total===7&&diffs>0));
  if(s.hidden)hidden++;
  if(s.sameTotal&&s.sameCapacity&&s.floorMiss)masked++;
  checked++;
}
a.ok(masked>0);a.equal(JSON.stringify([p.orig,p.expected,[...p.counts]]),frozen);
console.log('ok reconcile: '+checked+' complete or partial four-lot combinations, '+hidden+' hidden offsets, '+masked+' masked minimum failures, non-movement lines, stale checks and unchanged inputs');
