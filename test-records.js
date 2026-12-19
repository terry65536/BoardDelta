'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const c=require('./core'),fixtures=require('./record-cases'),base=require('./cases').base;
const {project,edited,lifecycle,reorder}=fixtures;
const rec=(value,id='z',type='NEW_TYPE',ticket=800)=>JSON.stringify({type,id,ticket})+'||'+(value===undefined?'':JSON.stringify(value))+'|\n';
const test=(name,f)=>{f();console.log('ok',name)};
const audit=c.analyze(project,edited),r=audit.report;
const plan=c.contract(r,[r.rows[0]]);
test('7 changed records / 10 fields, including previously unseen type; approvals bind entire records',()=>{
  assert.equal(r.pending,7);
  assert.deepEqual(r.records.summary,{base:9,head:9,types:9,changed:7,added:0,removed:0,modified:7,fields:10});
  assert.deepEqual([r.layout.changed,r.impact.affectedPins,r.pours.changed,r.routes.changed],[0,0,0,0]);
  const q=c.analyze(project,edited,plan);
  assert.equal(q.report.pending,6);assert.equal(q.records({scope:'pending'}).total,6);
  assert.equal(q.records({type:'RULE'}).items[0].approved,true);
  assert.equal(q.records({index:0,offset:1}).items[0].path,'/ruleContext/track/content/0/stroMin');
  assert.equal(q.records({index:6}).items[0].path,'/assembly/stage~1A~01/enabled');
  assert.equal(q.records({group:'shape'}).total,4);
  assert.equal(q.records({scope:'inventory'}).total,9);
  assert.equal(q.records({index:3,limit:1}).nextOffset,1);
  assert.equal(q.recordEvidence(3).after.body.hole.width,32);
  assert.equal(q.recordEvidence(3).before.line,9);
  for(const bad of [{group:'__proto__'},{index:0,scope:'inventory'},{limit:60},{index:7},{offset:-1}])
    assert.throws(()=>q.records(bad));
  assert.throws(()=>q.recordEvidence(-1));
  assert.equal(c.compare(project,edited,c.contract(r)).status,'match');
  const hidden=edited.replace('"stroMin":7','"stroMin":8');
  const result=c.compare(project,hidden,c.contract(r));
  assert.deepEqual([result.pending,result.missing.length],[1,1]);
  assert.equal(c.compare(project,reorder).status,'match');
});
test('deletes, reinsertions, ID changes, stale tickets, reordered objects, joins and escaped names',()=>{
  const t=c.compare(project,lifecycle);
  assert.deepEqual([t.records.summary.added,t.records.summary.removed,t.pending],[1,1,2]);
  assert.equal(t.records.items[0].preview[0].path,'');
  const s=rec({a:2,b:1}),next=rec({b:1,a:2});
  assert.equal(c.compare(base+s,base+s+next).status,'match');
  assert.equal(c.compare(base+s,base+s+rec({x:3},'z','NEW_TYPE',799)).status,'match');
  assert.equal(c.compare(base+s,base+s+rec(undefined,'z','NEW_TYPE',801)).records.summary.removed,1);
  assert.throws(()=>c.compare(base+s,base+s+rec({a:3})),/冲突/);
  const key='x"}||q\\b||c';
  const malicious=JSON.parse('{"__proto__":{"flag":true},"constructor":"<&","empty":null}');
  const A=base+rec(malicious,key,'__proto__'),B=base+rec({constructor:'<&'},key,'__proto__');
  const z=c.analyze(A,B);assert.equal(z.records().items[0].id,key);
  assert.deepEqual(z.records({index:0}).items.map(t=>t.path),['/__proto__','/empty']);
  assert.equal(z.records({index:0}).items[1].before,'null');
  assert.equal(z.records({index:0}).items[1].after,'未记录');
  assert.equal({}.flag,undefined);
  assert.throws(()=>c.compare(base,base+rec([1,2])),/记录内容/);
  assert.equal(c.compare(base,base+'{"type":"DOCHEAD"}||{"docType":"FOOTPRINT","uuid":"ignored"}|\n'+s).status,'match');
});
test('specialized route normalization preserved; unnamed lines compared only once',()=>{
  const x=require('./route-cases');
  assert.equal(c.compare(x.traces,x.split).status,'match');
  assert.equal(c.compare(x.traces,x.rework).records.summary.changed,0);
  const old=base+rec({netName:'',layerId:3,width:5},'silk','LINE');
  const next=base+rec({netName:'',layerId:3,width:6},'silk','LINE');
  const out=c.compare(old,next);
  assert.equal(out.records.summary.changed,1);assert.equal(out.routes.changed,0);
});
test('400 deterministic independent nested-path comparisons',()=>{
  let seed=333;
  const random=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>7)%n;
  for(let i=0;i<400;i++){
    const a={},b={},want=[];
    for(let j=0;j<8;j++){
      const key='p'+j;
      const v=Array.from({length:5},()=>random(10));
      const w=v.map((x,k)=>{if(random(4))return x;want.push('/'+key+'/values/'+k);return x+100});
      a[key]={values:v,name:key};b[key]={name:key,values:w};
    }
    const q=c.analyze(base+rec(a),base+rec(b));
    assert.equal(q.report.records.summary.fields,want.length);
    if(want.length)assert.deepEqual(q.records({index:0,limit:50}).items.map(t=>t.path),want);
  }
});
test('20000 changed elements; bounded preview, last page and full evidence',()=>{
  const x=Array(20000).fill(1),y=x.map(v=>v+1);
  const q=c.analyze(base+rec({x}),base+rec({x:y}));
  const item=q.report.records.items[0];
  assert.equal(item.count,20000);assert.equal(item.preview.length,12);assert(item.truncated);
  assert.equal(q.records({index:0,offset:19999}).items[0].path,'/x/19999');
  assert.equal(q.recordEvidence(0).after.body.x.length,20000);
  assert(JSON.stringify(q.report).length<10000);
});
test('packaged test files and exact approved rule',()=>{
  for(const [key,v] of Object.entries({...fixtures,recordPlan:plan})){
    const value=typeof v==='string'?v:JSON.stringify(v,null,2);
    const file=path.join(__dirname,'samples',key+(typeof v==='string'?'.epcb2':'.json'));
    if(!fs.existsSync(file))fs.writeFileSync(file,value,{flag:'wx'});
    assert.equal(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),value);
  }
});
if(process.argv[2])test('official board: 156 records of 16 types, intentional in-memory deltas on lines 305, 316, 430, 562',()=>{
  const raw=fs.readFileSync(process.argv[2],'utf8'),lines=raw.split('\n');
  const same=c.compare(raw,raw);assert.equal(same.status,'match');
  assert.deepEqual([same.records.summary.types,same.records.summary.base],[16,156]);
  for(const [n,change] of [[305,v=>v.thickness=60],[316,v=>v.ruleContext.track.content[0].stroDef=16],
    [430,v=>v.path[3]=1500],[562,v=>v.hole.width=30]]){
    const s=lines[n-1],j=s.indexOf('||')+2,v=JSON.parse(s.trim().slice(j,-1));
    change(v);lines[n-1]=s.slice(0,j)+JSON.stringify(v)+'|';
  }
  const q=c.compare(raw,lines.join('\n'));
  assert.deepEqual([q.pending,q.records.summary.fields],[4,4]);
  const got=q.records.items.map(p=>[p.src,p.dst,p.preview[0].path,p.preview[0].before,p.preview[0].after]).sort((a,b)=>a[0]-b[0]);
  assert.deepEqual(got,[[305,305,'/thickness','59.449','60'],[316,316,'/ruleContext/track/content/0/stroDef','10','16'],
    [430,430,'/path/3','1475','1500'],[562,562,'/hole/width','36','30']]);
  console.log(JSON.stringify(got));
});
(async()=>{
  for(const sample of [edited,lifecycle,reorder])assert.deepEqual((await c.browser(project,sample,plan)).report,c.compare(project,sample,plan));
  console.log('ok browser/Node parity including exact approvals');
})().catch(e=>{console.error(e);process.exitCode=1});
