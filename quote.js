'use strict';
const BoardQuote=(()=>{
  const web=typeof module==='undefined',joint=web?BoardJoint:require('./joint'),
    calc=web?BoardQuoteSolver:require('./quote-solver'),digest=web?BoardDigest:require('./digest');
  const schema='boarddelta.quote/1',ok=(v,m)=>{if(!v)throw Error(m)};
  const bytes=s=>new TextEncoder().encode(s).length;
  function after(base,pick){
    const additions=new Map(pick.items.map(t=>[t.sku,t.buy]));
    const supplies=base.options.supplies.map(([sku,q])=>[sku,q+(additions.get(sku)||0)]);
    const target=base.report.summary.target;
    const result=joint.compute(base.base,{...base.options,target,supplies});
    ok(result.report.summary.met&&result.plan?.report.summary.feasible,'整包到货复算未达目标');
    return result;
  }
  function compute(base,input={}){
    ok(input&&typeof input==='object'&&!Array.isArray(input)&&Object.keys(input).every(k=>['raw','deadline','budget','minimumOnly'].includes(k)),'报价条件应为 raw、deadline、minimumOnly 和 budget');
    const {raw:text='',deadline=null,budget=null,minimumOnly=false}=input;
    ok(typeof text==='string','报价文本无效');
    const raw=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trimEnd(),options={raw,deadline,budget,minimumOnly};
    const r=base.report,{board,ticket,finalId,basisPoints}=r;
    const offers=calc.parse(raw),solved=calc.solve(r,offers,options);
    const {selected,byTime,byBudget,reason,cents,routes,requests,incomplete}=solved;
    const pick=routes.find(t=>t.id===selected),plan=pick?after(base,pick):null;
    const status=plan&&r.summary.sourceStatus==='match'&&!incomplete.length?'ready':'review';
    const summary={reason,minimumOnly,deadline,budget:cents,selected,byTime,byBudget,sourceStatus:r.summary.sourceStatus,
      goal:r.summary.goal,target:r.summary.target,current:r.summary.next,next:plan?.report.summary.next??null,
      total:pick?.total??null,days:pick?.days??null,buy:pick?.buy??null,unpriced:incomplete.length,
      vendorCount:new Set(offers.map(t=>t.vendor)).size,alternatives:routes.filter(t=>t.frontier).length};
    const lines=pick?.items??[],lots=plan?.report.lots??[];
    const report={schema:'boarddelta.quote-report/1',board,ticket,finalId,basisPoints,status,summary,requests,routes,lines,lots,incomplete};
    function query({scope='lines',sku,offset=0,limit=12}={}){
      ok(['routes','requests','lines','lots','incomplete'].includes(scope),'报价查询范围无效');
      ok(sku===undefined||scope!=='lots'&&r.materials.some(t=>t.sku===sku),'料号无效或该范围不支持');
      ok(Number.isSafeInteger(offset)&&offset>=0&&offset<=100000000&&Number.isInteger(limit)&&limit>0&&limit<=50,'分页参数无效');
      const data=report[scope].filter(t=>sku===undefined||t.sku===sku||t.items?.some(v=>v.sku===sku));
      return {status,scope,total:data.length,offset,items:data.slice(offset,offset+limit),nextOffset:offset+limit<data.length?offset+limit:null};
    }
    return {base,options,plan,report,query,offers};
  }
  function stamp(d){
    ok(d?.schema===schema&&d.source?.schema===joint.schema&&Object.keys(d).length===4&&typeof d.checksum==='string','报价比选存档结构无效');
    return {value:{schema,sourceId:d.source.checksum,options:d.options}};
  }
  function seal(source,options){
    const doc={schema,source,options,checksum:''};
    ok(bytes(JSON.stringify(doc))<53*1024*1024-128,'方案超过 53 MiB');
    return doc;
  }
  function save(a){
    const doc=seal(joint.save(a.base),a.options),s=stamp(doc);digest.sign([s]);doc.checksum=s.hash;return doc;
  }
  async function webSave(a){
    const doc=seal(await joint.webSave(a.base),a.options),s=stamp(doc);await digest.webSign([s]);doc.checksum=s.hash;return doc;
  }
  function open(doc,options){
    if(doc?.schema===joint.schema)return compute(joint.open(doc),options);
    ok(options===undefined,'报价存档已含报价和条件，请从联合分配档重新指定');
    const s=stamp(doc);digest.sign([s]);ok(s.hash===doc.checksum,'报价存档校验不符');
    return compute(joint.open(doc.source),doc.options);
  }
  async function webOpen(doc){
    if(doc?.schema===joint.schema)return compute(await joint.webOpen(doc));
    const s=stamp(doc);await digest.webSign([s]);ok(s.hash===doc.checksum,'报价存档校验不符');
    return compute(await joint.webOpen(doc.source),doc.options);
  }
  const marker='<'+'script id="boarddelta-quote" type="application/json">';
  function parse(text){
    ok(typeof text==='string'&&bytes(text)<=55*1024*1024,'报价文件过大');
    let raw=text.trim();
    if(raw.startsWith('<')){
      const a=raw.indexOf(marker),b=raw.indexOf('<'+'/script>',a+marker.length);
      if(a<0)return joint.parse(raw);
      ok(b>a&&raw.indexOf(marker,a+1)<0,'请载入已保存的报价比选文件');
      raw=raw.slice(a+marker.length,b);
    }
    ok(bytes(raw)<=53*1024*1024,'报价数据过大');
    try{return JSON.parse(raw)}catch{throw Error('请选择报价比选或改版试算存档')}
  }
  function page(template,doc){
    const raw=JSON.stringify(doc).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
    ok(bytes(raw)<=53*1024*1024,'方案页面过大，请保存 JSON');
    return template.replace('@@QUOTE_'+'DATA@@',()=>raw);
  }
  return {schema,compute,after,save,webSave,open,webOpen,parse,page};
})();
if(typeof module!=='undefined')module.exports=BoardQuote;
