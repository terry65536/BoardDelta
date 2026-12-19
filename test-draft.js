'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{test}=require('node:test');
const {spawnSync}=require('node:child_process');
const bom=require('./bom'),cases=require('./bom-cases'),open=require('./draft-open');
const excel=require('./draft-xlsx'),xlsx=require('./xlsx'),archive=require('./xlsx-archive');
const {parameters}=require('./bom-draft'),{row,document:doc}=require('./cross-cases');
const sample=()=>cases.sample('located').files,base=bom.prepare(sample());
const args=['--boards=10','--spare=5'],batch={boards:10,spare:5};
const files=sample().map(x=>path.join(__dirname,'samples',x.name));
function modify(from,to){
  return bom.prepare(sample().map(t=>({...t,raw:t.raw.replaceAll(from,to)})));
}
test('draft built without a BOM, exact groups, excluded items, source trace and file parity',()=>{
  const d=base.draft(batch),s=d.report.summary;
  assert.deepEqual(open([...args,...files]).report,d.report);
  assert.equal(d.report.status,'ready');
  assert.deepEqual(s,{records:9,groups:6,parts:8,net:80,spare:7,total:87,blocked:0,excluded:1,implicit:8});
  assert.equal(d.query({scope:'excluded'}).items[0].ref,'TP1');
  const group=d.query().items[3];
  assert.deepEqual(group.refs,['R1','R2','R3']);
  assert.deepEqual([group.perBoard,group.net,group.spare,group.total],[3,30,2,32]);
  const r=d.query({group:3,offset:1,limit:1});
  assert.equal(r.items[0].ref,'R2');assert.equal(r.items[0].pcb.line,30);
  assert.equal(r.items[0].fields.sku.line,6);assert.equal(r.nextOffset,2);
  assert.equal(d.query({scope:'blocked'}).total,0);
  base.reconcile(cases.files.errors);
  assert.deepEqual(base.draft(batch).report,d.report);
});
test('round once per material, including fractional percentages and exact whole-piece boundaries',()=>{
  assert.deepEqual(parameters(),{boards:1,spare:0,basisPoints:0});
  assert.equal(base.draft().report.summary.total,8);
  assert.equal(base.draft({boards:20,spare:'5.00'}).report.summary.total,168);
  for(const n of [1,5,17,100,10000,100000]){
    for(const rate of [0,1,5,10,33,101,1275,5000,9999,10000]){
      const r=base.draft({boards:n,spare:rate/100}).report;
      const expected=r.groups.reduce((s,g)=>s+Number((BigInt(g.perBoard*n*rate)+9999n)/10000n),0);
      assert.equal(r.summary.spare,expected);assert.equal(r.summary.total,8*n+expected);
    }
  }
  for(const boards of [-1,0,1.2,'01','',null,'1e1',100001])assert.throws(()=>base.draft({boards}),/板数/);
  for(const spare of ['1.001','abc','',100.01,-1,null,Infinity])assert.throws(()=>base.draft({spare}),/比例/);
});
test('unknown overrides never inherit a base SKU, valid replacements group under the target SKU',()=>{
  const d=base.draft({...batch,variant:'v-port'});
  assert.equal(d.report.status,'review');assert.equal(d.report.summary.parts,6);
  assert.deepEqual(d.query({scope:'blocked'}).items.map(t=>[t.ref,t.values.sku]),[['C1',''],['U2','']]);
  assert.deepEqual(d.query().items.find(t=>t.values.sku==='R-2470').refs,['R1','R2']);
  assert.equal(d.query({ref:'R1'}).items[0].override[0].file,'Orbit.evar');
  assert.throws(()=>excel.build(d.report),/暂停/);
  assert.throws(()=>base.draft({variant:'other'}),/变体/);
});
test('same SKU with inconsistent specifications quarantines all implicated items',()=>{
  const d=modify('L-3060','C-0421').draft();
  assert.deepEqual(d.query({scope:'blocked'}).items.map(t=>t.ref),['C1','D1']);
  assert(!d.report.groups.some(x=>x.values.sku==='C-0421'));
  assert.equal(d.report.summary.parts,6);assert.throws(()=>excel.build(d.report));
  const mpnOnly=modify('C-0421','').draft();
  assert.equal(mpnOnly.report.status,'ready');assert.equal(mpnOnly.report.groups[0].values.mpn,'CAP-100N');
  const missing=bom.prepare(sample().map(t=>({...t,raw:t.raw.replaceAll('C-0421','').replaceAll('CAP-100N','')}))).draft();
  assert.equal(missing.report.summary.blocked,1);
  assert.match(missing.query({scope:'blocked'}).items[0].issues.join(''),/均为空/);
});
test('coverage gaps, repeated designators and Add into BOM exclusions are not counted as ready parts',()=>{
  const partial=bom.prepare(sample().filter(t=>!t.name.endsWith('.eprj3'))).draft();
  assert.equal(partial.report.status,'review');assert.throws(()=>excel.build(partial.report));
  const files=sample();
  files[2].raw+=doc('SCH_PAGE','power')+row('ATTR','ignore',{parentId:'s0',key:'Add into BOM',value:'no'},35);
  const no=bom.prepare(files).draft();
  assert.equal(no.report.summary.excluded,2);assert.equal(no.report.summary.parts,7);
  assert.equal(no.query({ref:'C1'}).items[0].kind,'excluded');
  const dupe=modify('"value":"D1"','"value":"C1"').draft();
  assert.equal(dupe.report.status,'review');
  assert(dupe.query({ref:'C1'}).items.every(t=>t.kind==='blocked'));
  assert.throws(()=>excel.build(dupe.report));
});
test('workbook is deterministic, text-safe, and round trip cannot attest to its own source',async()=>{
  for(const sku of ['000007','=1+2','@SOURCE','A&<B> "42"','_x003D_foo','1E30','001-02']){
    const pr=modify('"C-0421"',JSON.stringify(sku)),r=pr.draft(batch).report;
    const bytes=excel.build(r);assert.deepEqual(excel.build(r),bytes);
    const a=xlsx.openSync('draft.xlsx',bytes),b=await xlsx.open('draft.xlsx',bytes);
    assert.deepEqual(a.names,['单板BOM','批量备料','位号来源']);
    const t=a.sheet('单板BOM').select();
    assert.equal(t.rows[0].cells[2],sku);
    assert.deepEqual((await b.sheet('单板BOM')).select().rows,t.rows);
    const read=pr.reconcile(t).report;
    assert.equal(read.summary.matched,8);assert.equal(read.summary.review,0);assert.equal(read.status,'review');
    assert.match(read.notes.join(''),/独立物料表/);
    assert.throws(()=>a.sheet('批量备料').select(),/表头/);
    for(let n=1;n<=3;n++)assert(!/<f[ >]|<hyperlink/.test(archive(bytes).get('xl/worksheets/sheet'+n+'.xml')));
  }
});
test('large group preserves all records and bounded navigation',()=>{
  const files=sample();
  files[2].raw+=doc('SCH_PAGE','power');
  for(let i=1;i<=2000;i++){
    const v=row('COMPONENT','e'+i,{attrs:{Device:'r10',Designator:'X'+i,'Unique ID':'exp-'+i}});
    files[2].raw+=v;files[1].raw+=v;
  }
  const pr=bom.prepare(files),d=pr.draft(batch),g=d.query().items.find(t=>t.values.sku==='R-2100');
  assert.equal(g.perBoard,2003);assert.equal(g.refs.length,6);assert(g.more);
  const end=d.query({group:g.index,offset:2000});
  assert.equal(end.nextOffset,null);assert.equal(end.items.at(-1).ref,'X2000');
  const x=xlsx.openSync('bulk.xlsx',excel.build(d.report)).sheet('单板BOM').select();
  assert.equal(pr.reconcile(x).report.summary.matched,2008);
  for(const q of [{scope:'oops'},{group:0,ref:'X1'},{group:-1},{group:99},{group:0,scope:'all'},{limit:51},{offset:-1},{ref:''}])assert.throws(()=>d.query(q));
});
test('CLI codes, duplicate flag rejection and read-only host arguments',()=>{
  const run=(cmd,params)=>spawnSync(process.execPath,[path.join(__dirname,cmd),'--draft',...params],{encoding:'utf8'});
  assert.equal(run('cli.js',args).status,0);
  assert.equal(run('cli.js',[...args,'--variant=v-port']).status,1);
  for(const bad of ['--boards=2','--spare=0','--qty=0','--output=out.xlsx'])assert.equal(run('cli.js',[...args,bad]).status,2);
  const config=JSON.parse(run('config.js',[...args,...files]).stdout).mcpServers.boarddelta;
  assert.deepEqual(config.args.slice(1),['--draft',...args,...files]);
});
if(process.argv[2])test('reference board, independent hand table parity and incomplete Variant1',()=>{
  const root=path.resolve(process.argv[2]),d=open([...args,root]);
  assert.deepEqual(d.report.summary,{records:12,groups:3,parts:12,net:120,spare:7,total:127,blocked:0,excluded:0,implicit:0});
  const spreadsheet=xlsx.openSync('reference.xlsx',excel.build(d.report));
  const t=spreadsheet.sheet('单板BOM').select();
  const hand=require('./bom-table').parse({name:'Reference-test.csv',raw:fs.readFileSync(path.join(__dirname,'samples/Reference-test.csv'),'utf8')});
  assert.deepEqual(t.rows.map(row=>row.cells.slice(0,6).map((v,i)=>i===0?v.replaceAll(' ',''):v)),
    hand.rows.map(row=>row.cells.map((v,i)=>i===0?require('./bom-table').expand(v).refs.join(','):v)));
  const pr=bom.prepare(require('./cross-open').inputFiles([root]));
  const r=pr.reconcile(t).report;
  assert.equal(r.summary.matched,12);assert.equal(r.summary.review,0);
  const variant=open([...args,'--variant=1842c2217a907ee6',root]);
  assert.deepEqual(variant.query({scope:'blocked'}).items.map(t=>t.ref),['R1','R2']);
  assert.equal(variant.report.summary.parts,10);assert.throws(()=>excel.build(variant.report));
});
