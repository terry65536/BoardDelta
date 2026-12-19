'use strict';
const c=require('./core'),samples=require('./route-cases'),e=require('./cases');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const test=(title,fn)=>{fn();console.log('ok',title)};
const near=(x,y)=>assert(Math.abs(x-y)<1e-7,x+' vs '+y);
const line=(id,a,b,width=10,netName='TEST',layerId=1,ticket=500)=>
  JSON.stringify({type:'LINE',id,ticket})+'||'+(a===null?'':JSON.stringify({netName,layerId,width,
    startX:a[0],startY:a[1],endX:b[0],endY:b[1]}))+'|\n';
const board=(...s)=>e.base+s.join('');
const go=(x,y,permit)=>c.analyze(board(x),board(y),permit);
const {traces,rework,split,permit}=samples,ex=c.analyze(traces,rework,permit);
test('three localized intervals, zero pin and placement changes, one approved',()=>{
  const r=ex.report,t=r.routes;
  assert.deepEqual([r.impact.affectedPins,r.layout.changed,r.pending,t.changed,t.baseLines,t.headLines],[0,0,2,3,20,24]);
  assert.deepEqual(r.rows.map(i=>[i.src,i.dst,i.approved]),[[14,38,false],[19,null,false],[24,43,true]]);
  assert.deepEqual(r.rows[0].entry,['route',['VCC',1,391,450,631,450],16,6]);
  assert.deepEqual([t.lengths.narrowed,t.lengths.widened,t.lengths.removed],[240,425,24]);
  near(t.lengths.before-t.lengths.after,24);
  assert.equal(c.compare(traces,rework,c.contract(r)).status,'match');
  assert.equal(c.compare(traces,split).status,'match');
  assert.equal(c.compare(traces,split,permit).missing.length,1);
  assert.equal(c.compare(traces,rework.replace('"width":12','"width":14'),permit).pending,3);
  assert.equal(ex.routes({limit:1}).nextOffset,1);
  assert.equal(ex.routes({net:'VCC',layer:1}).total,1);
  assert.equal(ex.routes({net:'SDA',scope:'removed'}).items[0].length,24);
  assert.equal(ex.routes({net:'GND',scope:'all'}).items.find(t=>t.length===353).headLines.length,2);
  assert.throws(()=>ex.routes({layer:0}));assert.throws(()=>ex.routes({scope:'bogus'}));
});
test('coalescing survives resegmentation, opposite directions, decimal slopes and negative axes',()=>{
  for(const [a,b,m] of [[[0,0],[100,100],[50,50]],[[12,-1],[12,-101],[12,-11]],[[-3,2],[12,-3],[6,-1]],
    [[0.01,0.4],[0.1,0.1],[0.04,0.3]],[[-0.03,-0.06],[0.03,0.06],[0,0]]]){
    const before=line('a',a,b);
    const split=w=>line('x',m,a,w)+line('y',b,m,w);
    assert.equal(go(before,split(10)).report.status,'match');
    const r=go(before,split(7)).report;
    assert.equal(r.routes.changed,1);
    assert.equal(r.routes.items[0].headLines.length,2);
    assert.equal(go(before,line('a',b,a,7),c.contract(r)).report.status,'match');
  }
  const q=go(line('a',[0,0],[100,100]),line('a',[0,0],[100,100.0000001]));
  assert.equal(q.report.routes.changed,2);
});
test('layer, net and path changes are separate removal/addition, tombstones and scopes',()=>{
  const before=line('a',[0,0],[9,0]);
  for(const other of [line('a',[0,0],[9,0],10,'TEST',2),line('a',[0,0],[9,0],10,'OTHER'),line('a',[0,1],[9,1])]){
    const r=go(before,other).report.routes;
    assert.equal(r.changed,2);near(r.lengths.added,9);near(r.lengths.removed,9);
  }
  assert.equal(go(before,before+line('a',null,null,10,'TEST',1,501)).report.routes.removed,1);
  assert.equal(go(before,before+line('a',null,null,10,'TEST',1,499)).report.status,'match');
  assert.equal(go(before,before+line('u',[0,1],[7,5],10,'')).report.routes.excluded.head.unnamed,1);
  const fp='{"type":"DOCHEAD"}||{"docType":"FOOTPRINT","uuid":"ignored"}|\n';
  assert.equal(go(before,before+fp+line('x',[0,0],[10,0])).report.status,'match');
});
test('bad records rejected, coincident lines require review even with complete permit',()=>{
  const a=line('a',[0,0],[20,0]),dup=a+line('b',[5,0],[15,0],4);
  const o=go(a,dup).report;
  assert.equal(o.routes.uncertain,1);assert.equal(o.status,'review');
  assert.equal(go(a,dup,c.contract(o)).report.status,'review');
  assert.equal(go(dup,dup).report.status,'review');
  for(const t of [line('a',[0,0],[1,0],0),line('a',[0,0],[null,1]),line('a',[0,0],[0,0]),line('a',[0,0],[1,1],5,'TEST',-1)])assert.throws(()=>go('',t),/LINE/);
});
test('600 deterministic coverage comparisons with an independent per-cell oracle',()=>{
  let seed=17;
  const rand=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>8)%n;
  for(let k=0;k<600;k++){
    const [dx,dy]=[[0,1],[1,0],[1,1],[1,-1],[3,4],[-2,3]][k%6],scale=Math.hypot(dx,dy);
    const pt=i=>[i*dx-12,9+i*dy];
    function generate(){
      const cells=[],parts=[];
      let i=0;
      while(i<40){
        const w=[0,4,8,10][rand(4)],n=Math.min(40,i+1+rand(8));
        if(w)parts.push(line('s'+i,...(rand(2)?[pt(i),pt(n)]:[pt(n),pt(i)]),w));
        while(i<n){cells.push(w);i++}
      }
      return {cells,text:parts.reverse().join('')};
    }
    const a=generate(),b=generate(),result=go(a.text,b.text).report.routes;
    const expected={before:0,after:0,narrowed:0,widened:0,removed:0,added:0};
    for(let i=0;i<40;i++){
      const x=a.cells[i],y=b.cells[i];
      if(x)expected.before+=scale;if(y)expected.after+=scale;
      if(x!==y)expected[!x?'added':!y?'removed':x>y?'narrowed':'widened']+=scale;
      const p=pt(i+0.5);
      const spans=result.items.filter(t=>[0,1].every(j=>p[j]>=Math.min(t.from[j],t.to[j])&&p[j]<=Math.max(t.from[j],t.to[j])));
      assert.equal(spans.length,Number(!!(x||y)));
      if(spans.length)assert.deepEqual([spans[0].before||0,spans[0].after||0],[x,y]);
    }
    for(const key in expected)near(result.lengths[key],expected[key]);
  }
});
test('10000 contiguous source pieces become one span; complete local evidence, paginated tool limits',()=>{
  const a=line('old',[0,0],[10000,0]),b=Array.from({length:10000},(_,i)=>line('i'+i,[i,0],[i+1,0],5)).join('');
  const res=go(a,b);
  assert.equal(res.report.routes.items.length,1);
  assert.equal(res.report.routes.items[0].headLines.length,10000);
  assert.equal(res.routes().items[0].headLines.length,20);
  assert.equal(res.routes().items[0].headLineCount,10000);
});
test('standalone fixtures',()=>{
  for(const [name,value] of Object.entries(samples)){
    const text=typeof value==='string'?value:JSON.stringify(value,null,2);
    const f=path.join(__dirname,'samples',name+(typeof value==='string'?'.epcb2':'.json'));
    if(!fs.existsSync(f))fs.writeFileSync(f,text,{flag:'wx'});
    assert.equal(fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n'),text);
  }
});
if(process.argv[2])test('official board: 2 GND lines, only line 563 narrowed in memory, 210.3494 mil',()=>{
  const raw=fs.readFileSync(process.argv[2],'utf8');
  const lines=raw.split('\n');
  lines[562]=lines[562].replace('"width":10','"width":6');
  const r=c.compare(raw,lines.join('\n'));
  assert.deepEqual([r.pending,r.layout.changed,r.impact.affectedPins,r.routes.baseLines],[1,0,0,2]);
  assert.equal(r.rows[0].src,563);assert.equal(r.rows[0].dst,563);
  assert.equal(r.rows[0].label,'GND · L1 · 变窄');
  near(r.routes.lengths.narrowed,210.3494);
  assert.deepEqual([r.rows[0].before,r.rows[0].after],[10,6]);
});
