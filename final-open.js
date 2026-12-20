'use strict';
const fs=require('node:fs'),api=require('./final-count'),sheet=require('./final-sheet');
function file(name,limit){
  const st=fs.lstatSync(name);
  if(!st.isFile()||st.size>limit*1024*1024)throw Error('请选择不超过 '+limit+' MiB 的本地文件');
  return fs.readFileSync(name);
}
module.exports=function read(args){
  if(args.length<1||args.length>2||!/\.(json|html)$/i.test(args[0])||args.length===2&&!/\.xlsx$/i.test(args[1]))
    throw Error('指定一份收发进度和可选的终盘回填表，或指定一份终盘进度');
  const doc=api.parse(file(args[0],34).toString('utf8')),ctx=api.open(doc);
  if(doc.schema===api.schema&&args.length===2)throw Error('终盘进度不能直接叠加新表，请使用原收发进度');
  const counts=args.length===1?ctx.counts:sheet.read(args[1],file(args[1],8),ctx.report);
  return {...api.analyze(ctx,counts),doc:api.save(ctx,counts)};
};
