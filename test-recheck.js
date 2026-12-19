'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process'),{test}=require('node:test');
const bom=require('./bom'),c=require('./bom-cases'),load=require('./recheck-open');
const {compare}=require('./bom-recheck'),book=require('./xlsx');
const s=c.sample('located'),project=bom.prepare(s.files),f=c.files;
const file=t=>path.join(__dirname,'samples',t),files=s.files.map(t=>file(t.name));
const audit=(data,opts)=>project.reconcile(data,opts);
const update=(data,from,to)=>({...data,raw:data.raw.replace(from,to)});
const find=(r,ref)=>r.report.items.find(t=>t.ref===ref);
const sheet=k=>book.openSync('Orbit.xlsx',fs.readFileSync(file('Orbit.xlsx'))).sheet(k).select(5);
const example=load([]);
test('demo and CLI fixture agree, 7 outstanding to 3 with one newly broken part',()=>{
  const r=example.report;
  assert.deepEqual(load([file('Orbit-review.csv'),file('Orbit-revised.csv'),...files]).report,r);
  assert.equal(r.status,'review');
  assert.deepEqual(r.summary,{before:7,after:3,attention:8,resolved:5,
    counts:{introduced:1,changed:1,persisting:1,unpaired:0,corrected:4,removed:1,stable:2}});
  assert.equal(find(example,'U1').kind,'introduced');
  assert.equal(find(example,'R8').kind,'removed');
  assert.equal(find(example,'D1').kind,'corrected');
  assert.deepEqual(find(example,'R3').changedFields,['qty','sku']);
  assert.equal(example.query({index:0}).before.records[0].values.sku,'P-8812');
  assert.equal(example.query({index:0}).after.records[0].values.sku,'P-8802');
  assert.equal(example.query({index:1}).after.location.side,'bottom');
});
test('Excel sheet pair, Excel to CSV, reordered columns and equivalent group spellings',()=>{
  const x=file('Orbit.xlsx');
  const d=load([x,x,'--old-sheet=试产复核','--old-header=5','--sheet=已校正','--header=5',...files]);
  assert.equal(d.report.status,'match');
  assert.equal(d.report.summary.counts.corrected,6);assert.equal(d.report.summary.counts.removed,1);
  const e=d.query({index:find(d,'C1').index});
  assert.equal(e.before.records[0].addresses.sku,'D6');
  assert.equal(e.before.records[0].values.sku,'C-0410');assert.equal(e.after.records[0].values.sku,'C-0421');
  const mixed=load([x,file('Orbit-revised.csv'),'--old-sheet=试产复核',...files]);
  assert.deepEqual(mixed.report.items,example.report.items);
  const reverse=f.clean.raw.trim().split('\n').map(s=>s.split('\t').reverse().join('\t'));
  const another={name:'shift.tsv',raw:[reverse[0],...reverse.slice(1).reverse()].join('\n').replace('R1-R3','R3、R1、R2')};
  const unchanged=compare(audit(f.clean),audit(another));
  assert.equal(unchanged.report.summary.counts.stable,9);assert.equal(unchanged.report.summary.attention,0);
  assert.equal(unchanged.report.status,'match');
  assert.throws(()=>load([x,x,'--old-sheet=试产复核','--sheet=需核实公式',...files]),/含公式/);
});
test('same project instance and exact variant required even for matching board names',()=>{
  const a=audit(f.errors),b=bom.prepare(c.sample('located').files).reconcile(f.clean);
  assert.throws(()=>compare(a,b),/同一份工程快照/);
  assert.throws(()=>compare({report:a.report},{report:b.report}),/工程快照/);
  assert.throws(()=>compare(a,audit(f.clean,{variant:'v-port'})),/装配方案不同/);
  const plan=load([file('Orbit-review.csv'),file('Orbit-clean.tsv'),'--variant=v-port',...files]);
  assert.equal(plan.report.before.variant.uuid,plan.report.after.variant.uuid);
  assert.equal(plan.report.status,'review');
});
test('cannot hide a difference by dropping optional columns, custom column order is supported',()=>{
  const narrowed=audit(f.clean,{columns:{mpn:-1}});
  assert.throws(()=>compare(audit(f.errors),narrowed),/制造商料号/);
  assert.throws(()=>compare(narrowed,audit(f.clean)),/制造商料号/);
  assert.throws(()=>compare(audit(f.clean),audit(f.clean,{columns:{value:-1,pkg:-1}})),/标称值、封装/);
  const a=load([file('Manual.csv'),file('Orbit.xlsx'),'--old-map=ref=1,qty=2,sku=3','--sheet=自定义列','--header=5','--map=ref=2,qty=3,sku=4',...files]);
  assert.equal(a.report.status,'match');assert.equal(a.report.summary.counts.stable,9);
});
test('same kind but different wrong value, reordered duplicate rows, repeat counts, group splits',()=>{
  const a=audit(f.errors),b=audit(update(f.errors,'C-0410','C-0411'));
  assert.equal(find(compare(a,b),'C1').kind,'changed');
  const repeat=update(f.errors,'J-1120','DIFFERENT');
  const rows=repeat.raw.trim().split('\n');
  const reordered={name:'reorder.csv',raw:[rows[0],...rows.slice(1).reverse()].join('\n')};
  const r=compare(audit(repeat),audit(reordered));
  assert.equal(find(r,'J1').kind,'persisting');assert.equal(r.report.summary.counts.persisting,7);
  const more=audit({name:'more.csv',raw:f.errors.raw+rows[2]+'\n'});
  assert.equal(find(compare(a,more),'J1').kind,'changed');
  const groups=update(f.clean,'R1-R3\t3\tR-2100\tRES-10K\t10kΩ\tR0603',
    ['R2','R3','R1'].map(ref=>ref+'\t1\tR-2100\tRES-10K\t10kΩ\tR0603').join('\n'));
  const moved=compare(audit(f.clean),audit(groups));
  assert.equal(moved.report.summary.attention,0);
  assert.equal(moved.report.status,'match');
});
test('unidentified, partly parsed and uncovered records cannot silently close',()=>{
  const broken={name:'unknown.tsv',raw:f.clean.raw+'???\t1\tR-2100\tRES-10K\t10kΩ\tR0603\n'};
  const d=compare(audit(broken),audit(f.clean));
  assert.equal(d.report.summary.counts.unpaired,1);assert.equal(d.report.status,'review');
  assert.equal(d.report.after.status,'match');
  assert.equal(d.report.summary.resolved,0);
  const two=compare(audit(broken),audit(broken));
  assert.equal(two.report.summary.counts.unpaired,2);
  const mixed=compare(audit(update(f.clean,'C1\t','C1 ???\t')),audit(f.clean));
  assert.equal(mixed.report.status,'review');assert.match(mixed.report.notes.join(''),/位号解析不完整/);
  const partial=bom.prepare(s.files.filter(t=>!t.name.endsWith('.eprj3')));
  const p=compare(partial.reconcile(f.errors),partial.reconcile(f.clean));
  assert.equal(find(p,'R8').kind,'unpaired');
  assert.equal(p.report.summary.counts.removed,0);assert.equal(p.report.status,'review');
});
test('dual evidence paging, removed entries, empty pages and invalid query rejection',()=>{
  const a=example,dup=find(a,'J1'),e=a.query({index:dup.index,limit:1});
  assert.equal(e.before.records[0].line,3);assert.equal(e.after.records[0].line,4);
  assert.equal(e.before.nextOffset,1);assert.equal(e.after.nextOffset,1);
  const page=a.query({index:dup.index,offset:1,limit:1});
  assert.equal(page.before.records[0].line,7);assert.equal(page.after.records[0].line,9);
  assert.equal(page.after.nextOffset,null);
  assert.equal(a.query({index:find(a,'R8').index}).after,null);
  assert.equal(a.query({scope:'all',offset:10}).items.length,0);
  assert.equal(a.query({scope:'stable'}).total,2);assert.equal(a.query({ref:'u1'}).total,0);
  for(const q of [{scope:'bad'},{offset:-1},{limit:51},{index:-1},{ref:' '},{ref:'U1',index:0},{scope:'all',index:0}])
    assert.throws(()=>a.query(q));
});
test('10,000 designators on one row, bounded last page and one retained issue',()=>{
  const many={name:'many.tsv',raw:f.clean.raw+'X1-X10000\t10000\tX\tP\tV\tF\n'};
  const one={name:'one.tsv',raw:f.clean.raw+'X5000\t1\tX\tP\tV\tF\n'};
  const a=compare(audit(many),audit(one));
  assert.equal(a.report.summary.before,10000);assert.equal(a.report.summary.after,1);
  assert.equal(a.report.summary.counts.removed,9999);assert.equal(a.report.summary.counts.changed,1);
  const page=a.query({scope:'removed',offset:9998,limit:20});
  assert.equal(page.items.length,1);assert.equal(page.items[0].ref,'X10000');assert.equal(page.nextOffset,null);
});
test('CLI codes and host config preserve independent worksheet flags',()=>{
  const run=(cmd,args)=>spawnSync(process.execPath,[path.join(__dirname,cmd),'--recheck',...args],{encoding:'utf8'});
  const x=file('Orbit.xlsx'),args=[x,x,'--old-sheet=试产复核','--old-header=5','--sheet=已校正','--header=5',...files];
  assert.equal(run('cli.js',args).status,0);assert.equal(run('cli.js',[]).status,1);
  assert.equal(run('cli.js',[x,x,...files]).status,2);
  assert.equal(run('cli.js',[...args,'--old-variant=x']).status,2);
  assert.deepEqual(JSON.parse(run('config.js',args).stdout).mcpServers.boarddelta.args.slice(1),['--recheck',...args]);
});
if(process.argv[2])test('reference project with synthetic six-part error and repaired workbook',()=>{
  const root=path.resolve(process.argv[2]),pr=bom.prepare(require('./cross-open').inputFiles([root],true));
  const edited={name:'another.csv',raw:f.example.raw.replace('C2107912','OTHER')};
  const excel=book.openSync('Reference-test.xlsx',fs.readFileSync(file('Reference-test.xlsx'))).sheet().select();
  const d=compare(pr.reconcile(edited),pr.reconcile(excel));
  assert.equal(d.report.status,'match');
  assert.deepEqual(d.query().items.map(t=>t.ref),['R1','R2','R3','R4','R5','R6']);
  assert.equal(d.report.summary.counts.corrected,6);
  assert.equal(d.query({index:0}).after.records[0].addresses.sku,'D9');
  const plan={variant:'1842c2217a907ee6'};
  const variant=compare(pr.reconcile(edited,plan),pr.reconcile(excel,plan));
  assert.equal(variant.report.status,'review');assert.equal(variant.report.summary.after,2);
});
