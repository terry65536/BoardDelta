#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),api=require('./final-count'),sheet=require('./final-sheet');
try{
  const [file,...args]=process.argv.slice(2);
  if(!file||file.startsWith('--')||!/\.(html|json|xlsx)$/i.test(file))throw Error('请指定新建的 HTML、JSON 或 XLSX 文件');
  const mode=/\.xlsx$/i.test(file)?args.shift():'';
  if(/\.xlsx$/i.test(file)&&!['report','template'].includes(mode))throw Error('请选择 template 盲盘模板或 report 核验表');
  const {doc,report}=require('./final-open')(args);
  const data=mode?sheet[mode](report):/\.html$/i.test(file)?api.page(require('./final-build')(),doc):JSON.stringify(doc);
  fs.writeFileSync(file,data,{flag:'wx'});console.log('已创建本地终盘文件 '+file);
}catch(e){console.error(e.code==='EEXIST'?'文件已存在，请另选新文件名':e.message);process.exitCode=2}
