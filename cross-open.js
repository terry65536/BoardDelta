'use strict';
const fs=require('node:fs'),path=require('node:path'),core=require('./cross');
const stop=message=>{throw Error(message)};
function open(files){
  if(!files.length)return core.analyze(require('./cross-cases').example());
  let total=0;
  function read(p){
    const s=fs.lstatSync(p);
    if(!s.isFile()||s.size>33554432||(total+=s.size)>67108864)stop('只读取普通文件，每份最多 32 MiB，共计最多 64 MiB');
    return {name:path.basename(p),raw:fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'')};
  }
  if(files.length===1&&(fs.lstatSync(files[0]).isDirectory()||/\.eprj3$/i.test(files[0]))){
    const root=fs.lstatSync(files[0]).isDirectory()?files[0]:path.dirname(files[0]);
    const list=(dir,rx)=>{
      if(!fs.lstatSync(dir).isDirectory())stop('自动选择只读取工程内的普通目录');
      return fs.readdirSync(dir,{withFileTypes:true}).filter(e=>rx.test(e.name)).map(e=>path.join(dir,e.name));
    };
    const single=(list,what)=>list.length===1?list[0]:stop('自动选择要求恰好一个'+what+'，可改成逐个指定文件');
    const idx=read(fs.lstatSync(files[0]).isDirectory()?single(list(root,/\.eprj3$/i),'索引'):files[0]);
    const p=JSON.parse(idx.raw)?.profile;
    const schem=single(Object.values(p?.schematics||{}),'原理图');
    single(Object.values(p?.pcbs||{}),'PCB');
    const pcb=single(list(path.join(root,'pcb'),/\.epcb2$/i),'PCB 文件');
    // Only select actual direct directory entries. Never follow a path from the JSON.
    const folder=single(list(path.join(root,'sch'),/./).filter(d=>path.basename(d)===schem?.name),'匹配的原理图目录');
    const pages=list(folder,/\.esch2$/i);
    if(pages.length>256)stop('原理图页数超过 256');
    return core.analyze([idx,read(pcb),...pages.map(read)]);
  }
  if(files.length>258||files.some(f=>!/\.(?:eprj3|epcb2|esch2)$/i.test(f)))stop('请指定 .epcb2、.esch2 和可选 .eprj3 文件');
  return core.analyze(files.map(read));
}
module.exports=open;
