'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {example,bundle,variant,device}=require('./variant-cases'),{row,document:doc}=require('./cross-cases');
const {analyze}=require('./variants'),open=require('./cross-open');
const test=(name,fn)=>{fn();console.log('ok',name)};
const alter=(fn,m='mix')=>{const f=example(m);f.at(-1).raw=fn(f.at(-1).raw);return analyze(f)};
const orig=example(),a=analyze(orig),r=a.report;
test('independent variant groups, page/record IDs, fields, PCB footprint evidence and exclusions',()=>{
  assert.equal(r.status,'review');assert.equal(r.baseline.status,'match');
  assert.deepEqual(r.summary,{total:8,counts:{missing:1,conflict:1,blocked:0,unknown:1,swap:4,same:1},review:7,omitted:3,variants:2,issues:0,unassigned:0});
  assert.deepEqual(r.variants.map(t=>[t.title,t.total,t.omitted]),[['便携版',5,2],['调试版',3,1]]);
  assert.deepEqual(r.deltas.map(d=>[d.variant,d.id,d.net]),[['v-port','r10',-2],['v-port','r47',2],['v-lab','r10',-2],['v-lab','r22',2]]);
  assert.equal(a.query({scope:'inventory'}).total,2);
  assert.equal(a.query({ref:'R1'}).total,2);
  assert.equal(a.query({scope:'missing'}).items[0].ref,'U2');
  assert.deepEqual(r.rows[2].extra,['Note']);
  const row=a.query({index:1}).item;
  assert.deepEqual([row.ref,row.candidate,row.pcbFootprint,row.different,row.countable],['C1','C0603','C0402',true,false]);
  for(const [source,expected] of [['change','GROUP_DATA'],['group','belong'],['variant','便携版'],['before','CAP-100N'],['after','CAP-220N'],['schematic','c100'],['pcb','C0402']])
    assert(a.lineAt(1,source).body.includes(expected));
  assert.throws(()=>a.lineAt(0,'after'));
  assert.deepEqual(analyze([...orig].reverse()).report,r);
  for(const q of [{index:99},{limit:0},{scope:'noop'},{variant:'unknown'},{ref:'a',scope:'issues'},{offset:-1},{index:0,variant:'v-lab'}])assert.throws(()=>a.query(q));
  for(const m of ['mix','undo','collision','partial']){
    const files=example(m),args=files.map(t=>path.join(__dirname,'samples',t.name));
    assert.deepEqual(open(args,true).report,analyze(files).report);
  }
});
test('no priority guesses, no inherited metadata across sheets, no count under incomplete coverage',()=>{
  const dup=analyze(example('collision')).report;
  assert.equal(dup.summary.counts.blocked,2);assert.deepEqual(dup.deltas,[]);
  assert(dup.rows.every(t=>t.flags.some(f=>f.includes('多次覆盖'))));
  for(const f of [example('partial'),example().slice(1)]){
    const t=analyze(f).report;assert(!t.coverage.complete);assert(!t.deltas.length);
  }
  const f=example();f[2].raw+=device('mcu-v2','QFN-32','demo','test','Z-1');
  assert.equal(analyze(f).report.summary.counts.missing,1);
  f[3].raw+=device('mcu-v2','QFN-32','demo','test','Z-1');
  assert.equal(analyze(f).report.summary.counts.missing,0);
  const unknown=alter(s=>s.replace('power@gp','power@unknown'));
  assert.equal(unknown.report.summary.unassigned,3);
  assert(unknown.report.rows.filter(t=>!t.variant).every(t=>t.kind==='blocked'));
  assert.equal(alter(s=>s.replace('power@gp','power@@gp')).report.summary.unassigned,3);
  const wrong=alter(s=>s.replace('"s0"','"absent"'));assert.equal(wrong.report.summary.counts.blocked,1);
  const skip=alter(s=>s.replace('"parent":""','"parent":"p"'));assert(!skip.report.deltas.some(d=>d.variant==='v-port'));
});
test('tombstones, ticket order, duplicate version conflicts, malformed files and unknown record notes',()=>{
  const undo=analyze(example('undo')).report;
  assert.equal(undo.status,'match');assert.equal(undo.summary.counts.same,1);
  const low=alter(s=>s+bundle('power','gp',[['s2','other',19]]));
  assert.deepEqual(low.report,r);
  const remove=alter(s=>s+bundle('power','gp',[['s2',null,21]]));
  assert.equal(remove.report.summary.total,7);
  assert.throws(()=>alter(s=>s+bundle('power','gp',[['s2','r22']])),/冲突/);
  assert.throws(()=>alter(s=>s.replace('"schematicId":"sch"','"schematicId":"foreign"')),/不一致/);
  assert.throws(()=>alter(s=>s+row('DELETE_DOC','x',{})),/删除/);
  assert.throws(()=>alter(s=>s+'not json'));
  assert.throws(()=>analyze([...orig,orig.at(-1)]));
  assert.throws(()=>analyze(orig.slice(0,-1)));
  const z=alter(s=>s+row('OTHER','test',{text:'<img>'}),'undo');
  assert.equal(z.report.status,'review');assert.equal(z.query({scope:'issues'}).total,1);
  assert.equal(alter(s=>s.trim().slice(0,-1)).report.summary.total,8);
  const y=alter(()=>variant('v','Example','ga')+bundle('power','ga',[['s2',{Device:'r47',something:'x||y'}]]));
  assert.equal(y.report.rows[0].kind,'unknown');assert.equal(y.report.deltas.length,0);
});
test('same device ID with different per-sheet values never merges into one quantity',()=>{
  const f=example();
  f[3].raw=f[3].raw.replace('"Value":"4.7kΩ"','"Value":"47kΩ"');
  const t=analyze(f).report;
  const bad=t.rows.filter(r=>r.requested==='r47');
  assert.equal(bad.length,2);
  assert(bad.every(r=>r.kind==='blocked'&&!r.countable&&r.flags.some(m=>m.includes('不一致'))));
  assert.deepEqual(t.deltas.map(r=>[r.variant,r.net]),[['v-lab',-2],['v-lab',2]]);
});
test('300 generated edits including same page-local component ID on distinct pages',()=>{
  let x=53;
  const next=n=>((x=(Math.imul(1664525,x)+1013904223)>>>0)>>>6)%n;
  for(let i=0;i<300;i++){
    const logic=next(2)===1,origin=logic?'logic':'power',id=logic?'s5':'s2',ref=logic?'R2':'R1';
    const [dev,kind]=[['r47','swap'],['r10','same'],['c220','conflict'],['missing','missing'],['r22','swap']][next(5)];
    const f=example();
    f.at(-1).raw=variant('v','X','g')+bundle(origin,'g',[['s2',dev]]);
    if(logic)f[3].raw=f[3].raw.replaceAll('"'+id+'"','"s2"');
    const t=analyze(f).report;
    assert.equal(t.rows[0].ref,ref);assert.equal(t.rows[0].kind,kind);
    assert.equal(t.deltas.length,kind==='swap'?2:0);
  }
});
test('2000 replacements: deduplicated counts, limited preview and exact last-page evidence',()=>{
  const f=example(),changes=[];
  f[2].raw+=doc('SCH_PAGE','power');
  for(let i=0;i<2000;i++){
    const id='extra'+i;
    const part=row('COMPONENT',id,{attrs:{Designator:'T'+i,'Unique ID':'id'+i,Device:'r10'}});
    f[1].raw+=part;f[2].raw+=part;changes.push([id,'r22']);
  }
  f.at(-1).raw=variant('v','X','g')+bundle('power','g',changes);
  const t=analyze(f);
  assert.deepEqual(t.report.deltas.map(d=>d.net),[-2000,2000]);
  const last=t.query({scope:'all',offset:1999});
  assert.equal(last.nextOffset,null);assert.equal(last.items[0].ref,'T1999');
  assert.equal(t.query({scope:'delta'}).items[1].indices.length,20);
  assert.match(t.lineAt(1999,'change').body,/extra1999/);
});
if(process.argv[2])test('official sample: 12 paired base components and two unresolved replacements in Variant1',()=>{
  const root=path.resolve(process.argv[2]),p=path.join(root,'sch/Schematic1'),audit=open([root],true);
  const report=audit.report;
  assert.deepEqual(report,open([path.join(root,'eprj3-example.eprj3')],true).report);
  assert.equal(report.baseline.status,'match');assert.equal(report.baseline.summary.paired,12);
  assert.equal(report.status,'review');assert.equal(report.deltas.length,0);
  const evidence=report.rows.map(t=>[t.ref,t.line,t.kind,t.schematic.line,t.schematic.fields.Device.line,t.pcb.line,t.pcb.fields.Footprint.line,t.requested]);
  assert.deepEqual(evidence,[['R1',2,'missing',332,334,395,396,'fcc75364d5340643'],['R2',3,'missing',342,344,401,402,'f246369c995815cd']]);
  assert.equal(report.variants[0].title,'Variant1');
  assert(report.rows.every(t=>t.groupLine===9&&t.variantLine===5&&!t.after&&t.previous==='d40a1c0aef689150'));
  const files=[path.join(root,'eprj3-example.eprj3'),path.join(root,'pcb/PCB1.epcb2'),...['P1.esch2','P2.esch2','P3.esch2','Schematic1.evar'].map(n=>path.join(p,n))];
  assert.deepEqual(open(files,true).report,report);
  const raw=files.map(n=>({name:path.basename(n),raw:fs.readFileSync(n,'utf8')}));
  raw.at(-1).raw=raw.at(-1).raw.replace('fcc75364d5340643','7cf31eb62fb61f0f');
  const t=analyze(raw).report;
  assert.equal(t.summary.counts.conflict,1);assert.equal(t.summary.counts.missing,1);
  console.log('Variant1',JSON.stringify(evidence),'Changed R1 in memory: one conflict, one missing.');
});
