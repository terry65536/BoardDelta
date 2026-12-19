'use strict';
// Illustrative log, not a production circuit.
const routeCases=(()=>{
  const board='bd-line-01';
  let ticket=0;
  const rec=(type,id,v)=>JSON.stringify({type,id,ticket:++ticket})+'||'+(v?JSON.stringify(v):'')+'|\n';
  const draw=(id,netName,width,[startX,startY],[endX,endY],layerId=1)=>
    rec('LINE',id,{netName,layerId,startX,startY,endX,endY,width});
  let traces='{"type":"DOCHEAD"}||'+JSON.stringify({docType:'PCB',uuid:board,client:'offline-demo'})+'|\n';
  const rows=[
    ['VCC',16,[[70,390],[204,390],[264,450],[794,450],[854,390],[1000,390]]],
    ['SDA',9,[[70,288],[308,288],[354,334],[680,334],[726,288],[1000,288]]],
    ['SCL',9,[[70,190],[162,190],[214,138],[639,138],[691,190],[1000,190]]],
    ['GND',16,[[70,82],[349,82],[411,20],[764,20],[826,82],[1000,82]]]
  ];
  for(const [i,x] of [70,1000].entries()){
    const id='p'+i;
    traces+=rec('COMPONENT',id,{x,y:235,layerId:1,angle:180*i,attrs:{Designator:'J'+(i+1)}});
    rows.forEach(([padNet],j)=>{traces+=rec('PAD_NET',JSON.stringify(['PAD_NET',id,String(j+1),'v'+j]),{padNet})});
  }
  rows.forEach(([name,w,points],i)=>{
    for(let j=1;j<points.length;j++)traces+=draw('t'+i+j,name,w,points[j-1],points[j]);
  });
  const remove=id=>rec('LINE',id,null);
  const split=traces+remove('t33')+draw('a','GND',16,[764,20],[592,20])+
    draw('b','GND',16,[411,20],[592,20])+draw('t01','VCC',16,[204,390],[70,390]);
  const rework=split+remove('t03')+draw('c','VCC',16,[264,450],[391,450])+
    draw('d','VCC',6,[631,450],[391,450])+draw('e','VCC',16,[631,450],[794,450])+
    remove('t13')+draw('f','SDA',9,[354,334],[504,334])+draw('g','SDA',9,[680,334],[528,334])+
    draw('t23','SCL',12,[214,138],[639,138]);
  const permit={schema:1,board,changes:[['route',['SCL',1,214,138,639,138],9,12]]};
  return {traces,rework,split,permit};
})();
if(typeof module!=='undefined')module.exports=routeCases;
