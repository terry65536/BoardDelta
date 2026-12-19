'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {test}=require('node:test');
const bom=require('./bom'),examples=require('./bom-cases'),open=require('./bom-open'),map=require('./bom-map');
const {row}=require('./cross-cases'),file=f=>path.join(__dirname,'samples',f);
const board=['Orbit.eprj3','Located.epcb2','V-Power.esch2','V-Logic.esch2','Orbit.evar'].map(file);
const point=(a,ref)=>a.report.positions.items.find(p=>p.ref===ref);
const asSVG=(a,opts)=>map.draw(a.report,bom.labels,{exported:true,...opts});
function demo(extra='',variant=null){
  const s=examples.sample('located');
  s.files.find(f=>f.name==='Located.epcb2').raw+=extra;
  return bom.prepare(s.files).reconcile(s.table,{variant});
}
const change=(i,values,ticket=11)=>row('COMPONENT','p'+i,{attrs:{Device:i===0?'c100':'r10','Unique ID':'obj-'+(101+i)},...values},ticket);
test('stable sample, source proof, equation between CLI data and the embedded example',()=>{
  const a=demo(),p=point(a,'C1');
  assert.deepEqual(a.report,open([file('Orbit-review.csv'),...board]).report);
  assert.deepEqual(a.report.summary,open([]).report.summary);
  assert.deepEqual(a.report.positions.summary,{top:6,bottom:2,located:8,unplaced:2,unplacedReview:1,topReview:4,bottomReview:2});
  assert.deepEqual([p.x,p.y,p.xMm,p.yMm,p.angle,p.side],[360,520,9.144,13.208,90,'top']);
  assert.deepEqual(p.source,{id:'p0',file:'Located.epcb2',line:15});
  assert.equal(a.lineAt(p.index,'origin').body,fs.readFileSync(file('Located.epcb2'),'utf8').split(/\r?\n/)[14]);
  assert.equal(point(a,'R8').reason,'noProject');assert.equal(point(a,'TP1').reason,'excluded');
  assert.throws(()=>a.lineAt(point(a,'R8').index,'origin'),/源行/);
  assert.equal(point(a,'D1').kind,'missing');
  assert.equal(a.evidence(point(a,'J1').index).records.length,2);
  assert(!JSON.stringify(a.report.positions).includes('"body"'));
});
test('two-sided paging with full precision, neighbors limited to the same face and bounded output',()=>{
  const a=demo(),top=a.query({scope:'top',limit:3}),bottom=a.query({scope:'bottom',offset:1,limit:1});
  assert.equal(top.nextOffset,3);assert.equal(top.total,6);
  assert.equal(bottom.nextOffset,null);assert.equal(bottom.items[0].ref,'R3');
  assert.equal(a.query({scope:'unplaced'}).total,2);
  assert.equal(a.query({scope:'bottom',ref:'C1'}).total,0);
  const nearby=a.query({index:point(a,'R2').index}).nearby;
  assert.equal(nearby.length,1);assert.equal(nearby[0].ref,'R3');
  assert(Math.abs(nearby[0].distanceMm-Math.hypot(580,300)*.0254)<1e-8);
  assert.deepEqual(a.evidence(0).nearby.map(p=>p.ref),['U1','J1','D1']);
  assert.deepEqual(a.evidence(point(a,'R8').index).nearby,[]);
  assert.throws(()=>a.query({scope:'top',index:0}));assert.throws(()=>a.query({scope:'bottom',limit:51}));
});
test('winning ticket, source line and deletion, no stale coordinates after incomplete replacement',()=>{
  const u=change(0,{x:0,y:-250,layerId:2},21),v=change(0,{x:54,y:35,angle:0,layerId:1},17);
  const a=demo(u+v),p=point(a,'C1');
  assert.deepEqual([p.x,p.y,p.yMm,p.angle,p.side],[0,-250,-6.35,null,'bottom']);
  assert.equal(a.lineAt(p.index,'origin').body.trim(),u.trim());
  assert.equal(point(demo(u+change(0,{angle:90,layerId:1},23)),'C1').reason,'missing');
  assert.equal(point(demo(row('COMPONENT','p0',null,24)),'C1').reason,'unpaired');
  assert.throws(()=>demo(change(0,{x:1,y:1})+change(0,{x:2,y:1})),/冲突/);
});
test('missing placement, invalid numbers, unknown face and malformed angle never synthesize a marker',()=>{
  for(const [data,reason] of [[{x:0,layerId:1},'missing'],[{x:1,y:2},'layer'],[{x:1,y:2,layerId:3},'layer'],
    [{x:1,y:2,layerId:2,angle:'45'},'invalid'],[{x:'23',y:8,layerId:1},'invalid'],[{x:1e28,y:0,layerId:2},'invalid']]){
    const a=demo(change(0,data)),p=point(a,'C1');
    assert.equal(p.side,'unplaced');assert.equal(p.reason,reason);
    assert(!Object.hasOwn(p,'x'));assert.equal(a.report.positions.summary.located,7);
    assert(!asSVG(a,{index:p.index}).includes('>C1<'));
  }
  const a=open([]);
  assert.equal(a.report.positions.summary.located,0);
  assert.throws(()=>asSVG(a,{}),/无效/);
});
test('do not borrow same-name or mismatched identities, duplicate UIDs, or ambiguous refs',()=>{
  const mismatch=demo(row('ATTR','r0',{key:'Designator',value:'CX',parentId:'p0'},14));
  assert.equal(point(mismatch,'C1').reason,'unpaired');
  const stranger=demo(change(0,{attrs:{Device:'c100','Unique ID':'different'},x:10,y:20,layerId:1}));
  assert.equal(point(stranger,'C1').reason,'ambiguous');
  const copy=demo(row('COMPONENT','extra',{attrs:{Designator:'X9',Device:'c100','Unique ID':'obj-101'},x:0,y:0,layerId:2},25));
  assert.equal(point(copy,'C1').side,'unplaced');
  assert.equal(point(copy,'X9').side,'unplaced');
  assert.equal(copy.report.positions.summary.located,7);
});
test('variant keeps physical anchor, one Excel cell identifies every reference in a group',()=>{
  const a=demo(),b=demo('','v-port');
  assert.deepEqual(point(a,'C1').source,point(b,'C1').source);
  assert.equal(point(b,'C1').x,360);
  const x=open([file('Orbit.xlsx'),'--sheet=试产复核',...board]);
  const p=point(x,'C1');
  assert.equal(x.query({index:p.index}).records[0].addresses.sku,'D6');
  assert.match(asSVG(x,{index:p.index}),/B6 · D6/);
  for(const ref of ['R1','R2','R3']){
    const t=point(x,ref);
    assert.equal(x.evidence(t.index).records[0].addresses.qty,'C9');
    assert.equal(t.side,ref==='R1'?'top':'bottom');
  }
  assert.match(asSVG(x,{index:point(x,'J1').index,rowIndex:1}),/B12/);
});
test('map axes and stable mirrored scale, no executable markup or invalid numbers in the standalone SVG',()=>{
  const a=demo();
  for(const side of ['top','bottom']){
    const s=map.draw(a.report,bom.labels,{side});
    const get=ref=>{
      const p=point(a,ref);
      return s.match(new RegExp('translate\\(([\\d.]+) ([\\d.]+)\\)" data-bl="'+p.index+'"'))?.slice(1).map(Number);
    };
    if(side==='top'){
      assert(get('C1')[0]<get('R1')[0]);assert(get('C1')[1]<get('D1')[1]);
      assert(!get('R2'));
    }else{
      assert(get('R2')[0]>get('R3')[0]);assert(get('R2')[1]<get('R3')[1]);
      assert(!get('C1'));
    }
  }
  a.report.board.title='"><script>&"';
  a.report.positions.items[0].ref='</text><img>';
  const svg=asSVG(a,{index:0});
  assert.match(svg,/&lt;script&gt;/);assert.match(svg,/&lt;\/text&gt;/);
  assert(!/<script|<img|NaN|Infinity|data-bl=|href=/i.test(svg));
  assert.throws(()=>asSVG(a,{zoom:12}),/无效/);
});
test('dense and coincident origins keep the chosen point addressable without dropping the records',()=>{
  const a=demo(change(2,{x:360,y:520,angle:0,layerId:1}));
  assert.equal(a.evidence(0).nearby[0].distanceMm,0);
  const p=point(a,'R1'),svg=map.draw(a.report,bom.labels,{index:p.index});
  assert(svg.includes('data-bl="'+p.index+'"')&&svg.includes('密集点省略'));
  const positions=a.report.positions;
  positions.items=Array.from({length:10000},(_,i)=>({...p,index:i,ref:'X'+i,x:i%100,y:Math.floor(i/100)}));
  positions.summary.top=10000;
  const dense=map.draw(a.report,bom.labels,{index:9999,narrow:true});
  assert(dense.includes('X9999')&&dense.includes('密集点省略'));
  assert((dense.match(/ data-bl=/g)||[]).length<=1400);
  assert.equal(positions.items.length,10000);
});
if(process.argv[2])test('reference PCB: all 12 selected source lines and real coordinates, no bottom layer inferred',()=>{
  const project=path.resolve(process.argv[2]);
  const a=open([file('Reference-test.xlsx'),project]);
  const s=a.report.positions.summary;
  assert.equal(s.top,12);assert.equal(s.bottom,0);assert.equal(s.unplaced,0);
  assert.equal(point(a,'C1').source.line,359);
  const lines=fs.readFileSync(path.join(project,'pcb','PCB1.epcb2'),'utf8').split(/\r?\n/);
  for(const p of a.report.positions.items){
    const [h,data]=lines[p.source.line-1].split('||'),raw=JSON.parse(data.slice(0,-1));
    assert.equal(JSON.parse(h).type,'COMPONENT');assert.equal(JSON.parse(h).id,p.source.id);
    assert.deepEqual([p.x,p.y,p.angle,p.layerId],[raw.x,raw.y,raw.angle,raw.layerId]);
    assert.equal(a.lineAt(p.index,'origin').body,lines[p.source.line-1]);
  }
  const ref=open([file('Reference-test.xlsx'),'--variant=1842c2217a907ee6',project]);
  assert.equal(ref.report.positions.summary.topReview,2);
  assert.equal(ref.report.positions.summary.located,12);
});
