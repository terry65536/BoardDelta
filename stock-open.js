'use strict';
const fs=require('node:fs'),path=require('node:path');
const draft=require('./draft-open'),stock=require('./stock');
module.exports=function load(args,demoKit=false,demoBoards=10){
  const demo=!args.length;
  const [file,...params]=demo?[path.join(__dirname,'samples',demoKit?'Orbit-kit.csv':'Orbit-stock.csv'),'--boards='+demoBoards,'--spare=5']:args;
  if(!file||!/\.(csv|tsv|xlsx)$/i.test(file))throw Error('请先指定库存 CSV、TSV 或 XLSX，再指定工程路径');
  const opt={},rest=[];
  for(const p of params){
    const flag=/^--stock-(sheet|header)=(.+)$/.exec(p);
    if(!flag){rest.push(p);continue}
    if(Object.hasOwn(opt,flag[1]))throw Error('库存选项重复');
    opt[flag[1]]=flag[2];
  }
  if(!demo&&!rest.some(p=>!p.startsWith('--')))throw Error('自有库存表必须同时指定工程路径');
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size>8388608)throw Error('仅支持不超过 8 MiB 的本地库存表');
  const name=path.basename(file);
  let table;
  if(/\.xlsx$/i.test(file)){
    const book=require('./xlsx').openSync(name,fs.readFileSync(file));
    if(!opt.sheet&&book.names.length!==1)throw Error('请用 --stock-sheet=名称 选择工作表。可选 '+book.names.join('、'));
    if(opt.header&&!/^[1-9]\d{0,6}$/.test(opt.header))throw Error('库存表头行号无效');
    table=stock.select(book.sheet(opt.sheet),opt.header?Number(opt.header):undefined);
  }else{
    if(Object.keys(opt).length)throw Error('仅 XLSX 允许指定库存工作表与表头行');
    table=require('./bom-table').parse({name,raw:fs.readFileSync(file,'utf8')});
  }
  return stock.plan(draft(rest).report,table);
};
