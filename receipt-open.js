'use strict';
const fs=require('node:fs'),path=require('node:path'),receipt=require('./receipt');
module.exports=function load(args){
  const [file,...rest]=args;
  const k=require('./kit-open')(rest).report;
  const key=receipt.id(k);
  let counts;
  if(!args.length)counts=receipt.example(k);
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
    }else counts=receipt.fromJSON(k,key,fs.readFileSync(file,'utf8'));
  }
  return receipt.check(k,key,counts);
};
