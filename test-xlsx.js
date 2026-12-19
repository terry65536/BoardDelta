'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {test}=require('node:test'),{spawnSync}=require('node:child_process');
const book=require('./xlsx'),archive=require('./xlsx-archive'),xml=require('./xlsx-xml'),open=require('./bom-open');
const file=name=>path.join(__dirname,'samples',name);
const inputs=['Orbit.eprj3','Aligned.epcb2','V-Power.esch2','V-Logic.esch2'].map(file);
const sample='Orbit.xlsx',checks='Workbook-checks.xlsx';
const load=name=>book.openSync(name,fs.readFileSync(file(name)));
const probe=(sheet,...options)=>open([file(checks),'--sheet='+sheet,...options,...inputs]);
const orbit=(...opts)=>open([file(sample),...opts,...inputs]);
test('two worksheets, sparse physical coordinates, cell evidence, CSV parity',()=>{
  const actual=orbit('--sheet=试产复核'),csv=open([file('Orbit-review.csv'),...inputs]);
  assert.deepEqual(actual.report.summary,csv.report.summary);
  assert.deepEqual(actual.report.items,csv.report.items);
  assert.deepEqual(actual.report.lines.map(t=>t.values),csv.report.lines.map(t=>t.values));
  assert.deepEqual(actual.report.lines.map(t=>t.line),[6,8,9,10,11,12,13]);
  assert.equal(actual.report.source.header,5);
  assert.equal(actual.report.source.sheet,'试产复核');
  assert.equal(actual.report.source.columns.sku,3);
  assert.equal(actual.evidence(0).records[0].addresses.sku,'D6');
  assert.equal(actual.report.lines[2].addresses.qty,'C9');
  assert.deepEqual(actual.query({scope:'duplicate'}).items[0].lines,[8,12]);
  assert.equal(orbit('--sheet=已校正').report.status,'match');
  assert.equal(orbit('--sheet=已校正','--variant=v-port',file('Orbit.evar')).report.status,'review');
  assert.equal(orbit('--sheet=自定义列','--header=5','--map=ref=2,qty=3,sku=4').report.status,'match');
});
test('ambiguous sheets, missing or repeated header, stale and invalid options',()=>{
  assert.throws(()=>orbit(),/工作表/);
  assert.throws(()=>orbit('--sheet=已校正','--sheet=试产复核'),/一个有效工作表/);
  assert.throws(()=>orbit('--sheet=空'),/试产复核/);
  assert.throws(()=>orbit('--sheet=已校正','--header=7'),/为空/);
  assert.throws(()=>orbit('--sheet=已校正','--header=0'),/表头/);
  assert.throws(()=>orbit('--sheet=已校正','--header=5','--header=6'),/表头/);
  assert.throws(()=>orbit('--sheet=自定义列'),/表头/);
  assert.throws(()=>probe('重复表头'),/不唯一/);
  assert.throws(()=>probe('隐藏工作表'),/工作表/);
  assert.throws(()=>open([file('Orbit-review.csv'),'--header=1',...inputs]),/仅适用于/);
});
test('rich strings, entity decoding, numeric zero mask, literal leading zeroes, AA column',()=>{
  const t=load(checks).sheet('编号格式').select();
  assert.equal(t.headers[1],'位号');
  assert.equal(t.rows[0].cells[3],'000007');
  assert.equal(t.rows[1].cells[3],'000007');
  assert.equal(t.rows[2].cells[3],'A&<B> "4"');
  assert.equal(t.rows[0].cells[26],'跨列');
  assert.equal(book.column(26),'AA');
  assert.equal(book.column(127),'DX');
  assert.equal(probe('编号格式','--map=sku=27').report.lines[0].addresses.sku,'AA6');
});
test('cached formulas never pass as static values, ignored columns remain unmapped',()=>{
  const raw=archive(fs.readFileSync(file(checks))).get('xl/worksheets/sheet2.xml');
  assert.match(raw,/<f>1<\/f><v>1<\/v>/);
  assert.throws(()=>probe('缓存公式'),/C6 含公式/);
  assert.throws(()=>open([file('Range-check.xlsx'),...inputs]),/A6:C8 含跨格公式/);
  assert.throws(()=>orbit('--sheet=需核实公式'),/C6 含公式/);
  const safe=probe('备注公式').report;
  assert.equal(safe.status,'match');
  assert(!JSON.stringify(safe).includes('含公式'));
  assert.throws(()=>probe('备注公式','--map=sku=8'),/H6 含公式/);
});
test('hidden rows included for review, unsafe mapped cell formats and merges refused',()=>{
  const s=probe('隐藏行').report;
  assert.equal(s.status,'review');assert.equal(s.summary.counts.blocked,1);
  assert.equal(s.summary.matched,7);assert.equal(s.lines[0].line,6);
  assert.match(s.lines[0].warnings.join(','),/隐藏/);
  assert.throws(()=>probe('日期'),/D6 日期/);
  assert.throws(()=>probe('合并行'),/D6:D8/);
  assert.throws(()=>probe('长编号'),/D6 指数/);
  assert.throws(()=>probe('错误值'),/D6 含错误值/);
});
test('same worksheet through Web DecompressionStream and Node zlib',async()=>{
  for(const name of [sample,checks,'Reference-test.xlsx']){
    const a=load(name),b=await book.open(name,fs.readFileSync(file(name)));
    assert.deepEqual(a.names,b.names);
    for(const key of a.names){
      const current=await b.sheet(key),expected=a.sheet(key);
      assert.deepEqual(current.preview,expected.preview);
      assert.deepEqual(current.select(5).rows,expected.select(5).rows);
    }
  }
});
test('bounded ZIP, bad CRC, malformed XML, DTD and unknown entity are rejected',()=>{
  assert.throws(()=>book.openSync('legacy.xls',Buffer.alloc(0)),/xlsx/);
  assert.throws(()=>loadBad(Buffer.alloc(8388609)),/8 MiB/);
  const buf=fs.readFileSync(file(sample));
  assert.throws(()=>loadBad(buf.subarray(0,buf.length-3)),/未加密/);
  function loadBad(b){book.openSync(sample,b)}
  const tail=buf.lastIndexOf(Buffer.from([80,75,5,6]));
  let p=buf.readUInt32LE(tail+16);
  while(p<tail){
    const size=buf.readUInt16LE(p+28);
    if(buf.toString('utf8',p+46,p+46+size)==='xl/workbook.xml')break;
    p+=46+size+buf.readUInt16LE(p+30)+buf.readUInt16LE(p+32);
  }
  assert(p<tail);
  const corrupt=Buffer.from(buf);corrupt[p+16]^=1;
  assert.throws(()=>loadBad(corrupt),/校验/);
  const huge=Buffer.from(buf);huge.writeUInt32LE(16777217,p+24);
  assert.throws(()=>loadBad(huge),/16 MiB/);
  for(const bad of ['<!DOCTYPE a><a/>','<a>&unknown;</a>','<a><b></a>','<a x="1" x="2"/>','<a/><a/>']){
    assert.throws(()=>xml(bad,'a',()=>{}),/XML/);
  }
});
test('CLI status and config preserve worksheet, header and mapping arguments',()=>{
  const args=['--bom',file(sample),'--sheet=自定义列','--header=5','--map=ref=2,qty=3,sku=4',...inputs];
  const run=(cmd,args)=>spawnSync(process.execPath,[path.join(__dirname,cmd),...args],{encoding:'utf8'});
  const cfg=JSON.parse(run('config.js',args).stdout);
  assert.deepEqual(cfg.mcpServers.boarddelta.args.slice(1),args);
  assert.equal(run('cli.js',args).status,0);
  assert.equal(run('cli.js',['--bom',file(sample),'--sheet=试产复核',...inputs]).status,1);
  const invalid=run('cli.js',['--bom',file(sample),'--sheet=需核实公式',...inputs]);
  assert.equal(invalid.status,2);assert.match(JSON.parse(invalid.stderr).message,/C6/);
});
if(process.argv[2])test('transcribed XLSX against reference board: 12 matches, variant blocks 2',()=>{
  const project=path.resolve(process.argv[2]);
  for(const extra of [[],['--variant=1842c2217a907ee6']]){
    const a=open([file('Reference-test.xlsx'),...extra,project]).report;
    const b=open([file('Reference-test.csv'),...extra,project]).report;
    assert.deepEqual(a.summary,b.summary);
    assert.deepEqual(a.items,b.items);
    assert.equal(a.summary.matched,extra.length?10:12);
    assert.equal(a.summary.counts.blocked,extra.length?2:0);
    assert.equal(a.source.sheet,'参考工程');
    assert.equal(a.lines[2].addresses.sku,'D9');
  }
});
