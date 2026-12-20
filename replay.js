'use strict';
// Rebuild a quantity-only case from saved observations and constraints.
// The source plan ID is a reference, not a new signature for the design.
const BoardReplay=(()=>{
  const browser=typeof module==='undefined';
  const dig=browser?BoardDigest:require('./digest'),queue=browser?BoardQueue:require('./queue'),
    draft=browser?BoardBomDraft:require('./bom-draft'),dp=browser?BoardDispatch:require('./dispatch'),
    tr=browser?BoardTransfer:require('./transfer'),post=browser?BoardReconcile:require('./reconcile'),
    fix=browser?BoardCorrect:require('./correct'),rescue=browser?BoardRescue:require('./rescue');
  const schema='boarddelta.replay/1',max=16*1024*1024;
  const ok=(value,msg)=>{if(!value)throw Error(msg)};
  const uint=(n,top=999999999)=>Number.isSafeInteger(n)&&n>=0&&n<=top;
  const label=(x,n=2048)=>typeof x==='string'&&x.length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(x);
  const tuple=(x,n)=>Array.isArray(x)&&x.length===n;
  const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
  const size=text=>new TextEncoder().encode(text).length;
  const hash=v=>{const obj={value:v};dig.sign([obj]);return obj.hash};
  async function webHash(v){const obj={value:v};await dig.webSign([obj]);return obj.hash}
  function record(p,run){
    const {q}=p,v=p.signature.value;
    const checks=new Map(v.donors.filter(t=>t[2]!==null).map(([lot,line,n])=>[dp.key({lot,line}),n]));
    const shelf=v.steps.some(t=>t.kind==='shelf')?new Map(v.shelf.filter(t=>t[1]!==null)):undefined;
    return {schema,title:q.board.title,mode:q.mode,jobs:q.lots.map(j=>[j.lot,j.boards]),basisPoints:q.batch.basisPoints,
      materials:queue.inputs(q),strategy:v.strategy,
      transfer:tr.archive({report:p.orig},checks,new Map(v.targets),shelf),reserves:run.archive};
  }
  function rebuild(data){
    ok(exact(data,['schema','title','mode','jobs','basisPoints','materials','strategy','transfer','reserves'])&&data.schema===schema,'请选择单文件复盘存档');
    const {title,mode,jobs,basisPoints,materials,strategy,transfer,reserves}=data;
    ok(label(title)&&Object.hasOwn(queue.modes,mode)&&typeof mode==='string'&&uint(basisPoints,10000)&&['capacity','sequence'].includes(strategy),'复盘排料参数无效');
    ok(Array.isArray(jobs)&&jobs.length>=2&&jobs.length<=12&&jobs.every(t=>tuple(t,2)&&uint(t[1],100000)&&t[1]>0),'复盘批次无效');
    const boards=jobs.reduce((n,t)=>n+t[1],0);
    ok(boards<=100000&&Array.isArray(materials)&&materials.length>0&&materials.length<=100000,'复盘板数或物料组数超出范围');
    const groups=[],skus=new Set(),lines=new Set();
    let parts=0,total=0;
    const items=materials.map((row,index)=>{
      ok(tuple(row,3),'物料行格式无效');
      const [sku,perBoard,bins]=row;
      ok(label(sku)&&sku.trim()&&!skus.has(sku)&&uint(perBoard,100000)&&perBoard>0,'料号或单板用量无效');
      skus.add(sku);parts+=perBoard;
      ok(parts<=100000&&Array.isArray(bins)&&bins.length,'工程用量或库存来源无效');
      const locations=new Set();
      const sources=bins.map(b=>{
        ok(tuple(b,3)&&uint(b[0],10000000)&&b[0]&&!lines.has(b[0])&&label(b[1])&&uint(b[2]),'库存原行、库位或可用量不符');
        ok(bins.length===1||b[1].trim()&&!locations.has(b[1]),'同一料号的库位不得为空或重复');
        lines.add(b[0]);locations.add(b[1]);return {line:b[0],location:b[1],available:b[2]};
      });
      const need=draft.quantity(perBoard,boards,basisPoints).total;
      groups.push({perBoard});total+=need;
      return {index,sku,mpn:'',need,sources,available:sources.reduce((n,t)=>n+t.available,0),moq:1,pack:1};
    });
    const stock={schema:'boarddelta.stock/1',status:'ready',source:null,items,
      draft:{status:'ready',board:{title},variant:null,batch:{boards,basisPoints,spare:basisPoints/100},groups,summary:{total}}};
    const q=queue.plan(stock,jobs.map(([lot,boards])=>({lot,boards})),mode).report;
    ok(transfer?.input?.schema==='boarddelta.dispatch-input/1'&&reserves?.schema==='boarddelta.reserves/1','缺少原始实领或保产复点');
    const id=transfer.input.planId;
    const audit=dp.check(q,id,dp.fromJSON(q,id,JSON.stringify(transfer.input)));
    const {checks,minima,shelfChecks}=tr.session(q,audit,JSON.stringify(transfer));
    const t=tr.build(q,audit,checks,strategy,minima,shelfChecks).report;
    return [q,audit,t];
  }
  function finish(data,p){
    const {reserves}=data,{q}=p;
    ok(Array.isArray(reserves.counts)&&Array.isArray(reserves.caps)&&reserves.caps.every(t=>tuple(t,3)&&typeof t[0]==='string'&&uint(t[1])&&uint(t[2])),'缺少实点或调出限制');
    const counts=post.fromJSON(p,JSON.stringify({schema:'boarddelta.after-input/1',planId:reserves.planId,proposalId:reserves.proposalId,entries:reserves.counts}));
    const observed=post.check(p,counts).report;
    const caps=new Map(reserves.caps.map(([lot,line,n])=>[dp.key({lot,line}),n]));
    const correction=fix.compare(q,observed,caps);
    const verified=rescue.restore(correction.report,JSON.stringify(reserves));
    const run=rescue.analyze(correction,observed,verified);
    // Strictly round-trip every allowed field, including row order and nulls.
    ok(dig.canonical(record(p,run))===dig.canonical(data),'复盘记录有多余字段、缺项或顺序不符');
    const evaluate=checked=>rescue.analyze(correction,observed,new Map(checked)).report;
    return {run,observed,correction:correction.report,evaluate};
  }
  // Only the quantities and identifiers shown by this tool enter the reproduction check.
  function result(run){
    return {...run.report,board:{title:run.report.board.title}};
  }
  function packageOf(input,expected,checksum){
    const doc={input,expected,checksum};
    ok(size(JSON.stringify(doc))<=max,'复盘数据超过 16 MiB，请按工程拆分');
    return doc;
  }
  function save(p,run){
    const input=record(p,run),expected=hash(result(run));
    const doc=packageOf(input,expected,hash({input,expected}));
    open(doc);return doc;
  }
  async function webSave(p,run){
    const input=record(p,run),expected=await webHash(result(run));
    const doc=packageOf(input,expected,await webHash({input,expected}));
    await webOpen(doc);return doc;
  }
  function validate(doc){
    ok(exact(doc,['input','expected','checksum'])&&[doc.expected,doc.checksum].every(t=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t)),'复盘文件结构无效');
    return {input:doc.input,expected:doc.expected};
  }
  function open(doc){
    ok(hash(validate(doc))===doc.checksum,'复盘存档校验失败，请使用完整原件');
    const p=post.plan(...rebuild(doc.input)),proof=finish(doc.input,p);
    ok(hash(result(proof.run))===doc.expected,'重算结果与导出时不一致，未展示结果');
    return audit(doc,p,proof);
  }
  async function webOpen(doc){
    ok(await webHash(validate(doc))===doc.checksum,'复盘存档校验失败，请使用完整原件');
    const p=await post.webPlan(...rebuild(doc.input)),proof=finish(doc.input,p);
    ok(await webHash(result(proof.run))===doc.expected,'重算结果与导出时不一致，未展示结果');
    return audit(doc,p,proof);
  }
  function audit(doc,p,{run,observed,correction,evaluate}){
    const z=run.report,s=z.summary,at=observed.summary;
    const lots=z.lots.map((j,i)=>({...j,before:observed.lots[i].before}));
    const origin=observed.steps.map(step=>({...step,phase:'initial'}));
    const alternative=correction.restore.steps.map(step=>({...step,phase:'restore',kind:'transfer'}));
    const rescueSteps=z.steps.map(step=>({...step,phase:'rescue'}));
    const now=new Map(observed.rows.map(t=>[dp.key(t),t.count]));
    const apply=(steps,feasible)=>{
      if(!feasible)return null;
      const end=new Map(now);
      for(const t of steps){
        if(t.from!==null)end.set(dp.key({lot:t.from,line:t.line}),t.fromAfter);
        end.set(dp.key({lot:t.to,line:t.line}),t.toAfter);
      }
      return end;
    };
    const restored=apply(alternative,correction.restore.summary.feasible),projected=apply(rescueSteps,s.feasible);
    const rows=observed.rows.map(t=>{
      const {lot,line,sku,location,before,target,count,diff}=t,k=dp.key(t);
      const final=projected?.get(k)??null;
      return {lot,line,sku,location,before,target,count,diff,restore:restored?.get(k)??null,final,remaining:final===null?null:final-target};
    });
    ok(!projected||rows.reduce((n,t)=>n+t.final,0)===s.finalCount&&rows.filter(t=>t.remaining!==0).length===s.remaining,'复盘明细与结果不一致');
    const stages=[
      {phase:'before',name:'原实领',qty:at.before,boards:at.boardsBefore},
      {phase:'target',name:'原试算',qty:at.target,boards:at.boardsTarget},
      {phase:'count',name:'独立实点',qty:at.count,boards:at.boardsCount},
      {phase:'restore',name:'恢复试算',qty:restored?s.count:null,boards:s.restore},
      {phase:'rescue',name:'保产补料',qty:s.finalCount,boards:s.projected}];
    const report={schema:'boarddelta.replay-report/1',status:z.status,caseId:doc.checksum,planId:z.planId,proposalId:z.proposalId,
      board:z.board,summary:{...s,lines:at.lines,hidden:at.hidden,differences:at.differences,floorMiss:at.floorMiss},stages,lots,
      steps:[...origin,...alternative,...rescueSteps],rows,stock:z.rows,sources:z.sources,materials:z.materials};
    function query({scope='rows',phase,lot,sku,line,offset=0,limit=12}={}){
      ok(['lots','rows','steps','stock','sources','materials','differences','remaining'].includes(scope),'复盘查询范围无效');
      ok(phase===undefined||scope==='steps'&&['initial','restore','rescue'].includes(phase),'请在步骤中选择有效阶段');
      ok(lot===undefined||!['stock','materials'].includes(scope)&&lots.some(t=>t.lot===lot),'无效批次或分类');
      ok(sku===undefined||scope!=='lots'&&typeof sku==='string'&&sku.trim(),'料号筛选无效');
      ok(line===undefined||!['lots','materials'].includes(scope)&&uint(line)&&line>0,'原行筛选无效');
      ok(uint(offset)&&uint(limit,50)&&limit>0,'分页参数无效');
      const list=(scope==='differences'?rows.filter(t=>t.diff):scope==='remaining'?rows.filter(t=>t.remaining):report[scope]).filter(t=>
        (phase===undefined||t.phase===phase)&&(lot===undefined||t.lot===lot||t.from===lot||t.to===lot)&&
        (sku===undefined||t.sku===sku)&&(line===undefined||t.line===line));
      return {status:z.status,scope,total:list.length,offset,items:list.slice(offset,offset+limit),nextOffset:offset+limit<list.length?offset+limit:null};
    }
    // Reuse the exact assigned lots, original bins, and rounding from this verified plan.
    const checkCounts=observations=>dp.check(p.q,z.planId,observations).report;
    return {report,query,rescue:run.report,evaluate,checkCounts};
  }
  const marker='<'+'script id="boarddelta-replay" type="application/json">';
  function parse(text,pair=false){
    const bound=pair?max*2+2048:max;
    ok(typeof text==='string'&&size(text)<=bound+2*1024*1024,'复盘文件为空或过大');
    let raw=text.replace(/^\uFEFF/,'').trim();
    if(raw.startsWith('<')){
      const start=raw.indexOf(marker),end=raw.indexOf('<'+'/script>',start+marker.length);
      ok(start>=0&&end>start&&raw.indexOf(marker,start+1)<0,'未找到唯一的复盘数据区');
      raw=raw.slice(start+marker.length,end);
    }
    let doc;try{doc=JSON.parse(raw)}catch{throw Error('无法读取复盘数据')}
    ok(size(JSON.stringify(doc))<=bound,'复盘数据过大');return doc;
  }
  function page(template,doc){
    const encoded=JSON.stringify(doc).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
    ok(size(encoded)<=(doc?.schema==='boarddelta.replay-pair/1'?max*2+2048:max),'复盘数据过大');
    return template.replace('@@REPLAY_'+'INPUT@@',()=>encoded);
  }
  return {record,save,webSave,open,webOpen,parse,page};
})();
if(typeof module!=='undefined')module.exports=BoardReplay;
