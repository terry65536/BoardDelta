'use strict';
const fs=require('node:fs'),path=require('node:path');
const get=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const page=get('view.html').replace('/*CORE*/',()=>get('digest.js')+'\n'+get('records.js')+'\n'+get('footprints.js')+'\n'+get('pours.js')+'\n'+get('routes.js')+'\n'+get('placement.js')+'\n'+get('core.js')+'\n'+get('cross.js')+'\n'+get('variants.js')).replace('/*CASES*/',()=>get('cases.js')+'\n'+get('layout-cases.js')+'\n'+get('route-cases.js')+'\n'+get('pour-cases.js')+'\n'+get('record-cases.js')+'\n'+get('footprint-cases.js')+'\n'+get('cross-cases.js')+'\n'+get('variant-cases.js'))
  .replace('/*IMPACT*/',()=>['impact-panel.js','map.js','layout-panel.js','route-panel.js','pour-panel.js','record-panel.js','footprint-panel.js','cross-panel.js','variant-panel.js'].map(get).join('\n'))
  .replace('/*POURCSS*/',()=>get('pour.css')).replace('/*LAYOUTCSS*/',()=>get('layout.css')+'\n'+get('route.css')+'\n'+get('record.css')+'\n'+get('footprint.css')+'\n'+get('cross.css')+'\n'+get('variant.css')).replace('<!--VARIANTS-->',()=>get('variant-panel.html')).replace('<!--CROSS-->',()=>get('cross-panel.html')).replace('<!--LAYOUT-->',()=>get('footprint-panel.html')+'\n'+get('record-panel.html')+'\n'+get('pour-panel.html')+'\n'+get('route-panel.html')+'\n'+get('layout-panel.html'));
fs.mkdirSync(path.join(__dirname,'build'),{recursive:true});
fs.writeFileSync(path.join(__dirname,'build','index.html'),page);
