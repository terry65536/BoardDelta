'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const tab=require('./bom-table'),bom=require('./bom'),c=require('./bom-cases'),open=require('./bom-open');
const {row,document:doc}=require('./cross-cases');
const s=c.sample(),base=bom.prepare(s.files);
const test=(name,f)=>{f();console.log('ok',name)};
const table=(raw,name='parts.csv')=>({name,raw});
const run=raw=>base.reconcile(table(raw));
const file=f=>path.join(__dirname,'samples',f);
const find=(a,ref)=>a.report.items.find(t=>t.ref===ref);
test('case files, reference list vs quantity, duplicates across lines, missing and extra',()=>{
  const a=base.reconcile(s.table),r=a.report;
  assert.equal(r.status,'review');
  assert.deepEqual(r.summary.counts,{part:1,missing:1,extra:1,duplicate:1,quantity:3,blocked:0,excluded:1,ok:2});
  assert.equal(r.summary.quantityRows,1);assert.equal(r.summary.review,7);
  assert.deepEqual(find(a,'C1').diff,['sku','mpn','value']);
  assert.equal(find(a,'R8').kind,'extra');assert.equal(find(a,'D1').kind,'missing');
  assert.match(a.lineAt(0,'sku').body,/C-0421/);
  assert.deepEqual(a.evidence(find(a,'J1').index).records.map(t=>t.line),[3,7]);
  assert.equal(a.query({scope:'all',limit:2}).nextOffset,2);
  assert.equal(a.query({scope:'quantity',offset:2}).items[0].ref,'R3');
  assert.equal(a.query({ref:'r1'}).total,0);
  assert.equal(a.query({index:0}).records[0].values.sku,'C-0410');
  for(const req of [{scope:'bad'},{scope:'rows',ref:'C1'},{index:1,ref:'x'},{limit:51},{offset:-2},{index:99}])assert.throws(()=>a.query(req));
  for(const p of Object.values(c.files))assert.equal(fs.readFileSync(file(p.name),'utf8').replace(/\r\n/g,'\n'),p.raw);
  assert.deepEqual(open([]).report,r);
  assert.equal(base.reconcile(c.files.clean).report.status,'match');
});
test('CSV quoting, CRLF, physical multiline offsets, literal part IDs, UTF-8 BOM, custom mapping, invalid files',()=>{
  const text='\uFEFFRef Des;QTY;LCSC Part #;Memo\r\n\r\n"R1; R2";2;000072;"two ""words""\r\non two lines"\r\nR3;1;R-2100;=1+2\r\n';
  const t=tab.parse(table(text));
  assert.deepEqual(t.rows.map(r=>[r.line,r.end]),[[3,4],[5,5]]);
  assert.equal(t.rows[0].cells[3],'two "words"\non two lines');
  assert.equal(t.rows[1].cells[3],'=1+2');
  assert.equal(base.reconcile(t).report.lines[0].values.sku,'000072');
  const amb='Ref,Qty,MPN,Manufacturer Part\nC1,1,test,CAP-100N';
  assert.throws(()=>run(amb),/多个/);
  assert.throws(()=>base.reconcile(c.files.custom),/位号/);
  assert.equal(base.reconcile(c.files.custom,{columns:{ref:0,qty:1,sku:2}}).report.status,'match');
  assert.throws(()=>base.reconcile(c.files.custom,{columns:{ref:0,qty:0,sku:2}}),/同一列/);
  for(const bad of ['A,B\n1,2','Ref,Qty,MPN\nC1,1','Ref,Qty,MPN\n"C1,1,mpn','Ref,Qty,MPN','Ref,Qty\nC1,1','a\0b','Ref,Qty,MPN\nC1,"1"x,A'])assert.throws(()=>run(bad));
  assert.throws(()=>tab.parse(table(text,'a.xlsx')));
  assert.throws(()=>open([file('Orbit-review.csv')]));
});
test('defensive expansion, duplicates inside a row, explicit exclusion, non-integral quantities and DNP',()=>{
  assert.deepEqual(tab.expand('R01-R03; C2~4，U1 U2、D1').refs,['R01','R02','R03','C2','C3','C4','U1','U2','D1']);
  for(const t of ['R1-C2','R5-R2','R1-R99999','R01-R3','??','R001-R0002'])assert.equal(tab.expand(t).errors.length,1);
  const dup=run('Ref,Quantity,MPN\n"R1,R1",2,RES-10K\nC1,0.5,CAP-100N\n,1,unknown');
  const mixed=run('Ref,Quantity,MPN\nC1,1,CAP-100N\nC1,1,OLD');
  assert.deepEqual(find(mixed,'C1').discrepancies,[{index:1,fields:['mpn']}]);
  assert.equal(find(dup,'R1').kind,'duplicate');assert.equal(dup.report.summary.quantityRows,3);
  assert.equal(find(dup,null).kind,'blocked');
  const dnp=run('Ref,Quantity,MPN,DNP\nC1,1,CAP-100N,yes\nU1,1,REG-33,no');
  assert.equal(find(dnp,'C1').kind,'blocked');assert.equal(find(dnp,'U1').kind,'ok');
  const files=c.sample().files;
  files[2].raw+=doc('SCH_PAGE','power')+row('ATTR','flag',{parentId:'s0',key:'Add into BOM',value:'no'},700);
  const b=bom.prepare(files);
  assert.equal(find(b.reconcile(c.files.clean),'C1').kind,'blocked');
  const omit=b.reconcile(table(c.files.clean.raw.split('\n').filter(l=>!l.startsWith('C1')).join('\n'),'small.tsv'));
  assert.equal(find(omit,'C1').kind,'excluded');assert.equal(omit.report.status,'match');
});
test('per-plan overrides, no fallbacks for unresolved replacements or missing page coverage',()=>{
  const a=base.reconcile(c.files.clean,{variant:'v-port'});
  assert.equal(a.report.summary.counts.blocked,2);
  assert.deepEqual(a.report.items.filter(t=>t.kind==='part').map(t=>t.ref),['R1','R2']);
  const ev=a.evidence(find(a,'U2').index);
  assert.equal(ev.project[0].fields.mpn,null);
  assert.match(a.lineAt(find(a,'R1').index,'sku').body,/R-2470/);
  const b=base.reconcile(c.files.clean,{variant:'v-lab'});
  assert.deepEqual(b.report.items.filter(t=>t.kind==='part').map(t=>t.ref),['R1','R3']);
  assert.throws(()=>base.reconcile(c.files.clean,{variant:'other'}),/UUID/);
  const partial=bom.prepare(s.files.slice(1)).reconcile(s.table);
  assert.equal(find(partial,'R8').kind,'blocked');
  assert.equal(partial.report.status,'review');
  assert.equal(bom.prepare(s.files.slice(1)).reconcile(c.files.clean).report.status,'review');
  const args=s.files.map(t=>file(t.name));
  assert.deepEqual(open([file('Orbit-clean.tsv'),'--variant=v-port',...args]).report,a.report);
  assert.equal(open([file('Manual.csv'),'--map=ref=1,qty=2,sku=3',...args]).report.status,'match');
});
test('350 randomized mutations on generated BOM groups isolate all and only the intended references',()=>{
  let seed=17;
  const pick=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>5)%n;
  for(let i=0;i<350;i++){
    const rows=c.files.clean.raw.trim().split('\n').map(l=>l.split('\t'));
    const index=1+pick(6),col=2+pick(4);
    rows[index][col]='changed-'+i;
    const affected=[[],['C1'],['D1'],['J1'],['R1','R2','R3'],['U1'],['U2']][index];
    const data=table([rows[0],...rows.slice(1).reverse()].map(a=>a.join('\t')).join('\r\n'),'x.tsv');
    const r=base.reconcile(data).report;
    assert.deepEqual(r.items.filter(t=>t.kind==='part').map(t=>t.ref),affected);
    assert.equal(r.summary.review,affected.length);
  }
});
test('2000 additional components on one range, bounded queries, last evidence and no duplicate lines',()=>{
  const f=c.sample().files;
  f[2].raw+=doc('SCH_PAGE','power');
  for(let n=1;n<=2000;n++){
    const t=row('COMPONENT','part-'+n,{attrs:{Device:'r10',Designator:'X'+n,'Unique ID':'x'+n}});
    f[1].raw+=t;f[2].raw+=t;
  }
  const a=bom.prepare(f).reconcile(table(c.files.clean.raw+'X1-X2000\t2000\tR-2100\tRES-10K\t10kΩ\tR0603\n','large.tsv'));
  assert.equal(a.report.status,'match');assert.equal(a.report.summary.matched,2008);assert.equal(a.report.lines.length,7);
  const last=a.query({scope:'ok',offset:2000,limit:10});assert.equal(last.items.at(-1).ref,'X2000');assert.equal(last.nextOffset,null);
});
if(process.argv[2])test('official engineering snapshot and manually transcribed reference BOM, separated from actual exports',()=>{
  const root=path.resolve(process.argv[2]),a=open([file('Reference-test.csv'),root]);
  assert.equal(a.report.status,'match');assert.equal(a.report.summary.matched,12);
  assert.equal(a.report.definitions.find(t=>t.ref==='C1').footprint.line,240);
  assert.match(a.lineAt(0,'sku').body,/C2176712/);
  const proj=bom.prepare(require('./cross-open').inputFiles([root],true));
  const changed=proj.reconcile(table(c.files.example.raw.replace('C2107912','WRONG-SKU')));
  assert.deepEqual(changed.report.items.filter(t=>t.kind==='part').map(t=>t.ref),['R1','R2','R3','R4','R5','R6']);
  assert.equal(changed.report.lines.length,3);
  const selected=proj.reconcile(c.files.example,{variant:proj.plans[0].uuid});
  assert.equal(selected.report.summary.matched,10);
  assert.deepEqual(selected.report.items.filter(t=>t.kind==='blocked').map(t=>t.ref),['R1','R2']);
  console.log('Reference: 12/12, one SKU edit affects R1–R6, Variant1 with missing definitions blocks R1 and R2.');
});
