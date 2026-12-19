'use strict';
const fs=require('node:fs'),path=require('node:path'),rc=require('./receipt'),hand=require('./handoff'),session=require('./handoff-session');
function info(file){
  if(!file)throw Error('请指定文件路径');
  const st=fs.lstatSync(file);
  if(!st.isFile())throw Error('请指定本地常规文件');
  return {file,name:path.basename(file),size:st.size};
}
function readPart(k,key,{name,file},i){
  try{
    const counts=/\.xlsx$/i.test(name)?rc.fromSheet(k,key,require('./xlsx').openSync(name,fs.readFileSync(file)).sheet('实领回填')):
      rc.fromJSON(k,key,fs.readFileSync(file,'utf8'));
    return {name,counts};
  }catch(e){throw Error('来源 '+i+' '+name+' · '+e.message)}
}
module.exports=function load(args){
  const params=[],files=[],choices=new Map();
  let resume,patch;
  for(const arg of args){
    if(arg.startsWith('--part=')){
      files.push(info(arg.slice(7)));
    }else if(arg.startsWith('--resume=')){
      if(resume)throw Error('只能恢复一份交接存档');
      resume=info(arg.slice(9));
      session.checkSize(resume.size);
    }else if(arg.startsWith('--replace=')){
      const match=/^--replace=([1-9]\d?):(.+)$/.exec(arg);
      if(!match||patch)throw Error('一次只能替换一份来源，请用 --replace=2:回填.xlsx');
      patch={source:+match[1],file:info(match[2])};
      hand.limits([patch.file],true);
    }else if(arg.startsWith('--choose=')){
      const hit=/^--choose=L?([1-9]\d{0,6}):([1-9]\d?)$/.exec(arg);
      if(!hit||choices.has(+hit[1]))throw Error('重复或无效的选择，请用 --choose=L7:2 指定来源序号');
      choices.set(+hit[1],+hit[2]);
    }else params.push(arg);
  }
  if(resume&&files.length)throw Error('恢复存档时不能同时指定 --part');
  if(patch&&!resume)throw Error('替换来源前请用 --resume 指定原存档');
  if(!resume&&!files.length&&params.length)throw Error('请用 --part=文件 指定交接来源');
  if(files.length)hand.limits(files);
  const k=require('./kit-open')(files.length||resume?params:['--lot='+hand.exampleLot]).report,key=rc.id(k);
  let parts,prefs=new Map(),revision;
  if(resume){
    ({parts,prefs}=session.open(k,key,fs.readFileSync(resume.file,'utf8')));
    if(patch)({parts,prefs,revision}=session.revise(k,key,parts,prefs,patch.source,readPart(k,key,patch.file,patch.source)));
  }else parts=files.length?files.map((f,i)=>readPart(k,key,f,i+1)):hand.demo(k);
  for(const [line,id] of choices)prefs.set(line,id);
  const result=hand.build(k,key,parts,prefs);
  if(revision)result.report.revision=revision;
  return {...result,archive:()=>session.save(k,key,parts,prefs)};
};
