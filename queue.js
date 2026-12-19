'use strict';
// Compare production lots for one live BOM and one available-stock snapshot.
const BoardQueue=(()=>{
  const draft=typeof module==='undefined'?BoardBomDraft:require('./bom-draft');
  const kit=typeof module==='undefined'?BoardKit:require('./kit');
  // Only active queue reports can supply material inputs to the local replay writer.
  // The stock object stays out of exported queue reports.
  const origins=new WeakMap();
  function inputs(q){
    const stock=origins.get(q);
    if(!stock)throw Error('请从本次分批排料重新进入保产试算');
    return stock.items.map((x,i)=>[x.sku,q.items[i].perBoard,x.sources.map(b=>[b.line,b.location,b.available])]);
  }
  const modes={whole:'顺序整批',split:'允许拆批',best:'整批优选'};
  const ok=(v,m)=>{if(!v)throw Error(m)};
  const sum=a=>a.reduce((n,x)=>n+x,0);
  function example(target){
    const n=Math.min(3,target);
    return Array.from({length:n},(_,i)=>({lot:'YJ-0'+(i+1),boards:Math.floor(target/n)+(i<target%n?1:0)}));
  }
  function validate(jobs,target){
    ok(Array.isArray(jobs)&&jobs.length>=2&&jobs.length<=12,'请将目标板数分为 2 至 12 批');
    const seen=new Set();
    const rows=jobs.map((j,i)=>{
      const lot=kit.lotCode(j?.lot);
      ok(lot&&!seen.has(lot),'第 '+(i+1)+' 批编号为空或重复');
      seen.add(lot);
      ok(['number','string'].includes(typeof j.boards)&&/^[1-9]\d{0,5}$/.test(String(j.boards))&&+j.boards<=100000,'第 '+(i+1)+' 批板数应为 1 至 100,000 的整数');
      return {lot,boards:+j.boards};
    });
    const total=sum(rows.map(x=>x.boards));
    ok(total===target,'分批合计 '+total+' 块，请调整至工程目标 '+target+' 块');
    return rows;
  }
  function plan(stock,input,mode='best'){
    ok(stock?.schema==='boarddelta.stock/1'&&stock.status==='ready'&&stock.draft.status==='ready','请先核实工程和库存，全部物料明确后才能排料');
    ok(Object.hasOwn(modes,mode),'分批策略无效');
    const {draft:d,items:groups}=stock,{boards:target,basisPoints:bps}=d.batch;
    ok(target>=2,'工程目标至少 2 块，请在上方调整板数并重新计算');
    const jobs=validate(input===undefined?example(target):input,target);
    const need=(per,n)=>draft.quantity(per,n,bps).total;
    const rates=groups.map(x=>d.groups[x.index].perBoard);
    // Equal per-board rates have identical rounded demand. The tightest SKU
    // represents each rate during search only. Allocation still visits every bin.
    const limits=new Map();
    groups.forEach((x,i)=>limits.set(rates[i],Math.min(limits.get(rates[i])??Infinity,x.available)));
    const bounds=[...limits].map(([per,available])=>({per,available,amounts:jobs.map(j=>need(per,j.boards))}));
    function priority(allowSplit){
      const left=bounds.map(x=>x.available);
      return jobs.map((j,i)=>{
        let n=j.boards;
        for(let g=0;g<bounds.length&&n;g++){
          const x=bounds[g];
          if(need(x.per,n)>left[g])n=allowSplit?kit.limit(x.per,left[g],n,bps):0;
        }
        bounds.forEach((x,g)=>{left[g]-=need(x.per,n)});
        return n;
      });
    }
    // Exact search, <= 4096 subsets. Include earlier lots first for stable ties.
    function complete(){
      const left=bounds.map(x=>x.available),work=jobs.map(()=>0);
      let result=work.slice(),best=0,count=0;
      function walk(i,boards,n){
        if(i===jobs.length){
          if(boards>best||boards===best&&n>count){result=work.slice();best=boards;count=n}
          return;
        }
        if(bounds.every((x,g)=>x.amounts[i]<=left[g])){
          bounds.forEach((x,g)=>{left[g]-=x.amounts[i]});
          work[i]=jobs[i].boards;walk(i+1,boards+work[i],n+1);
          bounds.forEach((x,g)=>{left[g]+=x.amounts[i]});
        }
        work[i]=0;walk(i+1,boards,n);
      }
      walk(0,0,0);return result;
    }
    const options={whole:priority(false),split:priority(true),best:complete()};
    const strategies=Object.entries(options).map(([key,picks])=>({mode:key,boards:sum(picks),
      complete:jobs.filter((t,i)=>t.boards===picks[i]).length,picks}));
    const chosen=options[mode];
    const lots=jobs.map((x,i)=>({...x,priority:i+1,pick:chosen[i],deferred:x.boards-chosen[i],
      net:0,spare:0,take:0,blockers:0,gap:0,firstShort:null}));
    const picks=[],lines=new Set();
    const items=groups.map((x,g)=>{
      const {index,sku,mpn,available,moq,pack}=x,perBoard=rates[g];
      const bins=x.sources.map(t=>{
        ok(!lines.has(t.line),'库存行重复，无法分配');
        lines.add(t.line);return {...t,left:t.available};
      });
      ok(sum(bins.map(b=>b.left))===available,'库存可用总数与明细不一致');
      let cursor=0,take=0,later=0;
      for(const j of lots){
        const q=draft.quantity(perBoard,j.pick,bps);
        j.net+=q.net;j.spare+=q.spare;j.take+=q.total;take+=q.total;
        later+=need(perBoard,j.deferred);
        let open=q.total;
        while(open>0){
          const bin=bins[cursor];
          ok(bin,'可用库存不足，请复核数据');
          if(!bin.left){cursor++;continue}
          const amount=Math.min(open,bin.left);
          picks.push({lot:j.lot,priority:j.priority,sku,mpn,line:bin.line,location:bin.location,available:bin.available,
            before:bin.left,take:amount,after:bin.left-amount});
          bin.left-=amount;open-=amount;
        }
      }
      const after=available-take;
      for(const j of lots){
        const missing=need(perBoard,j.deferred)-after;
        if(missing>0){
          j.blockers++;j.gap+=missing;
          if(!j.firstShort)j.firstShort={sku,missing};
        }
      }
      const total=take+later,gap=Math.max(0,later-after);
      const buy=gap?Math.ceil(Math.max(gap,moq)/pack)*pack:0;
      return {index,sku,mpn,perBoard,available,single:x.need,total,extra:total-x.need,take,after,later,gap,moq,pack,buy};
    });
    picks.sort((a,b)=>a.priority-b.priority||a.line-b.line);
    const add=key=>sum(items.map(g=>g[key]));
    const summary={target,lots:lots.length,boards:sum(chosen),complete:lots.filter(j=>!j.deferred).length,
      deferred:target-sum(chosen),single:d.summary.total,required:add('total'),extra:add('extra'),
      take:add('take'),later:add('later'),gap:add('gap'),buy:add('buy'),short:items.filter(t=>t.gap).length,
      lines:picks.length,unlocated:picks.filter(t=>!t.location).length};
    const status=summary.deferred?'review':'ready';
    const report={schema:'boarddelta.queue/1',status,board:d.board,variant:d.variant,batch:d.batch,source:stock.source,
      mode,strategies,summary,lots,items,picks};
    function query({scope='lots',lot,sku,location,offset=0,limit=12}={}){
      ok(['lots','items','short','picks'].includes(scope),'排料分类无效');
      ok(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'分页无效');
      ok(lot===undefined||['lots','picks'].includes(scope)&&lots.some(j=>j.lot===lot),'请选择有效批次，限批次或领料行查询');
      ok(sku===undefined||scope!=='lots'&&typeof sku==='string'&&sku.trim(),'请在物料或领料行中指定料号');
      ok(location===undefined||scope==='picks'&&typeof location==='string'&&location.trim(),'仅领料行可按库位查询');
      const rows=(scope==='lots'?lots:scope==='picks'?picks:items).filter(x=>
        (scope!=='short'||x.gap>0)&&(lot===undefined||x.lot===lot)&&(sku===undefined||x.sku===sku)&&(location===undefined||x.location===location));
      return {status,mode,scope,total:rows.length,offset,items:rows.slice(offset,offset+limit),nextOffset:offset+limit<rows.length?offset+limit:null};
    }
    origins.set(report,stock);
    return {report,query};
  }
  return {modes,example,plan,inputs};
})();
if(typeof module!=='undefined')module.exports=BoardQueue;
