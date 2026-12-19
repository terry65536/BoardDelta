'use strict';
const fs=require('node:fs'),path=require('node:path'),bom=require('./bom'),open=require('./cross-open');
function load(args){
  if(!args.length){
    const s=require('./bom-cases').sample();
    return bom.prepare(s.files).reconcile(s.table);
  }
  const {paths,data,columns,variant}=read(args);
  if(!paths.length)throw Error('请提供工程目录，或原理图和 PCB 文件');
  const files=open.inputFiles(paths,variant!==null||paths.some(f=>/\.evar$/i.test(f)));
  return bom.prepare(files).reconcile(data,{variant,columns});
}
function read(args){
  const [file,...other]=args;
  if(!/\.(csv|tsv|xlsx)$/i.test(file))throw Error('先指定单板 BOM 的 XLSX、CSV 或 TSV 文件');
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size>8388608)throw Error('BOM 应为不超过 8 MiB 的普通文件');
  let variant=null,columns,sheet,header;
  const paths=[];
  for(const a of other){
    if(a.startsWith('--variant=')){
      if(variant!==null||!a.slice(10).trim())throw Error('请仅指定一个装配变体 UUID');
      variant=a.slice(10);
    }else if(a.startsWith('--sheet=')){
      if(sheet!==undefined||!a.slice(8).trim())throw Error('请仅指定一个有效工作表');
      sheet=a.slice(8);
    }else if(a.startsWith('--header=')){
      if(header!==undefined||!/^\d+$/.test(a.slice(9))||+a.slice(9)<1||+a.slice(9)>1048576)throw Error('请指定一个有效表头行号');
      header=+a.slice(9);
    }else if(a.startsWith('--map=')){
      if(columns!==undefined)throw Error('列映射重复');
      columns={};
      for(const pair of a.slice(6).split(',')){
        const m=/^([a-z]+)=(\d+)$/.exec(pair);
        if(!m||Object.hasOwn(columns,m[1]))throw Error('列映射格式示例 --map=ref=1,qty=2,sku=3');
        columns[m[1]]=Number(m[2])-1;
      }
    }else paths.push(a);
  }
  const name=path.basename(file),xlsx=/\.xlsx$/i.test(file);
  if(!xlsx&&(sheet!==undefined||header!==undefined))throw Error('--sheet 与 --header 仅适用于 XLSX');
  const data=xlsx?require('./xlsx').openSync(name,fs.readFileSync(file)).sheet(sheet).select(header):{name,raw:fs.readFileSync(file,'utf8')};
  return {paths,data,variant,columns};
}
module.exports=load;
module.exports.read=read;
