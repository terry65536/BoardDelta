'use strict';
// PCB COMPONENT origins. No inference of body outlines, pad positions or routing.
const BoardPlacement=(()=>{
  const keys=['x','y','angle','layerId'];
  function parse(v,line) {
    const loc={};
    for(const key of keys) {
      const x=Object.hasOwn(v,key)?v[key]:null;
      if(x!==null && (!Number.isFinite(x)||Math.abs(x)>Number.MAX_SAFE_INTEGER||
          (key==='layerId'&&(!Number.isInteger(x)||x<1)))) {
        throw Error('第 '+line+' 行 · 元件 '+key+' 无效');
      }
      loc[key]=x;
    }
    return loc;
  }
  const located=p=>p!=null&&p.x!==null&&p.y!==null;
  function vector(dx,dy){
    const distance=Math.hypot(dx,dy);
    return {dx,dy,distance,distanceMm:distance*0.0254};
  }
  function relative(item,anchor){
    if(!item.move||!anchor?.move)return null;
    return vector(item.move.dx-anchor.move.dx,item.move.dy-anchor.move.dy);
  }
  function turn(x,y){
    let d=(y-x)%360;
    if(d>180)d-=360;
    if(d<=-180)d+=360;
    return d||0;
  }
  function compare(a,b,add){
    const stats={units:'mil',angleUnit:'deg',baseLocated:0,headLocated:0,
      comparable:0,changed:0,moved:0,rotated:0,layerChanges:0,partial:0,coverage:'none'};
    const items=[],index={base:new Map(),head:new Map()};
    const ids=[...new Set([...a.components.keys(),...b.components.keys()])].sort();
    const point=c=>c?{ref:c.name,line:c.line,...c.loc}:null;
    let any=false;
    for(const id of ids){
      const x=a.components.get(id),y=b.components.get(id);
      const before=point(x),after=point(y);
      const item={id,before,after,move:null,turn:null,layerChanged:null,changed:false};
      if(x)index.base.set(x.name,item);
      if(y)index.head.set(y.name,item);
      if(located(before))stats.baseLocated++;
      if(located(after))stats.headLocated++;
      if(located(before)&&located(after)){
        stats.comparable++;
        item.move=vector(after.x-before.x,after.y-before.y);
        if(item.move.distance>0)stats.moved++;
      }
      if(before?.angle!=null&&after?.angle!=null) {
        item.turn=turn(before.angle,after.angle);
        if(item.turn!==0)stats.rotated++;
      }
      if(before?.layerId!=null&&after?.layerId!=null) {
        item.layerChanged=before.layerId!==after.layerId;
        if(item.layerChanged)stats.layerChanges++;
      }
      if(keys.some(k=>before?.[k]!=null||after?.[k]!=null))any=true;
      if([before,after].some(p=>p&&keys.some(k=>p[k]===null)))stats.partial++;
      // The permit includes the exact recorded fields. Addition/deletion of a placed
      // component has its own placement row so an old BOM approval cannot cover it.
      item.changed=keys.some(k=>{
        if(k==='angle'&&item.turn!==null)return item.turn!==0;
        return (before?.[k]??null)!==(after?.[k]??null);
      });
      if(item.changed){
        stats.changed++;
        add('placement',id,(x||y).name+' · 布局',x?.loc??null,y?.loc??null,x?.line,y?.line);
      }
      items.push(item);
    }
    stats.coverage=!any?'none':stats.partial?'partial':'complete';
    items.sort((p,q)=>Number(q.changed)-Number(p.changed)||
      (q.move?.distance||0)-(p.move?.distance||0));
    const changed=items.slice(0,stats.changed);
    function query({ref,anchor,side='base',scope='changed',offset=0,limit=12}={}){
      if(!['base','head'].includes(side)||!['changed','all'].includes(scope)||
          !Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>50)
        throw Error('版本、范围或分页参数无效');
      function resolve(name){
        const found=index[side].get(name);
        if(!found)throw Error('当前版本未找到该位号');
        return found;
      }
      const origin=anchor===undefined?null:resolve(anchor);
      if(origin&&!origin.move)throw Error('参考元件须在两版中都有完整坐标');
      const list=ref!==undefined?[resolve(ref)]:scope==='all'?items:changed;
      const result=list.slice(offset,offset+limit).map(p=>origin?{...p,relative:relative(p,origin)}:p);
      return {stats,anchor:origin,offset,total:list.length,items:result,
        nextOffset:offset+result.length<list.length?offset+result.length:null,
        note:'坐标和距离用 mil，distanceMm 用毫米。relative 仅扣除参考元件的平移。转角为记录角度差，换层时不推断镜像姿态。'};
    }
    return {layout:{...stats,items},query};
  }
  return {parse,located,relative,compare};
})();
if(typeof module!=='undefined')module.exports=BoardPlacement;
