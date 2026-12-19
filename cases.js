'use strict';
const examples=(()=>{
  const id='bd-example-01';
  let tick=0;
  const rec=(type,id,v)=>JSON.stringify({type,id,ticket:++tick})+'||'+(v===null?'':JSON.stringify(v))+'|\n';
  const pin=(c,n,net)=>rec('PAD_NET',JSON.stringify(['PAD_NET',c,String(n),'pad'+n]),{padNet:net});
  let base='{"type":"DOCHEAD"}||{"docType":"PCB","uuid":"'+id+'","client":"local"}|\n';
  function comp(c,ref,pins,value){
    base+=rec('COMPONENT',c,{attrs:{Value:value}})+rec('ATTR',c+'d',{key:'Designator',value:ref,parentId:c});
    pins.forEach((net,i)=>base+=pin(c,i+1,net));
  }
  comp('p','J1',['3V3','GND','SDA','SCL'],'HEADER4');
  comp('u','U1',['GND','SCL','SDA','3V3'],'SENSOR');
  comp('r','R1',['3V3','SDA'],'4.7k');
  comp('s','R2',['3V3','SCL'],'4.7k');
  const change=rec('COMPONENT','r',{attrs:{Value:'10k'}});
  const intent={schema:1,board:id,changes:[['part',['r','Value'],'4.7k','10k']]};
  const rename=pin('u',3,'I2C_D')+pin('r',2,'I2C_D')+pin('p',3,'I2C_D');
  return {base,planned:base+change,extra:base+change+pin('p',3,'GND'),rename:base+rename,
    missing:base+rec('PAD_NET',JSON.stringify(['PAD_NET','p','3','pad3']),null),
    swapped:base+pin('p',3,'SCL')+pin('p',4,'SDA'),intent};
})();
if(typeof module!=='undefined')module.exports=examples;
