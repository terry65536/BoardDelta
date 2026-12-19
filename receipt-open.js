'use strict';
const fs=require('node:fs'),path=require('node:path'),receipt=require('./receipt');
module.exports=function load(args,recover=false){
  const engine=require('./recovery'),overrides=new Map();
  let checks=new Map();
  if(recover)args=args.filter(p=>{
    if(!p.startsWith('--recount='))return true;
    const m=/^--recount=L?([1-9]\d{0,6}):(\d{1,9}|clear)$/.exec(p);
    if(!m||overrides.has(+m[1]))throw Error('复点参数重复或无效，请用 --recount=L7:2');
    overrides.set(+m[1],m[2]==='clear'?null:+m[2]);
    return false;
  });
  const lots=args.filter(p=>p.startsWith('--lot='));
  const [file,...rest]=args.filter(p=>!p.startsWith('--lot='));
  if(lots.length&&!file)throw Error('请指定回填文件或 --blank');
  rest.push(...lots);
  const k=require('./kit-open')(rest).report;
  const key=receipt.id(k);
  let counts;
  if(!args.length)counts=recover?engine.example(k):receipt.example(k);
  else if(file==='--blank')counts=new Map();
  else{
    if(!/\.(xlsx|json)$/i.test(file))throw Error('请先指定回填 XLSX、实领 JSON 或 --blank，再提供领料参数');
    const stat=fs.lstatSync(file);
    if(!stat.isFile())throw Error('回填文件应为本地常规文件');
    receipt.checkSize(file,stat.size);
    if(/\.xlsx$/i.test(file)){
      const book=require('./xlsx').openSync(path.basename(file),fs.readFileSync(file));
      if(!book.names.includes('实领回填'))throw Error('请使用实领回填模板');
      counts=receipt.fromSheet(k,key,book.sheet('实领回填'));
    }else{
      const raw=fs.readFileSync(file,'utf8');
      if(recover)({counts,checks}=engine.restore(k,key,raw));
      else counts=receipt.fromJSON(k,key,raw);
    }
  }
  const result=receipt.check(k,key,counts);
  if(!recover)return result;
  for(const [line,value] of overrides){
    if(value!==null)checks.set(line,value);
    else if(!checks.delete(line))throw Error('找不到待清除的复点行 L'+line);
  }
  return engine.plan(k,result.report,checks);
};
