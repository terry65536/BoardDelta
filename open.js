'use strict';
const fs=require('node:fs'),path=require('node:path'),core=require('./core');
function fileText(file){
  const stat=fs.statSync(file);
  if(!stat.isFile()||stat.size>33554432)throw Error('需要不超过 32 MiB 的普通文件');
  return fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'');
}
function load(file){
  const project=file.toLowerCase().endsWith('.eprj3');
  if(project||fs.statSync(file).isDirectory()){
    if(project){JSON.parse(fileText(file));file=path.dirname(file)}
    const sub=path.join(file,'pcb');
    const boards=fs.readdirSync(sub).filter(name=>/\.epcb2$/i.test(name));
    if(boards.length!==1)throw Error('多板或缺少 PCB，请直接指定同一张板的 .epcb2 文件');
    file=path.join(sub,boards[0]);
  }
  return fileText(file)
}
function open(args) {
  if(args.length<2||args.length>3||args.some(x=>!x))throw Error('请指定旧版、新版和可选的清单文件');
  let permit=null;
  if(args.length===3){
    permit=JSON.parse(fileText(args[2]));
    if(!permit)throw Error('清单不可为空');
  }
  return core.analyze(load(args[0]),load(args[1]),permit);
}
module.exports=open;
