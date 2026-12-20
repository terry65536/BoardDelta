'use strict';
const fs=require('node:fs'),path=require('node:path');
module.exports=function template(){
  const get=n=>fs.readFileSync(path.join(__dirname,n),'utf8').replace(/\r\n/g,'\n');
  const list=['digest','bom-table','xlsx-archive','xlsx-xml','xlsx','draft-xlsx','bom-draft','kit','queue','receipt',
    'dispatch','balance','shelf','transfer','reconcile','correct','rescue','replay','exchange','final-count','cutover-bom','cutover','pool-solver','pool','joint-solver','joint','quote-solver','quote','quote-sheet','quote-ui'];
  const layout=get('quote.html').replace('/*STYLE*/',()=>get('quote.css'));
  const app=['const QuoteLayout='+JSON.stringify(layout).replace(/</g,'\\u003c')+';',...list.map(x=>get(x+'.js'))].join('\n');
  return layout.replace('@@APP_BODY@@',()=>app);
};
