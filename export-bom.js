#!/usr/bin/env node
'use strict';
// One explicit local destination, created exclusively. No changes to inputs.
const fs=require('node:fs');
try{
  const [file,...args]=process.argv.slice(2);
  if(!file||file.startsWith('--')||!/\.xlsx$/i.test(file))throw Error('首个参数应为新建的 .xlsx 文件名');
  const {report}=require('./draft-open')(args);
  if(report.status!=='ready'){
    console.error('工程尚需核实，未导出。请用 node cli.js --draft 加同样的工程参数查看原因。');
    process.exitCode=1;
  }else{
    const bytes=require('./draft-xlsx').build(report);
    fs.writeFileSync(file,bytes,{flag:'wx'});
    console.log('已创建 '+file+'　'+report.summary.groups+' 组　'+report.summary.total+' 件（含备用）');
  }
}catch(e){
  console.error(e.code==='EEXIST'?'目标文件已存在，请使用新文件名':e.message);
  process.exitCode=2;
}
