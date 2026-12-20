'use strict';
const BoardPool=(()=>{
  const web=typeof module==='undefined',cut=web?BoardCutover:require('./cutover'),
    solver=web?BoardPoolSolver:require('./pool-solver'),digest=web?BoardDigest:require('./digest');
  const schema='boarddelta.pool/1',ok=(v,m)=>{if(!v)throw Error(m)};
  const bytes=s=>new TextEncoder().encode(s).length;
  function compute(base,options){
    ok(options&&typeof options==='object'&&!Array.isArray(options)&&Object.keys(options).every(k=>['sku','quantity','priority'].includes(k)),'限量条件只接受 sku、quantity 和 priority');
    const {sku,quantity,priority=null}=options;
    const r=base.report,{board,ticket,basisPoints,finalId}=r;
    const {summary,lots,curve}=solver.optimize(r,{sku,quantity,priority});
    const status=summary.feasible&&summary.sourceStatus==='match'?'ready':'review';
    let plan=null;
    if(summary.feasible){
      const extra=base.options.extra.filter(t=>t[1]!==sku);
      for(const t of lots)if(t.extra+t.give)extra.push([t.lot,sku,t.extra+t.give]);
      plan=cut.compute(base.ctx,{split:lots.map(t=>t.next),extra});
      const s=plan.report.summary;
      ok(s.feasible&&s.next===summary.next&&s.extra===r.summary.extra+summary.spent,'分配结果未通过逐料复算');
    }
    const report={schema:'boarddelta.pool-report/1',status,board,ticket,basisPoints,finalId,summary,lots,curve};
    function query({scope='lots',lot,offset=0,limit=12}={}){
      ok(['lots','curve','assigned','blocked'].includes(scope),'限量查询范围无效');
      ok(lot===undefined||scope!=='curve'&&lots.some(t=>t.lot===lot),'批次无效或该查询不支持批次');
      ok(Number.isSafeInteger(offset)&&offset>=0&&offset<=999999999&&Number.isInteger(limit)&&limit>0&&limit<=50,'分页参数无效');
      const data=scope==='curve'?curve:lots.filter(t=>(lot===undefined||lot===t.lot)&&(scope==='assigned'?t.give>0:scope==='blocked'?t.min===null:true));
      return {status,scope,total:data.length,offset,items:data.slice(offset,offset+limit),nextOffset:offset+limit<data.length?offset+limit:null};
    }
    return {base,options:{sku,quantity,priority},plan,report,query};
  }
  function initial(base){
    const ms=base.report.materials;
    return {sku:(ms.find(t=>t.after>t.before&&t.missing)||ms.find(t=>t.after>t.before)||ms.find(t=>t.missing)||ms[0]).sku,quantity:0};
  }
  function stamp(d){
    ok(d?.schema===schema&&d.source?.schema===cut.schema&&Object.keys(d).length===4&&typeof d.checksum==='string','限量分配存档结构无效');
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
    if(doc?.schema===cut.schema){
      const base=cut.open(doc);
      return compute(base,options===undefined?initial(base):options);
    }
    ok(options===undefined,'已有分配存档不能再附条件，请从原改版方案试算');
    const s=stamp(doc);digest.sign([s]);ok(s.hash===doc.checksum,'分配存档校验不符');
    return compute(cut.open(doc.source),doc.options);
  }
  async function webOpen(doc){
    if(doc?.schema===cut.schema){
      const base=await cut.webOpen(doc);return compute(base,initial(base));
    }
    const s=stamp(doc);await digest.webSign([s]);ok(s.hash===doc.checksum,'分配存档校验不符');
    return compute(await cut.webOpen(doc.source),doc.options);
  }
  const marker='<'+'script id="boarddelta-pool" type="application/json">';
  function parse(text){
    ok(typeof text==='string'&&bytes(text)<=51*1024*1024,'分配文件过大');
    let raw=text.trim();
    if(raw.startsWith('<')){
      const a=raw.indexOf(marker),b=raw.indexOf('<'+'/script>',a+marker.length);
      if(a<0)return cut.parse(raw);
      ok(b>a&&raw.indexOf(marker,a+1)<0,'请载入已保存的限量分配文件');
      raw=raw.slice(a+marker.length,b);
    }
    ok(bytes(raw)<=49*1024*1024,'分配数据过大');
    try{return JSON.parse(raw)}catch{throw Error('请选择限量分配或改版试算存档')}
  }
  function page(template,doc){
    const raw=JSON.stringify(doc).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
    ok(bytes(raw)<=49*1024*1024,'方案页面过大，请保存 JSON');
    return template.replace('@@POOL_'+'DATA@@',()=>raw);
  }
  return {schema,compute,initial,save,webSave,open,webOpen,parse,page};
})();
if(typeof module!=='undefined')module.exports=BoardPool;
