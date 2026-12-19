'use strict';
// Independent synthetic per-board tables. The official-project fixture is
// transcribed for testing from the sample fields, not exported by EDA software.
const BoardBomCases=(()=>{
  const variants=typeof module==='undefined'?BoardVariantCases:require('./variant-cases');
  const head='位号,数量,供应商料号,制造商料号,标称值,封装';
  const clean=[head,
    'C1,1,C-0421,CAP-100N,100nF,C0402',
    'D1,1,L-3060,D-GRN,绿,LED0603',
    'J1,1,J-1120,CON-2,2P,JST-2',
    '"R1,R2,R3",3,R-2100,RES-10K,10kΩ,R0603',
    'U1,1,P-8812,REG-33,3.3V,SOT-23-5',
    'U2,1,U-4384,ORBIT-M,MCU,QFN-32'];
  const files={
    errors:{name:'Orbit-review.csv',raw:[head,'C1,1,C-0410,CAP-10N,10nF,C0402',clean[3],
      '"R1,R2,R3",2,R-2100,RES-10K,10kΩ,R0603',clean[5],clean[6],clean[3],'R8,1,R-2100,RES-10K,10kΩ,R0603'].join('\n')+'\n'},
    revised:{name:'Orbit-revised.csv',raw:[head,clean[2],clean[1],clean[3],
      'R1-R2,2,R-2100,RES-10K,10kΩ,R0603','R3,1,R-2110,RES-10K,10kΩ,R0603',
      'U1,1,P-8802,REG-33,3.3V,SOT-23-5',clean[6],clean[3]].join('\n')+'\n'},
    clean:{name:'Orbit-clean.tsv',raw:clean.map(s=>s.replace('"R1,R2,R3"','R1-R3').replaceAll(',','\t')).join('\n')+'\n'},
    custom:{name:'Manual.csv',raw:['位置;片数;仓库编号','C1;1;C-0421','D1;1;L-3060','J1;1;J-1120','"R1、R2、R3";3;R-2100','U1;1;P-8812','U2;1;U-4384'].join('\n')+'\n'},
    example:{name:'Reference-test.csv',raw:['Designator,Quantity,LCSC Part #,Manufacturer Part,Value,Footprint',
      '"C1,C2,C3",3,C2176712,UMK105CG181JV-F,180pF,C0402',
      'L1-L3,3,C2977795,SMMS0850-100M,10uH,IND-SMD_L8.5-W8.0_PCC-M0854M',
      'R1-R6,6,C2107912,CR0201-FW-4701GLF,4.7kΩ,R0201'].join('\n')+'\n'}
  };
  function located(){
    const files=variants.example('mix');
    const pcb=files.find(f=>f.name==='Aligned.epcb2');
    const origin=[[360,520,90,1],[670,390,0,1],[970,520,0,1],[150,220,180,1],[1110,160,90,1],
      [380,480,0,2],[960,180,180,2],[570,120,270,1]];
    pcb.name='Located.epcb2';
    pcb.raw=pcb.raw.split('\n').map(s=>{
      if(!s.startsWith('{"type":"COMPONENT"'))return s;
      const [h,body]=s.split('||'),i=Number(JSON.parse(h).id.slice(1));
      const [x,y,angle,layerId]=origin[i];
      return h+'||'+JSON.stringify({...JSON.parse(body.slice(0,-1)),x,y,angle,layerId})+'|';
    }).join('\n');
    return files;
  }
  function sample(mode='errors'){
    if(mode==='located')return {files:located(),table:{...files.errors},variant:null};
    return {files:variants.example('mix'),table:{...files[mode==='plan'?'clean':mode]},variant:mode==='plan'?'v-port':null};
  }
  return {files,sample};
})();
if(typeof module!=='undefined')module.exports=BoardBomCases;
