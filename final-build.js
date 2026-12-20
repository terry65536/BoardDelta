'use strict';
const fs=require('node:fs'),path=require('node:path');
module.exports=function template(){
  const get=n=>fs.readFileSync(path.join(__dirname,n),'utf8').replace(/\r\n/g,'\n');
  const list=['digest','bom-table','xlsx-archive','xlsx-xml','xlsx','draft-xlsx','bom-draft','kit','queue','receipt',
    'dispatch','balance','shelf','transfer','reconcile','correct','rescue','replay','exchange','final-count','final-sheet','final-ui'];
  const layout=get('final.html').replace('/*STYLE*/',()=>get('final.css'));
  const app=['const FinalLayout='+JSON.stringify(layout).replace(/</g,'\\u003c')+';',...list.map(x=>get(x+'.js'))].join('\n');
  return layout.replace('@@APP_BODY@@',()=>app);
};
