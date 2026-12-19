'use strict';
// Footprint PAD records are local to their document. A component instance
// references a definition, while PAD_NET[3] points at a physical pad ID.
const BoardFootprints=(()=>{
  const digest=typeof module==='undefined'?BoardDigest:require('./digest');
  const records=typeof module==='undefined'?BoardRecords:require('./records');
  const key=(a,b)=>JSON.stringify([a,b]);
  const text=x=>typeof x==='string'&&x.trim().length>0;
  const num=x=>Number.isFinite(x)?x:null;
  const union=(a,b)=>[...new Set([...a.keys(),...b.keys()])].sort();
  function describe(rec){
    if(!rec)return null;
    const v=rec.value,d=v.defaultPad,h=v.hole;
    return {line:rec.line,num:v.num==null?null:String(v.num),layer:num(v.layerId),
      x:num(v.centerX),y:num(v.centerY),angle:num(v.padAngle),shape:text(d?.padType)?d.padType:null,
      width:num(d?.width),height:num(d?.height),hole:h?{shape:h.holeType??null,width:num(h.width),height:num(h.height)}:null,
      special:Array.isArray(v.specialPad)&&v.specialPad.length>0};
  }
  function build(heads,latest,components,links){
    const defs=new Map(),users=new Map(),issues=[],bindings=new Map();
    for(const [uuid,line] of heads)defs.set(uuid,{uuid,line,title:uuid,pads:new Map()});
    for(const rec of latest.values()){
      if(rec.v==='')continue;
      const lib=defs.get(rec.fp);
      if(rec.type==='META'){
        if(text(rec.v.title))lib.title=rec.v.title;
      }else if(rec.type==='PAD'){
        lib.pads.set(rec.id,{value:rec.v,line:rec.line});
      }
    }
    for(const c of components.values()){
      const field=c.fields.get('Footprint');
      if(!text(field?.value))continue;
      const uuid=field.value;
      if(!users.has(uuid))users.set(uuid,new Map());
      users.get(uuid).set(c.id,{ref:c.name,footprintLine:field.line,refLine:c.fields.get('Designator').line});
      if(!defs.has(uuid))issues.push({code:'missing_def',uuid,ref:c.name,line:field.line});
    }
    for(const t of links){
      const c=components.get(t.parent),uuid=c.fields.get('Footprint')?.value;
      const lib=defs.get(uuid);
      if(!lib)continue;
      const rec=lib.pads.get(t.pid),k=key(t.parent,t.pid);
      const signal={number:t.number,net:t.net,line:t.line,verified:!!rec&&rec.value.num!=null&&String(rec.value.num)===t.number};
      if(bindings.has(k)){
        issues.push({code:'ambiguous',uuid,ref:c.name,padId:t.pid,line:t.line});
        bindings.set(k,{verified:false,ambiguous:true});continue;
      }
      bindings.set(k,signal);
      if(!rec)issues.push({code:'missing_pad',uuid,ref:c.name,padId:t.pid,line:t.line,number:t.number});
      else if(rec.value.num==null||String(rec.value.num)!==t.number)
        issues.push({code:'number',uuid,ref:c.name,padId:t.pid,line:t.line,number:t.number,defined:rec.value.num==null?'未记录':String(rec.value.num),padLine:rec.line});
    }
    return {defs,users,bindings,issues};
  }
  function plan(a,b){
    const hashes=[],libraries=[],pairs=[],affected=new Set();
    const issues=[...a.issues.map(t=>({...t,side:'base'})),...b.issues.map(t=>({...t,side:'head'}))];
    const ids=new Set([...a.defs.keys(),...b.defs.keys(),...a.users.keys(),...b.users.keys()]);
    const stats={baseLibraries:a.defs.size,headLibraries:b.defs.size,basePads:0,headPads:0,changedLibraries:0,
      changedPads:0,affectedComponents:0,added:0,removed:0,modified:0,issues:issues.length};
    for(const uuid of [...ids].sort()){
      const old=a.defs.get(uuid),next=b.defs.get(uuid);
      const left=old?.pads||new Map(),right=next?.pads||new Map();
      const base=a.users.get(uuid)||new Map(),head=b.users.get(uuid)||new Map();
      const refs=union(base,head).map(id=>({id,before:base.get(id)||null,after:head.get(id)||null}));
      refs.sort((u,v)=>(u.after||u.before).ref.localeCompare((v.after||v.before).ref,'en',{numeric:true}));
      const lib={uuid,title:next?.title||old?.title||uuid,baseLine:old?.line??null,headLine:next?.line??null,
        basePads:left.size,headPads:right.size,changed:0,refs};
      libraries.push(lib);stats.basePads+=left.size;stats.headPads+=right.size;
      for(const pid of union(left,right)){
        const x=left.get(pid),y=right.get(pid);
        if(x&&y&&digest.canonical(x.value)===digest.canonical(y.value))continue;
        if(x)hashes.push(x);
        if(y)hashes.push(y);
        const action=!x?'added':!y?'removed':'modified';
        pairs.push({lib,pid,x,y,action});lib.changed++;stats[action]++;
      }
      if(lib.changed){
        stats.changedLibraries++;stats.changedPads+=lib.changed;
        for(const t of refs)affected.add(t.id);
      }
    }
    stats.affectedComponents=affected.size;
    return {hashes,libraries,pairs,stats,issues,a,b};
  }
  function compare(plan,add){
    const {libraries,pairs,stats,issues,a,b}=plan;
    const items=pairs.map((pair,index)=>{
      const {lib,pid,x,y,action}=pair;
      const before=describe(x),after=describe(y),number=after?.num??before?.num;
      const {count,list}=records.fields(pair,0,12);
      pair.row=add('footpad',[lib.uuid,pid],lib.title+' · 焊盘 '+(number??pid)+' ['+pid+']',
        x?.hash??null,y?.hash??null,x?.line,y?.line,count);
      return {index,uuid:lib.uuid,title:lib.title,padId:pid,action,before,after,
        references:lib.refs.length,count,preview:list,truncated:count>list.length};
    });
    const footprints={summary:stats,libraries,items,issues};
    function bind(){for(const p of items)p.approved=pairs[p.index].row.approved}
    function get(index){
      if(!Number.isSafeInteger(index)||index<0||index>=items.length)throw Error('封装变化序号超出范围');
      return pairs[index];
    }
    function reference(row,pid){
      const side=(data,ref)=>ref?{...ref,signal:data.bindings.get(key(row.id,pid))||null}:null;
      return {id:row.id,before:side(a,row.before),after:side(b,row.after)};
    }
    const note='按封装 UUID 和焊盘 ID 配对。引用数按两版元件 ID 并集，只有显式物理焊盘 ID 匹配才列出网络。引用不代表已发生电气故障。';
    function query({index,scope='changes',ref,offset=0,limit=12}={}){
      if(!['changes','refs','fields','issues','inventory'].includes(scope)||!Number.isSafeInteger(offset)||offset<0||
        !Number.isSafeInteger(limit)||limit<1||limit>50||(ref!==undefined&&!text(ref)))throw Error('封装筛选或分页无效');
      const page=(total,list)=>({summary:stats,scope,total,offset,items:list,nextOffset:offset+list.length<total?offset+list.length:null,note});
      const slice=list=>list.slice(offset,offset+limit);
      if(scope==='fields'||scope==='refs'){
        const p=get(index);
        if(scope==='fields'){
          if(ref!==undefined)throw Error('字段页不能筛选位号');
          const {count,list}=records.fields(p,offset,limit);
          return {...page(count,list),index};
        }
        const users=ref===undefined?p.lib.refs:p.lib.refs.filter(t=>t.before?.ref===ref||t.after?.ref===ref);
        return {...page(users.length,slice(users).map(t=>reference(t,p.pid))),index};
      }
      if(index!==undefined)throw Error('仅 refs 和 fields 使用 index');
      const matches=ref===undefined?null:new Set(libraries.filter(l=>l.refs.some(t=>t.before?.ref===ref||t.after?.ref===ref)).map(l=>l.uuid));
      const all=scope==='issues'?issues:scope==='inventory'?libraries:items;
      const list=ref===undefined?all:all.filter(p=>scope==='issues'?p.ref===ref:matches.has(p.uuid));
      return page(list.length,slice(list).map(p=>{
        if(scope==='issues')return p;
        if(scope==='inventory'){const {refs,...meta}=p;return {...meta,references:refs.length}}
        return {...p,preview:p.preview.slice(0,2),truncated:p.count>2};
      }));
    }
    function evidence(index){
      const {lib,pid,x,y}=get(index);
      const full=rec=>rec?{line:rec.line,sha256:rec.hash,body:rec.value}:null;
      return {change:items[index],before:full(x),after:full(y),references:lib.refs.map(t=>reference(t,pid)),
        issues:issues.filter(t=>t.uuid===lib.uuid&&(!t.padId||t.padId===pid))};
    }
    function drawing(index){
      const {lib}=get(index);
      const x=a.defs.get(lib.uuid)?.pads||new Map(),y=b.defs.get(lib.uuid)?.pads||new Map();
      return union(x,y).map(id=>({id,before:describe(x.get(id)),after:describe(y.get(id))}));
    }
    return {footprints,bind,query,evidence,drawing};
  }
  return {build,plan,compare};
})();
if(typeof module!=='undefined')module.exports=BoardFootprints;
