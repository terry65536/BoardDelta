'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const c=require('./core'),{origin,shift,plan,drift}=require('./layout-cases');
const audit=(raw,permit)=>c.analyze(origin,raw,permit);
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b);
const ok=(s,f)=>{f();console.log('ok '+s)};
const changed=audit(shift,plan);
const patch=(o,idx='m01',ticket=999)=>origin+JSON.stringify({type:'COMPONENT',id:idx,ticket})+'||'+
    JSON.stringify({x:90,y:175,layerId:1,angle:0,attrs:{Designator:'J1'},...o})+'|\n';
ok('layout: same nets, 3 changed parts, only U1 permitted',()=>{
  const {layout:l,impact,rows,pending}=changed.report;
  assert.deepEqual([l.comparable,l.changed,l.moved,l.rotated,l.layerChanges,pending,impact.affectedPins],[20,3,1,1,1,2,0]);
  assert.equal(l.coverage,'complete');
  assert.deepEqual(rows.map(x=>[x.src,x.dst,x.approved]),[[2,62,false],[8,63,true],[35,64,false]]);
  const j=changed.layout({ref:'J1'}).items[0];
  assert.deepEqual(j.move,{dx:80,dy:60,distance:100,distanceMm:2.54});
  assert.equal(changed.layout({ref:'U1'}).items[0].turn,90);
  assert.equal(changed.layout({ref:'R2'}).items[0].layerChanged,true);
  assert.equal(audit(shift,c.contract(changed.report)).report.status,'match');
  assert.equal(audit(shift.replace('"x":170','"x":171'),c.contract(changed.report)).report.pending,1);
  assert.equal(audit(origin,plan).report.missing.length,1);
});
ok('anchor residuals and one common translation do not hide absolute changes',()=>{
  const moved=audit(drift);
  const list=moved.layout({anchor:'C1',limit:50});
  assert.equal(list.total,20);
  assert.equal(moved.report.pending,20);
  assert.deepEqual(list.items.filter(t=>t.relative.distance!==0).map(t=>t.before.ref),['J1']);
  assert.equal(list.items[0].relative.dx,30);
  approx(list.items[0].relative.distanceMm,0.762);
  assert.equal(changed.layout({scope:'all',offset:12,limit:7}).nextOffset,19);
  assert.throws(()=>moved.layout({anchor:'missing'}));
  assert.throws(()=>moved.layout({limit:-1}));
  assert.throws(()=>moved.layout({side:'other'}));
});
ok('angles, negative origins, renumbered parts, layer only and stale records',()=>{
  for(const [v,expected] of [[360,0],[-720,0],[270,-90],[-180,180],[361,1],[-361,-1],[0.12,0.12]]){
    const t=audit(patch({angle:v}));
    assert.equal(t.report.pending,Number(expected!==0));
    assert.equal(t.layout({ref:'J1'}).items[0].turn,expected);
  }
  assert.equal(audit(patch({x:-350.25})).report.layout.items[0].move.dx,-440.25);
  const rename=audit(patch({attrs:{Designator:'P7'},layerId:2}));
  assert.equal(rename.layout({ref:'P7',side:'head'}).items[0].before.ref,'J1');
  assert.throws(()=>rename.layout({ref:'P7',side:'base'}));
  assert.equal(rename.report.layout.layerChanges,1);
  assert.equal(audit(patch({x:35},'m01',0)).report.status,'match');
});
ok('unavailable, incomplete, malformed and added/removed placement',()=>{
  const e=require('./cases'),legacy=c.analyze(e.base,e.planned,e.intent);
  assert.equal(legacy.report.layout.coverage,'none');
  assert.equal(legacy.report.status,'match');
  assert.throws(()=>legacy.layout({anchor:'U1'}),/参考/);
  const partial=patch({x:null});
  const q=audit(partial);
  assert.equal(q.report.layout.partial,1);
  assert.equal(q.report.layout.coverage,'partial');
  assert.equal(q.layout({ref:'J1'}).items[0].move,null);
  assert.equal(audit(partial,c.contract(q.report)).report.status,'review');
  assert.equal(c.compare(partial,partial).status,'review');
  for(const values of [{x:''},{x:'105'},{y:false},{layerId:0},{layerId:1.5},{angle:[90]}])
    assert.throws(()=>audit(patch(values)),/无效/);
  const shorter=origin.split('\n').filter((_,i)=>i===0||i>3).join('\n');
  for(const [x,y] of [[shorter,origin],[origin,shorter]]){
    const r=c.compare(x,y);
    assert.equal(r.layout.changed,1);
    assert.equal(r.layout.moved,0);
    assert.equal(r.rows.filter(p=>p.kind==='placement').length,1);
    assert.equal(c.compare(x,y,c.contract(r)).status,'match');
  }
});
ok('1000 deterministic point and rotation comparisons',()=>{
  let seed=44;
  const n=()=>{seed=(1664525*seed+1013904223)>>>0;return seed%2001-1000};
  for(let i=0;i<1000;i++){
    const x=n()/4,y=n()/4,angle=n(),layerId=n()>0?1:2;
    const p=audit(patch({x,y,angle,layerId})).layout({ref:'J1'}).items[0];
    approx(p.move.distanceMm,Math.sqrt((90-x)**2+(175-y)**2)*25.4/1000);
    approx(Math.sin(p.turn*Math.PI/180),Math.sin(angle*Math.PI/180));
    approx(Math.cos(p.turn*Math.PI/180),Math.cos(angle*Math.PI/180));
    assert(p.turn>-180&&p.turn<=180);assert.equal(p.layerChanged,layerId===2);
  }
});
ok('distribution fixtures',()=>{
  for(const [name,input] of Object.entries(require('./layout-cases'))){
    const raw=typeof input==='string'?input:JSON.stringify(input,null,2);
    const f=path.join(__dirname,'samples',name+(typeof input==='string'?'.epcb2':'.json'));
    if(!fs.existsSync(f))fs.writeFileSync(f,raw,{flag:'wx'});
    assert.equal(fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n'),raw);
  }
});
if(process.argv[2])ok('official fixture: 12/12 located, selective mutation in memory, no net changes',()=>{
  const raw=fs.readFileSync(process.argv[2],'utf8'),b=c.read(raw);
  const first=[...b.components.values()].find(v=>v.name==='C1');
  const lines=raw.split('\n'),line=lines[first.line-1],pos=line.indexOf('||')+2;
  const v=JSON.parse(line.trim().slice(pos,-1));
  v.x+=3;v.y-=4;v.angle+=270;v.layerId=2;
  lines[first.line-1]=line.slice(0,pos)+JSON.stringify(v)+'|';
  const r=c.compare(raw,lines.join('\n'));
  assert.deepEqual([r.layout.comparable,r.layout.changed,r.layout.moved,r.layout.rotated,r.layout.layerChanges,r.impact.affectedPins],[12,1,1,1,1,0]);
  assert.equal(r.layout.coverage,'complete');
  assert.equal(r.rows[0].label,'C1 · 布局');
  const p=r.layout.items[0];approx(p.move.distanceMm,0.127);assert.equal(p.turn,-90);
  console.log('C1',p.before.line,p.after.line,'dx 3 dy -4 mil, 0.127 mm, -90 deg, layer 1 -> 2');
});
