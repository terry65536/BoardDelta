'use strict';
const assert=require('node:assert/strict'),rc=require('./receipt'),join=require('./handoff'),load=require('./handoff-open');
const kit=require('./kit-open'),excel=require('./draft-xlsx'),open=require('./xlsx');
const k=kit(['--lot=YJ-042']).report,id=rc.id(k),demo=join.demo(k);
const source=(i,kitArg=k)=>rc.check(kitArg,rc.id(kitArg),demo[i].counts).report;
if(process.argv[2]==='--sample'){
  const i=Number(process.argv[3])-1;
  const record=source(i,process.argv[4]?kit(['--lot='+process.argv[4]]).report:k);
  process.stdout.write(excel.receipt(record));return;
}
const asSheet=bytes=>open.openSync('receipt.xlsx',bytes).sheet('实领回填');
const r=load([]),s=r.report.summary;
assert.deepEqual(s,{files:2,lines:7,classes:{conflict:1,pending:0,selected:0,same:1,single:5},canApply:false,confirmed:6,total:47,capacity:null,overAvailable:0});
assert.equal(r.report.lot,'YJ-042');
assert.deepEqual(r.query({scope:'conflict'}).items[0].choices,[{value:5,ids:[1]},{value:7,ids:[2]}]);
assert.equal(r.query({scope:'same'}).items[0].actual,10);
assert.equal(r.query({limit:2}).nextOffset,2);
assert.equal(r.query({location:'B02',sku:'P-8812'}).total,1);
const a=load(['--choose=L7:1']),b=load(['--choose=7:2']);
assert.equal(a.report.summary.capacity,4);assert.equal(a.report.summary.total,52);assert.equal(a.report.status,'review');
assert.equal(b.report.summary.capacity,6);assert.equal(b.report.summary.total,54);assert.equal(b.report.status,'match');
assert.equal(b.report.rows.find(t=>t.line===7).selected,2);
assert.equal(b.query({scope:'attention'}).total,1);
for(const args of [['--choose=L7:0'],['--choose=7:3'],['--choose=7:1','--choose=L7:2'],['--choose=2:1'],['--choose=777:2'],['--pick=3']])assert.throws(()=>load(args));
for(const invalid of [{limit:51},{offset:-1},{sku:''},{scope:'approve'},{location:null}])assert.throws(()=>r.query(invalid));
for(const bad of ['',' x','x ','-1','a/b','=123','A'.repeat(41)])assert.throws(()=>kit(['--lot='+bad]));
assert.throws(()=>kit(['--lot=A','--lot=B']));
const base=kit([]).report;
assert.equal(rc.id(base),'efe7105c19935643385a654aa4ed24af6cbd751f73acf36baec2dc02ea61fd14');
for(const lot of ['YJ-043','yj-042','0001','1','试制_2026.01']){
  const other=kit(['--lot='+lot]).report;
  assert.notEqual(id,rc.id(other));
  assert.throws(()=>rc.fromJSON(k,id,JSON.stringify(source(0,other))),/批次号/);
  assert.throws(()=>rc.fromSheet(k,id,asSheet(excel.receipt(source(1,other)))),/批次号/);
}
assert.throws(()=>rc.fromJSON(k,id,JSON.stringify(source(0,base))),/批次号/);
assert.throws(()=>rc.fromSheet(base,rc.id(base),asSheet(excel.receipt(source(1)))),/表头/);
assert.throws(()=>rc.fromSheet(k,id,asSheet(excel.receipt(source(1,base)))),/表头/);
assert.throws(()=>asSheet(excel.handoff(r.report)));
assert.deepEqual(rc.fromSheet(k,id,asSheet(excel.handoff(b.report))),b.counts);
const limits=n=>join.limits(Array.from({length:n},(_,i)=>({name:i+'.xlsx',size:123})));
assert.throws(()=>limits(1));limits(2);limits(12);assert.throws(()=>limits(13));
assert.throws(()=>join.limits([{name:'a.json',size:67108864},{name:'b.json',size:1}]));
let n=0;
for(const q of [null,0,1,5,7,8,9])for(const w of [null,0,1,5,7,8,9])for(const v of [null,0,1,5,7,8,9]){
  const values=[q,w,v],present=values.filter(t=>t!==null),distinct=new Set(present);
  const parts=values.map((t,i)=>({name:'source '+i,counts:new Map(demo[0].counts).set(7,t)}));
  const merged=join.build(k,id,parts);
  const expect=!present.length?'pending':distinct.size>1?'conflict':present.length===1?'single':'same';
  const item=merged.report.rows.find(x=>x.line===7);
  assert.equal(item.kind,expect);assert.equal(item.actual,distinct.size===1?present[0]:null);
  if(expect==='conflict'){
    for(let i=0;i<3;i++){
      const pick=()=>join.build(k,id,parts,new Map([[7,i+1]]));
      if(values[i]==null)assert.throws(pick);else assert.equal(pick().counts.get(7),values[i]);
    }
  }
  n++;
}
const high=join.build(k,id,[{name:'one',counts:new Map(demo[0].counts).set(7,9)},{name:'two',counts:new Map(demo[1].counts).set(7,null)}]);
assert.equal(high.report.summary.overAvailable,1);assert.equal(high.report.summary.capacity,null);
console.log('ok handoff: '+n+' three-way combinations, blanks, zeros, duplicate counts, named lots, legacy key, cross-lot rejection, conflicts, over-available, selected XLSX round trip');
