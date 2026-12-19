#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),api=require('./exchange'),sheet=require('./exchange-sheet');
try{
  const [file,...args]=process.argv.slice(2);
  if(!file||file.startsWith('--')||!/\.(html|json|xlsx)$/i.test(file))throw Error('请先指定新建的 HTML、JSON 或 XLSX 文件');
  const excel=/\.xlsx$/i.test(file),side=excel?args.shift():'';
  if(excel&&!['sent','received','report'].includes(side))throw Error('请指定 sent 发出模板、received 接收模板或 report 核对表');
  const {doc,report}=require('./exchange-open')(args);
  const body=excel?(side==='report'?sheet.report(report):sheet.template(report,side)):
    /\.html$/i.test(file)?api.page(require('./exchange-build')(),doc):JSON.stringify(doc);
  fs.writeFileSync(file,body,{flag:'wx'});console.log('已创建本地收发文件 '+file);
}catch(e){console.error(e.code==='EEXIST'?'目标已存在，请使用新文件名':e.message);process.exitCode=2}
