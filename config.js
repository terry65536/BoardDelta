#!/usr/bin/env node
'use strict';
// Print a candidate host configuration only. No host files are changed.
const path=require('node:path');
const args=process.argv.slice(2);
const demo=!args.length||(args.length===1&&['--layout','--demo','--routes','--pours','--records','--footprints'].includes(args[0]));
const cross=['--reconcile','--transfer','--dispatch','--queue','--handoff','--recover','--receipt','--kit','--stock','--draft','--recheck','--bom','--cross','--variants'].includes(args[0]);
if(!cross&&!demo&&(args.length<2||args.length>3||args.some(x=>!x))){
  console.error('node config.js [--demo | --layout | --routes | --pours | --records | --footprints | --cross [工程目录] | --variants [工程目录] | --reconcile [--case=wrong | --after=复核回填 调剂参数] | --transfer [--demo-shelf --shelf=L2:1 | --strategy=capacity --protect=B:1 --demo-balance | --filled=跨批回填 --checks=复点记录 分批参数] | --dispatch [--filled=跨批实领文件 分批参数] | --queue [--batch=批次:板数 --mode=best 库存表 工程目录] | --handoff [--part=记录1 --part=记录2 | --resume=存档 [--replace=2:修订记录]] | --recover [回填文件 库存表 工程目录] | --receipt [回填文件 库存表 工程目录] | --kit [库存表 工程目录] | --stock [库存表 工程目录] | --draft [工程目录] | --recheck [旧表 新表 工程目录] | --bom [物料表 工程目录] | 旧版 新版 [清单]]');process.exitCode=2;
}else{
  const params=cross?[args[0],...args.slice(1).map(p=>args[0]==='--reconcile'&&p.startsWith('--after=')?'--after='+path.resolve(p.slice(8)):args[0]==='--reconcile'&&p.startsWith('--case=')?p:['--reconcile','--transfer'].includes(args[0])&&(p==='--demo-balance'||p==='--demo-shelf'||p==='--shelf'||p.startsWith('--shelf=')||p.startsWith('--strategy=')||p.startsWith('--protect='))?p:['--reconcile','--transfer'].includes(args[0])&&p.startsWith('--checks=')?'--checks='+path.resolve(p.slice(9)):['--dispatch','--reconcile','--transfer'].includes(args[0])&&p.startsWith('--filled=')?'--filled='+path.resolve(p.slice(9)):['--dispatch','--reconcile','--transfer'].includes(args[0])&&p==='--demo-fill'?p:args[0]==='--handoff'&&/^--(?:part=|resume=|replace=\d+:)/.test(p)?p.replace(/^(--(?:part=|resume=|replace=\d+:))(.+)$/,(_,flag,file)=>flag+path.resolve(file)):['--recover','--receipt'].includes(args[0])&&p==='--blank'?p:['--bom','--recheck','--draft','--stock','--kit','--receipt','--recover','--handoff','--queue','--dispatch','--reconcile','--transfer'].includes(args[0])&&/^--(verified|batch|mode|boards|spare|pick|lot|choose|recount|variant|stock-sheet|stock-header|(?:old-)?(?:map|sheet|header))=/.test(p)?p:path.resolve(p))]:demo?[args[0]||'--demo']:args.map(a=>path.resolve(a));
  const config={mcpServers:{boarddelta:{command:process.execPath,args:[path.join(__dirname,'mcp.js'),...params]}}};
  console.log(JSON.stringify(config,null,2));
}
