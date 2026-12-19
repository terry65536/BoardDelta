'use strict';
const assert=require('node:assert/strict');
const e=require('./cases'),b=require('./core');
const read=(x,y)=>b.analyze(x,y);
const names=a=>a.map(p=>p.ref+'.'+p.pad).sort();
const point=(p)=>({ref:'J1',pad:'3',...p});
const x=b.analyze(e.base,e.extra,e.intent);
assert.equal(x.report.pending,1);
assert.deepEqual(names(x.trace(point({relation:'lost'})).peers.map(p=>p.before)),['R1.2','U1.3']);
assert.deepEqual(names(x.trace(point({relation:'gained'})).peers.map(p=>p.after)),['J1.2','U1.1']);
const {pins,...counts}=x.report.impact;
assert.deepEqual(counts,{lostPairs:2,gainedPairs:2,affectedPins:5,affectedComponents:3,
  missingPads:0,newPads:0,splitNets:1,mergedNets:1});
assert.equal(x.trace(point({})).pin.after.line,23);
const approved=b.compare(e.base,e.extra,b.contract(x.report));
assert.equal(approved.status,'match');
assert.deepEqual(approved.impact,x.report.impact);
for(const key of ['planned','rename','base'])assert.equal(read(e.base,e[key]).report.impact.affectedPins,0);
const gone=read(e.base,e.missing);
assert.equal(gone.report.impact.missingPads,1);
assert.equal(gone.report.impact.lostPairs,2);
assert.equal(gone.trace(point({})).pin.after,null);
assert.throws(()=>gone.trace(point({side:'head'})),/未找到/);
const added=read(e.missing,e.base);
assert.equal(added.report.impact.newPads,1);
assert.equal(added.trace(point({side:'head',relation:'gained'})).total,2);
const reannotated=read(e.base,e.extra.replace('"J1"','"X1"'));
assert.equal(reannotated.trace(point({})).pin.after.ref,'X1');
assert.equal(reannotated.trace(point({side:'head',ref:'X1'})).pin.before.ref,'J1');
assert.throws(()=>reannotated.trace(point({limit:0})));
console.log('ok fixtures, evidence, absent records, ref changes and authorization');

function fixture(nets,reverse=false){
  let s='{"type":"DOCHEAD"}||{"docType":"PCB","uuid":"T","client":"x"}|\n';
  const push=(type,id,v)=>{s+=JSON.stringify({type,id,ticket:1})+'||'+JSON.stringify(v)+'|\n'};
  push('COMPONENT','A',{attrs:{Designator:reverse?'Y':'X'}});
  nets.forEach((net,i)=>{if(net!==null)push('PAD_NET',JSON.stringify(['PAD_NET','A',String(i),'pad'+i]),{padNet:net})});
  return s
}
const same=(arr,i,j)=>i!==j&&!!arr[i]&&arr[i]===arr[j];
function oracle(a,z) {
  const c=read(fixture(a),fixture(z,true)),s=c.report.impact;
  let lost=0,gained=0,affected=0;
  for(let i=0;i<a.length;i++){
    if(a[i]===null&&z[i]===null)continue;
    const ref=a[i]!==null?'X':'Y',side=ref==='X'?'base':'head';
    const expected={lost:[],gained:[],kept:[]};
    for(let j=0;j<a.length;j++){
      const was=same(a,i,j),now=same(z,i,j);
      if(was||now)expected[was?(now?'kept':'lost'):'gained'].push(j);
    }
    lost+=expected.lost.length;gained+=expected.gained.length;
    affected+=Number(!!(expected.lost.length||expected.gained.length));
    for(const relation of Object.keys(expected)){
      const result=[];
      let offset=0;
      do {
        const page=c.trace({side,ref,pad:String(i),relation,limit:2,offset});
        assert.equal(page.total,expected[relation].length);
        assert.equal(page.pin[relation],page.total);
        assert(page.peers.length<=2);
        for(const p of page.peers)result.push(Number((p.before||p.after).pad));
        assert(page.nextOffset===null||page.nextOffset>offset);offset=page.nextOffset;
      }while(offset!==null);
      assert.deepEqual(result.sort((i,j)=>i-j),expected[relation])
    }
  }
  assert.deepEqual([s.lostPairs,s.gainedPairs,s.affectedPins],[lost/2,gained/2,affected]);
}
let seed=1301;
const rand=n=>{seed=seed*16807%2147483647;return seed%n};
const pool=['A','B','C','GND','','',null,'VN||','原型','__proto__'];
for(let i=0;i<500;i++){
  const len=rand(17)+3,make=()=>['V',...Array.from({length:len},()=>pool[rand(pool.length)])];
  oracle(make(),make())
}
console.log('ok 500 deterministic comparisons with independent pairwise reference');
const count=10000;
const arr=Array(count).fill('PLANE'),head=arr.slice();
head.fill('SPLIT',count/2);
const t=Date.now(),large=read(fixture(arr),fixture(head));
assert.equal(large.report.impact.lostPairs,25000000);
assert.equal(large.report.impact.gainedPairs,0);
assert.equal(large.report.impact.affectedPins,count);
assert.equal(large.trace({ref:'X',pad:'0',relation:'lost',offset:4999}).peers.length,1);
console.log('ok 10000 pins split, 25000000 lost pairs, elapsed ms',Date.now()-t);

