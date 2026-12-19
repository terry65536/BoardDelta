'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const b=require('./core'),e=require('./cases'),go=(s,rule)=>b.compare(e.base,s,rule);
const test=(name,fn)=>{fn();console.log('ok',name)};
test('same board',()=>assert.equal(go(e.base).status,'match'));
test('only scoped change',()=>assert.equal(go(e.planned,e.intent).status,'match'));
test('permit cannot conceal extra pad',()=>{
  const r=go(e.extra,e.intent);
  assert.equal(r.pending,1);assert.equal(r.rows[1].label,'J1.3');assert.equal(r.rows[1].dst,23);
  assert.equal(r.rows[1].after,'GND');
});
test('unfulfilled permit',()=>assert.equal(go(e.base,e.intent).missing.length,1));
test('same set rename',()=>{
  const r=go(e.rename);assert.equal(r.rows.length,1);assert.equal(r.rows[0].count,3);
  assert.equal(r.rows[0].kind,'net_name');assert.equal(go(e.rename,b.contract(r)).status,'match');
});
test('deleted pad log',()=>assert.equal(go(e.missing).rows[0].kind,'pad'));
test('swap is not a rename',()=>assert.deepEqual(go(e.swapped).rows.map(x=>x.kind),['pin','pin']));
test('stale ticket ignored',()=>assert.equal(go(e.extra+'\n'+e.base,e.intent).pending,1));
test('same ticket conflict',()=>assert.throws(()=>go(e.base+'\n'+e.base.replace('4.7k','51k')),/冲突/));
test('duplicate permission rejected',()=>assert.throws(()=>go(e.planned,{...e.intent,changes:e.intent.changes.concat(e.intent.changes)})));
test('wrong board, truncated, no pcb',()=>{
  for(const bad of [e.base.replace('bd-example','other'),e.base.slice(0,-4),''])assert.throws(()=>go(bad))
});
test('literal delimiters in values',()=>assert.equal(go(e.base.replace('4.7k','4||7')).rows.length,1));
test('isolated footprint doc',()=>{
  const head='{"type":"DOCHEAD"}||{"docType":"FOOTPRINT","uuid":"zzz"}|\n';
  assert.equal(go(head+e.base.split('\n')[1]+'\n'+e.base).rows.length,0);
});
test('full net label exchange',()=>{
  const r=go(e.base.replace(/"SDA"|"SCL"/g,m=>m==='"SDA"'?'"SCL"':'"SDA"'));
  assert.deepEqual(r.rows.map(x=>x.kind),['net_reuse','net_reuse'])
});
test('bundle fixtures',()=>{
  const folder=path.join(__dirname,'samples');
  fs.mkdirSync(folder,{recursive:true});
  for(const [k,v]of Object.entries(e)){
    const f=path.join(folder,k+(typeof v==='string'?'.epcb2':'.json'));
    const s=typeof v==='string'?v:JSON.stringify(v,null,2);
    if(!fs.existsSync(f))fs.writeFileSync(f,s);
    assert.equal(fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n'),s);
  }
});
if(process.argv[2])test('official board and in-memory mutation',()=>{
  const raw=fs.readFileSync(process.argv[2],'utf8'),v=b.read(raw);
  assert.equal(v.components.size,12);assert.equal(v.pads.size,24);
  assert.equal(b.compare(raw,raw).status,'match');
  const changed=raw.replace(/("type":"PAD_NET".*?"padNet":)"VCC"/,'$1"TEST_NET"');
  const result=b.compare(raw,changed);
  assert.equal(result.pending,1);assert.equal(result.rows[0].after,'TEST_NET');console.log(result.rows[0].label)
});
