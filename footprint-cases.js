'use strict';
// Synthetic footprints. IDs p1 and p2 occur in both definitions intentionally.
const footprintCases=(()=>{
  const board='bd-shared-01',sensor='fp-a',header='fp-b';
  let ticket=0;
  const doc=(uuid,docType='FOOTPRINT')=>'{"type":"DOCHEAD"}||'+JSON.stringify({docType,uuid,client:'sample'})+'|\n';
  const row=(type,id,value)=>JSON.stringify({type,id,ticket:++ticket})+'||'+(value===null?'':JSON.stringify(value))+'|\n';
  const land=(num,centerX,centerY,width,height,shape='RECT',drill=0)=>row('PAD','p'+num,{
    num:String(num),centerX,centerY,padAngle:0,layerId:drill?12:1,
    defaultPad:{padType:shape,width,height},specialPad:[],plated:true,padOffsetX:0,padOffsetY:0,
    hole:drill?{holeType:'ROUND',width:drill,height:drill}:null
  });
  let library=doc(sensor)+row('META','META',{title:'SENSE-6'});
  for(let i=1;i<=6;i++)library+=land(i,i<4?-65:65,i<4?(2-i)*52:(i-5)*52,44,27);
  library+=doc(header)+row('META','META',{title:'J-2'})+
    land(1,-50,0,62,62,'RECT',30)+land(2,50,0,62,62,'ELLIPSE',30)+doc(board,'PCB');
  for(let i=1;i<=6;i++){
    const id='u'+i,ref=i<5?'U'+i:'J'+(i-4);
    library+=row('COMPONENT',id,{attrs:{Designator:ref},x:i*145,y:200,angle:0,layerId:1});
    library+=row('ATTR','f'+i,{parentId:id,key:'Footprint',value:i<5?sensor:header});
    const nets=i<5?['GND','IN'+i,'SCL','VCC','OUT'+i,'SDA']:['GND','VCC'];
    nets.forEach((padNet,j)=>library+=row('PAD_NET',JSON.stringify(['PAD_NET',id,String(j+1),'p'+(j+1)]),{padNet}));
  }
  const resized=library+doc(sensor)+land(2,-59,0,28,27)+land(5,65,0,44,27,'ELLIPSE')+
    doc(header)+land(2,50,0,62,62,'ELLIPSE',38);
  const lostpad=library+doc(sensor)+row('PAD','p2',null);
  const samepad=library+doc(sensor)+land(2,-65,0,44,27);
  return {library,resized,lostpad,samepad};
})();
if(typeof module!=='undefined')module.exports=footprintCases;
