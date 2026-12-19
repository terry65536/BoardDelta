'use strict';
// Simulate movements between lots using only excess from the exact same
// original inventory row. No observation is changed or marked as executed.
const BoardTransfer=(()=>{
  const browser=typeof module==='undefined';
  const shelf=browser?BoardShelf:require('./shelf');
  const balance=browser?BoardBalance:require('./balance');
  const dp=browser?BoardDispatch:require('./dispatch');
  const kit=browser?BoardKit:require('./kit');
  const draft=browser?BoardBomDraft:require('./bom-draft');
  const ok=(test,msg)=>{if(!test)throw Error(msg)};
  const sum=(xs,field)=>xs.reduce((n,x)=>n+x[field],0);
  function example(q){
    const values=new Map(q.picks.map(p=>[dp.key(p),p.take]));
    ok(q.mode==='best'&&values.get('YJ-02:7')===4&&values.get('YJ-03:7')===4,'请使用内置调剂演练');
    return values.set('YJ-02:7',5).set('YJ-03:7',3);
  }
  function model(q,r,checks){
    const materials=new Map(q.items.map(x=>[x.sku,x]));
    const groups=new Map(r.lots.map(j=>[j.lot,new Map()]));
    const gaps=new Set(),sources=[],byLine=new Map();
    for(const t of r.rows){
      const pool=groups.get(t.lot);
      if(!pool.has(t.sku))pool.set(t.sku,{per:materials.get(t.sku).perBoard,need:0,actual:0,rows:[]});
      const g=pool.get(t.sku);
      g.need+=t.take;g.actual+=t.actual;g.rows.push(t);
    }
    for(const pool of groups.values())for(const g of pool.values())if(g.actual<g.need)
      for(const t of g.rows)if(t.delta<0)gaps.add(t.line);
    for(const t of r.rows){
      if(t.delta<=0||!gaps.has(t.line))continue;
      const g=groups.get(t.lot).get(t.sku);
      if(g.actual<=g.need)continue;
      const {lot,line,location,sku,mpn,take,actual}=t;
      const limit=Math.min(g.actual-g.need,actual-take);
      const k=dp.key(t),verified=checks.has(k)?checks.get(k):null;
      ok(!checks.has(k)||Number.isSafeInteger(verified)&&verified>=0&&verified<=limit,
        lot+' L'+line+' 可调复点须为 0 至 '+limit+' 的整数');
      const src={lot,line,location,sku,mpn,take,actual,limit,verified};
      sources.push(src);
      if(!byLine.has(line))byLine.set(line,[]);
      byLine.get(line).push(src);
    }
    ok(sources.filter(t=>t.verified!==null).length===checks.size,'复点包含非候选批次或库存行');
    return {groups,byLine,sources};
  }
  function simulate(q,r,{groups,byLine},verified){
    const bps=r.batch.basisPoints;
    const moved=new Map(),spent=new Map(),moves=[];
    const projected=new Map(r.rows.map(t=>[dp.key(t),t.actual]));
    // Reserve tentatively for one receiver. Release all amounts that would
    // not contribute to another feasible board before serving the next lot.
    for(const j of r.lots){
      if(!j.pick||j.capacity===j.pick)continue;
      const demands=[];
      let feasible=j.pick;
      for(const g of groups.get(j.lot).values()){
        if(g.actual>=g.need)continue;
        const offers=[],held=new Map();
        let gain=0;
        for(const t of g.rows){
          if(t.delta>=0)continue;
          let room=-t.delta;
          for(const donor of byLine.get(t.line)||[]){
            const supply=groups.get(donor.lot).get(t.sku);
            const allowance=verified?(donor.verified??0):donor.limit;
            const left=allowance-(moved.get(donor)||0);
            const free=supply.actual-supply.need-(spent.get(supply)||0)-(held.get(supply)||0);
            const n=Math.min(g.need-g.actual-gain,room,left,free);
            if(n<=0)continue;
            offers.push({t,donor,supply,n});
            held.set(supply,(held.get(supply)||0)+n);
            gain+=n;room-=n;
            if(!room||g.actual+gain===g.need)break;
          }
        }
        feasible=Math.min(feasible,kit.limit(g.per,g.actual+gain,j.pick,bps));
        demands.push({g,offers});
        if(feasible<=j.capacity)break;
      }
      if(feasible<=j.capacity)continue;
      for(const {g,offers} of demands){
        let required=Math.max(0,draft.quantity(g.per,feasible,bps).total-g.actual);
        for(const {t,donor,supply,n} of offers){
          if(!required)break;
          const qty=Math.min(required,n),a=dp.key(donor),b=dp.key(t);
          const fromBefore=projected.get(a),toBefore=projected.get(b);
          const fromAfter=fromBefore-qty,toAfter=toBefore+qty;
          ok(fromAfter>=donor.take&&toAfter<=t.take,'调剂超出本行可用范围');
          moves.push({sku:t.sku,mpn:t.mpn,line:t.line,location:t.location,from:donor.lot,to:t.lot,
            qty,fromBefore,fromAfter,toBefore,toAfter});
          projected.set(a,fromAfter);projected.set(b,toAfter);
          moved.set(donor,(moved.get(donor)||0)+qty);
          spent.set(supply,(spent.get(supply)||0)+qty);
          required-=qty;
        }
        ok(!required,'无法覆盖试算所需件数');
      }
    }
    const out=moves.length?dp.check(q,r.planId,projected).report:r;
    ok(out.bins.every((b,i)=>b.line===r.bins[i].line&&b.counted===r.bins[i].counted),'调剂前后库存行数量不守恒');
    ok(out.lots.every((j,i)=>j.capacity===null||j.capacity>=r.lots[i].capacity),'调剂影响原批次可配数');
    return {moves,moved,lots:out.lots,capacity:out.summary.capacity};
  }
  function optimize(q,audit,state,verified,base,other,minima=new Map()){
    const r=audit.report;
    const {parts,comparison,expected,gaps}=balance.solve(q,audit,state,verified,base,other,minima);
    if(gaps)return {gaps,moves:[],moved:new Map(),lots:r.lots.map(j=>({lot:j.lot,capacity:null,limiter:null})),capacity:null,comparison:null};
    const projected=new Map(r.rows.map(t=>[dp.key(t),t.actual])),moved=new Map(),spent=new Map();
    const moves=parts.map(({donor,t,qty})=>{
      const a=dp.key(donor),b=dp.key(t),g=state.groups.get(donor.lot).get(donor.sku);
      const fromBefore=projected.get(a),toBefore=projected.get(b);
      const fromAfter=fromBefore-qty,toAfter=toBefore+qty;
      moved.set(donor,(moved.get(donor)||0)+qty);
      spent.set(g,(spent.get(g)||0)+qty);
      ok(Number.isSafeInteger(qty)&&qty>0&&t.line===donor.line&&donor.sku===t.sku&&t.lot!==donor.lot&&
        fromAfter>=donor.take&&toAfter<=t.take&&spent.get(g)<=g.actual-g.need&&
        moved.get(donor)<=(verified?(donor.verified??0):donor.limit),'调剂超出复点或原行范围');
      projected.set(a,fromAfter);projected.set(b,toAfter);
      return {sku:t.sku,mpn:t.mpn,line:t.line,location:t.location,from:donor.lot,to:t.lot,
        qty,fromBefore,fromAfter,toBefore,toAfter};
    });
    const out=moves.length?dp.check(q,r.planId,projected).report:r;
    ok(out.bins.every((b,i)=>b.line===r.bins[i].line&&b.counted===r.bins[i].counted),'库存原行不守恒');
    ok(out.lots.every((j,i)=>(j.capacity??0)===expected[i]&&expected[i]>=Math.max(r.lots[i].capacity??0,minima.get(j.lot)??0)),'试算板数独立复核失败');
    return {moves,moved,lots:out.lots,capacity:out.summary.capacity,comparison};
  }
  function build(q,audit,checks=new Map(),strategy='sequence',minima=new Map(),shelfChecks){
    ok(shelfChecks===undefined||minima?.size>0,'仓余试算必须先设置急单保底');
    ok(minima instanceof Map,'急单保底须按批次指定');
    const guarded=!!minima.size;
    ok(!guarded||strategy==='capacity','急单保底须使用板数优先策略');
    ok(['capacity','sequence'].includes(strategy),'调剂策略无效');
    const compare=strategy==='capacity',comparison={};
    const r=audit.report,s=r.summary;
    ok(r.schema==='boarddelta.dispatch/1'&&checks instanceof Map,'请先完成跨批实领核对');
    const blocked=!!(s.pending||s.over);
    ok(!guarded||!blocked,'请先完成实领核对，再指定急单保底');
    for(const [lot,n] of minima){
      const j=r.lots.find(x=>x.lot===lot);
      ok(j?.pick&&Number.isSafeInteger(n)&&n>=1&&n<=j.pick,'保底须指定已分配批次，板数应为 1 至该批分配数的整数');
    }
    let supply,protection,estimateGaps=[],verifiedGaps=[];
    const summary={blocked,pending:s.pending,over:s.over,boards:s.boards,deferred:s.deferred,counted:s.counted,
      current:s.capacity,estimate:null,verified:null,candidates:0,checked:0,estimateQty:0,verifiedQty:0};
    let sources=[],lots=[],estimateMoves=[],verifiedMoves=[];
    if(blocked)ok(!checks.size,'存在未填或超可用记录，不能使用复点');
    else{
      const state=model(q,r,checks);
      const seq=simulate(q,r,state,false),confirmed=simulate(q,r,state,true);
      const freeActual=compare?optimize(q,audit,state,true,confirmed):confirmed;
      const freeGuess=compare?optimize(q,audit,state,false,seq,freeActual):seq;
      const actual=guarded?optimize(q,audit,state,true,confirmed,freeActual,minima):freeActual;
      const guess=guarded?optimize(q,audit,state,false,seq,actual,minima):freeGuess;
      if(guarded){
        verifiedGaps=actual.gaps||[];estimateGaps=guess.gaps||[];
        ok(!estimateGaps.length||verifiedGaps.length,'账面与复点可行性不一致');
        const details=(run,free,gaps)=>({feasible:run.capacity!==null,unrestricted:free.capacity,
          unrestrictedOptimal:free.comparison.optimal,gapCount:gaps.length,missing:sum(gaps,'missing')});
        protection={targets:r.lots.filter(j=>minima.has(j.lot)).map(j=>({lot:j.lot,minimum:minima.get(j.lot)})),
          estimate:details(guess,freeGuess,estimateGaps),verified:details(actual,freeActual,verifiedGaps)};
        if(shelfChecks!==undefined)supply=shelf.plan(q,audit,state,minima,shelfChecks,{protection,verifiedGaps});
      }
      if(compare)Object.assign(comparison,{estimate:guess.comparison,verified:actual.comparison});
      estimateMoves=guess.moves;verifiedMoves=actual.moves;
      sources=state.sources.map(x=>({...x,estimateUsed:guess.moved.get(x)||0,verifiedUsed:actual.moved.get(x)||0}));
      lots=r.lots.map((j,i)=>({lot:j.lot,pick:j.pick,deferred:j.deferred,current:j.capacity,estimate:guess.lots[i].capacity,
        verified:actual.lots[i].capacity,limiter:actual.lots[i].limiter,
        ...(guarded?{minimum:minima.get(j.lot)??null,freeEstimate:freeGuess.lots[i].capacity,freeVerified:freeActual.lots[i].capacity}:{}),
        ...(compare?{sequenceEstimate:seq.lots[i].capacity,sequenceVerified:confirmed.lots[i].capacity}:{})}));
      Object.assign(summary,{estimate:guess.capacity,verified:actual.capacity,candidates:sources.length,checked:checks.size,
        estimateQty:guess.gaps?null:sum(estimateMoves,'qty'),verifiedQty:actual.gaps?null:sum(verifiedMoves,'qty')});
    }
    const {board,variant,planId,mode,batch,status}=r;
    const report={schema:'boarddelta.transfer/1',status,board,variant,planId,mode,batch,summary,sources,lots,estimateMoves,verifiedMoves};
    if(compare)Object.assign(report,{strategy,comparison:blocked?null:comparison});
    if(guarded)Object.assign(report,{protection,estimateGaps,verifiedGaps});
    if(supply)report.shelf=supply;
    function query({scope='verified',lot,sku,line,offset=0,limit=12}={}){
      const shelfScope=['shelfRows','shelfMaterials','shelfSteps','shelfLots'].includes(scope);
      if(shelfScope){
        ok(supply,'请先启用仓余补领试算');
        ok(lot===undefined||scope==='shelfLots'||scope==='shelfSteps','请选择补领步骤或批次再按批次查询');
        ok(sku===undefined||scope!=='shelfLots','批次表不按料号筛选');
        ok(line===undefined||scope==='shelfSteps'||scope==='shelfRows','库存行仅适用于仓余行或补领步骤');
      }
      const gapScope=['estimateGaps','verifiedGaps'].includes(scope);
      ok(shelfScope||guarded&&gapScope||['estimate','verified','sources','lots'].includes(scope),'请选择调剂明细、来源或批次');
      ok(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'分页无效');
      ok(lot===undefined||r.lots.some(j=>j.lot===lot),'批次无效');
      ok(sku===undefined||scope!=='lots'&&typeof sku==='string'&&sku.trim(),'请在明细中指定料号');
      ok(line===undefined||!gapScope&&scope!=='lots'&&Number.isSafeInteger(line)&&line>0,'请在明细中指定库存原行');
      const rows=({shelfRows:supply?.rows,shelfLots:supply?.lots,shelfMaterials:supply?.materials,shelfSteps:supply?.steps,estimate:estimateMoves,verified:verifiedMoves,sources,lots,estimateGaps,verifiedGaps})[scope].filter(x=>
        (lot===undefined||x.lot===lot||x.from===lot||x.to===lot||x.targets?.some(t=>t.lot===lot))&&(sku===undefined||x.sku===sku)&&(line===undefined||x.line===line));
      return {scope,blocked,...(supply?{shelf:supply.summary}:{}),...(guarded?{protection}:{}),total:rows.length,offset,items:rows.slice(offset,offset+limit),nextOffset:offset+limit<rows.length?offset+limit:null};
    }
    return {report,query};
  }
  function archive(audit,checks,minima=new Map(),shelfChecks){
    return {schema:'boarddelta.transfer-checks/'+(shelfChecks?'3':minima.size?'2':'1'),input:dp.archive(audit.report),
      ...(shelfChecks?{shelf:[...shelfChecks].sort(([a],[b])=>a-b)}:{}),
      ...(minima.size?{minima:[...minima].sort(([a],[b])=>a<b?-1:a>b?1:0)}:{}),
      checks:[...checks].sort(([a],[b])=>a<b?-1:a>b?1:0)};
  }
  function session(q,audit,text){
    let doc;
    try{doc=JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw Error('无法解析复点 JSON')}
    const supplement=doc?.schema==='boarddelta.transfer-checks/3';
    const guarded=supplement||doc?.schema==='boarddelta.transfer-checks/2';
    ok((guarded||doc?.schema==='boarddelta.transfer-checks/1')&&Array.isArray(doc.checks),'请选择跨批调剂复点记录');
    ok(guarded?Array.isArray(doc.minima)&&doc.minima.length>0&&doc.minima.length<=12:!Object.hasOwn(doc,'minima'),'急单保底存档格式无效');
    const minima=new Map();
    for(const pair of doc.minima||[]){
      ok(Array.isArray(pair)&&pair.length===2&&typeof pair[0]==='string'&&!minima.has(pair[0]),'急单保底批次重复或无效');
      minima.set(pair[0],pair[1]);
    }
    const saved=dp.fromJSON(q,audit.report.planId,JSON.stringify(doc.input));
    ok(audit.report.rows.every(t=>saved.get(dp.key(t))===t.actual),'实领数量已经改变，请重新复点');
    const map=new Map();
    for(const pair of doc.checks){
      ok(Array.isArray(pair)&&pair.length===2&&typeof pair[0]==='string'&&!map.has(pair[0]),'复点明细重复或无效');
      map.set(pair[0],pair[1]);
    }
    ok(supplement?Array.isArray(doc.shelf):!Object.hasOwn(doc,'shelf'),'仓余复点存档格式无效');
    const shelfChecks=supplement?new Map():undefined;
    for(const pair of doc.shelf||[]){
      ok(Array.isArray(pair)&&pair.length===2&&Number.isSafeInteger(pair[0])&&pair[0]>0&&!shelfChecks.has(pair[0]),'仓余复点行号重复或无效');
      shelfChecks.set(pair[0],pair[1]);
    }
    build(q,audit,map,guarded?'capacity':'sequence',minima,shelfChecks);
    return {checks:map,minima,...(supplement?{shelfChecks}:{})};
  }
  function restore(q,audit,text){
    const s=session(q,audit,text);
    ok(!s.minima.size,'此文件有保底要求，请同时恢复急单条件');
    return s.checks;
  }
  return {example,build,archive,restore,session};
})();
if(typeof module!=='undefined')module.exports=BoardTransfer;
