'use strict';
const a=require('node:assert/strict'),api=require('./replay'),load=require('./rescue-open'),dig=require('./digest');
const R=require('./reconcile'),C=require('./correct'),S=require('./rescue'),dp=require('./dispatch');
function check(plan,run){
  const before=JSON.stringify(run.report),doc=api.save(plan,run),opened=api.open(api.parse(JSON.stringify(doc)));
  a.equal(before,JSON.stringify(run.report));
  a.deepEqual(opened.rescue,{...run.report,board:{title:run.report.board.title}});
  a.deepEqual(opened.report.stages.slice(0,3).map(x=>x.boards),[plan.orig.summary.capacity,plan.expected.summary.capacity,run.report.summary.current]);
  a.equal(opened.report.rows.length,plan.orig.rows.length);
  a.equal(opened.report.stages[4].boards,run.report.summary.projected);
  a.equal(opened.report.summary.remaining??0,opened.query({scope:'remaining'}).total);
  a.deepEqual(opened.report.lots.map(j=>j.projected),run.report.lots.map(t=>t.projected));
  a.deepEqual(opened.query({scope:'steps',phase:'rescue'}).items,run.report.steps.map(t=>({...t,phase:'rescue'})));
  return doc;
}
const run=load(['--case=wrong','--reserve=L7:1']),doc=check(run.plan,run),reader=api.open(doc);
a.deepEqual(reader.report.stages.map(t=>[t.qty,t.boards]),[[54,1],[55,3],[55,3],[55,3],[56,4]]);
a.equal(reader.query({scope:'remaining'}).items[0].lot,'D');
a.equal(reader.query({scope:'steps',phase:'restore',lot:'D'}).items[0].to,'B');
a.equal(reader.query({scope:'differences',line:7}).total,2);
a.equal(reader.query({scope:'lots',lot:'D'}).items[0].restore,0);
a.equal(reader.query({scope:'rows',limit:7}).nextOffset,7);
for(const arg of [{phase:'restore'},{scope:'wrong'},{limit:51},{line:-1},{scope:'stock',lot:'D'},{scope:'steps',phase:'bad'},{scope:'lots',sku:'x'}])a.throws(()=>reader.query(arg));
for(const field of ['footprintId','Located.epcb2','supplier','mpn','reserved','safety','onHand','price','records','uuid','Orbit-kit.csv','C0402'])a.equal(JSON.stringify(doc).includes(field),false);
for(const args of [['--case=wrong'],['--case=wrong','--reserve=L7:0'],['--case=wrong','--cap=D:L7:0','--reserve=L7:1'],
  ['--case=mixed','--reserve=L7:1'],['--case=mixed','--cap=A:L7:0','--reserve=L7:1']]){
  const data=load(args);check(data.plan,data);
}
function seal(copy){const rec={value:{input:copy.input,expected:copy.expected}};dig.sign([rec]);copy.checksum=rec.hash;return copy}
const bads=[x=>x.schema='x',x=>x.mode='other',x=>x.title={},x=>x.basisPoints=12000,x=>x.jobs.push(x.jobs[0]),
  x=>x.materials[0][1]=-1,x=>x.materials[0][2][0][2]=1.2,x=>x.materials[2][2][0][0]=2,x=>x.materials[0][0]=x.materials[1][0],
  x=>x.reserves.proposalId='0'.repeat(64),x=>x.transfer.input.entries.pop(),x=>x.transfer.checks.pop(),x=>x.reserves.counts[0][2]++,
  x=>x.reserves.caps[0][2]=2,x=>x.reserves.reserves.push([7,0]),x=>x.reserves.reserves[0][1]=0,x=>x.reserves.extra=42,x=>x.extra=true];
for(const bad of bads){
  const copy=structuredClone(doc);bad(copy.input);a.throws(()=>api.open(copy));a.throws(()=>api.open(seal(copy)));
}
a.throws(()=>api.open({...doc,extra:1}));
a.throws(()=>api.parse('{"broken"'));
a.throws(()=>api.parse('<html></html>'));
const label='测试</script><img src=bad onerror=bad()>&$&';
const tricky=structuredClone(doc);tricky.input.title=label;
const encoded=api.page('<script id="boarddelta-replay" type="application/json">@@REPLAY_INPUT@@</script>',tricky);
a.ok(!encoded.includes('<img'));a.deepEqual(api.parse(encoded),tricky);a.throws(()=>api.parse(encoded+encoded));
// Verify more than the four-lot presentation presets. Vary actual distributions,
// donor limits, restrictions, and checked spare on the same original line.
let cases=0;
for(let i=0;i<=7;i++)for(let j=0;j<=7-i;j++)for(let k=0;k<=7-i-j;k++){
  const p=run.plan,m=new Map(p.counts),values=[i,j,k,7-i-j-k];
  values.forEach((x,h)=>m.set('ABCD'[h]+':7',x));
  const r=R.check(p,m).report;
  for(const capped of [false,true]){
    const caps=new Map(r.rows.filter(x=>x.line===7&&x.diff>0&&capped).map(x=>[dp.key(x),0]));
    const c=C.compare(p.q,r,caps);if(!S.eligible(c.report))continue;
    for(const n of [null,0,1]){
      const sim=S.analyze(c,r,n===null?new Map():new Map([[7,n]]));check(p,sim);cases++;
    }
  }
}
a.ok(cases>100);
// Original transfer with no shelf and no minimum, capacity and sequence modes.
let plain=0;
for(const strategy of ['capacity','sequence']){
  const p=require('./reconcile-open')(['--demo-balance','--verified=A:L2:1','--verified=A:L7:1','--strategy='+strategy]).plan;
  const donors=p.expected.rows.filter(t=>t.line===7&&t.actual===2);
  const short=p.expected.rows.find(t=>t.line===7&&t.actual===1);
  const donor=donors.find(t=>p.expected.lots.some(j=>j.lot===t.lot&&j.capacity===1));
  const r=R.check(p,new Map(p.counts).set(dp.key(donor),1).set(dp.key(short),2)).report;
  const c=C.compare(p.q,r,new Map([[dp.key(short),0]]));
  check(p,S.analyze(c,r,new Map([[7,1]])));plain++;
}
console.log('ok replay: '+cases+' reconstructed capacity cases, '+plain+' non-shelf strategies, 6 presets, '+bads.length+' malformed and inconsistent inputs rejected, minimal data, per-lot evidence, independent branch totals');
