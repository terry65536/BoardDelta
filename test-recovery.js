'use strict';
const a=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const load=(...args)=>require('./receipt-open')(args,true),api=require('./recovery'),rc=require('./receipt');
const k=require('./kit-open')([]).report,key=rc.id(k),xls=require('./draft-xlsx');
function simulate(kit,counts,checks=new Map(),id=rc.id(kit)){
  const r=rc.check(kit,id,counts).report;
  return api.plan(kit,r,checks).report;
}
const demo=load(),r=demo.report,filled=load('--recount=L7:2').report;
a.deepEqual(r.summary,{state:'partial',boards:6,current:4,projected:4,planned:54,actual:53,pending:0,conflicts:0,
  paired:1,topUp:0,returnQty:1,hold:0,unresolved:2,checked:0});
a.equal(demo.query({scope:'paired'}).total,2);
a.equal(demo.query({scope:'returns'}).items[0].location,'A01');
a.equal(demo.query({scope:'attention',limit:2}).nextOffset,2);
a.equal(demo.query({scope:'lines',location:'B02'}).items[0].usable,0);
a.equal(demo.query({scope:'lines',location:'A03'}).items[0].returnQty,0);
a.equal(demo.query({scope:'lines',location:'B03'}).items[0].returnQty,0);
for(const bad of [{limit:60},{scope:'write'},{location:'a'},{scope:'groups',offset:-1},{sku:''}])a.throws(()=>demo.query(bad));
a.deepEqual(load('--recount=7:0').report.verified,[{line:7,actualAtCheck:5,remaining:0}]);
a.equal(load('--recount=7:1').report.summary.projected,5);
a.equal(filled.summary.projected,6);a.equal(filled.summary.unresolved,0);
a.equal(load('--recount=L7:3').report.summary.topUp,2);
for(const bad of ['L7:4','L2:0','L7:1.5','L7:clear','L999:2','L7:-1'])a.throws(()=>load('--recount='+bad));
a.throws(()=>load('--recount=L7:2','--recount=7:3'));
const restore=v=>api.restore(k,key,JSON.stringify(v));
const tampered=structuredClone(filled);tampered.summary.projected=0;tampered.groups=[];tampered.lines=[];
const {counts,checks}=restore(tampered);
a.deepEqual(simulate(k,counts,checks),filled);
for(const v of [[{line:7,remaining:-1}],[{line:7,remaining:4}],null,[{line:7,remaining:1},{line:7,remaining:0}],[{line:2,remaining:0}]])
  a.throws(()=>restore({...filled,verified:v}));
const stale=structuredClone(filled);stale.receipt.items.find(x=>x.line===7).actual=4;
a.throws(()=>restore(stale),/与复点时不一致/);
const exact=t=>new Map(t.picks.map(x=>[x.line,x.take]));
a.equal(simulate(k,exact(k)).status,'match');
for(const blocked of [load('--blank').report,simulate(k,exact(k).set(7,9))]){
  a.equal(blocked.summary.state,'blocked');a.equal(blocked.lines.length,0);a.equal(blocked.summary.projected,null);
  a.throws(()=>xls.recovery(blocked));
}
const sample=fs.readFileSync(path.join(__dirname,'samples','Orbit-kit.csv'),'utf8').trimEnd();
function kitWith(raw){
  const table=require('./bom-table').parse({name:'bins.csv',raw}),st=require('./stock').plan(k.stock.draft,table);
  return require('./kit').plan(st.report).report;
}
// 4 pieces short, an untouched bin offers 2, an exact pick offers 1, one further piece has been verified.
const alt=kitWith(sample+'\nR-2100,RES-10K,C03,7,2,3,10,5');
const alternative=simulate(alt,exact(alt).set(5,6),new Map([[5,4]]));
a.deepEqual(alternative.lines.filter(x=>x.sku==='R-2100').map(x=>[x.location,x.topUp]),[['A03',1],['B03',1],['C03',2]]);
a.equal(alternative.summary.projected,6);
const smaller=simulate(alt,exact(alt).set(5,9),new Map([[5,1]]));
a.equal(smaller.lines.find(x=>x.location==='C03').topUp,1);
a.equal(smaller.lines.find(x=>x.location==='B03').topUp,0);
const unnamed=kitWith(sample.replace('A01,12',',12').replace('B02,10',',10'));
const m=simulate(unnamed,api.example(unnamed));
a.equal(m.summary.returnQty,0);a.equal(m.summary.hold,1);a.equal(m.summary.unresolved,2);
a.throws(()=>simulate(unnamed,api.example(unnamed),new Map([[7,1]])));
let cases=0;
for(let x=0;x<=10;x++)for(let y=0;y<=10;y++)for(let z=0;z<=8;z++){
  const counts=exact(k).set(5,x).set(6,y).set(7,z);
  const state=simulate(k,counts,new Map(),key),s=state.summary;
  const expectedR=(x<10&&y===9)?1:0;
  const netR=Math.max(0,19-x-y),netP=Math.max(0,7-z);
  a.equal(s.topUp,Math.min(expectedR,netR));
  a.equal(s.returnQty,Math.max(x+y-19,0)+Math.max(z-7,0));
  a.equal(s.unresolved,netR+netP-s.topUp);
  a.equal(s.actual+s.topUp-s.returnQty+s.unresolved,s.planned);
  a.equal(state.lines.reduce((n,b)=>n+b.paired,0),2*s.paired);
  a.ok(state.lines.every(b=>b.topUp<=b.usable&&b.topUp<=b.book&&!(b.topUp&&b.returnQty)));
  let cap=0;
  for(let n=1;n<=6;n++)if(n*315<=100*(x+y+s.topUp)&&n*105<=100*z)cap=n;
  a.equal(s.projected,cap);cases++;
}
if(process.argv[2]){
  const params=[path.join(__dirname,'samples','Reference-stock.csv'),'--boards=10','--spare=5',process.argv[2]];
  const ref=require('./kit-open')(params).report;
  const rec=simulate(ref,exact(ref).set(4,28));
  a.equal(rec.summary.topUp,2);a.equal(rec.summary.projected,6);
  a.equal(rec.lines.find(x=>x.line===5).topUp,2);
  console.log('ok engineering sample: 2 short at L4, use 2 remaining at L5, capacity restored to 6');
}
console.log('ok recovery: '+cases+' conservation and capacity checks, bin priority, matched offsets, no reuse of returns, zero and unknown, stale recounts, omitted locations');
