'use strict';
const a=require('node:assert/strict'),api=require('./transfer'),load=require('./transfer-open'),dp=require('./dispatch');
const flags=['--demo-balance','--verified=A:L2:1','--verified=A:L7:1'];
const b=load([...flags,'--protect=B:1']),clash=load([...flags,'--protect=B:1','--protect=C:1']);
a.equal(b.report.protection.verified.unrestricted,3);
a.equal(b.report.summary.verified,2);
a.deepEqual(b.report.verifiedMoves.map(m=>m.to),['B','B']);
a.equal(load([...flags,'--protect=C:1']).report.summary.verified,3);
a.equal(load([...flags,'--protect=A:1']).report.summary.verified,3);
a.equal(clash.report.summary.verified,null);
a.equal(clash.report.summary.estimate,null);
a.deepEqual(clash.report.estimateMoves,[]);
a.deepEqual(clash.report.verifiedGaps,[{sku:'C-0421',required:2,available:1,missing:1,shared:true,
  targets:[{lot:'B',qty:1,aloneMissing:0},{lot:'C',qty:1,aloneMissing:0}]}]);
a.deepEqual(clash.report.verifiedGaps,clash.report.estimateGaps);
a.equal(clash.query({scope:'verifiedGaps',lot:'C'}).total,1);
a.equal(clash.query({scope:'verifiedGaps',sku:'P-8812'}).total,0);
a.equal(clash.query({scope:'verifiedGaps',lot:'D'}).total,0);
a.throws(()=>clash.query({scope:'verifiedGaps',line:2}));
const pending=load(['--demo-balance','--protect=B:1','--verified=A:L2:1']);
a.equal(pending.report.summary.estimate,2);
a.equal(pending.report.summary.verified,null);
a.equal(pending.report.verifiedGaps[0].sku,'P-8812');
a.equal(pending.report.verifiedGaps[0].shared,false);
a.equal(pending.query().protection.verified.feasible,false);
const none=load(['--demo-balance','--protect=B:1']);
a.equal(none.query({scope:'verifiedGaps',limit:1}).nextOffset,1);
a.equal(none.query({scope:'verifiedGaps',offset:1}).items.length,1);
for(const args of [['--protect=B:1','--protect=B:1'],['--protect=B:2'],['--protect=B:0'],['--protect=B:0.5'],
  ['--protect=B:-1'],['--protect=B:1','--strategy=sequence'],['--protect=Q:1'],['--protect=B:01']])a.throws(()=>load([...flags,...args]));
a.throws(()=>load(['--demo-fill','--protect=YJ-02:1']));
a.throws(()=>load(['--protect=YJ-01:1']));
const {report:q,stock}=require('./queue-open')([]),audit=dp.check(q,dp.id(q,stock),api.example(q));
const checks=new Map([['YJ-02:7',1]]),minima=new Map([['YJ-03',3]]);
const saved=api.archive(audit,checks,minima),old=api.archive(audit,checks);
a.equal(saved.schema,'boarddelta.transfer-checks/2');a.equal(old.schema,'boarddelta.transfer-checks/1');
const read=doc=>api.session(q,audit,JSON.stringify(doc));
a.deepEqual(read(saved),{checks,minima});a.deepEqual(read(old),{checks,minima:new Map()});
a.throws(()=>api.restore(q,audit,JSON.stringify(saved)));
for(const mutate of [t=>t.minima=[],t=>delete t.minima,t=>t.minima[0][1]='2',t=>t.minima[0][1]=4,
  t=>t.minima[0][0]='YJ-01',t=>t.minima.push(t.minima[0]),t=>t.input.entries[0][2]=0,t=>t.schema=old.schema]){
  const copy=structuredClone(saved);mutate(copy);a.throws(()=>read(copy));
}
console.log('ok protect: late priority, two competing orders, no silent fallback, partial checks, blocked entry, stale and legacy files, diagnostics paging');
