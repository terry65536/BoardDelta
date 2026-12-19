'use strict';
const fs=require('node:fs'),path=require('node:path');
module.exports=function template(){
  const contents=name=>fs.readFileSync(path.join(__dirname,name),'utf8').replace(/\r\n/g,'\n');
  const list=['digest','bom-draft','kit','queue','receipt','dispatch','balance','shelf','transfer','reconcile','correct','rescue','replay','replay-pair','xlsx-archive','draft-xlsx'];
  const layout=contents('replay.html').replace('/*STYLE*/',()=>contents('replay.css')+'\n'+contents('pair.css'));
  // This constant contains only the static layout. Reader exports reuse the
  // original program, never markup or code from an imported comparison file.
  const program=['const BoardReplayLayout='+JSON.stringify(layout).replace(/</g,'\\u003c')+';',
    ...list.map(k=>contents(k+'.js')),contents('pair-reader.js'),contents('replay-reader.js')].join('\n');
  return layout.replace('@@APP_BODY@@',()=>program);
};
