#!/usr/bin/env node
'use strict';
const open=require('./open');
try {
  const args=process.argv.slice(2);
  const {report}=args[0]==='--recheck'?require('./recheck-open')(args.slice(1)):args[0]==='--bom'?require('./bom-open')(args.slice(1)):['--cross','--variants'].includes(args[0])?require('./cross-open')(args.slice(1),args[0]==='--variants'):open(args);
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
  process.exitCode=report.status==='match'?0:1;
}catch(e){console.error(JSON.stringify({status:'invalid',message:e.message}));process.exitCode=2}

