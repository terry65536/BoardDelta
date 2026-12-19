'use strict';
// Synthetic examples include independent page-local catalogs.
const BoardVariantCases=(()=>{
  const f=typeof module==='undefined'?BoardCheckCases:require('./cross-cases');
  const {row,document:doc}=f;
  const bundle=(page,group,changes)=>doc('COMPONENT_GROUP_DATA',page+'@'+group)+changes.map(([id,d,t])=>
    row('GROUP_DATA',id,typeof d==='string'?{Device:d}:d,t??20)).join('');
  const variant=(id,title,group)=>doc('VARIANT',id)+row('META','META',{title,schematicId:'sch'})+
    row('VARIANT_GROUPED','VARIANT_GROUPED',{notGrouped:false})+doc('COMPONENT_GROUP',group)+
    row('META','META',{title:'',schematicId:'sch',belong:id,parent:''});
  const device=(id,fp,value,part,sku)=>doc('DEVICE',id)+row('META','META',{title:part,attributes:{
    'Convert to PCB':'yes','Add into BOM':'yes',Footprint:fp,Value:value,'Manufacturer Part':part,'Supplier Part':sku}});
  function example(mode='mix'){
    const files=f.example('clean');
    for(const t of files.slice(2)){
      t.name='V-'+t.name;
      t.raw+=device('c220','C0603','220nF','CAP-220N','C-0651')+
        device('r47','R0603','4.7kΩ','RES-4K7','R-2470')+device('r22','R0603','22kΩ','RES-22K','R-2220');
    }
    let raw=bundle('power','gp',[['s0','c220'],['s2','r47'],['s3','wire']])+
      bundle('logic','gp',[['s4','mcu-v2'],['s5','r47']])+variant('v-port','便携版','gp')+
      bundle('power','gl',[['s2','r22']])+bundle('logic','gl',[['s6','r22'],['s7',{Note:'需核实'}]])+
      variant('v-lab','调试版','gl');
    if(mode==='collision')raw=variant('v-test','重复覆盖','ga')+doc('COMPONENT_GROUP','gb')+
      row('META','META',{title:'',schematicId:'sch',belong:'v-test',parent:''})+
      bundle('power','ga',[['s2','r47']])+bundle('power','gb',[['s2','r22']]);
    if(mode==='undo')raw=variant('v-stock','恢复原版','ga')+bundle('power','ga',[['s2','r47'],['s2',null,21],['s0','c100']]);
    if(mode==='partial')files.pop();
    files.push({name:mode==='collision'?'Duplicate.evar':mode==='undo'?'Reverted.evar':'Orbit.evar',raw});
    return files;
  }
  return {example,bundle,variant,device};
})();
if(typeof module!=='undefined')module.exports=BoardVariantCases;
