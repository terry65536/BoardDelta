'use strict';
const bom=require('./bom'),cross=require('./cross-open');
function load(args){
  const options={},files=[];
  for(const s of args){
    const flag=/^--(boards|spare|variant)=(.+)$/.exec(s);
    if(flag){
      if(Object.hasOwn(options,flag[1]))throw Error('参数重复 '+flag[1]);
      options[flag[1]]=flag[2];
    }else if(s.startsWith('--'))throw Error('草稿只接受 --boards、--spare、--variant 及工程路径');
    else files.push(s);
  }
  const inputs=files.length?cross.inputFiles(files,!!options.variant||files.some(t=>/\.evar$/i.test(t))):require('./bom-cases').sample('located').files;
  return bom.prepare(inputs).draft(options);
}
module.exports=load;
