'use strict';
// Synthetic PCB with both declared and stored copper records.
const pourCases=(()=>{
  const board='bd-plane-01';
  let ticket=0;
  const row=(type,id,value)=>JSON.stringify({type,id,ticket:++ticket})+'||'+(value===null?'':JSON.stringify(value))+'|\n';
  let zones='{"type":"DOCHEAD"}||'+JSON.stringify({docType:'PCB',uuid:board,client:'fixture'})+'|\n';
  for(const [i,x] of [120,860].entries()){
    const id='pin'+i;
    zones+=row('COMPONENT',id,{x,y:230,layerId:1,angle:0,attrs:{Designator:'J'+(i+1)}});
    ['GND','VCC','3V3'].forEach((padNet,n)=>{zones+=row('PAD_NET',JSON.stringify(['PAD_NET',id,String(n+1),'p'+n]),{padNet})});
  }
  const def=(id,name,netName,layerId,x,y,w,h)=>row('POUR',id,{netName,layerId,width:0.2,name,order:0,
    path:[['R',x,y,w,h,0,0]],pourType:{pourType:'SOLID',fineness:8},keepIsland:false,locked:false});
  const fill=(id,x,y,w,h)=>row('POURED',JSON.stringify(['POURED',id]),{
    pourFill:[{strokeWidth:0,fill:true,path:[[x,y,'L',x+w,y,x+w,y-h,x,y-h,x,y]],id:'f-'+id}]});
  zones+=def('za','地平面','GND',1,40,460,900,400)+fill('za',60,440,860,360);
  zones+=def('zb','电源区','VCC',2,130,420,440,200)+fill('zb',150,400,400,160);
  zones+=def('zc','传感区','3V3',1,620,410,280,180)+fill('zc',640,390,240,140);
  const repour=zones+def('za','地平面','GND',1,40,460,720,400)+fill('zb',150,400,375,160)+
    def('zc','传感区','3V3',1,620,410,280,150)+fill('zc',640,390,240,110);
  const orphan=zones+row('POUR','za',null);
  const reordered=zones.split('\n').map(s=>{
    if(!s||!s.includes('{"type":"POUR'))return s;
    const p=s.indexOf('||')+2,obj=JSON.parse(s.slice(p,-1));
    return s.slice(0,p)+JSON.stringify(Object.fromEntries(Object.entries(obj).reverse()))+'|';
  }).join('\n');
  return {zones,repour,orphan,reordered};
})();
if(typeof module!=='undefined')module.exports=pourCases;
