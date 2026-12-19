#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
try{
  const [out,...params]=process.argv.slice(2);
  if(!out||out.startsWith('--')||!/\.json$/i.test(out))throw Error('用法 node save-handoff.js 新存档.json [交接参数]');
  const result=require('./handoff-open')(params);
  const json=JSON.stringify(result.archive())+'\n';
  require('./handoff-session').checkSize(Buffer.byteLength(json));
  fs.writeFileSync(out,json,{flag:'wx',mode:0o600});
  const {classes,canApply}=result.report.summary;
  console.log(JSON.stringify({saved:out,selected:classes.selected,conflicts:classes.conflict,canApply}));
}catch(e){console.error(e.code==='EEXIST'?'目标文件已存在，请另取文件名':e.message);process.exitCode=2}
