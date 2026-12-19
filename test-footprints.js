'use strict';
const c=require('./core'),f=require('./footprint-cases'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {library,resized,lostpad,samepad}=f;
const doc=(uuid,type='FOOTPRINT')=>'{"type":"DOCHEAD"}||'+JSON.stringify({docType:type,uuid,client:'sample'})+'|\n';
const rec=(type,id,v,ticket=800)=>JSON.stringify({type,id,ticket})+'||'+(v==null?'':JSON.stringify(v))+'|\n';
const test=(title,fn)=>{fn();console.log('ok',title)};
const q=c.analyze(library,resized),r=q.report,plan=c.contract(r,[r.rows[0]]);
test('two definitions share pad IDs, 3 changes, 6 distinct references; exact proof and unit hashes',()=>{
  assert.deepEqual([r.pending,r.impact.affectedPins,r.layout.changed,r.records.summary.changed],[3,0,0,0]);
  const s=r.footprints.summary;
  assert.deepEqual([s.baseLibraries,s.basePads,s.changedPads,s.changedLibraries,s.affectedComponents,s.issues],[2,8,3,2,6,0]);
  assert.deepEqual(r.rows.map(p=>[p.src,p.dst]),[[4,55],[7,56],[12,58]]);
  assert.deepEqual(q.footprints({scope:'fields',index:0}).items.map(t=>t.path),['/centerX','/defaultPad/width']);
  assert.equal(q.footprints({scope:'refs',index:0,limit:2}).nextOffset,2);
  assert.equal(q.footprints({scope:'refs',index:0,ref:'U3'}).items[0].after.signal.net,'IN3');
  assert.equal(q.footprints({scope:'inventory'}).total,2);
  assert.equal(q.footprints({ref:'J1'}).total,1);
  assert.equal(q.footprintEvidence(2).after.body.hole.width,38);
  assert.equal(q.footprintEvidence(2).references[0].before.signal.net,'VCC');
  assert.equal(q.footprintDrawing(0).length,6);
  assert.equal(c.compare(library,resized,plan).pending,2);
  assert.equal(c.compare(library,resized,c.contract(r)).status,'match');
  const hidden=resized.replace('"width":28,','"width":25,');
  const x=c.compare(library,hidden,c.contract(r));
  assert.deepEqual([x.pending,x.missing.length],[1,1]);
  for(const a of [{scope:'refs'},{scope:'fields',index:0,ref:'U1'},{scope:'inventory',index:0},{limit:0},{scope:'oops'}])
    assert.throws(()=>q.footprints(a));
});
test('deleted or missing pads, orphan library and conflicting pad numbers remain in review',()=>{
  const t=c.analyze(library,lostpad);
  assert.equal(t.report.footprints.summary.removed,1);
  assert.equal(t.footprints({scope:'issues'}).total,4);
  assert.equal(c.compare(library,lostpad,c.contract(t.report)).status,'review');
  const missing=library.slice(library.indexOf('{"type":"DOCHEAD"}||{"docType":"PCB"'));
  assert.equal(c.compare(library,missing).footprints.summary.issues,6);
  const wrong=library+doc('fp-a')+rec('PAD','p2',{num:'7'});
  const h=c.analyze(library,wrong);
  assert.equal(h.footprints({scope:'issues',ref:'U3'}).items[0].code,'number');
  assert.equal(c.compare(library,samepad).status,'match');
  assert.equal(c.compare(library,library+doc('fp-a')+rec('PAD','p2',{num:4},0)).status,'match');
  assert.throws(()=>c.compare(library,library+doc('fp-a')+rec('PAD','p2',{num:4})+rec('PAD','p2',{num:3})),/冲突/);
  assert.throws(()=>c.compare(library,library+doc('fp-a')+rec('DELETE_DOC','fp-a',{})),/删除/);
});
test('same-number lands stay distinct; no invented links and no cross-document leakage',()=>{
  const extra=library+doc('fp-a')+rec('PAD','parallel',{num:'2',centerX:100});
  const head=extra+doc('fp-a')+rec('PAD','parallel',{num:'2',centerX:110},801);
  const x=c.analyze(extra,head);
  assert.equal(x.report.pending,1);
  assert(x.footprintEvidence(0).references.every(p=>p.after.signal===null));
  assert.equal(c.compare(library,library+doc('fp-a','SYMBOL')+rec('PAD','p2',{num:'6'})).status,'match');
  const other=library+doc('fp-a','PCB').replace('fp-a','bd-shared-01')+rec('PAD','p2',{num:'7'});
  assert.equal(c.compare(library,other).records.summary.changed,1);
  assert.equal(c.compare(library,other).footprints.summary.changedPads,0);
  const unused=c.compare(library,library+doc('fp-unused')+rec('PAD','p1',{num:'1'}));
  assert.equal(unused.footprints.summary.affectedComponents,0);
  assert.equal(unused.footprints.summary.added,1);
});
test('a repeated physical binding never reports a verified network',()=>{
  const d=rec('PAD_NET',JSON.stringify(['PAD_NET','u1','2','p2','duplicate']),{padNet:'IN1'});
  const a=c.analyze(library,library+d+doc('fp-a')+rec('PAD','p2',{num:'2',centerX:20}));
  const p=a.footprints({scope:'refs',index:0,ref:'U1'}).items[0];
  assert.equal(p.before.signal.verified,true);
  assert.deepEqual(p.after.signal,{verified:false,ambiguous:true});
  assert.equal(a.footprints({scope:'issues'}).items[0].code,'ambiguous');
  assert.equal(a.report.status,'review');
});
test('300 generated edits agree with direct membership lookup',()=>{
  let seed=19;
  const rng=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>7)%n;
  for(let i=0;i<300;i++){
    const h=rng(3)===0,j=1+rng(h?2:6),uuid=h?'fp-b':'fp-a';
    const value={num:String(j),centerX:rng(200),centerY:i,mask:{size:i}};
    const a=c.analyze(library,library+doc(uuid)+rec('PAD','p'+j,value));
    assert.equal(a.report.pending,1);
    const exp=h?['J1','J2']:['U1','U2','U3','U4'];
    assert.deepEqual(a.footprintEvidence(0).references.map(t=>t.before.ref),exp);
    assert.equal(a.footprintEvidence(0).after.body.mask.size,i);
    assert.equal(a.report.footprints.summary.issues,0);
  }
});
test('2000 instances share a single change; final evidence page reachable',()=>{
  let source=library;
  for(let i=0;i<2000;i++){
    const id='c'+i;
    source+=rec('COMPONENT',id,{attrs:{Designator:'K'+i,Footprint:'fp-a'}})+
      rec('PAD_NET',JSON.stringify(['PAD_NET',id,'2','p2']),{padNet:'N'+i});
  }
  const a=c.analyze(source,source+doc('fp-a')+rec('PAD','p2',{num:'2',centerX:41}));
  assert.equal(a.report.pending,1);assert.equal(a.report.footprints.summary.affectedComponents,2004);
  const last=a.footprints({scope:'refs',index:0,offset:2000,limit:20});
  assert.equal(last.items.length,4);assert.equal(last.nextOffset,null);
  assert.equal(a.footprints({scope:'refs',index:0,ref:'K1999'}).items[0].after.signal.net,'N1999');
});
test('sample files and exact approval',()=>{
  for(const [name,input] of Object.entries({...f,footprintPlan:plan})){
    const raw=typeof input==='string'?input:JSON.stringify(input,null,2);
    const file=path.join(__dirname,'samples',name+(typeof input==='string'?'.epcb2':'.json'));
    if(!fs.existsSync(file))fs.writeFileSync(file,raw,{flag:'wx'});
    assert.equal(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),raw);
  }
});
if(process.argv[2])test('official board: line 190 changes C0402 pad 2, tracing 3 referenced pins and VCC evidence lines',()=>{
  const raw=fs.readFileSync(process.argv[2],'utf8'),lines=raw.split('\n');
  lines[189]=lines[189].replace('"width":19.685','"width":15');
  const a=c.analyze(raw,lines.join('\n')),t=a.report.footprints,refs=a.footprintEvidence(0).references;
  assert.equal(a.report.pending,1);
  assert.deepEqual([t.summary.baseLibraries,t.summary.basePads,t.summary.affectedComponents,t.summary.issues],[3,6,3,0]);
  assert.deepEqual([t.items[0].title,t.items[0].padId,t.items[0].before.line,t.items[0].after.line],['C0402','e15',190,190]);
  const got=refs.map(({after:p})=>[p.ref,p.footprintLine,p.signal.number,p.signal.net,p.signal.line]);
  assert.deepEqual(got,[['C1',360,'2','VCC',357],['C2',366,'2','VCC',363],['C3',372,'2','VCC',369]]);
  console.log(JSON.stringify(got));
});
(async()=>{
 for(const s of [resized,lostpad,samepad])assert.deepEqual((await c.browser(library,s,plan)).report,c.compare(library,s,plan));
 console.log('ok browser and Node footprint reports identical');
})().catch(t=>{console.error(t);process.exitCode=1});
