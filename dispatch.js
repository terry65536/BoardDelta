'use strict';
// A lot and an original stock line identify an observation. A bin is counted once
// across all lots. Unreported quantities never become confirmed issues.
const BoardDispatch=(()=>{
  const browser=typeof module==='undefined',rc=browser?BoardReceipt:require('./receipt'),
    kit=browser?BoardKit:require('./kit'),draft=browser?BoardBomDraft:require('./bom-draft'),dig=browser?BoardDigest:require('./digest');
  const ok=(v,msg)=>{if(!v)throw Error(msg)};
  const key=x=>x.lot+':'+x.line;
  const headers=['批次号','供应商料号','制造商料号','库位','库存行','实领','应领','初始可用','排料校验码'];
  const labels={over:'已超可用',risk:'预计不足',pending:'未填',short:'少领',extra:'多领',match:'相符'};
  function payload(q,stock){
    ok(q?.schema==='boarddelta.queue/1'&&stock?.status==='ready'&&q.picks.length,'没有已分配的批次，请先核对库存和分批方案');
    const {mode,lots,picks}=q;
    const value={schema:'boarddelta.dispatch-plan/1',stock,mode,lots:lots.map(j=>[j.lot,j.boards,j.pick]),
      picks:picks.map(p=>[p.lot,p.line,p.sku,p.take,p.before,p.after])};
    return {value:JSON.parse(JSON.stringify(value))};
  }
  function id(q,stock){const rec=payload(q,stock);dig.sign([rec]);return rec.hash}
  async function webId(q,stock){const rec=payload(q,stock);await dig.webSign([rec]);return rec.hash}
  function example(q){
    const counts=new Map(q.picks.map(x=>[key(x),x.take]));
    ok(q.mode==='best'&&counts.get('YJ-02:2')===4&&counts.get('YJ-03:7')===4,'请在默认分批示例中演练');
    return counts.set('YJ-02:2',5).set('YJ-02:7',5).set('YJ-03:7',null);
  }
  function check(q,planId,counts=new Map()){
    ok(q?.schema==='boarddelta.queue/1'&&q.picks.length&&/^[0-9a-f]{64}$/.test(planId),'排料计划尚未就绪');
    const {board,variant,batch,source,mode}=q;
    const lots=q.lots.map(j=>({lot:j.lot,priority:j.priority,boards:j.boards,pick:j.pick,deferred:j.deferred,
      planned:j.take,counted:0,pending:0,short:0,extra:0,over:0,risk:0,capacity:null,limiter:null}));
    const byLot=new Map(lots.map(x=>[x.lot,x]));
    const bins=new Map(),local=new Map(),byLine=new Map();
    const summary={boards:q.summary.boards,deferred:q.summary.deferred,planned:q.summary.take,lines:q.picks.length,
      entered:0,pending:0,counted:0,short:0,extra:0,shared:0,over:0,excess:0,risk:0,atRisk:0,capacity:null};
    let read=0;
    const rows=q.picks.map(p=>{
      const k=key(p),lot=byLot.get(p.lot);
      const actual=counts.has(k)?rc.qty(counts.get(k)):null;
      if(counts.has(k))read++;
      const delta=actual===null?null:actual-p.take;
      const kind=actual===null?'pending':delta===0?'match':delta<0?'short':'extra';
      const {line,location,sku,mpn,available,take}=p;
      if(!bins.has(line)){
        bins.set(line,{line,location,sku,mpn,available,uses:0,planned:0,counted:0,unfilled:0,pending:0});
        byLine.set(line,[]);
      }
      const bin=bins.get(line);
      ok(sku===bin.sku&&location===bin.location&&available===bin.available,'同一库存行的基础信息不一致');
      bin.uses++;bin.planned+=take;
      if(actual===null){
        bin.unfilled+=take;bin.pending++;lot.pending++;summary.pending++;
      }else{
        bin.counted+=actual;lot.counted+=actual;summary.counted+=actual;summary.entered++;
        if(delta){lot[kind]+=Math.abs(delta);summary[kind]+=Math.abs(delta)}
        if(!local.has(p.lot))local.set(p.lot,new Map());
        const sums=local.get(p.lot);
        sums.set(sku,(sums.get(sku)||0)+actual);
      }
      const row={lot:p.lot,line,sku,mpn,location,available,take,actual,delta,kind};
      byLine.get(line).push(row);
      return row;
    });
    ok(read===counts.size,'实领含有排料方案之外的批次或库存行');
    for(const b of bins.values()){
      b.balance=b.available-b.counted;
      b.forecast=b.balance-b.unfilled;
      b.state=b.balance<0?'over':b.forecast<0?'risk':b.pending?'pending':'clear';
      if(b.uses>1)summary.shared++;
      if(b.state==='over'){summary.over++;summary.excess-=b.balance}
      if(b.state==='risk'){summary.risk++;summary.atRisk-=b.forecast}
      for(const row of byLine.get(b.line)){
        row.state=b.state;
        if(b.state==='over'||b.state==='risk')byLot.get(row.lot)[b.state]++;
      }
    }
    for(const j of lots){
      if(!j.pick||j.pending||j.over)continue;
      const sums=local.get(j.lot);
      let cap=j.pick;
      for(const x of q.items){
        const counted=sums?.get(x.sku)||0,limit=kit.limit(x.perBoard,counted,j.pick,batch.basisPoints);
        if(limit<cap){
          const planned=draft.quantity(x.perBoard,j.pick,batch.basisPoints).total;
          cap=limit;j.limiter={sku:x.sku,counted,planned,missing:planned-counted};
        }
      }
      j.capacity=cap;
    }
    if(!summary.pending&&!summary.over)summary.capacity=lots.reduce((n,j)=>n+(j.capacity||0),0);
    const status=summary.pending||summary.over||summary.extra||summary.short?'review':'match';
    const report={schema:'boarddelta.dispatch/1',status,planId,board,variant,batch,source,mode,summary,lots,rows,bins:[...bins.values()]};
    function query({scope='attention',lot,sku,line,offset=0,limit=12}={}){
      ok(['lots','bins','all','attention','pending','over','risk','difference'].includes(scope),'跨批分类无效');
      ok(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>0&&limit<=50,'分页无效');
      ok(lot===undefined||scope!=='bins'&&byLot.has(lot),'批次无效，汇总库位不能限定单批');
      ok(sku===undefined||scope!=='lots'&&typeof sku==='string'&&sku.trim(),'请在库位或明细中查询料号');
      ok(line===undefined||scope!=='lots'&&Number.isSafeInteger(line)&&line>=1,'请在库位或明细中指定库存行号');
      const list=(scope==='lots'?lots:scope==='bins'?report.bins:rows).filter(t=>
        (lot===undefined||lot===t.lot)&&(sku===undefined||sku===t.sku)&&(line===undefined||line===t.line)&&
        (['all','lots','bins'].includes(scope)||scope==='attention'&&(t.kind!=='match'||['over','risk'].includes(t.state))||
        scope==='difference'&&(t.kind==='extra'||t.kind==='short')||scope==='pending'&&t.actual===null||
        ['over','risk'].includes(scope)&&t.state===scope));
      return {status,scope,total:list.length,offset,items:list.slice(offset,offset+limit),nextOffset:offset+limit<list.length?offset+limit:null};
    }
    return {report,query,byLine,bins};
  }
  function cells(p,id,actual){return [p.lot,p.sku,p.mpn,p.location,'L'+p.line,actual??'',p.take,p.available,id]}
  function archive(report){
    return {schema:'boarddelta.dispatch-input/1',planId:report.planId,entries:report.rows.map(x=>[x.lot,x.line,x.actual])};
  }
  function validate(q,entries,compact){
    ok(entries.length===q.picks.length,'回填行数不符，须保留全部已分配行');
    const expected=new Map(q.picks.map(x=>[key(x),x])),counts=new Map();
    for(const e of entries){
      const {lot,line,actual}=e,k=key(e),p=expected.get(k);
      ok(typeof lot==='string'&&Number.isSafeInteger(line)&&p&&!counts.has(k),'批次与库存行组合未知或重复');
      if(!compact)for(const field of ['location','sku','mpn','take','available'])ok(e[field]===p[field],lot+' L'+line+' 的计划字段已改变');
      counts.set(k,rc.qty(actual));
    }
    return counts;
  }
  function fromJSON(q,id,raw){
    let t;
    try{t=JSON.parse(raw.replace(/^\uFEFF/,''))}catch{throw Error('分批实领 JSON 无法解析')}
    ok(t?.planId===id,'排料校验码不一致，请核对工程、库存、策略与批次顺序');
    if(t.schema==='boarddelta.dispatch-input/1'){
      ok(Array.isArray(t.entries),'分批实领存档缺少记录');
      return validate(q,t.entries.map(row=>{
        ok(Array.isArray(row)&&row.length===3,'分批实领存档行格式错误');
        return {lot:row[0],line:row[1],actual:row[2]};
      }),true);
    }
    ok(t.schema==='boarddelta.dispatch/1'&&Array.isArray(t.rows),'请选择跨批实领 JSON');
    return validate(q,t.rows,false);
  }
  const postHeaders=[...headers.slice(0,5),'调剂后实点','原分配','初始可用','排料校验码','复核校验码'];
  function fromSheet(q,id,sheet,proposalId){
    const names=proposalId?postHeaders:headers;
    const t=sheet.select(4);
    ok(!t.headerHidden&&t.headers.length===names.length&&names.every((h,i)=>t.headers[i]===h),'请保留“'+(proposalId?'复核回填':'分批回填')+'”第 4 行表头和列顺序');
    t.validate(Object.fromEntries(names.map((n,i)=>[n,i])));
    const num=x=>/^(0|[1-9]\d*)$/.test(String(x))?Number(x):null;
    return validate(q,t.rows.map(r=>{
      ok(!r.hidden,'分批回填包含隐藏行');
      const v=names.map((_,i)=>r.cells[i]??'');
      if(proposalId)ok(v[9]===proposalId,'复核校验码不符，请核对原实领、复点和试算步骤');
      ok(v[8]===id,'排料校验码不一致，请核对工程、库存、策略与批次顺序');
      ok(/^L[1-9]\d*$/.test(v[4]),'库存原行格式错误');
      return {lot:v[0],sku:v[1],mpn:v[2],location:v[3],line:+v[4].slice(1),actual:v[5],take:num(v[6]),available:num(v[7])};
    }),false);
  }
  return {key,id,webId,example,check,cells,headers,postHeaders,labels,archive,fromJSON,fromSheet};
})();
if(typeof module!=='undefined')module.exports=BoardDispatch;
