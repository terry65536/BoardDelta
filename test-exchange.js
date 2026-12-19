'use strict';
const a=require('node:assert/strict'),api=require('./exchange'),xls=require('./exchange-sheet');
const rep=require('./replay'),rescue=require('./rescue-open'),dig=require('./digest');
function replay(...args){const run=rescue(args);return rep.save(run.plan,run)}
const source=replay('--case=mixed','--reserve=L7:1'),before=JSON.stringify(source);
const ctx=api.open(source),mix=[[1,1,0],[2,1,2]],s=api.analyze(ctx,mix,'YJ-032');
a.equal(s.report.status,'review');a.equal(s.report.summary.offset,true);
a.equal(s.report.summary.gross,2);a.equal(s.report.summary.cancelled,1);
a.deepEqual(s.report.rows.map(t=>[t.from,t.to,t.delta,t.state]),[['A','B',-1,'unequal'],[null,'B',1,'unequal']]);
a.equal(s.query({lot:'A'}).total,1);a.equal(s.query({scope:'materials',sku:'P-8812'}).items[0].net,0);
a.equal(s.query({lot:'B',limit:1}).nextOffset,1);a.equal(s.query({state:'unequal',offset:1}).items[0].step,2);
for(const p of [{scope:'missing'},{scope:'materials',lot:'A'},{scope:'materials',line:7},{scope:'materials',state:'pending'},{lot:'???'},{sku:''},{state:'active'},{limit:51},{offset:-1}])a.throws(()=>s.query(p));
const options=[null,0,1,2,999999999];
let cases=0,offsets=0,exact=0,withPending=0;
for(const x of options)for(const y of options)for(const z of options)for(const w of options){
  const entries=[[1,x,y],[2,z,w]],r=api.analyze(ctx,entries).report;
  const summary=r.summary;
  const complete=[[x,y],[z,w]].filter(pair=>!pair.includes(null));
  const wrong=complete.filter(([a,b])=>a!==1||b!==1);
  const both=complete.length===2;
  const good=both&&!wrong.length;
  const net=both?y+w-x-z:null;
  const gross=complete.reduce((n,[a,b])=>n+Math.abs(a-b),0);
  a.equal(summary.status,wrong.length?'review':good?'match':'pending');
  a.equal(summary.sent,[x,z].includes(null)?null:x+z);
  a.equal(summary.received,[y,w].includes(null)?null:y+w);
  a.equal(summary.net,net);a.equal(summary.gross,gross);
  a.equal(summary.cancelled,(gross-Math.abs(complete.reduce((n,[a,b])=>n+b-a,0)))/2);
  a.equal(summary.offset,net===0&&gross>0);
  a.equal(summary.review,wrong.length);a.equal(summary.pending,2-complete.length);
  a.equal(summary.match+summary.pending+summary.deviation+summary.unequal,2);
  a.deepEqual(r.rows.map(t=>[t.sent,t.received]),[[x,y],[z,w]]);
  a.deepEqual(api.open(api.save(ctx,entries)).report,r);
  cases++;if(summary.offset)offsets++;if(good)exact++;if(!both)withPending++;
}
a.equal(exact,1);
a.throws(()=>api.open(replay('--case=mixed','--reserve=L7:0')));
a.throws(()=>api.open(replay('--case=wrong')));
const saved=api.save(ctx,mix,'工位-08');
const dirty=[x=>x.source.input.title+='X',x=>x.ticket='错号',x=>x.entries[0][1]++,x=>x.entries.reverse(),x=>x.entries.pop(),
  x=>x.checksum='x',x=>x.extra='?',x=>x.entries=null,x=>x.source=rep.save(rescue(['--case=wrong']).plan,rescue(['--case=wrong']))];
for(const mutate of dirty){const copy=structuredClone(saved);mutate(copy);a.throws(()=>api.open(copy))}
for(const bad of [null,[],[[1,0,0]],[[2,0,0],[1,0,0]],[[1,0,0],[1,0,0]],[[1,0,0,1],[2,1,2]]])a.throws(()=>api.analyze(ctx,bad));
for(const bad of [-1,'0',true,2.1,1000000000,{},undefined,NaN,Infinity])a.throws(()=>api.save(ctx,[[1,0,bad],[2,1,1]]));
for(const v of ['-1','01','00','1.1','1e3',' 1','+1','1000000000','0x00','００'])a.throws(()=>api.quantity(v));
for(const v of ['a'.repeat(49),'<img>',4,'1 2','/'])a.throws(()=>api.validTicket(v));
a.equal(api.quantity(''),null);a.equal(api.quantity('0'),0);
for(const side of ['sent','received']){
  const blank=xls.read('表.xlsx',xls.template(s.report,side),s.report);
  const p=xls.preview(mix,blank);
  a.equal(p.cleared,2);a.equal(p.replaced,0);
  a.deepEqual(p.next,side==='sent'?[[1,null,0],[2,null,2]]:[[1,1,null],[2,1,null]]);
  const part=xls.read('表.xlsx',xls.template(s.report,side,false),s.report);
  a.deepEqual(xls.preview(ctx.entries,part).next,side==='sent'?[[1,1,null],[2,1,null]]:[[1,null,0],[2,null,2]]);
  a.throws(()=>xls.read('表.xlsx',xls.template(s.report,side,false),{...s.report,ticket:'wrong'}));
}
a.throws(()=>xls.read('表.xlsx',xls.report(s.report),s.report));
const wide={...ctx,steps:Array.from({length:65},(_,i)=>({...ctx.steps[i%2],sku:i%2?'A':'B',step:i+1}))};
const many=api.analyze(wide,wide.steps.map(t=>[t.step,1,t.sku==='B'?0:2]));
a.equal(many.report.materials.length,2);a.equal(many.report.summary.net,-1);
a.equal(many.report.materials[0].less,33);a.equal(many.report.materials[1].more,32);
a.equal(many.query({limit:50}).nextOffset,50);a.equal(many.query({offset:50,limit:50}).items.length,15);
const malicious=structuredClone(source);
malicious.input.title='</script><b>inert</b>';
const st={value:{input:malicious.input,expected:malicious.expected}};dig.sign([st]);malicious.checksum=st.hash;
const raw=api.page('@@EXCHANGE_DATA@@',malicious);a.ok(!raw.includes('<b>'));a.deepEqual(api.parse(raw),malicious);
a.equal(JSON.stringify(source),before);a.deepEqual(ctx.entries,[[1,null,null],[2,null,null]]);
console.log('ok exchange: '+cases+' combinations, '+withPending+' incomplete, '+offsets+' cancelled discrepancies, '+exact+' full match, both sides round-trip, multiple SKUs, tamper rejection and no input edits');
