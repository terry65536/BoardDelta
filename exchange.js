'use strict';
// Check independent cumulative reports from both sides of each rescue step.
// In particular, never aggregate by receiving lot before checking the source.
const BoardExchange=(()=>{
  const web=typeof module==='undefined';
  const replay=web?BoardReplay:require('./replay'),digest=web?BoardDigest:require('./digest');
  const schema='boarddelta.exchange/1';
  const ok=(v,m)=>{if(!v)throw Error(m)};
  const size=s=>new TextEncoder().encode(s).length;
  const states={pending:'待填报',unequal:'收发不符',deviation:'偏离计划',match:'相符'};
  const routes={transfer:'调剂',stock:'补领'};
  function validTicket(s){
    ok(typeof s==='string'&&/^[\p{L}\p{N}_.-]{0,48}$/u.test(s),'单号可留空，或填 1 至 48 个中英文、数字、点、横线或下划线');
    return s;
  }
  function quantity(text){
    ok(typeof text==='string'&&(text===''||/^(0|[1-9][0-9]{0,8})$/.test(text)),'件数填 0 至 999999999 的整数，未知请留空');
    return text===''?null:Number(text);
  }
  const good=n=>n===null||Number.isSafeInteger(n)&&n>=0&&n<=999999999;
  function summarize(rows){
    const s={total:rows.length,planned:0,sentLines:0,receivedLines:0,sent:0,received:0,
      pending:0,unequal:0,deviation:0,match:0,less:0,more:0};
    for(const t of rows){
      s.planned+=t.qty;s[t.state]++;
      if(t.sent!==null){s.sentLines++;s.sent+=t.sent}
      if(t.received!==null){s.receivedLines++;s.received+=t.received}
      if(t.delta>0)s.more+=t.delta;
      if(t.delta<0)s.less-=t.delta;
    }
    // Display full totals only when that side is complete.
    if(s.sentLines!==s.total)s.sent=null;
    if(s.receivedLines!==s.total)s.received=null;
    s.net=s.pending?null:s.received-s.sent;
    s.cancelled=Math.min(s.less,s.more);
    s.gross=s.less+s.more;
    s.offset=!!s.unequal&&s.net===0;
    s.review=s.unequal+s.deviation;
    s.status=s.review?'review':s.pending?'pending':'match';
    return s;
  }
  function analyze(ctx,entries,ticket=ctx.ticket){
    validTicket(ticket);
    const {r,steps}=ctx;
    ok(Array.isArray(entries)&&entries.length===steps.length,'回填步骤数量不符');
    const groups=new Map();
    const rows=steps.map((t,i)=>{
      const e=entries[i];
      ok(Array.isArray(e)&&e.length===3&&e[0]===t.step&&good(e[1])&&good(e[2]),'第 '+(i+1)+' 步编号或数量无效');
      const [,sent,received]=e,delta=sent===null||received===null?null:received-sent;
      const state=delta===null?'pending':delta?'unequal':sent!==t.qty?'deviation':'match';
      const {step,kind,line,sku,location,from,to,qty}=t;
      const row={step,kind,line,sku,location,from,to,qty,sent,received,delta,
        sentDelta:sent===null?null:sent-qty,receivedDelta:received===null?null:received-qty,state};
      if(!groups.has(sku))groups.set(sku,[]);
      groups.get(sku).push(row);
      return row;
    });
    const summary=summarize(rows),status=summary.status;
    const materials=[...groups].map(([sku,list])=>({sku,...summarize(list)}));
    const report={schema:'boarddelta.exchange-report/1',ticket,caseId:r.caseId,board:r.board.title,
      status,summary,materials,rows};
    function query({scope='rows',state,sku,lot,line,offset=0,limit=12}={}){
      ok(['rows','materials'].includes(scope),'查询分类无效');
      ok(state===undefined||scope==='rows'&&Object.hasOwn(states,state),'步骤状态筛选无效');
      ok(sku===undefined||typeof sku==='string'&&sku.trim(),'料号无效');
      ok(line===undefined||scope==='rows'&&Number.isSafeInteger(line)&&line>0,'原行无效');
      ok(lot===undefined||scope==='rows'&&r.lots.some(t=>t.lot===lot),'批次无效');
      ok(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'分页参数无效');
      const list=report[scope].filter(t=>(state===undefined||state===t.state)&&(sku===undefined||t.sku===sku)&&
        (line===undefined||line===t.line)&&(lot===undefined||lot===t.from||lot===t.to));
      return {scope,status,total:list.length,offset,items:list.slice(offset,offset+limit),nextOffset:offset+limit<list.length?offset+limit:null};
    }
    return {report,query};
  }
  function base(doc){
    if(doc?.schema!==schema)return {source:doc,ticket:''};
    ok(Object.keys(doc).length===5&&['ticket','source','entries','checksum'].every(k=>Object.hasOwn(doc,k))&&
      typeof doc.checksum==='string'&&Array.isArray(doc.entries),'收发进度结构不完整');
    validTicket(doc.ticket);return doc;
  }
  function stamp({source,ticket,entries}){
    return {value:{schema,caseId:source.checksum,ticket,entries}};
  }
  function restore(parts,{report:r,checkCounts},proof){
    const {source,ticket,checksum}=parts;
    ok(!proof||proof.hash===checksum,'收发进度校验失败，请使用完整文件');
    const steps=r.steps.filter(t=>t.phase==='rescue');
    ok(r.status==='ready'&&steps.length>0,'此复盘没有可行的保产步骤，不能填写收发记录');
    const entries=parts.entries??steps.map(t=>[t.step,null,null]);
    const ctx={source,ticket,entries,r,steps,checkCounts};
    return {...ctx,...analyze(ctx,entries)};
  }
  function open(doc){
    const parts=base(doc),r=replay.open(parts.source);
    const proof=parts.entries?stamp(parts):null;
    if(proof)digest.sign([proof]);
    return restore(parts,r,proof);
  }
  async function webOpen(doc){
    const parts=base(doc),r=await replay.webOpen(parts.source);
    const proof=parts.entries?stamp(parts):null;
    if(proof)await digest.webSign([proof]);
    return restore(parts,r,proof);
  }
  function prepare(ctx,entries,ticket){
    analyze(ctx,entries,ticket);
    return {schema,source:ctx.source,ticket,entries:entries.map(e=>e.slice())};
  }
  function pack(v,p){
    const doc={...v,checksum:p.hash};
    ok(size(JSON.stringify(doc))<=32*1024*1024,'收发进度过大');return doc;
  }
  function save(ctx,entries=ctx.entries,ticket=ctx.ticket){
    const v=prepare(ctx,entries,ticket),p=stamp(v);digest.sign([p]);return pack(v,p);
  }
  async function webSave(ctx,entries=ctx.entries,ticket=ctx.ticket){
    const v=prepare(ctx,entries,ticket),p=stamp(v);await digest.webSign([p]);return pack(v,p);
  }
  function page(template,doc){
    const raw=JSON.stringify(doc).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
    ok(size(raw)<=32*1024*1024,'收发页面过大，请保存 JSON');
    return template.replace('@@EXCHANGE_'+'DATA@@',()=>raw);
  }
  function parse(s){
    const doc=replay.parse(s,true);
    ok(doc?.schema!=='boarddelta.replay-pair/1','请从双档中查看可行的原档，保存该单档 JSON 后载入');
    return doc;
  }
  return {schema,states,routes,validTicket,quantity,analyze,open,webOpen,save,webSave,page,parse};
})();
if(typeof module!=='undefined')module.exports=BoardExchange;
