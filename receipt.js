'use strict';
const BoardReceipt=(()=>{
  const digest=typeof module==='undefined'?BoardDigest:require('./digest');
  const kitMath=typeof module==='undefined'?BoardKit:require('./kit');
  const ok=(v,m)=>{if(!v)throw Error(m)};
  const labels={pending:'未填',short:'少领',extra:'多领',conflict:'超可用',match:'相符'};
  const header=['库位','供应商料号','制造商料号','库存行','应领','实领','可用','计划校验码'];
  // The key detects a different source snapshot. It is not a signature or proof of issue.
  function payload(k){
    ok(k?.schema==='boarddelta.kit/1'&&k.status==='ready'&&k.picks.length,'请先生成可领料的齐套计划');
    const {stock,summary,picks}=k;
    return {value:JSON.parse(JSON.stringify({...(k.lot?{lot:k.lot}:{}),stock,summary,picks:[...picks].sort((a,b)=>a.line-b.line)}))};
  }
  function id(k){const t=payload(k);digest.sign([t]);return t.hash}
  async function webId(k){const t=payload(k);await digest.webSign([t]);return t.hash}
  function checkSize(name,bytes){
    if(/\.json$/i.test(name))ok(bytes<=67108864,'实领 JSON 不能超过 64 MiB');
    else ok(bytes<=8388608,'回填工作簿不能超过 8 MiB');
  }
  function qty(v){
    if(v===null||v==='')return null;
    ok(['string','number'].includes(typeof v)&&/^\d{1,9}$/.test(String(v)),'实领须为 1 至 9 位非负整数。未核实请留空。');
    return Number(v);
  }
  function example(k){
    const m=new Map(k.picks.map(p=>[p.line,p.take]));
    m.set(5,9);m.set(6,10);m.set(7,5);
    return m;
  }
  function check(k,planId,counts){
    ok(k?.status==='ready'&&k.picks.length&&/^[0-9a-f]{64}$/.test(planId),'领料计划尚未就绪');
    const {stock,summary:batch}=k,{draft:d}=stock;
    const groups=k.items.map(x=>({index:x.index,sku:x.sku,mpn:x.mpn,perBoard:x.perBoard,planned:x.need,
      counted:0,pending:0,conflicts:0,short:0,extra:0,capacity:null,delta:null}));
    const summary={boards:batch.pick,planned:batch.total,lines:k.picks.length,entered:0,counted:0,short:0,extra:0,capacity:null,
      counts:{pending:0,short:0,extra:0,conflict:0,match:0}};
    const items=k.picks.map(p=>{
      const actual=qty(counts.has(p.line)?counts.get(p.line):null),g=groups[p.index];
      const delta=actual===null?null:actual-p.take;
      const kind=actual===null?'pending':actual>p.available?'conflict':delta<0?'short':delta>0?'extra':'match';
      summary.counts[kind]++;
      if(kind==='pending')g.pending++;
      else{
        summary.entered++;summary.counted+=actual;g.counted+=actual;
        if(kind==='conflict')g.conflicts++;
        const short=Math.max(0,-delta),extra=Math.max(0,delta);
        summary.short+=short;summary.extra+=extra;g.short+=short;g.extra+=extra;
      }
      const {index,sku,mpn,location,line,available,take}=p;
      return {index,sku,mpn,location,line,available,take,actual,delta,kind};
    });
    let cap=batch.pick;
    for(const g of groups){
      if(!g.pending)g.delta=g.counted-g.planned;
      if(g.pending||g.conflicts)continue;
      g.capacity=kitMath.limit(g.perBoard,g.counted,batch.pick,d.batch.basisPoints);
      cap=Math.min(cap,g.capacity);
    }
    if(!summary.counts.pending&&!summary.counts.conflict)summary.capacity=cap;
    const status=summary.counts.match===summary.lines?'match':'review';
    const report={schema:'boarddelta.receipt/1',...(k.lot?{lot:k.lot}:{}),planId,status,board:d.board,variant:d.variant,batch:d.batch,source:stock.source,summary,items,groups};
    function query({scope='all',sku,location,offset=0,limit=12}={}){
      ok(['all','groups','attention',...Object.keys(labels)].includes(scope),'实领分类无效');
      ok(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'分页无效');
      ok(sku===undefined||typeof sku==='string'&&sku.trim(),'料号无效');
      ok(location===undefined||scope!=='groups'&&typeof location==='string'&&location.trim(),'库位筛选无效');
      const rows=(scope==='groups'?groups:items).filter(x=>(sku===undefined||x.sku===sku)&&(location===undefined||x.location===location)&&
        (scope==='all'||scope==='groups'||scope===x.kind||scope==='attention'&&x.kind!=='match'));
      return {status,scope,total:rows.length,offset,items:rows.slice(offset,offset+limit),nextOffset:offset+limit<rows.length?offset+limit:null};
    }
    return {report,query};
  }
  function cells(p,id,actual){
    return [p.location,p.sku,p.mpn,'L'+p.line,p.take,actual??'',p.available,id];
  }
  function validate(k,planId,rows){
    const expected=new Map(k.picks.map(p=>['L'+p.line,p])),result=new Map();
    ok(rows.length===expected.size,'回填行数与领料计划不符，请保留所有领料行');
    for(const {values:v,row} of rows){
      const p=expected.get(v[3]),at='回填第 '+row+' 行';
      ok((v[8]??'')===(k.lot??''),at+'批次号不一致，当前批次为 '+(k.lot||'未指定'));
      ok(v[7]===planId,at+'所属计划不一致，请核对工程、库存和板数');
      ok(p&&!result.has(p.line),at+'库存行未知或重复');
      const base=cells(p,planId,null);
      ok([0,1,2,4,6].every(i=>v[i]===base[i]||typeof base[i]==='number'&&String(base[i])===v[i]),at+'领料信息已改变，只允许填写实领列');
      try{result.set(p.line,qty(v[5]))}catch(e){throw Error(at+' '+e.message)}
    }
    return result;
  }
  function headers(lot){return lot?[...header,'批次号']:header}
  function fromSheet(k,planId,sheet){
    const header=headers(k.lot);
    const t=sheet.select(4);
    ok(!t.headerHidden&&t.headers.length===header.length&&header.every((v,i)=>t.headers[i]===v),'请保留“实领回填”第 4 行表头及列顺序');
    t.validate(Object.fromEntries(header.map((v,i)=>[v,i])));
    return validate(k,planId,t.rows.map(r=>{
      ok(!r.hidden,'实领回填含隐藏行 L'+r.line+'，请先核实并取消隐藏');
      return {row:r.line,values:header.map((_,i)=>r.cells[i]??'')};
    }));
  }
  function fromJSON(k,planId,raw){
    let t;
    try{t=JSON.parse(raw.replace(/^\uFEFF/,''))}catch{throw Error('实领 JSON 无法解析')}
    ok((t?.lot??'')===(k.lot??''),'批次号不一致，当前批次为 '+(k.lot||'未指定'));
    ok(t?.schema==='boarddelta.receipt/1'&&t.planId===planId&&Array.isArray(t.items),'实领记录格式或所属计划不一致');
    // Only the actuals are used. Recompute all derived fields from this plan.
    return validate(k,planId,t.items.map((x,i)=>{
      ok(x&&Number.isSafeInteger(x.line)&&Object.hasOwn(x,'actual'),'实领记录缺少库存行或实领字段');
      return {row:i+1,values:[x.location,x.sku,x.mpn,'L'+x.line,x.take,x.actual,x.available,t.planId,t.lot]};
    }));
  }
  return {id,webId,check,checkSize,qty,example,cells,fromSheet,fromJSON,labels,header,headers};
})();
if(typeof module!=='undefined')module.exports=BoardReceipt;
