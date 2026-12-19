'use strict';
const a=require('node:assert/strict'),path=require('node:path');
const rec=require('./receipt'),open=require('./receipt-open'),kit=require('./kit-open');
const xls=require('./draft-xlsx'),workbook=require('./xlsx');
const k=kit([]).report,key=rec.id(k),demo=open([]),r=demo.report;
const check=m=>rec.check(k,key,m).report;
const correct=new Map(k.picks.map(p=>[p.line,p.take]));
const json=x=>check(rec.fromJSON(k,key,JSON.stringify(x)));
const sheet=x=>workbook.openSync('receipt.xlsx',xls.receipt(x)).sheet('实领回填');
const roundtrip=x=>check(rec.fromSheet(k,key,sheet(x)));
a.deepEqual(r.summary,{boards:6,planned:54,lines:7,entered:7,counted:52,short:3,extra:1,capacity:4,counts:{pending:0,short:2,extra:1,conflict:0,match:4}});
a.equal(r.status,'review');
a.equal(demo.query({scope:'short'}).total,2);
a.equal(demo.query({scope:'attention',limit:1}).nextOffset,1);
a.equal(demo.query({location:'A03'}).items[0].delta,-1);
const g=demo.query({scope:'groups',sku:'R-2100'}).items[0];
a.equal(g.delta,0);a.equal(g.capacity,6);a.equal(g.extra,1);a.equal(g.short,1);
for(const bad of [{scope:'write'},{location:'A',scope:'groups'},{limit:51},{offset:-2},{sku:''}])a.throws(()=>demo.query(bad));
const blank=open(['--blank']).report,match=check(correct);
a.equal(blank.summary.counts.pending,7);a.equal(blank.summary.capacity,null);
a.equal(match.summary.capacity,6);a.equal(match.status,'match');
a.notEqual(open(['--blank','--pick=3']).report.planId,key);
for(const x of [r,blank,match]){a.deepEqual(roundtrip(x),x);a.deepEqual(json(x),x)}
const copy=structuredClone(r);
copy.items.reverse();copy.groups=[];copy.status='match';copy.summary.capacity=999;
a.deepEqual(json(copy),r);
for(const fn of [
 x=>x.items.pop(),x=>x.items[0]=x.items[1],x=>x.planId+='a',x=>x.items[0].sku='L-001',x=>x.items[0].mpn='BAD',
 x=>x.items[0].location='A-12',x=>x.items[0].take++,x=>x.items[2].available++,x=>delete x.items[2].actual,
 x=>x.items[1].actual='=6+1',x=>x.items[3].actual=true,x=>x.items[1].line='5'
]){
  const other=structuredClone(r);fn(other);a.throws(()=>json(other));
}
for(const v of [NaN,-1,1.01,undefined,'1000000000','1e1','1.5',-2,'-1',false,'一'])a.throws(()=>rec.qty(v));
rec.checkSize('large.json',67108864);rec.checkSize('template.xlsx',8388608);
a.throws(()=>rec.checkSize('large.json',67108865));a.throws(()=>rec.checkSize('large.xlsx',8388609));
const empty=check(new Map(correct).set(7,null)),zero=check(new Map(correct).set(7,0)),conflict=check(new Map(correct).set(7,9));
a.equal(empty.summary.capacity,null);a.equal(empty.summary.short,0);
a.equal(zero.summary.capacity,0);a.equal(zero.summary.short,7);
a.equal(conflict.summary.capacity,null);a.equal(conflict.summary.counts.conflict,1);
a.equal(conflict.summary.extra,2);a.equal(conflict.status,'review');
const balanced=check(new Map(correct).set(5,9).set(6,10));
a.equal(balanced.summary.capacity,6);a.equal(balanced.status,'review');a.equal(balanced.summary.counted,54);
a.deepEqual(roundtrip(zero),zero);
const changed=structuredClone(k);changed.stock.draft.board.title+='v2';a.notEqual(rec.id(changed),key);
a.throws(()=>rec.fromSheet(changed,rec.id(changed),sheet(r)),/所属计划/);
a.throws(()=>rec.id({status:'review'}));
let cases=0;
for(let x=0;x<=10;x++)for(let y=0;y<=10;y++)for(let z=0;z<=8;z++){
  const out=check(new Map(correct).set(5,x).set(6,y).set(7,z));
  let expected=0;
  for(let n=1;n<=6;n++)if(315*n<=100*(x+y)&&105*n<=100*z)expected=n;
  a.equal(out.summary.capacity,expected);a.equal(out.summary.counted-54,out.summary.extra-out.summary.short);
  cases++;
}
if(process.argv[2]){
  const args=[path.join(__dirname,'samples','Reference-stock.csv'),'--boards=10','--spare=5',process.argv[2]];
  const p=kit(args).report;
  const m=new Map(p.picks.map(t=>[t.line,t.take]));
  const x=rec.check(p,rec.id(p),m).report;
  a.equal(x.summary.capacity,6);a.equal(x.summary.counted,76);a.equal(x.status,'match');
  a.deepEqual(rec.fromSheet(p,rec.id(p),sheet(x)),m);
  console.log('ok format sample: 4 rows, 76 counted, 6 complete, repeatable filled workbook');
}
console.log('ok receipt: '+cases+' actual count combinations, unmatched plans, blank/zero, surplus, conflicts, row integrity, JSON and Excel recompute');
