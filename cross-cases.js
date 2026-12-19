'use strict';
// Synthetic two-sheet example. Editable from the sample files, no external resources.
const BoardCheckCases=(()=>{
  const document=(docType,uuid)=>'{"type":"DOCHEAD"}||'+JSON.stringify({docType,uuid,client:'studio'})+'|\n';
  const row=(type,id,body,ticket=10)=>JSON.stringify({type,id,ticket})+'||'+(body===null?'':JSON.stringify(body))+'|\n';
  const catalog=[
    ['c100','C0402','100nF','CAP-100N','C-0421'],
    ['reg','SOT-23-5','3.3V','REG-33','P-8812'],
    ['r10','R0603','10kΩ','RES-10K','R-2100'],
    ['mcu','QFN-32','MCU','ORBIT-M','U-4384'],
    ['diode','LED0603','绿','D-GRN','L-3060'],
    ['wire','JST-2','2P','CON-2','J-1120']
  ];
  function base(pcb){
    return catalog.map(([id,fp,value,mpn,sku])=>document('DEVICE',id)+row('META','META',{title:mpn,attributes:{
      'Convert to PCB':'yes',Footprint:fp,Value:id==='c100'&&pcb?'10nF':value,
      'Manufacturer Part':mpn,'Supplier Part':id==='c100'&&pcb?'C-0410':sku
    }})).join('');
  }
  const project={name:'Orbit.eprj3',raw:JSON.stringify({name:'Orbit',profile:{
    pcbs:{orbit:{uuid:'orbit',title:'Orbit',board:'b1'}},schematics:{sch:{uuid:'sch',board:'b1'}},
    sheets:{power:{uuid:'power',title:'电源',schematic_uuid:'sch'},logic:{uuid:'logic',title:'控制',schematic_uuid:'sch'}}
  }},null,2)};
  function example(mode='drift'){
    const drift=mode==='drift',repeat=mode==='duplicate';
    let pcb=base(drift)+document('PCB','orbit')+row('META','META',{title:'Orbit',board:'b1'});
    let power=base(false)+document('SCH_PAGE','power')+row('META','META',{title:'电源',schematic:'sch'});
    let logic=base(false)+document('SCH_PAGE','logic')+row('META','META',{title:'控制',schematic:'sch'});
    const parts=[['C1','c100'],['U1','reg'],['R1','r10'],['J1','wire'],['U2','mcu'],['R2','r10'],['R3','r10'],['D1','diode']];
    parts.forEach(([ref,dev],i)=>{
      const uid='obj-'+(101+i);
      const sch=row('COMPONENT','s'+i,{attrs:{Device:dev}})+
        row('ATTR','u'+i,{parentId:'s'+i,key:'Unique ID',value:repeat&&i===5?'obj-103':uid})+
        row('ATTR','d'+i,{parentId:'s'+i,key:'Designator',value:ref})+
        row('ATTR','f'+i,{parentId:'s'+i,key:'Footprint',value:null});
      if(i<4)power+=sch;else logic+=sch;
      if(!drift||ref!=='D1'){
        pcb+=row('COMPONENT','p'+i,{attrs:{Device:dev,'Unique ID':uid}})+
          row('ATTR','r'+i,{parentId:'p'+i,key:'Designator',value:drift&&i===4?'U5':ref})+
          row('ATTR','k'+i,{parentId:'p'+i,key:'Footprint',value:drift&&i===4?'QFN-48':catalog.find(t=>t[0]===dev)[1]});
      }
    });
    if(drift)pcb+=row('COMPONENT','p-extra',{attrs:{'Unique ID':'obj-207',Designator:'R7',Device:'r10'}});
    logic+=row('COMPONENT','test',{attrs:{Designator:'TP1','Unique ID':'test-1','Convert to PCB':'no'}});
    return [{...project},{name:drift?'Orbit.epcb2':'Aligned.epcb2',raw:pcb},{name:'Power.esch2',raw:power},
      ...(mode==='partial'?[]:[{name:repeat?'Duplicate.esch2':'Logic.esch2',raw:logic}])];
  }
  return {example,document,row};
})();
if(typeof module!=='undefined')module.exports=BoardCheckCases;
