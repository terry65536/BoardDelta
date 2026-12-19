'use strict';
const BoardExchangeSheet=(()=>{
  const web=typeof module==='undefined';
  const io=web?BoardWorkbook:require('./xlsx'),out=web?BoardDraftExcel:require('./draft-xlsx');
  const api=web?BoardExchange:require('./exchange');
  const ok=(v,m)=>{if(!v)throw Error(m)};
  const sides={sent:'发出',received:'接收'};
  const subject=t=>[t.step,api.routes[t.kind],t.sku,'L'+t.line,t.location,t.from===null?'仓余':t.from+' 批',t.to+' 批',t.qty];
  const fields=['步骤','类别','料号','原行','库位','发出方','接收方','计划件数'];
  const widths=[10,11,22,11,17,17,17,14];
  const headers=side=>[...fields,sides[side]+'件数','核对单号','复盘编号'];
  const tag=r=>'单号 '+(r.ticket||'未填写')+'   /   复盘 '+r.caseId.slice(0,12)+'   /   '+r.board;
  const binding=r=>['单号/'+r.ticket,r.caseId];
  function form(r,side,blank=true){
    ok(Object.hasOwn(sides,side),'收发方向无效');
    ok(r.rows.length<=50000,'回填表最多支持 50,000 步，请改用进度页');
    const name=sides[side]+'回填';
    return [name,name+'    /    '+r.board,tag(r),
      '只填 I 列，按步骤填写本次累计件数。未核实留空，确认没有填 0。保留其他列和每一行，勿用公式。',
      headers(side),[...widths,16,25,38],r.rows.map(t=>[...subject(t),blank?'':t[side],...binding(r)]),null,8];
  }
  function template(r,side,blank=true){return out.workbook([form(r,side,blank)])}
  function report(r){
    const s=r.summary;
    const label=s.offset?'收发总数相等，仍有 '+s.unequal+' 步不符':s.status==='match'?'收发和计划逐步相符':'需核对 '+s.review+' 步，待填报 '+s.pending+' 步';
    const sums=t=>[t.total,t.planned,t.sent,t.received,t.net,t.less,t.more,t.pending,t.unequal,t.deviation,t.match];
    return out.workbook([
      ['收发汇总',label,tag(r),'差值为接收减发出。少报与多报分别汇总已双填的步骤。单侧未填完时该侧合计留空。仅核对填报，不确认实物。',
        ['范围','步骤数','计划','发出','接收','差值','收少于发','收多于发','待填报','收发不符','偏离计划','相符'],
        [25,12,12,12,12,12,15,15,13,15,15,11],r.materials.map(t=>[t.sku,...sums(t)]),['全部',...sums(s)],9],
      ['逐步核对','逐步核对    /    '+r.board,tag(r),'同一步两端都填报后才计算差值。收发相等仍需与计划比较。空白表示尚无结果。',
        [...fields,'发出','接收','接收减发出','发出减计划','接收减计划','结果'],[...widths,11,11,16,16,16,16],
        r.rows.map(t=>[...subject(t),t.sent,t.received,t.delta,t.sentDelta,t.receivedDelta,api.states[t.state]]),null,10],
      form(r,'sent',false),form(r,'received',false)
    ]);
  }
  function sideOf(book){
    const side=Object.keys(sides).find(k=>book.names[0]===sides[k]+'回填');
    ok(book.names.length===1&&side,'请选择单独的发出回填或接收回填工作簿');return side;
  }
  function parse(sheet,side,r){
    const table=sheet.select(4),head=headers(side);
    ok(!table.headerHidden&&table.headers.length===head.length&&head.every((s,i)=>table.headers[i]===s),'回填表头或方向不符');
    table.validate(head.map((_,i)=>i));
    ok(table.rows.length===r.rows.length,'回填步骤数不符，不得增删行');
    const values=new Map(),refs=binding(r);
    for(const row of table.rows){
      const {line,cells:c}=row;
      const pos='第 '+line+' 行';
      ok(!row.hidden,pos+'被隐藏，请显示所有步骤再导入');
      const i=Number(c[0])-1;
      ok(Number.isInteger(i)&&i>=0&&i<r.rows.length&&!values.has(i),pos+'步骤号无效或重复');
      const expected=subject(r.rows[i]);
      ok(refs.every((v,j)=>c[9+j]===v),pos+'复盘编号或核对单号不符');
      ok(expected.every((v,j)=>(c[j]??'')===String(v).trim()),pos+'步骤、方向、物料或计划数量不符');
      let value;
      try{value=api.quantity(c[8]??'')}catch(e){throw Error(pos+e.message)}
      values.set(i,value);
    }
    return {side,values};
  }
  function read(file,bytes,r){
    const book=io.openSync(file,bytes),side=sideOf(book);
    return parse(book.sheet(),side,r);
  }
  async function webRead(file,bytes,r){
    const book=await io.open(file,bytes),side=sideOf(book);
    return parse(await book.sheet(),side,r);
  }
  // Each workbook is an independent complete snapshot of its side, not a delta.
  function preview(entries,{side,values}){
    const index=side==='sent'?1:2,changes=[];
    const next=entries.map((e,i)=>{
      const a=e[index],b=values.get(i);
      if(a!==b)changes.push({step:e[0],before:a,after:b});
      const row=e.slice();row[index]=b;return row;
    });
    return {side,next,changes,cleared:changes.filter(t=>t.after===null).length,replaced:changes.filter(t=>t.before!==null&&t.after!==null).length};
  }
  return {sides,template,report,preview,read,webRead};
})();
if(typeof module!=='undefined')module.exports=BoardExchangeSheet;
