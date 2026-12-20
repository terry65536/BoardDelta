'use strict';
// Independent post-handover counts. Never infer an observation from a step or the plan.
const BoardFinal=(()=>{
  const web=typeof module==='undefined',ex=web?BoardExchange:require('./exchange'),
    dp=web?BoardDispatch:require('./dispatch'),draft=web?BoardBomDraft:require('./bom-draft'),
    dig=web?BoardDigest:require('./digest'),replay=web?BoardReplay:require('./replay');
  const schema='boarddelta.final-count/1';
  const ok=(v,m)=>{if(!v)throw Error(m)};
  const size=s=>new TextEncoder().encode(s).length;
  const sum=(a,k)=>a.reduce((n,t)=>n+t[k],0);
  const total=(a,k)=>a.some(t=>t[k]===null)?null:sum(a,k);
  const diff=(a,b)=>a===null||b===null?null:a-b;
  const plus=(a,b)=>a===null||b===null?null:a+b;
  const states={blocked:'超出可用',pending:'未盘',short:'低于计划',extra:'高于计划',different:'推算不符',review:'步骤待核',match:'相符'};
  const key=(lot,line)=>dp.key({lot,line});
  function analyze(ctx,counts=ctx.counts){
    const {r,report:x,source}=ctx.run;
    ok(Array.isArray(counts)&&counts.length===r.rows.length,'终盘行数与原计划不符');
    const readings=new Map(),index=new Map(),lines=new Map();
    const rows=r.rows.map((t,i)=>{
      const [lot,line,v]=Array.isArray(counts[i])?counts[i]:[];
      ok(Array.isArray(counts[i])&&counts[i].length===3&&lot===t.lot&&line===t.line,'终盘批次、原行或顺序有误');
      ok(v===null||Number.isSafeInteger(v)&&v>=0&&v<=999999999,'实点须为 0 至 999999999 的整数或空白');
      const k=key(lot,line);
      readings.set(k,v);
      const row={lot,line,sku:t.sku,location:t.location,before:t.count,plan:t.final,sent:0,received:0,
        actual:v,steps:[],openSteps:0};
      index.set(k,row);
      if(!lines.has(line))lines.set(line,[]);
      lines.get(line).push(row);return row;
    });
    const stock=new Map(),checked=new Map(r.stock.map(t=>[t.line,t.checked]));
    for(const t of x.rows){
      function apply(lot,side){
        const target=index.get(key(lot,t.line));
        ok(target&&target.sku===t.sku,'找不到步骤对应的批次物料');
        target.steps.push(t.step);
        if(t.state!=='match')target.openSteps++;
        target[side]=plus(target[side],t[side]);
      }
      if(t.from!==null)apply(t.from,'sent');
      else stock.set(t.line,plus(stock.has(t.line)?stock.get(t.line):0,t.sent));
      apply(t.to,'received');
    }
    const result=ctx.run.checkCounts(readings);
    const byBin=new Map(result.bins.map(t=>[t.line,t]));
    const held=new Map(),byLot=new Map();
    for(const row of rows){
      const {lot,line,actual,plan,sku,sent,received,before}=row;
      const reported=plus(diff(before,sent),received),planDelta=diff(actual,plan),recordDelta=diff(actual,reported);
      const over=byBin.get(line).state==='over';
      const state=over?'blocked':actual===null?'pending':planDelta<0?'short':planDelta>0?'extra':
        recordDelta?'different':row.openSteps?'review':'match';
      Object.assign(row,{reported,planDelta,recordDelta,over,state});
      if(!held.has(lot)){held.set(lot,new Map());byLot.set(lot,[])}
      byLot.get(lot).push(row);
      if(actual!==null)held.get(lot).set(sku,(held.get(lot).get(sku)||0)+actual);
    }
    const bins=result.bins.map(({line,sku,location,available,state})=>{
      const group=lines.get(line),plan=sum(group,'plan'),actual=total(group,'actual'),reported=total(group,'reported');
      const less=group.reduce((n,t)=>n+(t.planDelta<0?-t.planDelta:0),0);
      const more=group.reduce((n,t)=>n+(t.planDelta>0?t.planDelta:0),0);
      const shelf=stock.has(line)?stock.get(line):0;
      return {line,sku,location,available,plan,actual,reported,planDelta:diff(actual,plan),recordDelta:diff(actual,reported),
        less,more,cancelled:Math.min(less,more),offset:actual===plan&&less>0,over:state==='over',
        sentFromStock:shelf,checked:checked.get(line)??null,
        impossible:group.some(t=>t.reported!==null&&t.reported<0)||reported>available||shelf>(checked.get(line)??0)};
    });
    const goals=new Map(r.lots.map(t=>[t.lot,t])),gaps=[];
    // Deferred lots were not assigned material and have no post-handover count rows.
    const lots=result.lots.filter(j=>j.pick).map(j=>{
      const {lot,pick,capacity,pending,over}=j,ref=goals.get(lot),group=byLot.get(lot)||[];
      const {goal,projected}=ref,boards=capacity;
      let missing=null;
      if(boards!==null){
        missing=0;
        if(boards<goal)for(const [sku,perBoard] of source.input.materials){
          const available=held.get(lot)?.get(sku)||0;
          const {net,spare,total:need}=draft.quantity(perBoard,goal,source.input.basisPoints);
          if(available<need){
            gaps.push({lot,sku,perBoard,goal,net,spare,need,actual:available,missing:need-available});
            missing+=need-available;
          }
        }
        ok((missing>0)===(boards<goal),'缺料量和批次可配数不符');
      }
      return {lot,pick,goal,projected,boards,pending,over,actual:total(group,'actual'),plan:sum(group,'plan'),
        lost:boards===null?null:Math.max(0,goal-boards),missing,
        differences:group.filter(t=>t.planDelta||t.recordDelta).length};
    });
    const s=result.summary;
    const summary={lines:rows.length,entered:s.entered,pending:s.pending,over:s.over,excess:s.excess,
      plan:sum(rows,'plan'),actual:total(rows,'actual'),reported:total(rows,'reported'),goal:r.summary.goal,boards:s.capacity,
      lost:total(lots,'lost'),missing:total(lots,'missing'),planDifferences:rows.filter(t=>t.planDelta).length,
      recordDifferences:rows.filter(t=>t.recordDelta).length,unknown:rows.filter(t=>t.reported===null).length,
      cancelled:sum(bins,'cancelled'),offsetLines:bins.filter(t=>t.offset).length,
      impossible:bins.filter(t=>t.impossible).length,openSteps:x.summary.review,pendingSteps:x.summary.pending,
      exchangeStatus:x.status};
    const status=s.over?'blocked':s.pending?'pending':x.status!=='match'||summary.planDifferences||summary.recordDifferences||
      summary.impossible||summary.lost?'review':'match';
    const report={schema:'boarddelta.final-report/1',status,ticket:x.ticket,board:x.board,caseId:x.caseId,
      exchangeId:ctx.exchange.checksum,summary,lots,gaps,rows,bins,steps:x.rows};
    function query({scope='rows',lot,line,sku,offset=0,limit=12}={}){
      ok(['rows','differences','bins','lots','gaps','steps','pending'].includes(scope),'终盘查询范围无效');
      ok(lot===undefined||scope!=='bins'&&goals.has(lot),'批次无效或此分类不支持批次');
      ok(sku===undefined||scope!=='lots'&&typeof sku==='string'&&sku.trim(),'料号筛选无效');
      ok(line===undefined||!['lots','gaps'].includes(scope)&&Number.isSafeInteger(line)&&line>0,'原行筛选无效');
      ok(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'分页无效');
      const data=scope==='differences'?rows.filter(t=>t.planDelta||t.recordDelta||t.over):
        scope==='pending'?rows.filter(t=>t.actual===null):report[scope];
      const list=data.filter(t=>(lot===undefined||lot===t.lot||lot===t.from||lot===t.to)&&
        (sku===undefined||sku===t.sku)&&(line===undefined||t.line===line));
      return {status,scope,total:list.length,offset,items:list.slice(offset,offset+limit),nextOffset:offset+limit<list.length?offset+limit:null};
    }
    return {report,query};
  }
  function base(doc){
    if(doc?.schema===ex.schema)return {exchange:doc};
    ok(doc?.schema===schema&&Object.keys(doc).length===4&&doc.exchange?.schema===ex.schema&&Array.isArray(doc.counts)&&
      typeof doc.checksum==='string','请载入收发核对进度或终盘进度 HTML / JSON');
    return doc;
  }
  const seal=doc=>({value:{schema,exchangeId:doc.exchange.checksum,counts:doc.counts}});
  function finish(doc,run,proof){
    ok(!proof||proof.hash===doc.checksum,'终盘进度校验不符');
    const counts=doc.counts??run.r.rows.map(t=>[t.lot,t.line,null]);
    const ctx={exchange:doc.exchange,run,counts};
    return {...ctx,...analyze(ctx)};
  }
  function open(input){
    const doc=base(input),run=ex.open(doc.exchange);
    const proof=doc.counts?seal(doc):null;
    if(proof)dig.sign([proof]);return finish(doc,run,proof);
  }
  async function webOpen(input){
    const doc=base(input),run=await ex.webOpen(doc.exchange);
    const proof=doc.counts?seal(doc):null;
    if(proof)await dig.webSign([proof]);return finish(doc,run,proof);
  }
  function prepare(ctx,counts){
    analyze(ctx,counts);return {schema,exchange:ctx.exchange,counts:counts.map(t=>t.slice())};
  }
  function pack(doc,p){
    const saved={...doc,checksum:p.hash};
    ok(size(JSON.stringify(saved))<=32*1024*1024,'终盘进度超过 32 MiB');return saved;
  }
  function save(ctx,counts=ctx.counts){
    const doc=prepare(ctx,counts),p=seal(doc);dig.sign([p]);return pack(doc,p);
  }
  async function webSave(ctx,counts=ctx.counts){
    const doc=prepare(ctx,counts),p=seal(doc);await dig.webSign([p]);return pack(doc,p);
  }
  function page(template,doc){
    const raw=JSON.stringify(doc).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
    ok(size(raw)<=32*1024*1024,'终盘页面过大，请保存 JSON');
    return template.replace('@@FINAL_'+'DATA@@',()=>raw);
  }
  const parse=text=>replay.parse(text,true);
  return {schema,states,analyze,open,webOpen,save,webSave,page,parse};
})();
if(typeof module!=='undefined')module.exports=BoardFinal;
