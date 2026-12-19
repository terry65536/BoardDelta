'use strict';
const fs=require('node:fs'),path=require('node:path');
module.exports=function template(){
  const contents=name=>fs.readFileSync(path.join(__dirname,name),'utf8').replace(/\r\n/g,'\n');
  const list=['digest','bom-draft','kit','queue','receipt','dispatch','balance','shelf','transfer','reconcile','correct','rescue','replay','xlsx-archive','draft-xlsx'];
  return contents('replay.html').replace('/*STYLE*/',()=>contents('replay.css'))
    .replace('/*ENGINE*/',()=>list.map(k=>contents(k+'.js')).join('\n'))
    .replace('/*READER*/',()=>contents('replay-reader.js'));
};
