#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),api=require('./joint');
try{
  const [file,...args]=process.argv.slice(2),plan=args[0]==='--plan';
  if(!file||file.startsWith('--')||!/\.(json|html|xlsx)$/i.test(file))throw Error('请指定新的 HTML、JSON 或 XLSX 文件');
  const a=require('./joint-open')(plan?args.slice(1):args);
  if(plan&&!a.plan)throw Error('没有能保住全部批次目标的方案');
  if(plan&&!/\.json$/i.test(file))throw Error('请使用 JSON 导出改版方案');
  const data=plan?JSON.stringify(require('./cutover').save(a.plan)):
    /\.xlsx$/i.test(file)?require('./joint-sheet')(a.report):
    /\.html$/i.test(file)?api.page(require('./joint-build')(),api.save(a)):JSON.stringify(api.save(a));
  fs.writeFileSync(file,data,{flag:'wx'});console.log('已创建试算文件 '+file);
}catch(e){console.error(e.code==='EEXIST'?'目标已经存在，请使用新文件名':e.message);process.exitCode=2}
