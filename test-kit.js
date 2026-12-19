'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const kit=require('./kit'),load=require('./kit-open'),stock=require('./stock'),xls=require('./draft-xlsx');
const sample=path.join(__dirname,'samples','Orbit-kit.csv');
const raw=fs.readFileSync(sample,'utf8').replace(/\r/g,'').trimEnd();
const demo=load([]),r=demo.report,d=r.stock.draft;
const make=(csv,draft=d)=>stock.plan(draft,require('./bom-table').parse({name:'test.csv',raw:csv})).report;
const plan=(csv,pick,draft)=>kit.plan(make(csv,draft),pick).report;
a.equal(r.status,'ready');a.deepEqual(r.summary,{state:'partial',target:10,capacity:6,remaining:4,pick:6,net:48,spare:6,total:54,
  next:7,nextGap:3,blockers:1,lines:7,unlocated:0});
a.equal(demo.query({scope:'short'}).total,4);
a.equal(demo.query({scope:'blockers'}).items[0].nextGap,3);
a.equal(demo.query({scope:'picks',sku:'R-2100'}).total,2);
a.equal(demo.query({scope:'picks',location:'B03'}).items[0].after,1);
a.equal(demo.query({scope:'picks',limit:1}).nextOffset,1);
for(const x of [{scope:'confirm'},{location:'aa'},{limit:60},{sku:''},{scope:'picks',offset:-1}])a.throws(()=>demo.query(x));
a.deepEqual(r.picks.map(t=>[t.location,t.take]),[['A01',7],['A02',7],['A03',10],['B01',7],['B02',7],['B03',9],['C01',7]]);
for(const bad of [0,'',-1,1.5,7,'01','4x',11,null,'1e1'])a.throws(()=>kit.plan(r.stock,bad));
a.throws(()=>load(['--pick=2','--pick=4']),/重复/);
a.throws(()=>load([sample]),/工程路径/);
const small=load(['--pick=3']).report;
a.equal(small.summary.total,30);a.equal(small.summary.lines,6);
a.equal(small.summary.next,7);a.equal(small.summary.capacity,6);
for(const test of [r,small,plan(raw,1)]){
  for(const x of test.items){
    const lines=test.picks.filter(p=>p.index===x.index);
    a.equal(lines.reduce((n,p)=>n+p.take,0),x.need);
    a.equal(x.net+x.spare,x.need);a.equal(x.after+x.need,x.available);
    a.ok(lines.every(p=>p.take>0&&p.after>=0&&p.take+p.after===p.available));
  }
  a.equal(new Set(test.picks.map(p=>p.line)).size,test.picks.length);
  a.equal(test.picks.reduce((n,p)=>n+p.take,0),test.summary.total);
}
const zero=kit.plan(require('./stock-open')([]).report).report;
a.equal(zero.summary.state,'none');a.equal(zero.summary.capacity,0);a.equal(zero.summary.nextGap,2);
const unknown=plan(raw.replace('C-0421','C-9999'));
a.equal(unknown.summary.state,'unknown');a.equal(unknown.summary.capacity,null);
const mismatch=plan(raw.replace('B03','A03'));
const variant=plan(raw,undefined,require('./draft-open')(['--variant=v-port']).report);
for(const bad of [unknown,zero,mismatch,variant]){
  a.equal(bad.status,'review');a.equal(bad.picks.length,0);a.throws(()=>xls.kit(bad));
}
const direct='SKU,Available\n'+d.groups.map(g=>g.values.sku+','+g.total).join('\n');
const full=plan(direct);
a.equal(full.summary.state,'full');a.equal(full.summary.total,87);a.equal(full.summary.capacity,10);
a.equal(full.summary.next,null);a.equal(full.summary.unlocated,6);
a.equal(plan(direct,4).summary.total,38);
a.equal(plan(raw.replace('A03','ZZZ')).picks.find(t=>t.location==='B03').take,9);
const noSpare=require('./draft-open')(['--boards=10','--spare=0']).report;
a.equal(plan(raw,undefined,noSpare).summary.total,48);
const huge=kit.limit(100000,49999999950000,100000,10000);
a.equal(huge,100000);a.equal(kit.limit(100000,19999999999,100000,10000),99999);
let trials=0;
// Independent brute-force oracle over all small batch sizes. Exact integer inequality.
for(const target of [1,7,10,37])for(const per of [1,3,11,53])for(const bps of [0,1,25,100,333,500,2500,9999,10000])
  for(let available=0;available<=120;available++){
    let max=0;
    for(let n=1;n<=target;n++)if(n*per*(10000+bps)<=available*10000)max=n;
    a.equal(kit.limit(per,available,target,bps),max);trials++;
  }
if(process.argv[2]){
  const args=[path.join(__dirname,'samples','Reference-stock.csv'),'--boards=10','--spare=5',process.argv[2]];
  const m=load(args).report;
  a.equal(m.summary.capacity,6);a.equal(m.summary.total,76);a.equal(m.summary.blockers,2);
  a.equal(m.summary.nextGap,8);a.deepEqual(m.items.map(t=>t.nextGap),[3,0,5]);
  console.log('ok reference sample: 6 of 10, 76 parts, 2 simultaneous bottlenecks needing 8 more for 7 boards');
}
console.log('ok kit: '+trials+' capacity checks, constrained lots, empty vs missing stock, allocation conservation, source order, zero and full capacity');
