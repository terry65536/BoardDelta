'use strict';
// Bind coordinates to the winning PCB COMPONENT via the already paired SCH / PCB row.
// A coincident designator never substitutes for an unambiguous identity.
const BoardBomLocations=(()=>{
  const placement=typeof module==='undefined'?BoardPlacement:require('./placement');
  const mm=mil=>Number((mil*0.0254).toFixed(8));
  const reasons={
    noRef:'物料表行没有可用位号',noProject:'工程内无对应位号',ambiguous:'工程内同名位号不唯一',
    excluded:'工程标记为不转 PCB',unpaired:'图板身份或位号未核实',missing:'PCB 缺少 X 或 Y 坐标',
    invalid:'PCB 坐标、角度或层号格式无效',layer:'层号缺失或不属于顶层、底层'
  };
  function prepare(base,items){
    const summary={top:0,bottom:0,located:0,unplaced:0,unplacedReview:0,topReview:0,bottomReview:0};
    const rows=items.map(t=>{
      const {index,ref,kind}=t,brief={index,ref,kind};
      const unavailable=(reason,source)=>({...brief,side:'unplaced',reason,message:reasons[reason],...(source?{source}:{})});
      if(!ref)return unavailable('noRef');
      if(t.candidates.length===0)return unavailable('noProject');
      if(t.candidates.length!==1)return unavailable('ambiguous');
      const row=base.report.rows[t.candidates[0]];
      if(row.kind==='excluded')return unavailable('excluded');
      if(!row.left||!row.right||!row.uid||row.left.ref!==ref||row.right.ref!==ref||!['ok','changed'].includes(row.kind))
        return unavailable('unpaired');
      const {file,line,id}=row.right,source={file,line,id};
      let pos;
      try{pos=placement.parse(base.originAt(row.index).value,line)}
      catch{return unavailable('invalid',source)}
      if(!placement.located(pos))return unavailable('missing',source);
      if(![1,2].includes(pos.layerId))return unavailable('layer',source);
      return {...brief,side:pos.layerId===1?'top':'bottom',source,...pos,xMm:mm(pos.x),yMm:mm(pos.y)};
    });
    for(const t of rows){
      summary[t.side]++;
      if(t.side!=='unplaced')summary.located++;
      if(!['ok','excluded'].includes(t.kind))summary[t.side+'Review']++;
    }
    function neighbors(index){
      const p=rows[index],out=[];
      if(p.side==='unplaced')return out;
      for(const t of rows){
        if(t.index===index||p.side!==t.side)continue;
        const distance=Math.hypot(t.x-p.x,t.y-p.y);
        if(out.length===3&&distance>=out[2].distance)continue;
        const next={index:t.index,ref:t.ref,distance,distanceMm:mm(distance)};
        let j=out.length;
        while(j>0&&out[j-1].distance>distance)j--;
        out.splice(j,0,next);if(out.length>3)out.pop();
      }
      return out;
    }
    function sourceLine(index){
      if(!rows[index]?.source)throw Error('此项没有已核实的 PCB 元件源行');
      const {file,line,body}=base.originAt(items[index].candidates[0]);
      return {file,line,body};
    }
    return {report:{basis:'PCB.COMPONENT',unit:'mil',summary,items:rows},neighbors,sourceLine};
  }
  return {prepare};
})();
if(typeof module!=='undefined')module.exports=BoardBomLocations;
