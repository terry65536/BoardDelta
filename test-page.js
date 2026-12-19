'use strict';
// Run the real bundled scripts against a small DOM test double, without a browser.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'build/index.html'),'utf8');
const ids=new Map();
function select(key){assert(ids.has(key),'Missing static element '+key);return ids.get(key)}
for(const tag of html.split('<script>')[0].matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)){
  const key='#'+tag[1];assert(!ids.has(key),key);
  ids.set(key,{value:'',textContent:'',hidden:tag[0].includes(' hidden'),innerHTML:'',querySelector:select,scrollIntoView(){},setAttribute(k,v){this[k]=v}})
}
const drops=Array.from({length:3},()=>{const nodes={input:{},b:{textContent:'选择'}};return {querySelector:k=>nodes[k]}});
let blob,downloaded;
const context=vm.createContext({
  crypto:require('node:crypto').webcrypto,TextEncoder,
  document:{querySelector:select,querySelectorAll:q=>{assert.equal(q,'.drop');return drops},
    createElement(tag){assert.equal(tag,'a');return {click(){downloaded=this.download}}}},
  Blob,URL:{createObjectURL:b=>{blob=b;return 'blob:check'},revokeObjectURL(){}},setTimeout:f=>f()
});
const scripts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);assert.equal(scripts.length,4);
scripts.forEach(s=>vm.runInContext(s,context));
const el=s=>select('#'+s);
const hit=(name,dataset)=>el(name).onclick({target:{closest:()=>({dataset}),matches:()=>false}});
const lookup=(ref,pad,side='base')=>{
  el('ref').value=ref;el('pad').value=pad;el('side').value=side;
  el('lookup').onsubmit({preventDefault(){}});
};
const sample=key=>el('case').onchange({target:{value:key}});
const upload=(index,text)=>drops[index].querySelector('input').onchange({target:{files:[
  {name:'测试板.epcb2',size:Buffer.byteLength(text),async text(){return text}}
]}});
const detail=()=>el('trace').innerHTML;
(async()=>{
  await vm.runInContext('initialAudit',context);
  el('bcase').onchange({target:{value:'kit'}});
  assert.match(el('kstats').innerHTML,/54/);
  el('kxlsx').onclick();assert.equal(downloaded,'boarddelta-kit.xlsx');
  el('bcase').onchange({target:{value:'stock'}});
  assert.match(el('ststats').innerHTML,/44/);
  el('stxlsx').onclick();assert.equal(downloaded,'boarddelta-stock.xlsx');
  el('bcase').onchange({target:{value:'draft'}});
  assert.match(el('gdsummary').innerHTML,/87/);
  el('gdjson').onclick();assert.equal(downloaded,'boarddelta-draft.json');
  assert.equal(JSON.parse(await blob.text()).summary.total,87);
  el('gdxlsx').onclick();assert.equal(downloaded,'boarddelta-draft.xlsx');
  assert.equal(new Uint8Array(await blob.arrayBuffer())[0],80);
  el('bcase').onchange({target:{value:'revision'}});
  assert.match(el('rvdetail').innerHTML,/P-8802/);
  el('rvjson').onclick();assert.equal(downloaded,'boarddelta-recheck.json');
  assert.equal(JSON.parse(await blob.text()).summary.counts.corrected,4);
  el('rvprint').onclick();assert.equal(downloaded,'boarddelta-recheck.html');
  assert.match(await blob.text(),/多余已移除/);
  el('bcase').onchange({target:{value:'located'}});
  assert.match(el('bdiff').innerHTML,/C-0410/);
  el('bone').onclick();assert.equal(downloaded,'boarddelta-bom-item.json');
  assert.equal(JSON.parse(await blob.text()).item.ref,'C1');
  assert.equal(JSON.parse(await blob.text()).location.source.line,15);
  assert.match(el('blmeta').innerHTML,/9.144/);
  el('blbottom').onclick();assert.match(el('blsvg').innerHTML,/左右镜像/);
  el('blexport').onclick();assert.equal(downloaded,'boarddelta-bom-bottom.svg');
  assert.match(await blob.text(),/Located.epcb2/);
  el('blmiss').onclick();assert.match(el('blmeta').innerHTML,/工程内无对应位号/);
  el('bcase').onchange({target:{value:'plan'}});assert.match(el('bdiff').innerHTML,/R-2470/);
  el('goVar').onclick();assert(el('bm').hidden);assert(!el('vc').hidden);
  assert.match(el('vinfo').innerHTML,/C0603/);
  el('vsave').onclick();assert.equal(downloaded,'boarddelta-variant-item.json');
  assert.equal(JSON.parse(await blob.text()).item.kind,'conflict');
  el('vcase').onchange({target:{value:'collision'}});assert.match(el('vband').innerHTML,/多次覆盖/);
  el('goCross').onclick();assert(el('vc').hidden);assert(!el('xc').hidden);
  assert.match(el('xlist').innerHTML,/C1/);assert.match(el('xmatrix').innerHTML,/100nF/);
  el('xone').onclick();assert.equal(downloaded,'boarddelta-pair.json');
  assert.deepEqual(JSON.parse(await blob.text()).item.diff,['Value','Supplier Part']);
  el('xcase').onchange({target:{value:'partial'}});assert.match(el('xcoverage').textContent,/控制/);
  el('goBoard').onclick();assert(el('xc').hidden);assert(!el('boardMain').hidden);
  assert(!el('footprints').hidden);assert.match(el('fpMembers').innerHTML,/IN4/);
  assert.match(el('fpFields').innerHTML,/焊盘宽度/);
  el('fpNext').onclick();assert.match(el('fpFields').innerHTML,/ELLIPSE/);
  hit('list',{row:'2'});assert.match(el('fpFields').innerHTML,/孔宽/);
  el('fpSave').onclick();assert.equal(downloaded,'boarddelta-footprint.json');
  const fp=JSON.parse(await blob.text());assert.equal(fp.after.body.hole.width,38);
  await sample('lostpad');assert.match(el('fpAlerts').innerHTML,/找不到物理焊盘/);
  await sample('edited');assert(el('footprints').hidden);assert.equal(el('fpPlot').innerHTML,'');
  assert(!el('records').hidden);assert.match(el('recDetail').innerHTML,/stroMin/);
  el('recPick').onclick();assert.match(el('selected').textContent,/已勾选 1/);
  el('recNext').onclick();assert.match(el('recDetail').innerHTML,/permittivity/);
  el('recSave').onclick();assert.equal(downloaded,'boarddelta-record.json');
  const rec=JSON.parse(await blob.text());assert.equal(rec.before.body.thickness,59.449);
  hit('list',{row:'3'});assert.match(el('recDetail').innerHTML,/hole/);
  await sample('repour');assert(el('records').hidden);
  assert(!el('pours').hidden);assert.match(el('zbody').innerHTML,/900 × 400/);
  assert.match(el('zbody').innerHTML,/仅定义变化/);
  el('znext').onclick();assert.match(el('zbody').innerHTML,/仅填充变化/);
  hit('list',{row:'2'});assert.match(el('zbody').innerHTML,/两者均变/);
  el('zsave').onclick();assert.equal(downloaded,'boarddelta-pours.html');assert.match(await blob.text(),/核对单/);
  const pending=sample('orphan');sample('rework');await pending;
  assert(el('pours').hidden);assert.equal(el('zbody').innerHTML,'');
  assert(!el('routes').hidden);assert.match(el('rinfo').innerHTML,/VCC/);
  assert.match(el('rplot').innerHTML,/16 → 6 mil/);
  el('rnext').onclick();assert.match(el('rinfo').innerHTML,/SDA/);
  hit('list',{row:'2'});assert.match(el('rinfo').innerHTML,/SCL/);
  el('rsave').onclick();assert.equal(downloaded,'boarddelta-routes.svg');
  sample('split');assert.match(el('verdict').innerHTML,/未发现变化/);
  sample('shift');assert(el('routes').hidden);assert.equal(el('rplot').innerHTML,'');
  assert(!el('layout').hidden);assert.match(el('inspect').innerHTML,/2.54 mm/);
  assert.match(el('plot').innerHTML,/^<svg/);assert.match(el('verdict').innerHTML,/已匹配 1/);
  hit('plot',{idx:'1'});assert.match(el('inspect').innerHTML,/90°/);
  hit('list',{row:'2'});assert.match(el('inspect').innerHTML,/底层/);
  el('more').onclick();assert.equal(el('fit').textContent,'2×');
  sample('drift');el('anchorName').value='C1';el('anchorPick').onsubmit({preventDefault(){}});
  assert.match(el('relativeInfo').innerHTML,/0.762 mm/);
  el('mapExport').onclick();assert.equal(downloaded,'boarddelta-layout.svg');
  assert.match(await blob.text(),/已扣除平移/);
  sample('extra');assert(el('layout').hidden);assert.equal(el('plot').innerHTML,'');
  assert(!el('impact').hidden);assert.match(detail(),/U1\.3/);assert.match(detail(),/R1\.2/);
  assert.match(detail(),/SDA · L6/);assert.match(detail(),/GND · L23/);
  hit('trace',{rel:'gained'});assert.match(detail(),/J1\.2/);assert.match(detail(),/U1\.1/);
  hit('trace',{save:'one'});
  assert.equal(downloaded,'boarddelta-pin.json');
  let record=JSON.parse(await blob.text());
  assert.deepEqual(Object.values(record.relations).map(list=>list.length),[2,2,0]);
  hit('trace',{go:'0'});assert.equal(el('ref').value,'J1');assert.equal(el('pad').value,'2');
  hit('list',{row:'1'});assert.equal(el('pad').value,'3');
  sample('planned');assert(el('trace').hidden);assert.match(el('verdict').innerHTML,/与预期清单一致/);
  sample('rename');lookup('J1','3','head');assert.match(detail(),/I2C_D/);assert.match(detail(),/仍在同网 2/);
  lookup('nonexistent','1');assert.match(detail(),/未找到/);
  sample('missing');assert.match(detail(),/无记录/);assert.match(el('meaning').textContent,/缺失/);
  sample('swapped');assert.match(detail(),/SDA/);
  el('reset').onclick();assert(el('impact').hidden);assert.equal(detail(),'');
  const ex=require('./cases');
  await upload(0,ex.base);await upload(1,ex.extra);await upload(2,JSON.stringify(ex.intent));
  assert.match(el('verdict').innerHTML,/已匹配 1/);
  await upload(1,ex.extra.replace(/"GND"(?=\}\|\s*$)/,'"<unsafe>"'));
  assert(!detail().includes('<unsafe>'));assert.match(detail(),/&lt;unsafe&gt;/);
  await upload(1,'invalid');assert(el('impact').hidden);assert(el('sheet').hidden);
  function fixture(m){
    const lines=[ex.base.split('\n')[0],'{"type":"COMPONENT","id":"k","ticket":1}||{"attrs":{"Designator":"Q3"}}|'];
    for(let i=0;i<24;i++){
      const head=JSON.stringify({type:'PAD_NET',ticket:1,id:JSON.stringify(['PAD_NET','k',i,'x'+i])});
      lines.push(head+'||'+JSON.stringify({padNet:m&&i===0?'B':'A'})+'|')
    }
    return lines.join('\n')
  }
  el('reset').onclick();await upload(0,fixture(false));await upload(1,fixture(true));
  lookup('Q3','0');assert.match(detail(),/1–8 \/ 23/);
  hit('trace',{nav:'next'});assert.match(detail(),/9–16 \/ 23/);
  hit('trace',{save:'one'});record=JSON.parse(await blob.text());
  assert.equal(record.relations.lost.length,23);
  el('later').onclick();assert.equal(el('range').textContent,'11–20 / 24');
  el('out').onclick();assert.equal(JSON.parse(await blob.text()).impact.lostPairs,23);
  console.log('ok bundled UI logic: demo, lookup, trace, upload, escaping, errors, paging, export');
})().catch(e=>{console.error(e);process.exitCode=1});

