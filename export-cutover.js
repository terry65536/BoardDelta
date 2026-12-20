#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),api=require('./cutover');
try{
  const [file,...args]=process.argv.slice(2);
  if(!file||file.startsWith('--')||!/\.(json|html|xlsx)$/i.test(file))throw Error('请指定新的 HTML、JSON 或 XLSX 文件');
  const a=require('./cutover-open')(args);
  const data=/\.xlsx$/i.test(file)?require('./cutover-sheet')(a.report):
    /\.html$/i.test(file)?api.page(require('./cutover-build')(),api.save(a)):JSON.stringify(api.save(a));
  fs.writeFileSync(file,data,{flag:'wx'});console.log('已创建改版试算文件 '+file);
}catch(e){console.error(e.code==='EEXIST'?'目标已经存在，请使用新文件名':e.message);process.exitCode=2}
