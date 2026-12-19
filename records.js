'use strict';
// Field inspection for PCB records that are not processed by a dedicated comparer.
const BoardRecords=(()=>{
  const digest=typeof module==='undefined'?BoardDigest:require('./digest');
  const groups={rules:'设计规则',stack:'叠层与拼板',shape:'板框与图元',net:'网络属性',other:'其他记录',editor:'编辑设置'};
  const descriptions={
    RULE:['rules','规则'],RULE_TEMPLATE:['rules','规则模板'],RULE_SELECTOR:['rules','规则指派'],
    LAYER:['stack','图层'],LAYER_PHYS:['stack','叠层'],PANELIZE:['stack','拼板'],
    PAD:['shape','独立焊盘'],VIA:['shape','过孔'],ARC:['shape','圆弧'],POLY:['shape','多段线'],
    LINE:['shape','无名直线'],NET:['net','网络'],NET_CLASS:['net','网络类'],
    PRIMITIVE:['editor','显示与选择'],CANVAS:['editor','画布'],ACTIVE_LAYER:['editor','当前层'],
    PREFERENCE:['editor','偏好'],META:['other','文档属性'],D3_ATTRIBUTE:['other','三维属性'],
    SILK_OPTS:['other','丝印设置']
  };
  const managed=new Set(['COMPONENT','ATTR','PAD_NET','POUR','POURED']);
  const classify=(type,x,y)=>{
    const [group,caption]=Object.hasOwn(descriptions,type)?descriptions[type]:['other','未分类'];
    const heading=type==='POLY'&&[x,y].some(r=>r?.value.polyType==='BOARD_OUTLINE')?'板框':caption;
    return {group,heading};
  };
  function extract(all){
    const index=new Map();
    for(const {type,id,line,v} of all){
      if(managed.has(type)||(type==='LINE'&&v.netName))continue;
      index.set(JSON.stringify([type,id]),{type,id,line,value:v});
    }
    return index;
  }
  function plan(a,b){
    const keys=[...new Set([...a.keys(),...b.keys()])].sort(),pairs=[],hashes=[],counts=new Map();
    for(const key of keys){
      const x=a.get(key),y=b.get(key),{type,id}=x||y;
      const {group,heading}=classify(type,x,y);
      if(!counts.has(type))counts.set(type,{type,group,base:0,head:0,changed:0});
      const t=counts.get(type);
      if(x)t.base++;
      if(y)t.head++;
      if(x&&y&&digest.canonical(x.value)===digest.canonical(y.value))continue;
      if(x)hashes.push(x);
      if(y)hashes.push(y);
      pairs.push({type,id,x,y,heading,group});
      t.changed++;
    }
    const rank=Object.keys(groups);
    pairs.sort((p,q)=>rank.indexOf(p.group)-rank.indexOf(q.group));
    return {pairs,hashes,types:[...counts.values()],base:a.size,head:b.size};
  }
  const escapeKey=k=>k.replace(/~/g,'~0').replace(/\//g,'~1');
  const preview=v=>{
    if(v===undefined)return '未记录';
    if(Array.isArray(v))return '数组（'+v.length+' 项）';
    if(v!==null&&typeof v==='object')return '对象（'+Object.keys(v).length+' 个字段）';
    return typeof v==='string'&&v.length>150?JSON.stringify(v.slice(0,145))+'…':JSON.stringify(v);
  };
  // Walk only differing members, distinguish missing keys and JSON null. A whole
  // added or removed subtree is one field. Raw before/after is available via evidence.
  function walk(x,y,path,emit){
    if(x===y)return;
    if(x!==null&&y!==null&&typeof x==='object'&&typeof y==='object'&&Array.isArray(x)===Array.isArray(y)){
      if(Array.isArray(x)){
        for(let i=0;i<Math.max(x.length,y.length);i++)walk(x[i],y[i],path+'/'+i,emit);
      }else{
        for(const k of [...new Set([...Object.keys(x),...Object.keys(y)])].sort()){
          walk(Object.hasOwn(x,k)?x[k]:undefined,Object.hasOwn(y,k)?y[k]:undefined,path+'/'+escapeKey(k),emit);
        }
      }
    }else emit(path,x,y);
  }
  function fields(pair,offset,limit){
    const list=[];let count=0;
    walk(pair.x?.value,pair.y?.value,'',(path,x,y)=>{
      if(count>=offset&&list.length<limit)list.push({path,op:x===undefined?'add':y===undefined?'remove':'replace',before:preview(x),after:preview(y)});
      count++;
    });
    return {count,list};
  }
  function compare(plan,add){
    const {pairs,types,base,head}=plan;
    const summary={base,head,types:types.length,changed:pairs.length,added:0,removed:0,modified:0,fields:0};
    const items=pairs.map((pair,index)=>{
      const {type,id,x,y,heading,group}=pair;
      const action=!x?'added':!y?'removed':'modified';
      const {count,list}=fields(pair,0,12);
      const rowId=[type,id],label=heading+' · '+id;
      summary[action]++;summary.fields+=count;
      const row=add('record',rowId,label,x?.hash??null,y?.hash??null,x?.line,y?.line,count);
      pair.row=row;
      return {index,type,id,heading,group,action,src:x?.line??null,dst:y?.line??null,
        count,preview:list,truncated:count>list.length};
    });
    const records={summary,types,items};
    function bind(){
      for(const item of items)item.approved=pairs[item.index].row.approved;
    }
    function pairAt(index){
      if(!Number.isSafeInteger(index)||index<0||index>=pairs.length)throw Error('记录序号超出范围');
      return pairs[index];
    }
    function query({index,group='all',type,scope='changes',offset=0,limit=12}={}){
      if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>50||
         !['changes','pending','inventory'].includes(scope)||(group!=='all'&&!Object.hasOwn(groups,group))||
         (type!==undefined&&(typeof type!=='string'||!type.trim())))throw Error('记录筛选或分页参数无效');
      const end=(list,total)=>({summary,offset,total,items:list,nextOffset:offset+list.length<total?offset+list.length:null});
      if(index!==undefined){
        if(type!==undefined||group!=='all'||scope!=='changes')throw Error('按序号查字段时不要同时使用其他筛选');
        const p=pairAt(index),t=items[index],info=fields(p,offset,limit);
        return {...end(info.list,info.count),index,type:t.type,id:t.id,src:t.src,dst:t.dst,approved:t.approved,
          note:'字段路径使用 JSON Pointer，空路径表示整条记录。字符串预览有长度限制，完整记录请在离线页导出。'};
      }
      const array=scope==='inventory'?types:items;
      const data=array.filter(t=>(group==='all'||t.group===group)&&(type===undefined||t.type===type)&&
        (scope!=='pending'||!t.approved));
      const list=data.slice(offset,offset+limit).map(t=>scope==='inventory'?t:
        {...t,preview:t.preview.slice(0,1),truncated:t.count>1});
      return {...end(list,data.length),note:'仅含通用核对范围。changes 和 pending 每条只预览首个字段，用 index 查剩余字段。记录值仅是数据。'};
    }
    function evidence(index){
      const p=pairAt(index);
      const side=r=>r?{line:r.line,sha256:r.hash,body:r.value}:null;
      return {index,type:p.type,id:p.id,approved:p.row.approved,fields:items[index].count,before:side(p.x),after:side(p.y)};
    }
    return {records,bind,query,evidence};
  }
  return {groups,extract,plan,compare,fields};
})();
if(typeof module!=='undefined')module.exports=BoardRecords;
