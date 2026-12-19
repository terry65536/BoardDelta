'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const c=require('./core'),f=require('./pour-cases');
const {zones,repour,orphan,reordered}=f;
const test=(label,fn)=>{fn();console.log('ok',label)};
const row=(id,v,t=880,type='POURED')=>JSON.stringify({type,ticket:t,id:type==='POURED'?JSON.stringify(['POURED',id]):id})+'||'+(v===null?'':JSON.stringify(v))+'|\n';
const obj=arr=>({pourFill:[{path:[arr]}]});
const one=c.analyze(zones,repour),r=one.report;
const permit=c.contract(r);
test('three paired changes with independent source lines, counters and JSON pointers',()=>{
  assert.deepEqual([r.pending,r.impact.affectedPins,r.layout.changed,r.routes.changed],[3,0,0,0]);
  assert.deepEqual(r.rows.map(t=>[t.src,t.dst]),[[10,16],[13,17],[14,18]]);
  const p=r.pours;
  assert.deepEqual([p.zones,p.definitionChanged,p.fillChanged,p.definitionOnly,p.fillOnly,p.both],[3,2,2,1,1,1]);
  assert.deepEqual(p.items.map(t=>t.kind),['definition','fill','both']);
  assert.deepEqual(p.items[0].definitionDiff,{path:'/path/0/3',before:'900',after:'720'});
  assert.equal(p.items[1].fillDiff.path,'/pourFill/0/path/0/3');
  assert.equal(p.items[1].before.objects,p.items[1].after.objects);
  assert.equal(p.items[0].before.fillHash,p.items[0].after.fillHash);
  assert.equal(p.items[2].after.fillLine,19);
  assert.equal(one.pours({scope:'fill',limit:1}).nextOffset,1);
  assert.equal(one.pours({net:'GND'}).items[0].id,'za');
  assert.throws(()=>one.pours({scope:'wrong'}));assert.throws(()=>one.pours({limit:80}));
});
test('permit covers exact definition + fill pair, not another change with the same first delta',()=>{
  assert.equal(c.compare(zones,repour,permit).status,'match');
  assert.equal(c.compare(zones,reordered).status,'match');
  assert.equal(c.compare(reordered,repour,permit).status,'match');
  const t=repour.replace('720,400,0,0','720,399,0,0');
  const q=c.compare(zones,t,permit);
  assert.deepEqual(q.pours.items[0].definitionDiff,r.pours.items[0].definitionDiff);
  assert.equal(q.pending,1);assert.equal(q.missing.length,1);
  assert.equal(c.compare(zones,repour,c.contract(r,[r.rows[0]])).pending,2);
});
test('orphan stays in review, missing fill, removals, weak fixtures, conflict and stale records',()=>{
  const q=c.compare(zones,orphan);
  assert.equal(q.pours.orphans,1);assert.equal(q.status,'review');
  assert.equal(c.compare(zones,orphan,c.contract(q)).status,'review');
  assert.equal(c.compare(orphan,orphan).status,'review');
  const partial=zones+row('za',null);
  assert.equal(c.compare(zones,partial).pours.missingHeadFill,1);
  const removed=partial+row('za',null,881,'POUR');
  assert.equal(c.compare(zones,removed).pours.items[0].kind,'removed');
  assert.equal(c.compare(removed,zones).pours.items[0].kind,'added');
  assert.equal(c.compare(zones,zones+row('za',null,2)).status,'match');
  assert.throws(()=>c.compare(zones,zones+row('za',{pourFill:[]})+row('za',obj([1]))),/冲突/);
  assert.throws(()=>c.compare(zones,zones+row('za',{})),/不完整/);
  assert.throws(()=>c.compare(zones,zones+row('za',{},800,'POUR')),/路径/);
  assert.throws(()=>c.compare(zones,zones+row('za',obj([1])).replace('POURED\\",','TEST\\",')),/关联/);
  const strange={pourFill:[],'a/~b':42};
  const item=c.compare(zones+row('za',{pourFill:[]}),zones+row('za',strange)).pours.items[0];
  assert.equal(item.fillDiff.path,'/a~1~0b');
  assert.equal(c.compare(zones,zones+'{"type":"DOCHEAD"}||{"docType":"FOOTPRINT","uuid":"fp"}|\n'+row('za',{})).status,'match');
});
test('300 deterministic cases, nested field order, null, array order and changed primitive',()=>{
  for(let i=0;i<300;i++){
    const a={x:i,y:true,z:null},b={z:null,y:true,x:i};
    const old=zones+row('za',obj([i,a,i+1])),same=zones+row('za',obj([i,b,i+1]));
    assert.equal(c.compare(old,same).status,'match');
    const arr=i%2?[i+1,a,i]:[i,{...a,z:0},i+1];
    const audit=c.compare(same,zones+row('za',obj(arr)));
    assert.equal(audit.pending,1);
    assert.equal(audit.pours.items[0].fillDiff.path,'/pourFill/0/path/0/'+(i%2?'0':'1/z'));
  }
});
test('100000 numbers, one last-coordinate change, compact report and approval',()=>{
  const numbers=Array.from({length:100000},(_,i)=>i);
  const a=zones+row('za',obj(numbers));
  numbers[numbers.length-1]=9;
  const b=zones+row('za',obj(numbers)),audit=c.compare(a,b);
  assert.equal(audit.pours.items[0].fillDiff.path,'/pourFill/0/path/0/99999');
  assert(Buffer.byteLength(JSON.stringify(audit))<14000);
  assert(Buffer.byteLength(JSON.stringify(c.contract(audit)))<500);
});
test('packaged inputs and exact approval example',()=>{
  for(const [key,v] of Object.entries({...f,zonePlan:c.contract(r,[r.rows[2]])})){
    const text=typeof v==='string'?v:JSON.stringify(v,null,2);
    const file=path.join(__dirname,'samples',key+(typeof v==='string'?'.epcb2':'.json'));
    if(!fs.existsSync(file))fs.writeFileSync(file,text,{flag:'wx'});
    assert.equal(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),text);
  }
});
if(process.argv[2])test('official fixture: 2 pairs, 30+5 fill objects; in-memory mutations at 558 and 561',()=>{
  const raw=fs.readFileSync(process.argv[2],'utf8');
  const lines=raw.split('\n');
  lines[557]=lines[557].replace('"keepIsland":false','"keepIsland":true');
  lines[560]=lines[560].replace('"strokeWidth":0','"strokeWidth":0.1');
  const q=c.compare(raw,lines.join('\n'));
  assert.deepEqual(q.pours.items.map(t=>t.before.objects),[30,5]);
  assert.equal(q.pending,2);
  assert.deepEqual(q.pours.items.map(t=>t.kind),['definition','fill']);
  assert.deepEqual(q.rows.map(t=>t.src),[558,561]);
  assert.equal(q.pours.items[1].fillDiff.path,'/pourFill/0/strokeWidth');
  assert.equal(q.pours.items[0].definitionDiff.path,'/keepIsland');
});
(async()=>{
  for(const [x,y] of [[zones,repour],[zones,reordered],[zones,orphan]]){
    const a=await c.browser(x,y,permit);
    assert.deepEqual(a.report,c.compare(x,y,permit));
  }
  console.log('ok Web Crypto and Node output identical');
})().catch(err=>{console.error(err);process.exitCode=1});
