'use strict';
const BoardCutover=(()=>{
  const web=typeof module==='undefined',final=web?BoardFinal:require('./final-count'),
    digest=web?BoardDigest:require('./digest'),bom=web?CutoverBom:require('./cutover-bom'),
    draft=web?BoardBomDraft:require('./bom-draft'),kit=web?BoardKit:require('./kit');
  const schema='boarddelta.cutover/1',ok=(v,m)=>{if(!v)throw Error(m)};
  const uint=(n,max=999999999)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
  const key=(lot,sku)=>JSON.stringify([lot,sku]);
  const size=s=>new TextEncoder().encode(s).length;
  const sum=(items,k)=>items.reduce((s,t)=>s+t[k],0);
  const need=(net,bps)=>draft.quantity(1,net,bps).total;
  // For one lot, x is the number of new boards and goal-x the number of old boards.
  // Each SKU creates a half-interval of feasible x. Spare rounding is once per SKU per lot.
  function bounds(goal,bps,items){
    let low=0,high=goal,lower=null,upper=null;
    for(const {sku,before,after,available} of items){
      const base=before*goal,step=after-before;
      // ceil(net*(10000+bps)/10000) <= available. Clamp large inventories before scaling.
      const budget=Math.floor(Math.min(available,2*goal*Math.max(before,after))*10000/(10000+bps));
      if(!step&&base>budget)return {min:null,max:null,lower:sku,upper:sku};
      if(step>0){
        const k=Math.floor((budget-base)/step);
        if(k<high){high=k;upper=sku}
      }
      if(step<0){
        const k=Math.ceil((base-budget)/(-step));
        if(k>low){low=k;lower=sku}
      }
    }
    return low>high?{min:null,max:null,lower,upper}:{min:low,max:high,lower,upper};
  }
  function prepare(doc,f){
    const {report:r}=f;
    ok(doc.final?.schema===final.schema,'需要交接后的终盘进度，不能使用收发进度或统计报告');
    ok(!r.summary.pending&&!r.summary.over,'请先盘完全部行并核对超用记录，再试算改版');
    const source=f.exchange.source.input;
    const {materials,changes}=bom.compare(doc.oldBom,doc.newBom,source.materials);
    ok(materials.length*r.lots.length<=300000,'批次与料号组合超过 300,000，请按工程拆分试算');
    const held=new Map();
    for(const t of r.rows){
      const k=key(t.lot,t.sku);held.set(k,(held.get(k)||0)+t.actual);
    }
    const targets=r.lots.map(t=>({lot:t.lot,goal:t.goal,base:t.boards}));
    ok(sum(targets,'goal')>0,'原方案没有待测的保产目标');
    const input={final:doc.final,oldBom:doc.oldBom,newBom:doc.newBom};
    return {input,r,bps:source.basisPoints,materials,changes,held,targets};
  }
  function build(input){
    ok(input?.final?.schema===final.schema,'请选择 0.33 及以上终盘进度');
    return prepare(input,final.open(input.final));
  }
  async function webBuild(input){
    ok(input?.final?.schema===final.schema,'请选择 0.33 及以上终盘进度');
    return prepare(input,await final.webOpen(input.final));
  }
  function compute(ctx,options={}){
    const {input,r,targets,materials,changes,bps,held}=ctx;
    const {split=targets.map(t=>t.goal),extra=[]}=options;
    ok(Array.isArray(split)&&split.length===targets.length&&targets.every((t,i)=>uint(split[i],t.goal)),'每批新版板数须在 0 到本批目标之间');
    ok(Array.isArray(extra)&&extra.length<=targets.length*materials.length,'试补清单过长');
    const lotsSet=new Set(targets.map(t=>t.lot)),skuSet=new Set(materials.map(m=>m.sku));
    const extras=new Map();
    for(const t of extra){
      ok(Array.isArray(t)&&t.length===3&&lotsSet.has(t[0])&&skuSet.has(t[1])&&uint(t[2])&&t[2]>0,'试补须选已知批次、料号和正整数件数');
      const k=key(t[0],t[1]);ok(!extras.has(k),'同批同料只能试补一次');extras.set(k,t[2]);
    }
    const rows=[],lots=[],normalized=[];
    const bySku=materials.map(m=>({...m,held:0,extra:0,need:0,missing:0,oldNeed:0,reduced:0,increased:0}));
    for(const [i,t] of targets.entries()){
      const {lot,goal,base}=t,next=split[i],old=goal-next;
      let oldCapacity=goal,newCapacity=goal,oldMissing=0,newMissing=0,missing=0,added=0;
      const items=[];
      for(const m of bySku){
        const {sku,before,after}=m,k=key(lot,sku),actual=held.get(k)||0,add=extras.get(k)||0,available=actual+add;
        if(add)normalized.push([lot,sku,add]);
        const net=old*before+next*after,total=need(net,bps),oldNeed=need(goal*before,bps),newNeed=need(goal*after,bps);
        const lack=Math.max(0,total-available),delta=total-oldNeed;
        if(before)oldCapacity=Math.min(oldCapacity,kit.limit(before,available,goal,bps));
        if(after)newCapacity=Math.min(newCapacity,kit.limit(after,available,goal,bps));
        oldMissing+=Math.max(0,oldNeed-available);
        newMissing+=Math.max(0,newNeed-available);missing+=lack;added+=add;
        m.held+=actual;m.extra+=add;m.need+=total;m.missing+=lack;m.oldNeed+=oldNeed;
        m.reduced+=Math.max(0,-delta);m.increased+=Math.max(0,delta);
        const row={lot,sku,before,after,actual,extra:add,available,oldNeed,newNeed,net,spare:total-net,need:total,delta,missing:lack,unlisted:!held.has(k)};
        items.push(row);rows.push(row);
      }
      const range=bounds(goal,bps,items);
      const covered=range.max!==null&&next>=range.min&&next<=range.max;
      ok(covered===(missing===0),'改版区间与逐料试算不一致');
      if(!added)ok(Math.min(base,goal)===oldCapacity,'原配方与终盘可配数不一致');
      lots.push({lot,goal,base,old,next,oldCapacity,newCapacity,oldMissing,newMissing,extra:added,missing,covered,...range});
    }
    const possible=lots.every(t=>t.max!==null);
    const summary={goal:sum(lots,'goal'),old:sum(lots,'old'),next:sum(lots,'next'),held:sum(bySku,'held'),
      extra:sum(lots,'extra'),missing:sum(lots,'missing'),oldMissing:sum(lots,'oldMissing'),newMissing:sum(lots,'newMissing'),
      oldCapacity:sum(lots,'oldCapacity'),newCapacity:sum(lots,'newCapacity'),min:possible?sum(lots,'min'):null,max:possible?sum(lots,'max'):null,
      blocked:lots.filter(t=>t.max===null).length,shortLots:lots.filter(t=>!t.covered).length,shortSkus:bySku.filter(t=>t.missing).length,
      changes:changes.length,added:changes.filter(t=>t.kind==='add').length,removed:changes.filter(t=>t.kind==='remove').length,
      replaced:changes.filter(t=>t.kind==='replace').length,changedSkus:bySku.filter(t=>t.delta).length,
      reduced:sum(bySku,'reduced'),increased:sum(bySku,'increased'),feasible:!sum(lots,'missing'),sourceStatus:r.status};
    const status=summary.feasible&&r.status==='match'?'ready':'review';
    const report={schema:'boarddelta.cutover-report/1',status,board:r.board,ticket:r.ticket,finalId:input.final.checksum,basisPoints:bps,
      oldFile:input.oldBom.name,newFile:input.newBom.name,summary,lots,materials:bySku,changes,rows};
    function query({scope='gaps',lot,sku,ref,offset=0,limit=12}={}){
      ok(['gaps','rows','lots','changes','materials','extra'].includes(scope),'改版查询范围无效');
      ok(lot===undefined||!['changes','materials'].includes(scope)&&lotsSet.has(lot),'批次无效或分类不支持');
      ok(sku===undefined||scope!=='lots'&&typeof sku==='string'&&sku.trim(),'料号筛选无效');
      ok(ref===undefined||scope==='changes'&&typeof ref==='string'&&ref.trim(),'请在位号变化中查找位号');
      ok(uint(offset)&&uint(limit,50)&&limit>0,'分页参数无效');
      const data=scope==='gaps'?rows.filter(t=>t.missing):scope==='extra'?rows.filter(t=>t.extra):report[scope];
      const list=data.filter(t=>(lot===undefined||t.lot===lot)&&(sku===undefined||t.sku===sku||t.old===sku||t.next===sku)&&(ref===undefined||t.ref===ref));
      return {status,scope,total:list.length,offset,items:list.slice(offset,offset+limit),nextOffset:offset+limit<list.length?offset+limit:null};
    }
    return {ctx,report,options:{split:[...split],extra:normalized},query};
  }
  const stamp=({final,oldBom,newBom,options})=>({value:{schema,finalId:final.checksum,oldBom,newBom,options}});
  function seal(a){
    const doc={schema,...a.ctx.input,options:a.options};
    ok(size(JSON.stringify(doc))<48*1024*1024-128,'试算数据超过 48 MiB');
    return doc;
  }
  function save(a){
    const doc=seal(a),s=stamp(doc);digest.sign([s]);return {...doc,checksum:s.hash};
  }
  async function webSave(a){
    const doc=seal(a),s=stamp(doc);await digest.webSign([s]);return {...doc,checksum:s.hash};
  }
  function validate(doc){
    ok(doc?.schema===schema&&Object.keys(doc).length===6&&doc.final?.schema===final.schema&&doc.options&&
      Array.isArray(doc.options.split)&&Array.isArray(doc.options.extra)&&Object.keys(doc.options).length===2&&typeof doc.checksum==='string','改版试算存档结构无效');
    return stamp(doc);
  }
  function open(doc){
    const s=validate(doc);digest.sign([s]);ok(s.hash===doc.checksum,'改版存档校验不符');
    return compute(build(doc),doc.options);
  }
  async function webOpen(doc){
    const s=validate(doc);await digest.webSign([s]);ok(s.hash===doc.checksum,'改版存档校验不符');
    return compute(await webBuild(doc),doc.options);
  }
  const marker='<'+'script id="boarddelta-cutover" type="application/json">';
  function parse(text){
    ok(typeof text==='string'&&size(text)<=50*1024*1024,'改版文件过大');
    let raw=text.trim();
    if(raw.startsWith('<')){
      const a=raw.indexOf(marker),b=raw.indexOf('<'+'/script>',a+marker.length);
      ok(a>=0&&b>a&&raw.indexOf(marker,a+1)<0,'请载入已保存的改版试算文件');
      raw=raw.slice(a+marker.length,b);
    }
    ok(size(raw)<=48*1024*1024,'改版文件过大');
    try{return JSON.parse(raw)}catch{throw Error('改版试算数据无效')}
  }
  function page(template,doc){
    const raw=JSON.stringify(doc).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
    ok(size(raw)<=48*1024*1024,'试算页面过大，请保存 JSON');
    return template.replace('@@CUTOVER_'+'DATA@@',()=>raw);
  }
  return {schema,key,build,webBuild,compute,bounds,save,webSave,open,webOpen,parse,page};
})();
if(typeof module!=='undefined')module.exports=BoardCutover;
