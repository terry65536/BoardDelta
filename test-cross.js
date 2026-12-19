'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {analyze}=require('./cross'),{example,row,document:head}=require('./cross-cases'),open=require('./cross-open');
const test=(label,fn)=>{fn();console.log('ok',label)};
const run=f=>analyze(f).report;
const update=(file,fn)=>{file.raw=fn(file.raw)};
const copy=(m,i,fn)=>{const f=example(m);update(f[i],fn);return f};
test('UID pairing survives a rename, separates single-sided records and explains inherited values',()=>{
  const f=example(),a=analyze(f),r=a.report;
  assert.deepEqual(r.summary.counts,{changed:2,uncertain:0,schOnly:1,pcbOnly:1,uncovered:0,ok:5,excluded:1});
  assert.equal(r.status,'review');assert.equal(r.summary.changes,4);assert.equal(r.summary.review,4);
  assert.deepEqual(r.rows.slice(0,4).map(t=>t.ref),['C1','U2','D1','R7']);
  const [c,u]=r.rows;
  assert.deepEqual(c.diff,['Value','Supplier Part']);
  assert.deepEqual(c.left.fields.Value,{line:2,source:'DEVICE',value:'100nF'});
  assert.equal(c.left.fields.Footprint.nullLine,18);
  assert.equal(c.right.fields.Footprint.source,'ATTR');
  assert.match(a.lineAt(0,'left','Footprint',true).body,/"value":null/);
  assert.match(a.lineAt(0,'right','Value').body,/10nF/);
  assert.throws(()=>a.lineAt(0,'left','__proto__'));
  assert.throws(()=>a.lineAt(2,'right','Value'));
  assert.equal(u.right.ref,'U5');assert.deepEqual(u.diff,['Designator','Footprint']);
  assert.equal(a.query({ref:'U5'}).items[0].uid,'obj-105');
  assert.equal(a.query({index:1}).item,u);
  assert.equal(a.query({scope:'all',limit:4}).nextOffset,4);
  assert.equal(a.query({scope:'all',offset:8,limit:4}).nextOffset,null);
  assert.deepEqual(r,run([...f].reverse()));
  for(const req of [{scope:'x'},{index:33},{index:0,uid:'t'},{offset:-1},{limit:0},{limit:51},{ref:''}])assert.throws(()=>a.query(req));
});
test('project coverage, missing pages, foreign and duplicate documents, terminal record variants',()=>{
  const all=example('clean'),r=run(all);assert.equal(r.status,'match');assert.equal(r.summary.paired,8);
  const partial=run(example('partial'));assert.equal(partial.status,'partial');
  assert.equal(partial.coverage.missing[0].title,'控制');assert.equal(partial.summary.counts.pcbOnly,0);assert.equal(partial.summary.counts.uncovered,4);
  assert.equal(run(all.slice(1)).status,'partial');
  assert.throws(()=>run([...all,all[2]]),/重复/);
  assert.throws(()=>run(copy('clean',0,s=>s.replace('"orbit"', '"other"'))),/不一致/);
  assert.throws(()=>run(copy('clean',3,s=>s.replace('"logic"', '"alien"'))),/不属于/);
  assert.throws(()=>run(copy('clean',3,s=>s.replace('"sch"', '"wrong"'))),/不同/);
  assert.throws(()=>run(copy('clean',1,s=>s+'invalid')),/分隔符/);
  assert.throws(()=>run(copy('clean',1,s=>s+'{"type":"ATTR"}||{')),/JSON/);
  assert.equal(run(copy('clean',2,s=>'\uFEFF'+s.trim().slice(0,-1))).status,'match');
  assert.throws(()=>run(copy('clean',2,s=>s+row('DELETE_DOC','power',{}))));
});
test('ambiguous IDs and conflicting designators never auto-pair, no PCB override silently excluded',()=>{
  const r=run(example('duplicate'));
  assert.equal(r.summary.counts.uncertain,4);
  assert(r.rows.filter(t=>t.uid==='obj-103').every(t=>t.kind==='uncertain'&&!(t.left&&t.right)));
  assert.equal(run(copy('clean',1,s=>s.replace('obj-101',''))).summary.counts.uncertain,2);
  const rogue=run(copy('clean',1,s=>s+row('COMPONENT','t1',{attrs:{Designator:'TP1','Unique ID':'test-1',Device:'r10'}})));
  assert.equal(rogue.status,'review');assert(rogue.rows[0].alerts.some(s=>s.includes('仍出现在板上')));
  assert.equal(run(copy('clean',1,s=>s.replace('"R2"','"R1"'))).summary.counts.uncertain,2);
  assert.equal(run(copy('clean',2,s=>s.replace('"obj-101"','"obj-102x"'))).summary.counts.uncertain,2);
});
test('ticket order, deletion, conflicting attributes, explicit override, isolation across pages',()=>{
  const edit=(key,v,ticket=20)=>row('ATTR',key+':id',{parentId:'s0',key,value:v},ticket);
  const a=run(copy('clean',2,s=>s+edit('Value','1nF')+edit('Value','wrong',19)));
  assert.equal(a.rows[0].left.fields.Value.value,'1nF');assert.equal(a.rows[0].left.fields.Value.source,'ATTR');
  assert.equal(run(copy('clean',2,s=>s+edit('Value','1nF')+row('ATTR','Value:id',null,25))).status,'match');
  assert.throws(()=>run(copy('clean',2,s=>s+edit('Value','x')+edit('Value','y'))),/冲突/);
  assert.throws(()=>run(copy('clean',2,s=>s+edit('Designator','x'))),/重复/);
  assert.equal(run(copy('clean',2,s=>s.replace('"Manufacturer Part":"CAP-100N"','"Manufacturer Part":"CAP-1"'))).summary.changes,1);
  assert.equal(run(copy('clean',2,s=>s+head('SYMBOL','orbit')+row('COMPONENT','x',{attrs:{Designator:'U9'}}))).status,'match');
});
test('250 generated one-sided edits retain the intended reference and exact field',()=>{
  const ids=['C1','U1','R1','J1','U2','R2','R3','D1'];
  for(let i=0;i<250;i++){
    const n=(i*5+3)%8,k=['Value','Supplier Part','Manufacturer Part'][i%3];
    const r=run(copy('clean',n<4?2:3,s=>s+row('ATTR','change',{parentId:'s'+n,key:k,value:'new||'+i})));
    assert.equal(r.summary.review,1);assert.equal(r.rows[0].ref,ids[n]);assert.deepEqual(r.rows[0].diff,[k]);
    assert.equal(r.rows[0].left.fields[k].value,'new||'+i);
  }
});
test('2000 additional paired parts and last evidence page',()=>{
  const f=example('clean');
  for(let i=0;i<2000;i++){
    const part=row('COMPONENT','more'+i,{attrs:{Designator:'Z'+i,'Unique ID':'z'+i,Device:'reg'}});
    f[1].raw+=part;f[3].raw+=part;
  }
  const a=analyze(f);assert.equal(a.report.status,'match');assert.equal(a.report.summary.paired,2008);
  const page=a.query({scope:'ok',offset:2000,limit:10});
  assert.equal(page.items.length,8);assert.equal(page.items.at(-1).ref,'Z1999');assert.equal(page.nextOffset,null);
});
test('standalone samples, CLI input identity and change-free mode',()=>{
  for(const name of ['drift','clean','duplicate','partial']){
    const f=example(name),args=f.map(t=>path.join(__dirname,'samples',t.name));
    assert.deepEqual(open(args).report,run(f));
  }
  assert.deepEqual(open([]).report,run(example()));
  assert.throws(()=>open(['about.txt']));
});
if(process.argv[2])test('official project snapshot, index and 3 sheets, verified supplier change on one and three parts',()=>{
  const root=path.resolve(process.argv[2]),sch=path.join(root,'sch/Schematic1');
  const files=[path.join(root,'eprj3-example.eprj3'),path.join(root,'pcb/PCB1.epcb2'),...['P1','P2','P3'].map(k=>path.join(sch,k+'.esch2'))];
  const src=files.map(p=>({name:path.basename(p),raw:fs.readFileSync(p,'utf8')}));
  const r=run(src);assert.equal(r.status,'match');assert.equal(r.summary.paired,12);assert.equal(r.summary.ignored,9);
  assert.equal(r.coverage.expected,3);assert.deepEqual(open([root]).report,r);assert.deepEqual(open([files[0]]).report,r);
  assert.equal(run(src.slice(0,-1)).summary.counts.uncovered,4);
  const replace=s=>s.replace('"Supplier Part":"C2176712"','"Supplier Part":"TEST-PART"');
  const board=src[1].raw;
  update(src[1],replace);
  const rr=run(src);assert.equal(rr.summary.review,3);
  const traces=rr.rows.filter(r=>r.diff.length).map(t=>[t.ref,t.left.file,t.left.fields['Supplier Part'].line,t.right.fields['Supplier Part'].line]);
  assert.deepEqual(traces,[['C1','P1.esch2',296,201],['C2','P3.esch2',296,201],['C3','P2.esch2',296,201]]);
  src[1].raw=board;update(src[2],replace);
  const one=run(src);assert.equal(one.summary.review,1);assert.equal(one.rows[0].ref,'C1');
  assert.equal(one.rows[0].left.fields['Unique ID'].line,391);
  assert.equal(one.rows[0].right.fields['Unique ID'].line,359);
  console.log('12 / 12, 3 pages. Supplier Part:',JSON.stringify(traces),'Single page edit: C1 only.');
});
