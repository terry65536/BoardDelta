#!/usr/bin/env node
'use strict';
const open=require('./open');
try {
  const {report}=open(process.argv.slice(2));
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
  process.exitCode=report.status==='match'?0:1;
}catch(e){console.error(JSON.stringify({status:'invalid',message:e.message}));process.exitCode=2}

