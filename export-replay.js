#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),api=require('./replay');
try{
  const [file,mode,...args]=process.argv.slice(2);
  if(!file||file.startsWith('--')||!/\.(html|json)$/i.test(file)||!['--rescue','--replay','--compare-replay'].includes(mode))
    throw Error('请先指定新建的复盘 HTML 或 JSON，再用 --rescue、--replay 或 --compare-replay 指定数据');
  let doc;
  if(mode==='--compare-replay')doc=require('./replay-pair-open')(args).doc;
  else if(mode==='--replay')doc=require('./replay-open')(args).doc;
  else{
    const run=require('./rescue-open')(args);
    doc=api.save(run.plan,run);
  }
  const body=/\.html$/i.test(file)?api.page(require('./replay-build')(),doc):JSON.stringify(doc);
  fs.writeFileSync(file,body,{flag:'wx'});
  console.log('已创建本地复盘文件 '+file+'。已重算并核对结果。');
}catch(e){console.error(e.code==='EEXIST'?'目标已存在，请使用新文件名':e.message);process.exitCode=2}
