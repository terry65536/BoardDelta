'use strict';
// Synthetic values exercise log comparison, not design recommendations.
const recordCases=(()=>{
  let ticket=0;
  const board='bd-process-01';
  const rec=(type,id,value)=>JSON.stringify({type,id,ticket:++ticket})+'||'+(value===null?'':JSON.stringify(value))+'|\n';
  let project='{"type":"DOCHEAD"}||'+JSON.stringify({docType:'PCB',uuid:board,client:'fixture'})+'|\n';
  for(const i of [1,2]){
    project+=rec('COMPONENT','j'+i,{attrs:{Designator:'J'+i},x:i*320,y:120,layerId:1,angle:0});
    project+=rec('PAD_NET',JSON.stringify(['PAD_NET','j'+i,'1','p1']),{padNet:'GND'});
  }
  const id=JSON.stringify;
  const rules=(min,def)=>rec('RULE',id(['RULE','TRACK','MAIN']),{ruleState:'DEFAULT',ruleContext:{unit:'mil',track:{
    isOpen:true,content:[{layerId:1,stroMin:min,stroDef:def,stroMax:100}]}}});
  const stack=(thickness,permittivity)=>rec('LAYER_PHYS',id(['LAYER_PHYS',361]),{material:'FR4',thickness,permittivity});
  const poly=w=>rec('POLY','frame-1',{layerId:11,netName:'',polyType:'BOARD_OUTLINE',path:['R',0,940,w,940,0,0]});
  const pad=d=>rec('PAD','pad-1',{num:'1',layerId:12,netName:'GND',centerX:300,centerY:220,hole:{holeType:'ROUND',width:d,height:d},
    defaultPad:{padType:'ELLIPSE',width:60,height:60}});
  const via=x=>rec('VIA','via-2',{netName:'GND',x,y:300,width:24,innerDiameter:12});
  const arc=w=>rec('ARC','arc-1',{netName:'GND',layerId:2,startX:0,startY:120,endX:100,endY:220,width:w});
  const custom=enabled=>rec('CUSTOM_OPTION','future-1',{assembly:{'stage/A~1':{enabled}}});
  project+=rules(5,10)+stack(59.449,4.5)+poly(1475)+pad(36)+via(300)+arc(10)+custom(false)+
    rec('NET',id(['NET','GND']),{netType:null})+rec('ACTIVE_LAYER','ACTIVE_LAYER',{layerId:1});
  const edited=project+rules(7,12)+stack(55,4.2)+poly(1450)+pad(32)+via(310)+arc(8)+custom(true);
  const lifecycle=project+rec('VIA','via-2',null)+rec('VIA','via-3',{netName:'GND',x:310,y:300,width:24,innerDiameter:12});
  const reorder=project+rec('LAYER_PHYS',id(['LAYER_PHYS',361]),{permittivity:4.5,thickness:59.449,material:'FR4'});
  return {project,edited,lifecycle,reorder};
})();
if(typeof module!=='undefined')module.exports=recordCases;
