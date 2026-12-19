'use strict';
// Synthetic same-net fixture. Each device has two recorded signal endpoints.
const layoutCases=(()=>{
  const board='bd-motion-01';
  const parts=[
    ['J1',90,175],['J2',925,208,180],['U1',489,230],['U2',712,112,90],
    ['C1',70,395,90],['C2',190,395,90],['C3',350,310,90],['C4',620,310,90],
    ['C5',350,140,90],['C6',620,140,90],['R1',795,355,90],['R2',795,237,90],
    ['R3',487,395],['R4',487,55],['R5',200,66],['R6',70,66],
    ['D1',925,355,180],['D2',925,72,180],['X1',335,225],['TP1',647,405],
  ];
  const head='{"type":"DOCHEAD"}||'+JSON.stringify({docType:'PCB',uuid:board,client:'fixture'})+'|\n';
  const rec=(type,id,ticket,data)=>JSON.stringify({type,id,ticket})+'||'+JSON.stringify(data)+'|\n';
  const loc=([ref,x,y,angle=0])=>({x,y,angle,layerId:1});
  const cid=i=>'m'+String(i+1).padStart(2,'0');
  const comp=(i,v,ticket)=>rec('COMPONENT',cid(i),ticket,{...v,attrs:{Designator:parts[i][0]}});
  let origin=head;
  parts.forEach((part,i)=>{
    origin+=comp(i,loc(part),3*i+1);
    for(let j=1;j<=2;j++){
      const id=JSON.stringify(['PAD_NET',cid(i),String(j),'p'+j]);
      origin+=rec('PAD_NET',id,3*i+1+j,{padNet:j===1?'GND':'SIGNAL_'+i%4});
    }
  });
  const turn={...loc(parts[2]),angle:90};
  const shift=origin+comp(0,{...loc(parts[0]),x:170,y:235},101)+comp(2,turn,102)+
    comp(11,{...loc(parts[11]),layerId:2},103);
  const plan={schema:1,board,changes:[['placement',cid(2),loc(parts[2]),turn]]};
  const drift=origin+parts.map((p,i)=>comp(i,{...loc(p),x:p[1]+100+(i===0?30:0),y:p[2]-50},201+i)).join('');
  return {origin,shift,plan,drift};
})();
if(typeof module!=='undefined')module.exports=layoutCases;
