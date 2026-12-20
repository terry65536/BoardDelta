'use strict';
const BoardFinalSheet=(()=>{
  const web=typeof module==='undefined',out=web?BoardDraftExcel:require('./draft-xlsx'),
    io=web?BoardWorkbook:require('./xlsx'),ex=web?BoardExchange:require('./exchange'),
    api=web?BoardFinal:require('./final-count'),dp=web?BoardDispatch:require('./dispatch');
  const ok=(x,m)=>{if(!x)throw Error(m)};
  const headers=['批次','料号','库位','库存原行','终盘实点','核对单号','收发编号'];
  const cols=[16,23,18,14];
  const identity=t=>[t.lot,t.sku,t.location,'L'+t.line];
  const ids=r=>['单号/'+r.ticket,r.exchangeId];
  const tag=r=>r.board+'   /   单号 '+(r.ticket||'未填写')+'   /   收发 '+r.exchangeId.slice(0,12);
  function template(r){
    ok(r.rows.length<=50000,'超过 50,000 行，请用进度页逐批填写');
    return out.workbook([['独立终盘','独立终盘    /    '+r.board,tag(r),
      '只填 E 列。按批次、库存原行填写交接后实有总件数。未知留空，确认没有填 0。勿填公式，保留每一行。',
      headers,[...cols,17,25,42],r.rows.map(t=>[...identity(t),'',...ids(r)]),null,4]]);
  }
  function report(r){
    const s=r.summary;
    const details=rows=>rows.map(t=>[...identity(t),t.before,t.sent,t.received,t.plan,t.reported,t.actual,t.planDelta,t.recordDelta,
      t.steps.join('、'),api.states[t.state]]);
    const lineSheet=(name,rows)=>[name,name+'    /    '+r.board,tag(r),'收发推算按上次实点减本批发出加本批接收。两列差值均为终盘减对应数量。留空表示没有依据。',
      [...headers.slice(0,4),'上次实点','发出','接收','保产计划','收发推算','终盘实点','与计划差','与推算差','关联步骤','状态'],
      [...cols,14,12,12,14,14,14,14,14,17,16],details(rows),null,9];
    const result={match:'三方相符',pending:'尚未盘完',blocked:'超出可用',review:'仍需核对'}[r.status];
    return out.workbook([
      ['批次核验','交接终盘    /    '+result,tag(r),
        '共 '+s.lines+' 行，待盘 '+s.pending+' 行。收发步骤异常 '+s.openSteps+' 步，未填全 '+s.pendingSteps+' 步。板数依据独立实点计算，不能代替交接凭证。',
        ['批次','分配板数','保产目标','计划可配','终盘可配','未达目标','计划件数','终盘件数','待盘行','超用行','差异行','缺料件数'],
        [18,14,14,14,14,14,14,14,13,12,12,15],r.lots.map(t=>[t.lot,t.pick,t.goal,t.projected,t.boards,t.lost,t.plan,t.actual,t.pending,t.over,t.differences,t.missing]),
        ['合计',r.lots.reduce((n,t)=>n+t.pick,0),s.goal,r.lots.reduce((n,t)=>n+t.projected,0),s.boards,s.lost,s.plan,s.actual,s.pending,'',r.lots.reduce((n,t)=>n+t.differences,0),s.missing],4],
      ['目标缺料','达到保产目标还缺哪些料',tag(r),'仅列实点完整且库存原行未超用的批次。备用件按批次和料号向上取整。',
        ['批次','料号','目标板数','单板用量','净用量','备用','目标件数','实点件数','仍缺'],[16,25,15,15,13,12,15,15,14],
        r.gaps.map(t=>[t.lot,t.sku,t.goal,t.perBoard,t.net,t.spare,t.need,t.actual,t.missing]),null,8],
      lineSheet('待核明细',r.rows.filter(t=>t.state!=='match')),lineSheet('全部终盘',r.rows),
      ['库存原行','库存原行汇总',tag(r),'抵消只统计同一库存原行内，已盘批次相对于计划的反向差异。整行未盘完时不显示实点合计。',
        ['原行','料号','库位','初始可用','保产计划','收发推算','终盘实点','少于计划','多于计划','相抵件数','超出可用','收发越界'],
        [12,22,16,14,14,14,14,14,14,14,14,14],r.bins.map(t=>['L'+t.line,t.sku,t.location,t.available,t.plan,t.reported,t.actual,t.less,t.more,t.cancelled,t.over?'是':'',t.impossible?'是':'']),null,9],
      ['收发步骤','原收发记录',tag(r),'核对发出与接收的原始填报。终盘达到目标不代表每一步相符。',
        ['步骤','类别','发出方','接收方','原行','料号','库位','计划','发出','接收','收减发','状态'],
        [11,12,15,15,12,20,17,12,12,12,12,17],r.steps.map(t=>[t.step,ex.routes[t.kind],t.from===null?'仓余':t.from+' 批',t.to+' 批','L'+t.line,t.sku,t.location,t.qty,t.sent,t.received,t.delta,ex.states[t.state]]),null,10]
    ]);
  }
  function check(book){
    ok(book.names.length===1&&book.names[0]==='独立终盘','请选择独立终盘模板回填表');
    return book.sheet();
  }
  function parse(sheet,r){
    const t=sheet.select(4);
    ok(!t.headerHidden&&t.headers.length===headers.length&&headers.every((s,i)=>t.headers[i]===s),'独立终盘表头不符');
    t.validate(headers.map((_,i)=>i));
    ok(t.rows.length===r.rows.length,'请保留全部终盘行');
    const expected=new Map(r.rows.map(x=>[dp.key(x),x])),seen=new Map(),refs=ids(r);
    for(const {line,hidden,cells:c} of t.rows){
      const label='第 '+line+' 行';
      ok(!hidden,label+'被隐藏，请取消隐藏后再导入');
      ok(refs.every((x,j)=>x===c[5+j]),label+'的收发编号或单号不一致，请核对回填所用版本');
      const k=dp.key({lot:c[0],line:(c[3]||'').slice(1)}),row=expected.get(k);
      ok(row&&!seen.has(k)&&identity(row).every((v,i)=>String(v).trim()===(c[i]??'')),label+'批次、物料或库存行与原记录不符或重复');
      try{seen.set(k,ex.quantity(c[4]??''))}catch(e){throw Error(label+e.message)}
    }
    return r.rows.map(x=>[x.lot,x.line,seen.get(dp.key(x))]);
  }
  function read(name,data,r){return parse(check(io.openSync(name,data)),r)}
  async function webRead(name,data,r){return parse(await check(await io.open(name,data)),r)}
  return {read,webRead,template,report};
})();
if(typeof module!=='undefined')module.exports=BoardFinalSheet;
