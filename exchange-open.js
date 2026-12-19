'use strict';
const fs=require('node:fs'),api=require('./exchange'),sheets=require('./exchange-sheet');
function local(file,n){
  const s=fs.lstatSync(file);
  if(!s.isFile()||s.size>n*1024*1024)throw Error('请选择不超过 '+n+' MiB 的本地文件');
  return fs.readFileSync(file);
}
module.exports=function open(args){
  const flags=args.filter(x=>x.startsWith('--ticket=')),files=args.filter(x=>!x.startsWith('--ticket='));
  const [source,...forms]=files;
  if(flags.length>1||!source||!/\.(html|json)$/i.test(source)||forms.length>2||forms.some(x=>!(/\.xlsx$/i.test(x))))throw Error('请提供一份单档或进度页，可另附发出、接收回填表各一份');
  const doc=api.parse(local(source,34).toString('utf8')),ctx=api.open(doc);
  if(doc.schema===api.schema&&(forms.length||flags.length))throw Error('载入已存进度时不可追加表格或改号，请在核对页预览后操作');
  const ticket=flags.length?api.validTicket(flags[0].slice(9)):ctx.ticket;
  let entries=ctx.entries;
  const seen=new Set();
  for(const file of forms){
    const part=sheets.read(file,local(file,8),{...ctx.report,ticket});
    if(seen.has(part.side))throw Error('同一方向只能导入一份回填表');
    entries=sheets.preview(entries,part).next;seen.add(part.side);
  }
  return {...api.analyze(ctx,entries,ticket),doc:api.save(ctx,entries,ticket)};
};
