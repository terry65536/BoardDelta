#!/usr/bin/env node
'use strict';
// One explicit local destination, created exclusively. No changes to inputs.
const fs=require('node:fs');
try{
  const [file,...args]=process.argv.slice(2);
  if(!file||file.startsWith('--')||!/\.xlsx$/i.test(file))throw Error('首个参数应为新建的 .xlsx 文件名');
  if(args[0]==='--compare-replay'){
    const audit=require('./replay-pair-open')(args.slice(1));
    fs.writeFileSync(file,require('./draft-xlsx').replayPair(audit.report),{flag:'wx'});
    console.log('已创建双档对照表 '+file+'。原件未修改。');return;
  }
  if(args[0]==='--replay'){
    const audit=require('./replay-open')(args.slice(1));
    fs.writeFileSync(file,require('./draft-xlsx').rescue(audit.rescue),{flag:'wx'});
    console.log('已由复盘文件重新生成 '+file+'，未更改原始记录。');return;
  }
  if(args[0]==='--rescue'){
    const {report}=require('./rescue-open')(args.slice(1));
    fs.writeFileSync(file,require('./draft-xlsx').rescue(report),{flag:'wx'});
    console.log('已创建 '+file+'　保产补料试算表。未扣账。');
    return;
  }
  if(args[0]==='--correct'){
    const {report}=require('./correct-open')(args.slice(1));
    if(report.status==='blocked'){console.error('实点未完成或超可用，未生成纠偏表');process.exitCode=1;return}
    fs.writeFileSync(file,require('./draft-xlsx').correct(report),{flag:'wx'});
    console.log('已创建 '+file+'　两种纠偏假设独立比较，未执行调拨。');
    return;
  }
  if(args[0]==='--reconcile'){
    const {report,blank}=require('./reconcile-open')(args.slice(1));
    fs.writeFileSync(file,require('./draft-xlsx').reconcile(report,blank),{flag:'wx'});
    console.log('已创建 '+file+'　'+(blank?'空白复核回填表。':'调剂后数量复核表。')+'未更改原件。');
    return;
  }
  if(args[0]==='--transfer'){
    const {report:r}=require('./transfer-open')(args.slice(1));
    if(r.summary.blocked){console.error('有未填或超可用记录，不能导出调剂试算');process.exitCode=1;return}
    fs.writeFileSync(file,require('./draft-xlsx').transfer(r),{flag:'wx'});
    if(r.shelf){
      const s=r.shelf.summary;
      console.log('已创建 '+file+'　'+(s.feasible?'联合试算可配 '+s.projected+' 块，最少补领 '+s.withdrawn+' 件。':'仍缺 '+s.missing+' 件，无联合步骤。')+'未扣账。');
      return;
    }
    console.log('已创建 '+file+(r.summary.verified===null?'　复点未达保底，已列出缺口。':'　按复点试算可配 '+r.summary.verified+' 块。')+'未移动实物。');
    return;
  }
  if(args[0]==='--dispatch'){
    const {report:r}=require('./dispatch-open')(args.slice(1));
    fs.writeFileSync(file,require('./draft-xlsx').dispatch(r),{flag:'wx'});
    console.log('已创建 '+file+'　已填 '+r.summary.entered+' 行，超可用 '+r.summary.over+' 个库存行，未扣账');
    return;
  }
  if(args[0]==='--queue'){
    const {report:r}=require('./queue-open')(args.slice(1));
    fs.writeFileSync(file,require('./draft-xlsx').queue(r),{flag:'wx'});
    console.log('已创建 '+file+'　分批可配 '+r.summary.boards+' 块，待配 '+r.summary.deferred+' 块，未扣账');
    return;
  }
  if(args[0]==='--handoff'){
    const {report:r}=require('./handoff-open')(args.slice(1));
    fs.writeFileSync(file,require('./draft-xlsx').handoff(r),{flag:'wx'});
    console.log('已创建 '+file+'　'+(r.summary.canApply?'合并实领与交接记录':'仅复核，尚有 '+r.summary.classes.conflict+' 行待选择'));
    return;
  }
  if(args[0]==='--recover'){
    const {report:r}=require('./receipt-open')(args.slice(1),true);
    if(r.summary.state==='blocked'){
      console.error('实领未填或超过可用量，未生成补退建议');process.exitCode=1;
    }else{
      fs.writeFileSync(file,require('./draft-xlsx').recovery(r),{flag:'wx'});
      console.log('已创建 '+file+'　建议补领 '+r.summary.topUp+' 件，建议退回 '+r.summary.returnQty+' 件。未扣账。');
    }
    return;
  }
  if(args[0]==='--receipt'){
    const {report:r}=require('./receipt-open')(args.slice(1));
    fs.writeFileSync(file,require('./draft-xlsx').receipt(r),{flag:'wx'});
    console.log('已创建 '+file+'　实领回填及复核快照　状态 '+r.status+'，未扣账');
    return;
  }
  if(args[0]==='--kit'){
    const {report:r}=require('./kit-open')(args.slice(1));
    if(r.status!=='ready'){
      console.error('库存不足以齐套或数据尚需核实，未创建领料单');
      process.exitCode=1;
    }else{
      fs.writeFileSync(file,require('./draft-xlsx').kit(r),{flag:'wx'});
      console.log('已创建 '+file+'　领料 '+r.summary.pick+' 块，共 '+r.summary.total+' 件');
    }
    return;
  }
  const stock=args[0]==='--stock'?require('./stock-open')(args.slice(1)).report:null;
  const report=stock?stock.draft:require('./draft-open')(args).report;
  if(stock&&stock.status!=='ready'){
    console.error('库存或工程尚需核实，未导出。请用 node cli.js --stock 加相同参数查看原因。');
    process.exitCode=1;
  }else if(report.status!=='ready'){
    console.error('工程尚需核实，未导出。请用 node cli.js --draft 加同样的工程参数查看原因。');
    process.exitCode=1;
  }else{
    const bytes=require('./draft-xlsx').build(report,stock);
    fs.writeFileSync(file,bytes,{flag:'wx'});
    console.log('已创建 '+file+'　'+report.summary.groups+' 组　'+report.summary.total+' 件（含备用）'+(stock?'　建议采购 '+stock.summary.buy+' 件':''));
  }
}catch(e){
  console.error(e.code==='EEXIST'?'目标文件已存在，请使用新文件名':e.message);
  process.exitCode=2;
}
