'use strict';
// Use the independent post-transfer counts. No earlier shelf check is carried
// forward: that earlier stock might already have been consumed.
const BoardRescue=(()=>{
  const ok=(x,m)=>{if(!x)throw Error(m)};
  const sum=xs=>xs.reduce((n,v)=>n+v,0);
  function eligible(c){return !!(c?.keep&&!c.keep.summary.feasible)}
  function context(c){
    return {schema:'boarddelta.reserves/1',planId:c.planId,proposalId:c.proposalId,
      counts:c.observations.map(x=>[x.lot,x.line,x.count]),caps:c.sources.map(x=>[x.lot,x.line,x.limit])};
  }
  function restore(c,text){
    let data;
    try{data=JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw Error('无法解析保产复点 JSON')}
    const base=context(c);
    ok(data?.schema===base.schema&&data.planId===base.planId&&data.proposalId===base.proposalId,'请核对原排料和调剂方案');
    const same=(xs,ys)=>Array.isArray(xs)&&xs.length===ys.length&&ys.every((v,i)=>Array.isArray(xs[i])&&
      xs[i].length===3&&v.every((x,k)=>x===xs[i][k]));
    ok(same(data.counts,base.counts),'实点记录已变，请重新复点仓余');
    ok(same(data.caps,base.caps),'调出上限不符，请核对后再恢复');
    ok(Array.isArray(data.reserves),'缺少保产复点记录');
    const checks=new Map();
    for(const row of data.reserves){
      ok(Array.isArray(row)&&row.length===2&&Number.isSafeInteger(row[0])&&row[0]>0&&Number.isSafeInteger(row[1])&&row[1]>=0&&!checks.has(row[0]),'保产复点原行或件数无效，或原行重复');
      checks.set(...row);
    }
    return checks;
  }
  function analyze(correction,r,checks=new Map()){
    const c=correction.report;
    ok(eligible(c),'只在实点完整、未超可用且保住现有仍有缺口时提供保产补料');
    ok(c.planId===r.planId&&c.proposalId===r.proposalId&&r.rows.length===c.observations.length&&
      c.observations.every((t,i)=>t.lot===r.rows[i].lot&&t.line===r.rows[i].line&&t.count===r.rows[i].count),'纠偏依据与本次实点不一致');
    const gaps=new Map(c.keep.materials.map(t=>[t.sku,t.missing]));
    const rows=[],known=new Map(),possible=new Map();
    for(const b of r.bins){
      const {line,sku,location,available,count}=b;
      if(!b.hidden||!gaps.get(sku)||!location?.trim()||available<=count)continue;
      const balance=available-count,checked=checks.has(line)?checks.get(line):null;
      if(checks.has(line)){
        ok(Number.isSafeInteger(checked)&&checked>=0&&checked<=balance,'L'+line+' 可用仓余应为 0 至 '+balance+' 的整数');
        known.set(line,checked);
      }
      possible.set(line,checked??balance);
      rows.push({line,sku,location,available,count,balance,checked,used:null});
    }
    rows.sort((a,b)=>a.line-b.line);
    ok(checks.size===known.size,'复点记录含不可用的库存原行');
    const now=correction.withReserves(known),upper=correction.withReserves(possible);
    const {feasible,missing,projected,remaining}=now.summary;
    const bestMissing=upper.summary.missing,gap=c.keep.summary.missing;
    ok(bestMissing<=missing&&missing<=gap,'仓余可覆盖量复核失败');
    const materials=now.materials.map((x,i)=>({...x,gap:gaps.get(x.sku),covered:gaps.get(x.sku)-x.missing,
      bestMissing:upper.materials[i].missing}));
    const steps=now.steps.map(t=>({...t,kind:t.from===null?'stock':'transfer'}));
    const usage=new Map();
    for(const x of steps)if(x.kind==='stock')usage.set(x.line,(usage.get(x.line)||0)+x.qty);
    const withdrawn=feasible?sum([...usage.values()]):null;
    const transferred=feasible?sum(steps.filter(x=>x.kind==='transfer').map(x=>x.qty)):null;
    if(feasible){
      ok(withdrawn===gap&&withdrawn+transferred===now.summary.qty&&now.summary.lost===0,'补料数量或保产目标不符');
      for(const b of rows){
        b.used=usage.get(b.line)||0;
        ok(b.used<=(b.checked??0)&&b.used<=b.balance,'补料超出可用量');
      }
    }else ok(!steps.length,'存在缺口时不得输出部分步骤');
    const lots=now.lots.map((t,i)=>({...t,restore:c.restore.lots[i].projected}));
    const status=feasible?'ready':bestMissing?'short':'check';
    const summary={current:c.summary.boards,count:c.summary.count,goal:sum(lots.map(t=>t.goal)),
      restore:c.restore.summary.projected,restoreLost:c.restore.summary.lost,
      excluded:c.summary.excluded,gap,missing,bestMissing,lines:rows.length,checked:known.size,
      limited:c.summary.limited,feasible,withdrawn,transferred,projected,remaining,
      finalCount:feasible?c.summary.count+withdrawn:null};
    const report={schema:'boarddelta.rescue/1',status,planId:r.planId,proposalId:r.proposalId,board:r.board,
      summary,lots,rows,steps,materials,sources:c.sources};
    const archive={...context(c),reserves:rows.filter(x=>x.checked!==null).map(x=>[x.line,x.checked])};
    function query({scope='rows',lot,sku,line,offset=0,limit=12}={}){
      ok(['rows','steps','lots','materials','sources'].includes(scope),'保产查询分类无效');
      ok(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'分页无效');
      ok(lot===undefined||!['rows','materials'].includes(scope)&&lots.some(j=>j.lot===lot),'请在批次、来源或步骤中指定有效批次');
      ok(sku===undefined||scope!=='lots'&&typeof sku==='string'&&sku.trim(),'料号筛选无效');
      ok(line===undefined||!['lots','materials'].includes(scope)&&Number.isSafeInteger(line)&&line>0,'原行筛选无效');
      const list=report[scope].filter(t=>(lot===undefined||t.lot===lot||t.from===lot||t.to===lot)&&
        (sku===undefined||t.sku===sku)&&(line===undefined||t.line===line));
      return {status,scope,total:list.length,offset,items:list.slice(offset,offset+limit),nextOffset:offset+limit<list.length?offset+limit:null};
    }
    return {report,archive,query};
  }
  return {eligible,analyze,restore};
})();
if(typeof module!=='undefined')module.exports=BoardRescue;
