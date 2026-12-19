'use strict';
// The order is intentional: left is the baseline. Both inputs must be
// independently replayed. Never mix observations collected for different lots.
const BoardReplayPair=(()=>{
  const web=typeof module==='undefined',api=web?BoardReplay:require('./replay'),dig=web?BoardDigest:require('./digest');
  const schema='boarddelta.replay-pair/1';
  const ok=(x,m)=>{if(!x)throw Error(m)};
  const names={count:'批次实点',cap:'调出上限',reserve:'仓余复点'};
  const statusText={ready:'可行',short:'仍有缺口',check:'待复点'};
  const reasons={
    same:'两份记录的输入和计算结果相同。',
    observations:'两份独立实点不同。调出来源和仓余资格可能随之变化，不交叉套用。',
    candidates:'可复点的原行集合不同。缺少对应行的复点依据，不交叉套用。',
    caps:'只换成对照档的调出上限，就会改变保产可行性。只换仓余复点不会。',
    stock:'只换成对照档的仓余复点，就会改变保产可行性。只换调出上限不会。',
    both:'只换其中一组条件都不够。两组一起改变，保产可行性才会变化。',
    either:'单独替换调出上限或仓余复点，都足以改变保产可行性。',
    offset:'两档最终可行性相同，但单独替换一组条件会改变可行性。',
    evidence:'保产可行性不变，未复点和已确认的可用量须分开判断。',
    stable:'按这两组条件交叉试算，可行性没有变化。仍须核对缺口和移动件数。'
  };
  const eq=(a,b)=>dig.canonical(a)===dig.canonical(b);
  function validate(left,right){
    for(const doc of [left,right])ok(doc?.input?.schema==='boarddelta.replay/1'&&new TextEncoder().encode(JSON.stringify(doc)).length<=16777216,'请选两份不超过 16 MiB 的单档复盘数据');
  }
  function seal(left,right){
    return {value:{schema,left:left.checksum,right:right.checksum}};
  }
  function check(doc){
    ok(doc?.schema===schema&&Object.keys(doc).length===4&&['left','right','checksum'].every(k=>Object.hasOwn(doc,k)),'请选择双档复盘 HTML 或 JSON');
    validate(doc.left,doc.right);return seal(doc.left,doc.right);
  }
  function compare(left,right){
    validate(left,right);
    const key=seal(left,right);dig.sign([key]);
    return build({schema,left,right,checksum:key.hash},api.open(left),api.open(right));
  }
  async function webCompare(left,right){
    validate(left,right);
    const key=seal(left,right);await dig.webSign([key]);
    return build({schema,left,right,checksum:key.hash},await api.webOpen(left),await api.webOpen(right));
  }
  function open(doc){
    const key=check(doc);dig.sign([key]);ok(key.hash===doc.checksum,'双档编号或顺序不符');
    return build(doc,api.open(doc.left),api.open(doc.right));
  }
  async function webOpen(doc){
    const key=check(doc);await dig.webSign([key]);ok(key.hash===doc.checksum,'双档编号或顺序不符');
    return build(doc,await api.webOpen(doc.left),await api.webOpen(doc.right));
  }
  const binKey=t=>JSON.stringify([t.lot,t.line]);
  const moveKey=t=>JSON.stringify([t.line,t.kind,t.from,t.to]);
  const subtract=(x,y)=>x===null||y===null?null:y-x;
  function union(a,b,key){
    const x=new Map(a.map(t=>[key(t),t])),y=new Map(b.map(t=>[key(t),t]));
    return [...new Set([...x.keys(),...y.keys()])].map(k=>[x.get(k),y.get(k)]);
  }
  function totals(data){
    const {status,summary:s}=data;
    return {status,feasible:s.feasible,boards:s.projected,held:s.finalCount,transferred:s.transferred,withdrawn:s.withdrawn,
      missing:s.missing,bestMissing:s.bestMissing,gap:s.gap,remaining:s.remaining};
  }
  function build(doc,left,right){
    const a=left.report,b=right.report;
    const base=({reserves,...input})=>input;
    ok(a.planId===b.planId&&a.proposalId===b.proposalId&&eq(base(doc.left.input),base(doc.right.input)),
      '原排料、物料或调剂方案不一致，不能直接比较');
    const changes=[];
    function collect(kind,aa,bb,key,field){
      for(const [x,y] of union(aa,bb,key)){
        if(x&&y&&x[field]===y[field])continue;
        const t=x||y,before=x?.[field]??null,after=y?.[field]??null;
        changes.push({kind,lot:t.lot??null,line:t.line,sku:t.sku,location:t.location,hasLeft:!!x,hasRight:!!y,
          before,after,delta:subtract(before,after)});
      }
    }
    collect('count',a.rows,b.rows,binKey,'count');
    collect('cap',a.sources,b.sources,binKey,'limit');
    collect('reserve',a.stock,b.stock,t=>t.line,'checked');
    const count=changes.filter(t=>t.kind==='count').length;
    const cap=changes.filter(t=>t.kind==='cap').length;
    const reserve=changes.length-count-cap;
    const x=totals(a),y=totals(b);
    const lots=union(a.lots,b.lots,t=>t.lot).map(([u,v])=>({
      lot:u.lot,goalLeft:u.goal,goalRight:v.goal,currentLeft:u.count,currentRight:v.count,
      left:u.projected,right:v.projected,delta:subtract(u.projected,v.projected)
    }));
    const moves=r=>r.steps.filter(t=>t.phase==='rescue');
    const steps=union(moves(a),moves(b),moveKey).map(([u,v])=>{
      const {kind,line,sku,location,from,to}=u||v;
      const p=x.feasible?(u?.qty??0):null,q=y.feasible?(v?.qty??0):null;
      return {kind,line,sku,location,from,to,before:p,after:q,delta:subtract(p,q),changed:p!==q};
    });
    const materials=union(a.materials,b.materials,t=>t.sku).map(([u,v])=>({
      sku:(u||v).sku,needLeft:u?.required??0,needRight:v?.required??0,
      gapLeft:u?.gap??0,gapRight:v?.gap??0,missingLeft:u?.missing??0,missingRight:v?.missing??0
    }));
    const cross=[];
    let reason;
    if(!changes.length)reason='same';
    else if(count)reason='observations';
    else if(changes.some(t=>!t.hasLeft||!t.hasRight))reason='candidates';
    else{
      // A whole group at a time. Source allowances stay bound to their
      // own observed rows; the stock readings come from common eligible lines.
      const capsOnly=totals(right.evaluate(doc.left.input.reserves.reserves));
      const stockOnly=totals(left.evaluate(doc.right.input.reserves.reserves));
      cross.push({mode:'base',caps:'A',stock:'A',...x},{mode:'caps',caps:'B',stock:'A',...capsOnly},
        {mode:'stock',caps:'A',stock:'B',...stockOnly},{mode:'both',caps:'B',stock:'B',...y});
      const c=capsOnly.feasible!==x.feasible,s=stockOnly.feasible!==x.feasible;
      reason=x.feasible!==y.feasible?(c&&s?'either':c?'caps':s?'stock':'both'):
        c||s?'offset':x.status!==y.status?'evidence':'stable';
    }
    const summary={reason,explanation:reasons[reason],crossChecked:!!cross.length,count,cap,reserve,changes:changes.length,
      changedMoves:steps.filter(t=>t.changed).length,feasibilityChanged:x.feasible!==y.feasible,
      deltaBoards:subtract(x.boards,y.boards),deltaHeld:subtract(x.held,y.held),deltaMissing:y.missing-x.missing};
    const report={schema:'boarddelta.replay-compare/1',status:changes.length?'review':'match',pairId:doc.checksum,planId:a.planId,proposalId:a.proposalId,board:a.board,
      left:{caseId:a.caseId,...x},right:{caseId:b.caseId,...y},summary,changes,cross,lots,steps,materials};
    function query({scope='changes',lot,line,sku,kind,offset=0,limit=12}={}){
      ok(['changes','cross','lots','steps','materials'].includes(scope),'双档对照分类无效');
      ok(kind===undefined||scope==='changes'&&Object.hasOwn(names,kind),'仅可按实点、上限或仓余筛选输入变化');
      ok(lot===undefined||!['materials','cross'].includes(scope)&&lots.some(j=>j.lot===lot),'批次无效或不能用于此分类');
      ok(sku===undefined||!['lots','cross'].includes(scope)&&typeof sku==='string'&&sku.trim(),'料号筛选无效');
      ok(line===undefined||['steps','changes'].includes(scope)&&Number.isSafeInteger(line)&&line>0,'请在输入变化或步骤中指定原行');
      ok(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'分页无效');
      const list=report[scope].filter(t=>(lot===undefined||t.lot===lot||t.from===lot||t.to===lot)&&
        (sku===undefined||t.sku===sku)&&(line===undefined||t.line===line)&&(kind===undefined||t.kind===kind));
      return {status:report.status,scope,reason,total:list.length,offset,items:list.slice(offset,offset+limit),nextOffset:offset+limit<list.length?offset+limit:null};
    }
    return {doc,report,left,right,query};
  }
  const quantity=(t,isLeft)=>{
    if(!(isLeft?t.hasLeft:t.hasRight))return '不适用';
    return (isLeft?t.before:t.after)??'未复点';
  };
  return {schema,compare,webCompare,open,webOpen,names,statusText,reasons,quantity};
})();
if(typeof module!=='undefined')module.exports=BoardReplayPair;
