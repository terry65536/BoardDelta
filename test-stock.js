'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const stock=require('./stock'),load=require('./stock-open'),xls=require('./draft-xlsx');
const demo=load([]),r=demo.report,d=r.draft;
const sample=path.join(__dirname,'samples','Orbit-stock.csv');
const raw=fs.readFileSync(sample,'utf8').replace(/\r/g,'').trimEnd();
const table=v=>require('./bom-table').parse({raw:v,name:'check.csv'});
const plan=(v,draft=d)=>stock.plan(draft,table(v)).report;
const item=(r,sku='C-0421')=>r.items.find(x=>x.sku===sku);
const block=(s,re,sku)=>{
  const p=plan(s),x=item(p,sku);
  a.equal(p.status,'review');a.equal(x.kind,'blocked');
  a.match(x.issues.join(' '),re);
  for(const k of ['available','used','gap','buy','extra'])a.equal(x[k],null);
  a.throws(()=>xls.build(d,p),/库存/);
};
a.equal(r.status,'ready');a.deepEqual(plan(raw).summary,r.summary);
a.deepEqual(r.summary,{required:87,evaluated:87,used:58,gap:29,buy:44,extra:15,unknown:0,unusedRows:1,
  counts:{blocked:0,rounded:3,exact:1,covered:2}});
a.ok(!JSON.stringify(r).includes('Z-9999'));
a.deepEqual(item(r,'R-2100').sources.map(x=>[x.line,x.available]),[[5,10],[6,10]]);
a.equal(item(r,'L-3060').buy,0);a.equal(item(r,'P-8812').buy,8);
a.equal(demo.query({scope:'buy'}).total,4);
a.equal(demo.query({index:item(r,'R-2100').index,limit:1}).nextOffset,1);
a.equal(demo.query({scope:'covered'}).total,2);
a.equal(demo.query({sku:'c-0421'}).total,0);
for(const bad of [{scope:'bad'},{offset:-1},{index:9},{index:0,sku:'X'},{limit:90},{sku:''}])a.throws(()=>demo.query(bad));
block(raw.replace('C-0421','c-0421'),/没有匹配/);
block(raw.replace('CAP-100N','CAP-110N'),/制造商/);
block(raw.replace('CAP-100N',''),/制造商/);
block(raw.replace('B03','A03'),/重复/,'R-2100');
block(raw.replace('B03',''),/库位/,'R-2100');
block(raw.replace('1,1,10,5','1,1,2,5'),/不一致/,'R-2100');
block(raw.replace('12,2,2','12,13,2'),/已占用/);
block(raw.replace('2,2,10,5','2,2,10,0'),/包装/);
block(raw.replace('2,2,10,5','2,2,,5'),/起订量/);
for(const invalid of ['','-1','2.4','1e3','9999999999','=12','NaN','+12','０'])
  block(raw.replace('12,2,2',invalid+',2,2'),/账面库存/);
a.equal(item(plan(raw.replace('12,2,2','12,2,20'))).available,0);
const t=table(raw);t.rows[0].hidden=true;
a.equal(item(stock.plan(d,t).report).kind,'blocked');
for(const bad of ['SKU,SKU,库存\nx,x,1','SKU,库存,可用库存\nx,2,2','SKU,可用量,已占用\nx,1,0',
  'SKU,损耗\nx,9','名称,库存\nx,1','SKU,库存\n,1'])a.throws(()=>plan(bad));
const p=plan('SKU\tAvailable\n C-0421 \t0');
a.equal(p.summary.unknown,76);a.equal(item(p).buy,11);a.equal(item(p).pack,1);a.equal(p.source.defaults.length,3);
const mod=structuredClone(d);mod.groups[0].values.sku='0012';
a.equal(item(plan('SKU,库存\n12,7',mod),'0012').buy,null);
a.equal(item(plan('SKU,库存\n0012,7',mod),'0012').buy,4);
mod.groups[0].values.sku='';
a.match(plan(raw,mod).items[0].issues[0],/工程缺少/);a.throws(()=>xls.template(mod),/供应商/);
const review=require('./draft-open')(['--variant=v-port']).report;
a.equal(plan(raw,review).status,'review');
a.throws(()=>load([sample]),/工程路径/);
a.throws(()=>load([sample,'--stock-sheet=abc','xyz']),/仅 XLSX/);
a.throws(()=>load([sample,'--stock-sheet=abc','--stock-sheet=def','xyz']),/重复/);
const workbook=require('./xlsx').openSync('input.xlsx',xls.template(d));
const blank=stock.plan(d,stock.select(workbook.sheet())).report;
a.equal(blank.summary.unknown,87);a.equal(blank.summary.evaluated,0);
a.equal(blank.source.header,4);
a.throws(()=>xls.build(d,blank),/库存/);
let trials=0;
for(const available of [0,1,5,10,11,12,999999999])for(let moq=0;moq<20;moq++)for(let pack=1;pack<16;pack++){
  const x=item(plan('SKU,Available,MOQ,MPQ\nC-0421,'+[available,moq,pack].join(',')));
  let expected=0;
  if(available<11)while(expected<moq||expected+available<11)expected+=pack;
  a.equal(x.buy,expected);a.equal(x.used+x.gap,x.need);a.equal(x.buy,x.extra+x.gap);
  trials++;
}
if(process.argv[2]){
  const s=load([path.join(__dirname,'samples','Reference-stock.csv'),'--boards=10','--spare=5',process.argv[2]]).report;
  a.equal(s.status,'ready');a.deepEqual(['required','used','gap','buy','extra'].map(k=>s.summary[k]),[127,92,35,50,15]);
  console.log('ok format sample with simulated inventory: required 127, allocate 92, shortage 35, buy 50, excess 15');
}
console.log('ok inventory: '+trials+' independent MOQ/MPQ cases, location deductions, partial review, missing vs zero, template, evidence');
