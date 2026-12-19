'use strict';
const fs=require('node:fs'),path=require('node:path');
const get=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const page=get('view.html').replace('/*CORE*/',()=>get('placement.js')+'\n'+get('core.js')).replace('/*CASES*/',()=>get('cases.js')).replace('/*IMPACT*/',()=>get('impact-panel.js'));
fs.mkdirSync(path.join(__dirname,'build'),{recursive:true});
fs.writeFileSync(path.join(__dirname,'build','index.html'),page);
