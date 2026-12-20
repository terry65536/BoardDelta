'use strict';
const fs=require('node:fs'),path=require('node:path'),api=require('./cutover'),bom=require('./cutover-bom'),final=require('./final-count');
function bytes(f,limit,pattern){
  if(!pattern.test(f))throw Error('文件类型不匹配 '+path.basename(f));
  const st=fs.lstatSync(f);
  if(!st.isFile()||st.size>limit*1024*1024)throw Error('请选择不超过 '+limit+' MiB 的本地文件');
  return fs.readFileSync(f);
}
const read=f=>bom.read(path.basename(f),bytes(f,8,/\.(xlsx|csv|tsv)$/i));
module.exports=function open(args){
  if(args.length===1)return api.open(api.parse(bytes(args[0],50,/\.(json|html)$/i).toString('utf8')));
  if(args.length!==3&&args.length!==4)throw Error('请指定终盘进度、旧版 BOM 和新版 BOM，可另附试算条件 JSON，或直接指定改版试算存档');
  const ctx=api.build({final:final.parse(bytes(args[0],34,/\.(json|html)$/i).toString('utf8')),oldBom:read(args[1]),newBom:read(args[2])});
  let options={};
  if(args.length===4){
    options=JSON.parse(bytes(args[3],8,/\.json$/i).toString('utf8').replace(/^\uFEFF/,''));
    if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).some(t=>!['next','extra'].includes(t)))throw Error('试算条件只接受 next 批次板数映射与 extra 试补清单');
    if(Object.hasOwn(options,'next')){
      const next=options.next;
      if(!next||typeof next!=='object'||Object.keys(next).length!==ctx.targets.length||!ctx.targets.every(t=>Object.hasOwn(next,t.lot)))throw Error('请在 next 中逐批指定新版板数');
      options.split=ctx.targets.map(t=>next[t.lot]);delete options.next;
    }
  }
  return api.compute(ctx,options);
};
