#!/usr/bin/env node
'use strict';
const fs=require('node:fs'), path=require('node:path'), core=require('./core');
function load(file){
  if(!file)throw Error('用法 node cli.js 旧版.epcb2 新版.epcb2 [许可.json]');
  const project=file.toLowerCase().endsWith('.eprj3');
  if(project || fs.statSync(file).isDirectory()){
    if(project){JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));file=path.dirname(file)}
    const sub=path.join(file,'pcb');
    const boards=fs.readdirSync(sub).filter(name=>/\.epcb2$/i.test(name));
    if(boards.length!==1)throw Error('多板或缺少 PCB，请直接指定同一张板的 .epcb2 文件');
    file=path.join(sub,boards[0]);
  }
  if(fs.statSync(file).size>33554432)throw Error('文件超过 32 MiB');
  return fs.readFileSync(file,'utf8');
}
try {
  const args=process.argv.slice(2);
  if(args.length>3)throw Error('参数过多');
  let allow=null;
  if(args[2]){
    allow=JSON.parse(fs.readFileSync(args[2],'utf8').replace(/^\uFEFF/,''));
    if(!allow)throw Error('清单不可为空');
  }
  const report=core.compare(load(args[0]),load(args[1]),allow);
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
  process.exitCode=report.status==='match'?0:1;
}catch(e){console.error(JSON.stringify({status:'invalid',message:e.message}));process.exitCode=2}

