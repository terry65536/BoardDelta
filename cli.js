#!/usr/bin/env node
'use strict';
const open=require('./open');
try {
  const args=process.argv.slice(2);
  const {report}=args[0]==='--quote'?require('./quote-open')(args.slice(1)):args[0]==='--joint'?require('./joint-open')(args.slice(1)):args[0]==='--pool'?require('./pool-open')(args.slice(1)):args[0]==='--cutover'?require('./cutover-open')(args.slice(1)):args[0]==='--final-count'?require('./final-open')(args.slice(1)):args[0]==='--exchange'?require('./exchange-open')(args.slice(1)):args[0]==='--compare-replay'?require('./replay-pair-open')(args.slice(1)):args[0]==='--replay'?require('./replay-open')(args.slice(1)):args[0]==='--rescue'?require('./rescue-open')(args.slice(1)):args[0]==='--correct'?require('./correct-open')(args.slice(1)):args[0]==='--reconcile'?require('./reconcile-open')(args.slice(1)):args[0]==='--transfer'?require('./transfer-open')(args.slice(1)):args[0]==='--dispatch'?require('./dispatch-open')(args.slice(1)):args[0]==='--queue'?require('./queue-open')(args.slice(1)):args[0]==='--handoff'?require('./handoff-open')(args.slice(1)):args[0]==='--recover'?require('./receipt-open')(args.slice(1),true):args[0]==='--receipt'?require('./receipt-open')(args.slice(1)):args[0]==='--kit'?require('./kit-open')(args.slice(1)):args[0]==='--stock'?require('./stock-open')(args.slice(1)):args[0]==='--draft'?require('./draft-open')(args.slice(1)):args[0]==='--recheck'?require('./recheck-open')(args.slice(1)):args[0]==='--bom'?require('./bom-open')(args.slice(1)):['--cross','--variants'].includes(args[0])?require('./cross-open')(args.slice(1),args[0]==='--variants'):open(args);
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
  process.exitCode=['match','ready','met'].includes(report.status)?0:1;
}catch(e){console.error(JSON.stringify({status:'invalid',message:e.message}));process.exitCode=2}

