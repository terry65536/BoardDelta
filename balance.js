'use strict';
// A board vector is feasible iff each SKU can feed its rounded deficits.
// One flow network per SKU keeps both lot-level surplus and original row caps.
const BoardBalance=(()=>{
  const browser=typeof module==='undefined';
  const draft=browser?BoardBomDraft:require('./bom-draft');
  const kit=browser?BoardKit:require('./kit');
  const dp=browser?BoardDispatch:require('./dispatch');
  const sum=xs=>xs.reduce((a,b)=>a+b,0);
  function jobs(){return ['A','B','C','D'].map(lot=>({lot,boards:1}))}
  function example(q){
    const counts=new Map(q.picks.map(p=>[dp.key(p),p.take]));
    for(const k of ['A:2','A:7','B:2','B:7','C:2','D:7']){
      if(counts.get(k)!==2)throw Error('请使用四批调剂演练');
      counts.set(k,k[0]==='A'?3:1);
    }
    return counts;
  }
  function better(a,b){
    if(a.total!==b.total)return a.total>b.total;
    if(a.qty!==b.qty)return a.qty<b.qty;
    for(let i=0;i<a.x.length;i++)if(a.x[i]!==b.x[i])return a.x[i]>b.x[i];
    return false;
  }
  // Integral residual paths. Nodes are donor pools, stock lines and receivers.
  // Pair the final incoming/outgoing flows at each line, never partial paths.
  function route(net,needs,want,save,diagnose=false,shelf){
    if(!diagnose&&want>net.free)return false;
    if(!diagnose&&!save&&net.lines.size===1)return true; // each individual cap checked by hi
    const graph=[[],[]],node=()=>graph.push([])-1;
    function edge(u,v,n){
      const a={v,left:n,back:graph[v].length},b={v:u,left:0,back:graph[u].length};
      graph[u].push(a);graph[v].push(b);return b;
    }
    const lineNodes=new Map(),pools=new Map();
    for(const [line,bin] of net.lines){
      const v=node(),incoming=[],outgoing=[];
      lineNodes.set(line,{v,incoming,outgoing});
      for(const {source,g,limit} of bin.donors){
        if(!pools.has(g)){const u=node();pools.set(g,u);edge(0,u,g.actual-g.need)}
        incoming.push({source,flow:edge(pools.get(g),v,limit)});
      }
    }
    net.targets.forEach(({rows},i)=>{
      if(!needs[i])return;
      const w=node();edge(w,1,needs[i]);
      for(const row of rows){
        const bin=lineNodes.get(row.line);
        bin.outgoing.push({row,flow:edge(bin.v,w,-row.delta)});
      }
    });
    while(want){
      const parent=Array(graph.length).fill(-1),path=[],queue=[0];parent[0]=0;
      for(let i=0;i<queue.length&&parent[1]===-1;i++){
        const u=queue[i];
        for(const a of graph[u])if(a.left&&parent[a.v]===-1){
          parent[a.v]=u;path[a.v]=a;queue.push(a.v);
        }
      }
      if(parent[1]===-1){
        // Shelf edges are admitted only after all donor-only paths are
        // exhausted. Residual paths can reroute donors but cannot undo a
        // source edge. Thus every additional unit uses exactly one shelf unit.
        if(!shelf)return diagnose?want:false;
        for(const [line,bin] of lineNodes){
          const limit=shelf.get(line)||0;
          if(limit)bin.incoming.push({source:null,flow:edge(0,bin.v,limit)});
        }
        shelf=null;continue;
      }
      let qty=want;
      for(let v=1;v;v=parent[v])qty=Math.min(qty,path[v].left);
      for(let v=1;v;v=parent[v]){
        const a=path[v];a.left-=qty;graph[v][a.back].left+=qty;
      }
      want-=qty;
    }
    if(save)for(const {incoming,outgoing} of lineNodes.values()){
      let cursor=0;
      for(const {row,flow} of outgoing)while(flow.left){
        while(!incoming[cursor].flow.left)cursor++;
        const a=incoming[cursor],n=Math.min(a.flow.left,flow.left);
        a.flow.left-=n;flow.left-=n;
        save.push({donor:a.source,t:row,qty:n});
      }
    }
    return diagnose?0:true;
  }
  function prepare(audit,state,verified,minima){
    const {groups,sources}=state,r=audit.report,bps=r.batch.basisPoints;
    const origin=r.lots.map(j=>j.capacity??0),hi=r.lots.map(j=>j.pick);
    const start=origin.map((n,i)=>Math.max(n,minima.get(r.lots[i].lot)||0));
    const need=(g,x)=>Math.max(0,draft.quantity(g.per,x,bps).total-g.actual);
    const bySku=new Map();
    for(const source of sources){
      const limit=verified?(source.verified??0):source.limit;
      if(!limit)continue;
      const {sku,line,lot}=source,g=groups.get(lot).get(sku);
      if(!bySku.has(sku))bySku.set(sku,{sku,lines:new Map(),targets:[],offers:new Map(),free:0});
      const net=bySku.get(sku);
      if(!net.lines.has(line))net.lines.set(line,{donors:[],sum:0});
      const bin=net.lines.get(line);
      bin.donors.push({source,g,limit});bin.sum+=limit;
      net.offers.set(g,(net.offers.get(g)||0)+limit);
    }
    for(const net of bySku.values())for(const [g,n] of net.offers)net.free+=Math.min(n,g.actual-g.need);
    r.lots.forEach((j,i)=>{
      if(j.capacity===j.pick||!j.pick)return;
      for(const [sku,g] of groups.get(j.lot)){
        if(g.actual>=g.need)continue;
        // Keep unreachable demands in the audit even when there is no donor.
        const required=need(g,start[i]);
        if(required&&!bySku.has(sku))bySku.set(sku,{sku,lines:new Map(),targets:[],offers:new Map(),free:0});
        const net=bySku.get(sku),rows=g.rows.filter(t=>t.delta<0&&net?.lines.has(t.line));
        const possible=sum(rows.map(t=>Math.min(-t.delta,net.lines.get(t.line).sum)));
        hi[i]=Math.min(hi[i],kit.limit(g.per,g.actual+Math.min(possible,net?.free??0),j.pick,bps));
        if(possible||required)net.targets.push({g,i,rows});
      }
    });
    const nets=[...bySku.values()].filter(n=>n.targets.length);
    return {r,bps,origin,hi,start,need,nets};
  }
  function solve(q,audit,state,verified,baseline,other,minima=new Map(),budget=1800000){
    const {r,bps,origin,hi,start,need,nets}=prepare(audit,state,verified,minima);
    const cost=1+sum(nets.map(n=>n.targets.length+n.lines.size+n.offers.size));
    // This is an exact feasibility check, independent of the search budget.
    // The unmatched demand is measured by max flow, never by adding row caps.
    if(minima.size){
      const gaps=[];
      for(const n of nets){
        const amounts=n.targets.map(({g,i})=>need(g,start[i])),required=sum(amounts);
        if(!required)continue;
        const missing=route(n,amounts,required,null,true);
        if(!missing)continue;
        const targets=[];
        for(const [k,t] of n.targets.entries())if(amounts[k]){
          const alone=amounts.map((v,j)=>k===j?v:0);
          const aloneMissing=route(n,alone,amounts[k],null,true);
          targets.push({lot:r.lots[t.i].lot,qty:amounts[k],aloneMissing});
        }
        const shared=missing>sum(targets.map(t=>t.aloneMissing));
        gaps.push({sku:n.sku,required,available:required-missing,missing,shared,targets});
      }
      if(gaps.length)return {gaps};
    }
    function evaluate(x,save){
      let qty=0;
      for(const n of nets){
        const wants=n.targets.map(({g,i})=>need(g,x[i])),count=sum(wants);
        if(count&&!route(n,wants,count,save))return {conflict:n.targets.filter((t,k)=>wants[k])};
        qty+=count;
      }
      return {x,total:sum(x),qty};
    }
    const score=plan=>({x:plan.lots.map(j=>j.capacity??0),total:plan.capacity,qty:sum(plan.moves.map(m=>m.qty))});
    let best=evaluate(start);
    if(best.conflict||start.some((v,i)=>v>hi[i]))throw Error('保底约束与原行复核不符');
    // No incumbent may break a minimum, including the old sequence result.
    for(const plan of [baseline,other])if(plan&&plan.capacity!=null){
      const next=score(plan);
      if(next.x.every((v,i)=>v>=start[i])&&better(next,best))best=next;
    }
    // Start with a protected feasible plan even if a large search stops early.
    if(minima.size&&cost*hi.length*18<=budget/3){
      const seed=start.slice();
      for(let i=0;i<hi.length;i++){
        let lo=seed[i],top=hi[i];
        while(lo<top){
          const k=Math.floor((lo+top+1)/2);seed[i]=k;
          if(evaluate(seed).conflict)top=k-1;else lo=k;
          budget-=cost;
        }
        seed[i]=lo;
      }
      const candidate=evaluate(seed);
      if(better(candidate,best))best=candidate;
    }
    // Each extra board needs at least one piece. Pooling a SKU across the
    // lots that can receive it, while ignoring bin and rounding restrictions,
    // gives a separate safe bound on their combined capacity.
    let upper=Math.min(sum(hi),sum(origin)+sum(nets.map(n=>n.free)));
    for(const n of nets){
      const ceiling=sum(n.targets.map(t=>hi[t.i]));
      const room=sum(n.targets.map(t=>t.g.actual))+n.free;
      upper=Math.min(upper,sum(hi)-ceiling+kit.limit(n.targets[0].g.per,room,ceiling,bps));
    }
    let visited=0,stopped=false;
    // Integer boxes partition all capacity vectors. An infeasible lower corner
    // rules out the box. A feasible upper corner dominates every other vector.
    function visit(lo,top,known){
      if(stopped||sum(top)<best.total)return;
      if(visited>=30000||(budget-=cost)<0){stopped=true;return}
      visited++;
      if(!known){
        const floor=evaluate(lo);
        if(floor.conflict)return;
        if(better(floor,best))best=floor;
      }
      const trial=evaluate(top);
      if(!trial.conflict){
        if(better(trial,best))best=trial;
        return;
      }
      if(sum(top)===best.total)return;
      let axis=-1,width=0;
      for(const {i} of trial.conflict)if(top[i]-lo[i]>=width&&top[i]>lo[i]){
        axis=i;width=top[i]-lo[i];
      }
      if(axis<0)throw Error('调剂约束无法拆分');
      const left=top.slice(),right=lo.slice();
      left[axis]=lo[axis]+Math.floor(width/2);right[axis]=left[axis]+1;
      visit(lo,left,true);visit(right,top,false);
    }
    // A quantity lower bound and a lexicographic upper bound can also
    // certify the incumbent without splitting a very large integer box.
    let left=upper-sum(start);
    const first=hi.map((v,i)=>{const add=Math.min(v-start[i],left);left-=add;return start[i]+add});
    if(best.total!==upper||best.qty!==upper-sum(origin)||first.some((v,i)=>v!==best.x[i]))
      visit(start,hi,true);
    const parts=[],result=evaluate(best.x,parts);
    if(result.conflict||result.qty!==best.qty)throw Error('调剂方案无法独立重建');
    const order=new Map(r.lots.map((j,i)=>[j.lot,i]));
    parts.sort((a,b)=>order.get(a.t.lot)-order.get(b.t.lot)||a.t.line-b.t.line||order.get(a.donor.lot)-order.get(b.donor.lot));
    const comparison={sequence:baseline.capacity,sequenceQty:score(baseline).qty,
      optimal:!stopped,upper:stopped?upper:best.total,visited};
    return {parts,comparison,expected:best.x};
  }
  return {jobs,example,solve,prepare,route};
})();
if(typeof module!=='undefined')module.exports=BoardBalance;
