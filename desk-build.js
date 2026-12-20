'use strict';
const fs=require('node:fs'),path=require('node:path');
module.exports=function(){
  const get=f=>fs.readFileSync(path.join(__dirname,f),'utf8').replace(/\r\n/g,'\n');
  const modules={};
  for(const name of ['index','reader','exchange','final','cutover','pool','joint','quote']){
    let page=get('build/'+name+'.html');
    if(['cutover','pool','joint','quote'].includes(name)){
      // Only the local workbench gains this bridge. The single-file editors
      // never need access to the host filesystem or a network endpoint.
      const anchor="  const raw=$('boarddelta-"+name+"').textContent.trim();";
      if(page.split(anchor).length!==2)throw Error('工作台接口不匹配 '+name);
      const bridge=get('desk-bridge.js').replace('@@MODULE@@',name);
      page=page.replace(anchor,()=>bridge+'\n'+anchor);
    }
    modules[name]=page;
  }
  const sample=JSON.parse(get('samples/JointDemo37.json'));
  const quotes=get('samples/Quote37.csv').trim();
  const test=require('./quote').compute(require('./joint').open(sample),{raw:quotes});
  if(test.report.summary.total!==180)throw Error('演示条件不一致');
  const payload=JSON.stringify({modules,sample,quotes}).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
  return get('desk.html').replace('/*STYLE*/',()=>get('desk.css')).replace('@@DATA@@',()=>payload).replace('@@SCRIPT@@',()=>get('desk.js'));
};
