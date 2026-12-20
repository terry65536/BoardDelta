'use strict';
const BoardJoint=(()=>{
  const web=typeof module==='undefined',cut=web?BoardCutover:require('./cutover'),
    solver=web?BoardJointSolver:require('./joint-solver'),pool=web?BoardPool:require('./pool'),digest=web?BoardDigest:require('./digest');
  const schema='boarddelta.joint/1',ok=(v,m)=>{if(!v)throw Error(m)};
  const bytes=s=>new TextEncoder().encode(s).length;
  function compute(base,input){
    const r=base.report,{board,ticket,basisPoints,finalId}=r;
    const {options,summary,materials,lots,rows,choices}=solver.optimize(r,input);
    for(const m of materials){
      const source=r.materials.find(t=>t.sku===m.sku);
      const {mpn,value,pkg,changedRefs}=source;
      const examples=r.changes.filter(t=>t.next===m.sku||t.old===m.sku).slice(0,5);
      Object.assign(m,{mpn,value,pkg,changedRefs,examples});
    }
    const status=summary.feasible&&summary.sourceStatus==='match'&&(options.target===null||summary.met)?'ready':'review';
    let plan=null;
    if(summary.feasible){
      const skus=new Set(materials.map(t=>t.sku));
      const extra=base.options.extra.filter(t=>!skus.has(t[1]));
      for(const t of rows)if(t.extra+t.give)extra.push([t.lot,t.sku,t.extra+t.give]);
      plan=cut.compute(base.ctx,{split:lots.map(t=>t.next),extra});
      const s=plan.report.summary;
      ok(s.feasible&&s.next===summary.next&&s.extra===r.summary.extra+summary.spent,'逐料复算未通过');
      for(const m of materials){
        ok(rows.filter(t=>t.sku===m.sku).reduce((s,t)=>s+t.give,0)===m.spent&&m.spent<=m.quantity,'待分件数复核不符');
      }
    }
    const report={schema:'boarddelta.joint-report/1',status,board,ticket,basisPoints,finalId,summary,materials,lots,rows,choices};
    function query({scope='lots',lot,sku,offset=0,limit=12}={}){
      ok(['lots','materials','rows','choices','blocked'].includes(scope),'联合查询范围无效');
      ok(lot===undefined||['lots','rows','blocked'].includes(scope)&&lots.some(t=>t.lot===lot),'批次或查询范围无效');
      ok(sku===undefined||['rows','materials','choices'].includes(scope)&&materials.some(t=>t.sku===sku),'料号或查询范围无效');
      ok(Number.isSafeInteger(offset)&&offset>=0&&offset<=999999999&&Number.isInteger(limit)&&limit>0&&limit<=50,'分页参数无效');
      const data=(scope==='blocked'?lots.filter(t=>t.min===null):report[scope]).filter(t=>
        (lot===undefined||lot===t.lot)&&(sku===undefined||sku===t.sku||t.add?.some(v=>v[0]===sku)));
      return {status,scope,total:data.length,offset,items:data.slice(offset,offset+limit),nextOffset:offset+limit<data.length?offset+limit:null};
    }
    return {base,options,plan,report,query};
  }
  function tryChoice(a,id){
    const pick=a.report.choices.find(t=>t.id===id);ok(pick,'补料选项无效');
    const plus=new Map(pick.add);
    const supplies=a.options.supplies.map(([sku,q])=>[sku,q+(plus.get(sku)||0)]);
    const b=compute(a.base,{...a.options,supplies});
    ok(b.report.summary.next===pick.next&&pick.split.every((x,i)=>x===b.report.lots[i].next),'补料后复算不符');
    return b;
  }
  function initial(base){
    const ms=base.report.materials;
    const add=ms.filter(t=>t.after>t.before||t.missing);
    return {supplies:(add.length?add:ms.slice(0,1)).slice(0,6).map(m=>[m.sku,0])};
  }
  // A saved single-SKU calculation contains an unlocked pool and the source.
  // Read only the source and conditions, never add the same pieces a second time.
  function fromPool(a){
    const {sku,quantity,priority}=a.options;
    return compute(a.base,{supplies:[[sku,quantity]],priority});
  }
  function stamp(d){
    ok(d?.schema===schema&&d.source?.schema===cut.schema&&Object.keys(d).length===4&&typeof d.checksum==='string','联合分配存档结构无效');
    return {value:{schema,sourceId:d.source.checksum,options:d.options}};
  }
  function seal(source,options){
    const doc={schema,source,options,checksum:''};
    ok(bytes(JSON.stringify(doc))<49*1024*1024-128,'方案超过 49 MiB');
    return doc;
  }
  function save(a){
    const doc=seal(cut.save(a.base),a.options),s=stamp(doc);digest.sign([s]);doc.checksum=s.hash;return doc;
  }
  async function webSave(a){
    const doc=seal(await cut.webSave(a.base),a.options),s=stamp(doc);await digest.webSign([s]);doc.checksum=s.hash;return doc;
  }
  function open(doc,options){
    if(doc?.schema===pool.schema){
      ok(options===undefined,'限量档已含待分条件，请载入后编辑，或从原改版档指定联合条件');
      return fromPool(pool.open(doc));
    }
    if(doc?.schema===cut.schema){
      const base=cut.open(doc);
      return compute(base,options===undefined?initial(base):options);
    }
    ok(options===undefined,'已有分配存档不能再附条件，请从原改版方案试算');
    const s=stamp(doc);digest.sign([s]);ok(s.hash===doc.checksum,'分配存档校验不符');
    return compute(cut.open(doc.source),doc.options);
  }
  async function webOpen(doc){
    if(doc?.schema===pool.schema)return fromPool(await pool.webOpen(doc));
    if(doc?.schema===cut.schema){
      const base=await cut.webOpen(doc);return compute(base,initial(base));
    }
    const s=stamp(doc);await digest.webSign([s]);ok(s.hash===doc.checksum,'分配存档校验不符');
    return compute(await cut.webOpen(doc.source),doc.options);
  }
  const marker='<'+'script id="boarddelta-joint" type="application/json">';
  function parse(text){
    ok(typeof text==='string'&&bytes(text)<=51*1024*1024,'分配文件过大');
    let raw=text.trim();
    if(raw.startsWith('<')){
      const a=raw.indexOf(marker),b=raw.indexOf('<'+'/script>',a+marker.length);
      if(a<0)return pool.parse(raw);
      ok(b>a&&raw.indexOf(marker,a+1)<0,'请载入已保存的联合分配文件');
      raw=raw.slice(a+marker.length,b);
    }
    ok(bytes(raw)<=49*1024*1024,'分配数据过大');
    try{return JSON.parse(raw)}catch{throw Error('请选择联合分配或改版试算存档')}
  }
  function page(template,doc){
    const raw=JSON.stringify(doc).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
    ok(bytes(raw)<=49*1024*1024,'方案页面过大，请保存 JSON');
    return template.replace('@@JOINT_'+'DATA@@',()=>raw);
  }
  return {schema,compute,initial,tryChoice,save,webSave,open,webOpen,parse,page};
})();
if(typeof module!=='undefined')module.exports=BoardJoint;
