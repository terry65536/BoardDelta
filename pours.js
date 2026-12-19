'use strict';
// Independent comparisons of the user-defined POUR and the stored POURED body.
// The latter is evidence about serialized data only, never a connectivity check.
const BoardPours=(()=>{
  const node=typeof module!=='undefined'&&!!module.exports;
  const isObj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  const title={added:'新增定义',removed:'移除定义',definition:'仅定义变化',fill:'仅填充变化',
    both:'两者均变',same:'记录一致',orphan:'填充缺少定义'};
  const notes={added:'新增了铺铜定义，请核对网络、层和填充记录。',removed:'新版缺少此定义，需核对是否有意移除。',
    definition:'定义变化，填充记录保持原样。请在 EDA 中核实是否需要重新铺铜。',
    fill:'定义未变，填充记录不同。请结合其他改动，检查重新铺铜的结果。',
    both:'两份记录都发生变化。可分别查阅定义和填充的第一处差异。',
    same:'两版记录一致。仅比较保存的记录，无法证明填充是最新的。',
    orphan:'至少有一版出现独立填充记录，缺少对应定义。请检查原始工程。'};
  function canonical(x,depth=0){
    if(depth>100)throw Error('铺铜记录嵌套超过 100 层');
    if(typeof x==='number'&&!Number.isFinite(x))throw Error('铺铜记录包含无效数字');
    if(x===null||typeof x!=='object')return JSON.stringify(x);
    if(Array.isArray(x))return '['+x.map(t=>canonical(t,depth+1)).join(',')+']';
    return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k],depth+1)).join(',')+'}';
  }
  function extract(records){
    const byId=new Map();
    for(const r of records){
      if(!['POUR','POURED'].includes(r.type))continue;
      const fail=t=>{throw Error('第 '+r.line+' 行 · '+t)};
      let id=r.id,key='definition';
      if(r.type==='POURED'){
        let k;try{k=JSON.parse(id)}catch{fail('填充标识不能解析')}
        if(!Array.isArray(k)||k.length!==2||k[0]!=='POURED'||typeof k[1]!=='string'||!k[1].trim())
          fail('无法关联填充与铺铜定义');
        id=k[1];key='fill';
        if(!Array.isArray(r.v.pourFill)||r.v.pourFill.some(x=>!isObj(x)||!Array.isArray(x.path)))
          fail('POURED.pourFill 或路径不完整');
      }else{
        if(!Number.isSafeInteger(r.v.layerId)||r.v.layerId<1||typeof r.v.netName!=='string'||
          !Array.isArray(r.v.path)||!r.v.path.length||r.v.path.some(t=>!Array.isArray(t)||!t.length))
          fail('POUR 缺少有效的网络、层号或路径');
      }
      if(!byId.has(id))byId.set(id,{id});
      const pair=byId.get(id);
      if(pair[key])fail('同一铜区有多份有效记录，无法唯一配对');
      pair[key]={line:r.line,value:r.v};
    }
    return byId;
  }
  const records=pairs=>[...pairs.values()].flatMap(t=>[t.definition,t.fill]).filter(Boolean);
  function sign(pairs){
    if(!pairs.size)return;
    if(!node)throw Error('请使用页面的异步核对入口');
    const {createHash}=require('node:crypto');
    for(const rec of records(pairs))rec.hash=createHash('sha256').update(canonical(rec.value),'utf8').digest('hex');
  }
  async function webSign(pairs){
    if(!pairs.size)return;
    if(!globalThis.crypto?.subtle)throw Error('此浏览器无法本地校验铺铜，请使用离线 CLI 或在支持 Web Crypto 的本地页面打开');
    const encoder=new TextEncoder(),all=records(pairs);
    for(let i=0;i<all.length;i+=12)await Promise.all(all.slice(i,i+12).map(async rec=>{
      const digest=await globalThis.crypto.subtle.digest('SHA-256',encoder.encode(canonical(rec.value)));
      rec.hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
    }));
  }
  const preview=v=>v===undefined?'未记录':Array.isArray(v)?'数组（'+v.length+' 项）':
    isObj(v)?'对象（'+Object.keys(v).length+' 个字段）':typeof v==='string'&&v.length>110?v.slice(0,106)+'…':JSON.stringify(v);
  function first(x,y,path=''){
    if(x===y)return null;
    if((isObj(x)&&isObj(y))||(Array.isArray(x)&&Array.isArray(y))){
      const keys=Array.isArray(x)?null:[...new Set([...Object.keys(x),...Object.keys(y)])].sort();
      const n=keys?keys.length:Math.max(x.length,y.length);
      for(let i=0;i<n;i++){
        const k=keys?keys[i]:String(i);
        const next=first(Object.hasOwn(x,k)?x[k]:undefined,Object.hasOwn(y,k)?y[k]:undefined,
          path+'/'+k.replace(/~/g,'~0').replace(/\//g,'~1'));
        if(next)return next;
      }
      return null;
    }
    return {path:path||'',before:preview(x),after:preview(y)};
  }
  function rectangle(path){
    if(!Array.isArray(path)||path.length!==1)return null;
    const r=path[0];
    if(r.length!==7||r[0]!=='R'||r[5]!==0||r[6]!==0||!r.slice(1,5).every(n=>Number.isFinite(n)&&Math.abs(n)<=1e9)||r[3]<=0||r[4]<=0)return null;
    return {x:r[1],y:r[2],width:r[3],height:r[4]};
  }
  function describe(pair){
    if(!pair)return null;
    const d=pair.definition?.value,f=pair.fill?.value.pourFill;
    return {name:typeof d?.name==='string'?d.name:'',net:d?.netName??null,layer:d?.layerId??null,
      definitionLine:pair.definition?.line??null,fillLine:pair.fill?.line??null,
      rect:rectangle(d?.path),objects:f?.length??null,paths:f?.reduce((n,t)=>n+t.path.length,0)??null,
      definitionHash:pair.definition?.hash??null,fillHash:pair.fill?.hash??null};
  }
  const token=p=>p?[p.definitionHash,p.fillHash]:null;
  function compare(a,b,add){
    const stats={zones:0,changed:0,definitionChanged:0,fillChanged:0,definitionOnly:0,fillOnly:0,
      both:0,orphans:0,missingHeadFill:0},items=[];
    for(const id of [...new Set([...a.keys(),...b.keys()])].sort()){
      const x=a.get(id),y=b.get(id);
      const before=describe(x),after=describe(y);
      const d=x?.definition?.hash!==y?.definition?.hash;
      const f=x?.fill?.hash!==y?.fill?.hash;
      const orphan=!!((x&&!x.definition)||(y&&!y.definition));
      const kind=orphan?'orphan':!x?'added':!y?'removed':d&&f?'both':d?'definition':f?'fill':'same';
      const delta=k=>first(x?.[k]?.value,y?.[k]?.value);
      const name=after?.name||before?.name||id;
      const item={id,name,before,after,kind,changed:d||f,definitionChanged:d,fillChanged:f,
        definitionDiff:d?delta('definition'):null,fillDiff:f?delta('fill'):null,
        note:kind==='definition'&&!x.fill&&!y.fill?'定义有变化，两版都没有填充记录。请核对工程。':notes[kind]};
      stats.zones++;
      if(orphan)stats.orphans++;
      if(y?.definition&&!y.fill)stats.missingHeadFill++;
      if(d)stats.definitionChanged++;
      if(f)stats.fillChanged++;
      if(kind==='definition')stats.definitionOnly++;
      if(kind==='fill')stats.fillOnly++;
      if(kind==='both')stats.both++;
      if(d||f){
        stats.changed++;
        const where=p=>d?p?.definitionLine??p?.fillLine:p?.fillLine;
        add('pour',id,name+' · '+title[kind],token(before),token(after),where(before),where(after));
      }
      items.push(item);
    }
    const ranking=['orphan','definition','fill','both','added','removed','same'];
    items.sort((x,y)=>ranking.indexOf(x.kind)-ranking.indexOf(y.kind));
    const pours={...stats,items};
    function query({id,net,scope='changed',limit=12,offset=0}={}){
      if(!['all','changed','definition','fill','orphan'].includes(scope)||!Number.isSafeInteger(offset)||offset<0||
        !Number.isSafeInteger(limit)||limit<1||limit>50||[id,net].some(s=>s!==undefined&&(typeof s!=='string'||!s.trim())))
        throw Error('铺铜筛选或分页参数无效');
      const list=items.filter(p=>(id===undefined||p.id===id)&&(net===undefined||p.before?.net===net||p.after?.net===net)&&
        (scope==='all'||(scope==='changed'?(p.changed||p.kind==='orphan'):scope==='definition'?p.definitionChanged:
          scope==='fill'?p.fillChanged:p.kind==='orphan')));
      const page=list.slice(offset,offset+limit);
      return {stats,items:page,offset,total:list.length,nextOffset:offset+page.length<list.length?offset+page.length:null,
        note:'按定义 ID 配对。差异路径仅列各记录首处差异。填充记录是否变化不能证明是否已重新铺铜。'};
    }
    return {pours,query};
  }
  return {title,extract,sign,webSign,compare};
})();
if(typeof module!=='undefined')module.exports=BoardPours;
