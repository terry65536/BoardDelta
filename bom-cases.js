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
    clean:{name:'Orbit-clean.tsv',raw:clean.map(s=>s.replace('"R1,R2,R3"','R1-R3').replaceAll(',','\t')).join('\n')+'\n'},
    custom:{name:'Manual.csv',raw:['位置;片数;仓库编号','C1;1;C-0421','D1;1;L-3060','J1;1;J-1120','"R1、R2、R3";3;R-2100','U1;1;P-8812','U2;1;U-4384'].join('\n')+'\n'},
    example:{name:'Reference-test.csv',raw:['Designator,Quantity,LCSC Part #,Manufacturer Part,Value,Footprint',
      '"C1,C2,C3",3,C2176712,UMK105CG181JV-F,180pF,C0402',
      'L1-L3,3,C2977795,SMMS0850-100M,10uH,IND-SMD_L8.5-W8.0_PCC-M0854M',
      'R1-R6,6,C2107912,CR0201-FW-4701GLF,4.7kΩ,R0201'].join('\n')+'\n'}
  };
  function sample(mode='errors'){
    return {files:variants.example('mix'),table:{...files[mode==='plan'?'clean':mode]},variant:mode==='plan'?'v-port':null};
  }
  return {files,sample};
})();
if(typeof module!=='undefined')module.exports=BoardBomCases;
