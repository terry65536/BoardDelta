'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const api=require('./cutover'),bom=require('./cutover-bom'),final=require('./final-count'),ex=require('./exchange'),rep=require('./replay');
const src=require('./rescue-open')(['--case=mixed','--reserve=L7:1']);
const step=ex.open(rep.save(src.plan,src)),slip=ex.save(step,[[1,1,1],[2,1,1]],'YJ-032'),base=final.open(slip);
const filled=base.report.rows.map(t=>[t.lot,t.line,t.plan]),record=final.save(base,filled);
function fixture(name){return bom.read(name,fs.readFileSync(path.join(__dirname,'samples',name)))}
function scenario(tag='change',doc=record){
  return {final:doc,oldBom:fixture('Orbit-clean.tsv'),newBom:fixture('Orbit-'+tag+'34.tsv')};
}
const input=scenario(),frozen=JSON.stringify(input),ctx=api.build(input),original=api.compute(ctx);
assert.equal(original.report.summary.newMissing,8);
assert.equal(original.report.summary.oldMissing,0);
assert.equal(original.report.summary.max,0);
assert.deepEqual(original.report.changes,[{ref:'R3',kind:'replace',old:'R-2100',next:'R-4700',oldLine:5,newLine:6}]);
const extra=[['A','R-4700',2],['B','R-4700',1],['C','R-4700',2]];
const trial=api.compute(ctx,{extra}),max=api.compute(ctx,{extra,split:[1,0,1,0]});
assert.equal(trial.report.summary.max,2);assert.equal(trial.report.summary.missing,3);
assert.deepEqual(trial.query({scope:'gaps'}).items.map(t=>[t.lot,t.missing]),[['B',1],['D',2]]);
assert.deepEqual(trial.report.lots.map(t=>t.upper),[null,'R-4700',null,'R-4700']);
assert.equal(max.report.summary.feasible,true);assert.equal(max.report.summary.reduced,2);
assert.equal(max.report.summary.increased,4);assert.equal(max.report.status,'ready');
assert.equal(max.report.materials.find(t=>t.sku==='R-4700').need,4);
assert.equal(max.query({scope:'changes',ref:'R3'}).total,1);
assert.equal(max.query({scope:'rows',lot:'C',sku:'R-2100'}).items[0].actual,4);
assert.equal(max.query({scope:'extra',limit:2}).nextOffset,2);
assert.equal(max.query({scope:'rows',limit:10,offset:20}).items.length,8);
const swapped=filled.map(([lot,line,v])=>[lot,line,v+(line===7?(lot==='A'?1:lot==='B'?-1:0):0)]);
const wrong=final.save(base,swapped);
const block=api.compute(api.build(scenario('change',wrong)),{extra});
assert.equal(block.report.summary.max,null);assert.equal(block.report.lots[1].lower,'P-8812');
const restore=api.compute(api.build(scenario('removed',wrong)));
assert.equal(restore.report.lots[1].min,1);assert.equal(restore.report.summary.min,1);
assert.equal(restore.report.summary.feasible,true);assert.equal(restore.report.status,'review');
assert.equal(restore.report.summary.oldCapacity,3);assert.equal(restore.report.summary.newCapacity,4);
const moved=api.compute(api.build(scenario('moved')));
assert.equal(moved.report.summary.changes,2);assert.equal(moved.report.summary.changedSkus,0);
assert.equal(moved.report.summary.max,4);
assert.equal(api.compute(api.build(scenario('added'))).report.summary.newMissing,4);
const distributed=api.compute(ctx,{extra:[['A','R-4700',8]]});
assert.equal(distributed.report.summary.missing,6);assert.equal(distributed.report.summary.max,1);
for(const x of [original,trial,max,block,restore,moved]){
  const saved=api.save(x);assert.deepEqual(api.open(saved).report,x.report);
  for(const mutate of [d=>d.final.counts[0][2]++,d=>d.newBom.rows.pop(),d=>d.options.split[0]++,d=>d.checksum='x',d=>d.extra=1]){
    const d=structuredClone(saved);mutate(d);assert.throws(()=>api.open(d));
  }
}
for(const change of [x=>x.oldBom.rows.pop(),x=>x.oldBom.rows[0][3]='wrong',x=>x.newBom.rows[0][4]='Other',
  x=>x.newBom.rows[1][1]='C1',x=>x.newBom.rows[1][2]='0',x=>x.newBom.rows[1][3]='',x=>x.newBom.rows[1][7]='?',
  x=>x.newBom.rows[0][1]='C1-C50000',x=>x.newBom.rows[0][0]=0,x=>x.newBom.rows[0][1]='C3-C1',
  x=>x.final=final.save(base),x=>x.final=final.save(base,filled.map(([l,k,v])=>[l,k,k===7?3:v]))]){
  const z=structuredClone(input);change(z);assert.throws(()=>api.build(z));
}
for(const q of [{limit:51},{limit:0},{offset:-1},{scope:'x'},{scope:'lots',sku:'x'},{scope:'gaps',ref:'C1'},{lot:'E'},{scope:'changes',lot:'A'}])assert.throws(()=>trial.query(q));
for(const q of [{split:[]},{split:[1,1,0,1.2]},{split:[2,0,0,0]},{extra:[extra[1],extra[1]]},
  {extra:[['A','R-4700',0]]},{extra:[['x','R-4700',5]]},{extra:[['B','unknown',3]]}])assert.throws(()=>api.compute(ctx,q));
assert.equal(JSON.stringify(input),frozen);
const hostile=api.page('@@CUTOVER_DATA@@',{name:'</script><b>text</b>'});assert.ok(!hostile.includes('<b>'));
// Independent exhaustive check. Use integer inequalities, not the implementation's floor or need helpers.
let cases=0,choices=0,empty=0;
for(const goal of [0,1,2,3,7,12,23])for(const bps of [0,1,317,500,2500,9999,10000]){
  for(let seed=0;seed<500;seed++){
    const items=[{sku:'up',before:seed%2,after:1+seed%4,available:(seed*73)%((goal+1)*6)},
      {sku:'down',before:1+seed%3,after:0,available:(seed*137+2)%((goal+1)*5)},
      {sku:'same',before:1,after:1,available:seed%4===0?goal:goal*2}];
    const valid=[];
    for(let x=0;x<=goal;x++){
      if(items.every(t=>((goal-x)*t.before+x*t.after)*(10000+bps)<=10000*t.available))valid.push(x);
      choices++;
    }
    const b=api.bounds(goal,bps,items);
    assert.equal(b.min,valid[0]??null);assert.equal(b.max,valid.at(-1)??null);
    if(valid.length)assert.equal(b.max-b.min+1,valid.length);else empty++;
    cases++;
  }
}
const huge=api.bounds(100000,10000,[{sku:'big',before:0,after:100000,available:19999999999}]);
assert.equal(huge.max,99999);
console.log('ok cutover: '+cases+' intervals, '+choices+' enumerated splits, '+empty+' infeasible, DNP, rounding, binding, source review, non-sharing, no mutation, saved scenarios and strict BOM checks');
