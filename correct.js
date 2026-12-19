'use strict';
// Hypotheses only. A move reduces a surplus and a shortage on the same fully
// balanced source line. Every moved piece costs one, including relay moves.
const BoardCorrect=(()=>{
  const browser=typeof module==='undefined';
  const dp=browser?BoardDispatch:require('./dispatch'),draft=browser?BoardBomDraft:require('./bom-draft');
  const ok=(x,m)=>{if(!x)throw Error(m)};
  const names={keep:'保住现有',restore:'恢复试算'};
  const sum=xs=>xs.reduce((n,v)=>n+v,0);
  // A vertex per lot and shared line, for one SKU. Reverse residual edges may
  // have negative costs. Shortest paths reassign earlier choices if necessary.
  function route(groups,lines,reserves){
    const graph=[[],[]],vertex=()=>graph.push([])-1;
    function edge(u,v,left,cost=0){
      const f={to:v,left,cost,rev:graph[v].length},b={to:u,left:0,cost:-cost,rev:graph[u].length};
      graph[u].push(f);graph[v].push(b);return b;
    }
    const ids=new Map(),arcs=[];
    let required=0;
    for(const {lot,net} of groups){
      const id=vertex();ids.set(lot,id);
      if(net>0)edge(0,id,net);
      if(net<0){edge(id,1,-net);required-=net}
    }
    if(!required)return {required,missing:0,moves:[]};
    for(const line of lines){
      const id=vertex(),out=[],into=[];
      for(const t of line){
        if(t.diff>0&&t.limit>0)out.push({t,flow:edge(ids.get(t.lot),id,t.limit,1)});
        if(t.diff<0)into.push({t,flow:edge(id,ids.get(t.lot),-t.diff)});
      }
      // In a simple residual cycle at most one donor edge per lot
      // contributes in either direction. This cost makes replacing even
      // one unit from stock more expensive than any donor-only reroute.
      const row=line[0],stock=reserves?.get(row.line)||0;
      if(stock)out.push({t:{...row,lot:null},flow:edge(0,id,stock,groups.length+1)});
      arcs.push({out,into});
    }
    let missing=required;
    while(missing){
      const n=graph.length,dist=Array(n).fill(Infinity),path=Array(n);dist[0]=0;
      for(let k=1;k<n;k++){
        let changed=false;
        for(let u=0;u<n;u++){
          if(u===1||!Number.isFinite(dist[u]))continue;
          for(const f of graph[u]){
            if(!f.left||!f.to||dist[f.to]<=dist[u]+f.cost)continue;
            dist[f.to]=dist[u]+f.cost;path[f.to]={u,f};changed=true;
          }
        }
        if(!changed)break;
      }
      if(!path[1])return {required,missing,moves:[]};
      let qty=missing;
      for(let v=1;v;v=path[v].u)qty=Math.min(qty,path[v].f.left);
      for(let v=1;v;v=path[v].u){
        const f=path[v].f;f.left-=qty;graph[v][f.rev].left+=qty;
      }
      missing-=qty;
    }
    const moves=[];
    for(const {out,into} of arcs){
      let i=0;
      for(const dst of into)while(dst.flow.left){
        while(i<out.length&&!out[i].flow.left)i++;
        const src=out[i],qty=Math.min(src.flow.left,dst.flow.left);
        const {line,sku,location}=src.t;
        moves.push({line,sku,location,from:src.t.lot,to:dst.t.lot,qty});
        src.flow.left-=qty;dst.flow.left-=qty;
      }
    }
    return {required,missing,moves};
  }
  function compare(q,r,caps=new Map()){
    ok(r?.schema==='boarddelta.reconcile/1'&&q?.schema==='boarddelta.queue/1','需要原计划和独立复核');
    const blocked=!!(r.summary.pending||r.summary.over);
    const eligible=new Set(r.bins.filter(b=>b.hidden).map(b=>b.line));
    const allowed=new Map(),sources=[],bySku=new Map(),lookup=new Map();
    for(const x of q.items)bySku.set(x.sku,{per:x.perBoard,hold:new Map(),lines:new Map()});
    if(!blocked)for(const t of r.rows){
      const k=dp.key(t),g=bySku.get(t.sku);
      lookup.set(k,t);
      g.hold.set(t.lot,(g.hold.get(t.lot)||0)+t.count);
      if(!eligible.has(t.line)||!t.diff)continue;
      if(!g.lines.has(t.line))g.lines.set(t.line,[]);
      if(t.diff>0){
        const limit=caps.has(k)?caps.get(k):t.diff;
        ok(Number.isSafeInteger(limit)&&limit>=0&&limit<=t.diff,'调出上限须为 0 到本行多出件数之间的整数');
        allowed.set(k,limit);
        const {lot,line,sku,location,count,target,diff}=t;
        sources.push({lot,line,sku,location,count,target,diff,limit});
      }
      g.lines.get(t.line).push({...t,limit:allowed.get(k)??0});
    }
    for(const k of caps.keys())ok(allowed.has(k),'调出上限只适用于完整实点中合计抵消的多出行');
    const unchanged=new Map(r.rows.map(t=>[dp.key(t),t.count]));
    function scenario(mode,reserves){
      const goals=new Map(r.lots.map(j=>[j.lot,mode==='keep'?Math.max(j.target,j.count):j.target]));
      const materials=[],all=[];
      for(const [sku,g] of bySku){
        const groups=r.lots.map(({lot})=>({lot,net:(g.hold.get(lot)||0)-draft.quantity(g.per,goals.get(lot),r.batch.basisPoints).total}));
        if(groups.every(t=>t.net>=0))continue;
        const {required,missing,moves}=route(groups,g.lines.values(),reserves);
        materials.push({sku,required,missing});
        for(const t of moves)all.push(t);
      }
      const missing=sum(materials.map(t=>t.missing)),feasible=!missing;
      // Discard all partial results if any SKU or any lot cannot be covered.
      const counts=new Map(unchanged),steps=[],spent=new Map();
      if(feasible)for(const t of all){
        const to=dp.key({lot:t.to,line:t.line});
        if(t.from===null){
          const used=spent.get(t.line)||0,fromBefore=(reserves?.get(t.line)||0)-used,toBefore=counts.get(to);
          const fromAfter=fromBefore-t.qty,toAfter=toBefore+t.qty;
          ok(t.qty>0&&fromAfter>=0&&toAfter<=lookup.get(to).target,'超出本次仓余复点量或接收行差额');
          spent.set(t.line,used+t.qty);counts.set(to,toAfter);
          steps.push({step:steps.length+1,...t,fromBefore,fromAfter,toBefore,toAfter});
          continue;
        }
        const from=dp.key({lot:t.from,line:t.line});
        const fromBefore=counts.get(from),toBefore=counts.get(to),fromAfter=fromBefore-t.qty,toAfter=toBefore+t.qty;
        ok(t.qty>0&&fromAfter>=lookup.get(from).target&&toAfter<=lookup.get(to).target&&
          unchanged.get(from)-fromAfter<=allowed.get(from),'纠偏超出原行差值或调出上限');
        counts.set(from,fromAfter);counts.set(to,toAfter);
        steps.push({step:steps.length+1,...t,fromBefore,fromAfter,toBefore,toAfter});
      }
      const after=feasible?dp.check(q,r.planId,counts).report:null;
      if(after){
        ok(after.summary.counted===r.summary.count+sum([...spent.values()])&&!after.summary.over&&after.bins.every((b,i)=>
          b.line===r.bins[i].line&&b.counted===r.bins[i].count+(spent.get(b.line)||0)),'纠偏后原行合计不守恒');
      }
      const capacities=new Map(after?.lots.map(j=>[j.lot,j.capacity]));
      const lots=r.lots.map(j=>{
        const {lot,target,count,minimum}=j,goal=goals.get(lot),projected=capacities.get(lot)??null;
        ok(!feasible||projected!==null&&projected>=goal&&projected>=(minimum??0),'纠偏未达到目标');
        return {lot,target,count,minimum,goal,projected,change:feasible?projected-count:null};
      });
      const summary={mode,feasible,missing,qty:feasible?sum(steps.map(t=>t.qty)):null,steps:steps.length,
        projected:after?.summary.capacity??null,lost:feasible?sum(lots.map(t=>Math.max(0,-t.change))):null,
        gained:feasible?sum(lots.map(t=>Math.max(0,t.change))):null,
        remaining:feasible?r.rows.filter(t=>counts.get(dp.key(t))!==t.target).length:null};
      return {summary,lots,steps,materials};
    }
    const keep=blocked?null:scenario('keep'),restore=blocked?null:scenario('restore');
    const summary={count:r.summary.count,boards:r.summary.boardsCount,target:r.summary.boardsTarget,pending:r.summary.pending,
      over:r.summary.over,differences:r.summary.differences,hidden:eligible.size,excluded:r.bins.filter(t=>t.diff!==null&&t.diff!==0).length,
      sources:sources.length,limited:sources.filter(t=>t.limit<t.diff).length,keep:keep?.summary??null,restore:restore?.summary??null};
    const status=blocked?'blocked':!restore.summary.feasible?'infeasible':!keep.summary.feasible?'tradeoff':
      !keep.summary.qty?'met':'possible';
    const report={schema:'boarddelta.correct/1',status,planId:r.planId,proposalId:r.proposalId,board:r.board,summary,sources,keep,restore,
      observations:r.rows.map(({lot,line,sku,location,count,target,diff})=>({lot,line,sku,location,count,target,diff}))};
    function query({scope='steps',mode='keep',lot,sku,line,offset=0,limit=12}={}){
      ok(Object.hasOwn(names,mode)&&['sources','steps','lots','materials','observations'].includes(scope),'纠偏分类或模式无效');
      ok(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>0&&limit<=50,'分页无效');
      ok(lot===undefined||scope!=='materials'&&r.lots.some(j=>j.lot===lot),'批次无效或无法按批查询');
      ok(sku===undefined||scope!=='lots'&&typeof sku==='string'&&sku.trim(),'料号无效或无法按料号查询');
      ok(line===undefined||!['lots','materials'].includes(scope)&&Number.isSafeInteger(line)&&line>0,'请在步骤、来源或实点查询原行');
      const items=(scope==='sources'?sources:scope==='observations'?report.observations:report[mode]?.[scope]||[]).filter(t=>
        (lot===undefined||t.lot===lot||t.from===lot||t.to===lot)&&(line===undefined||t.line===line)&&(sku===undefined||t.sku===sku));
      return {status,mode,scope,total:items.length,offset,items:items.slice(offset,offset+limit),nextOffset:offset+limit<items.length?offset+limit:null};
    }
    return {report,query,withReserves:reserves=>scenario('keep',reserves)};
  }
  return {names,compare,route};
})();
if(typeof module!=='undefined')module.exports=BoardCorrect;
