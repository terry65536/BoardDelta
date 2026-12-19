'use strict';
const fs=require('node:fs'),path=require('node:path'),rc=require('./receipt'),hand=require('./handoff');
module.exports=function load(args){
  const params=[],files=[],prefs=new Map();
  for(const arg of args){
    if(arg.startsWith('--part=')){
      const file=arg.slice(7);
      if(!file)throw Error('回填文件路径为空');
      const st=fs.lstatSync(file);
      if(!st.isFile())throw Error('请指定本地常规文件');
      files.push({file,name:path.basename(file),size:st.size});
    }else if(arg.startsWith('--choose=')){
      const hit=/^--choose=L?([1-9]\d{0,6}):([1-9]\d?)$/.exec(arg);
      if(!hit||prefs.has(+hit[1]))throw Error('重复或无效的选择，请用 --choose=L7:2 指定来源序号');
      prefs.set(+hit[1],+hit[2]);
    }else params.push(arg);
  }
  if(!files.length&&params.length)throw Error('请用 --part=文件 指定交接来源');
  if(files.length)hand.limits(files);
  const k=require('./kit-open')(files.length?params:['--lot='+hand.exampleLot]).report,key=rc.id(k);
  const parts=files.length?files.map(({name,file},i)=>{
    try{
      const counts=/\.xlsx$/i.test(name)?rc.fromSheet(k,key,require('./xlsx').openSync(name,fs.readFileSync(file)).sheet('实领回填')):
        rc.fromJSON(k,key,fs.readFileSync(file,'utf8'));
      return {name,counts};
    }catch(e){throw Error('来源 '+(i+1)+' '+name+' · '+e.message)}
  }):hand.demo(k);
  return hand.build(k,key,parts,prefs);
};
