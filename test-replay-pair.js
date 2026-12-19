'use strict';
const a=require('node:assert/strict'),pair=require('./replay-pair'),api=require('./replay'),load=require('./rescue-open');
function snapshot(args){
  const r=load(args);return api.save(r.plan,r);
}
const cli=(tag,...opts)=>snapshot(['--case='+tag,...opts]);
const wrong=cli('wrong','--reserve=L7:1'),pending=cli('wrong'),zero=cli('wrong','--reserve=L7:0');
const mix=cli('mixed','--reserve=L7:1'),limit=cli('mixed','--reserve=L7:1','--cap=A:L7:0');
const neither=cli('mixed','--reserve=L7:0','--cap=A:L7:0');
const frozen=JSON.stringify([wrong,pending,mix,limit]);
const c=pair.compare(wrong,mix);
a.equal(c.report.summary.reason,'observations');
a.equal(c.report.summary.deltaBoards,0);
a.equal(c.report.summary.deltaHeld,0);
a.equal(c.report.summary.changedMoves,1);
a.equal(c.report.cross.length,0);
a.deepEqual(c.query({scope:'changes',kind:'count'}).items.map(t=>[t.lot,t.delta]),[['A',1],['B',-1]]);
a.equal(c.query({scope:'changes',kind:'cap'}).items[0].hasLeft,false);
a.equal(pair.quantity(c.report.changes[2],true),'不适用');
a.equal(c.query({scope:'steps',lot:'A',sku:'P-8812'}).items[0].delta,1);
a.equal(pair.compare(pending,zero).report.summary.reason,'evidence');
a.equal(pair.quantity(pair.compare(pending,zero).report.changes[0],true),'未复点');
a.equal(pair.quantity(pair.compare(pending,zero).report.changes[0],false),0);
a.equal(pair.compare(wrong,wrong).report.status,'match');
a.equal(pair.compare(zero,wrong).report.summary.reason,'stock');
a.equal(pair.compare(neither,mix).report.summary.reason,'both');
a.equal(pair.compare(mix,neither).report.summary.reason,'either');
a.equal(pair.compare(limit,cli('mixed','--reserve=L7:0')).report.summary.reason,'offset');
const t=pair.compare(mix,limit);
a.equal(t.report.summary.reason,'caps');
a.equal(t.report.summary.deltaBoards,null);
a.equal(t.report.right.boards,null);
a.equal(t.report.steps[0].after,null);
a.equal(t.query({scope:'cross',limit:2}).nextOffset,2);
a.deepEqual(pair.open(t.doc).report,t.report);
a.notEqual(pair.compare(limit,mix).doc.checksum,t.doc.checksum);
a.throws(()=>pair.open({...t.doc,left:t.doc.right,right:t.doc.left}));
a.throws(()=>pair.open({...t.doc,extra:'x'}));
a.throws(()=>pair.open({...t.doc,checksum:'0'.repeat(64)}));
const broken=structuredClone(mix);broken.input.reserves.reserves[0][1]=0;
a.throws(()=>pair.compare(limit,broken));
const other=load(['--case=wrong','--reserve=L7:1']);
other.plan.q.board.title=other.report.board.title='Other panel';
const alternate=api.save(other.plan,other);
a.throws(()=>pair.compare(wrong,alternate),/不一致/);
a.throws(()=>pair.compare(t.doc,wrong));
for(const input of [{scope:'x'},{scope:'lots',kind:'count'},{scope:'steps',kind:'cap'},{scope:'cross',lot:'A'},{limit:51},{offset:-1},{kind:'unknown'},{sku:''},{line:0}])a.throws(()=>t.query(input));
// Independent oracle: in this family B lacks two. D must keep its two
// pieces to preserve its board. Only A and stock can cover the missing pair.
let checks=0;
const cases=[];
for(const allow of [0,1])for(const d of [0,1])for(const stock of [null,0,1]){
  const doc=cli('mixed','--cap=A:L7:'+allow,'--cap=D:L7:'+d,...(stock===null?[]:['--reserve=L7:'+stock]));
  cases.push({allow,d,stock,doc});
}
const reasons=new Set();
for(const x of cases)for(const y of cases){
  const test=pair.compare(x.doc,y.doc),s=test.report.summary;
  reasons.add(s.reason);
  a.equal(s.cap,Number(x.allow!==y.allow)+Number(x.d!==y.d));
  a.equal(s.reserve,Number(x.stock!==y.stock));
  a.equal(s.feasibilityChanged,!!(x.allow&&x.stock)!==!!(y.allow&&y.stock));
  a.equal(test.report.cross.length,x===y?0:4);
  for(const z of test.report.cross){
    const donor=(z.caps==='A'?x:y).allow,units=(z.stock==='A'?x:y).stock;
    const gap=2-donor,missing=gap-(units??0),best=gap-(units??1);
    a.equal(z.status,missing?(best?'short':'check'):'ready');
    a.equal(z.gap,gap);a.equal(z.missing,missing);a.equal(z.bestMissing,best);
    a.equal(z.boards,missing?null:4);a.equal(z.transferred,missing?null:1);a.equal(z.withdrawn,missing?null:1);
    checks++;
  }
}
a.deepEqual([...reasons].sort(),['both','caps','either','evidence','offset','same','stable','stock']);
a.equal(JSON.stringify([wrong,pending,mix,limit]),frozen);
console.log('ok pair: '+cases.length**2+' ordered pairs, '+checks+' independently checked matrix cells, '+reasons.size+' classifications plus changed-count isolation, order, tamper, null vs zero, no input edits');
