'use strict';
function recoveryPanel($,esc,download,back,lock){
  let kit=null,receipt=null,report=null,counts=new Map(),dirty=false,rows=[],active=null,selected=null,offset=0,bins=new Map();
  const fmt=n=>n==null?'—':n.toLocaleString('en-US'),size=6;
  const api=BoardRecovery;
  function message(s=''){$('#rnotice').hidden=!s;$('#rnotice').textContent=s}
  function clear(){
    kit=receipt=active=selected=report=null;counts=new Map();bins=new Map();offset=0;rows=[];dirty=false;
    $('#rqty').value=$('#rfind').value='';$('#rcvscope').innerHTML='';
    $('#rjson').disabled=$('#rxlsx').disabled=true;
    for(const id of ['stats','summary','range','detail','bins','list','rules'])$('#r'+id).innerHTML='';
    message();
  }
  function controls(){
    const blocked=report?.summary.state==='blocked';
    $('#rjson').disabled=dirty||!report;
    $('#rxlsx').disabled=dirty||!report||blocked;
    for(const id of ['rcvscope','rfind','rorigin'])$('#'+id).disabled=dirty;
    $('#rcvprev').disabled=dirty||!offset;$('#rcvnext').disabled=dirty||offset+size>=rows.length;
    $('#rundo').hidden=!dirty;lock();
  }
  function refresh(k,r,recounts){
    clear();kit=k;receipt=r;counts=recounts;
    if((r.summary.counts.pending||r.summary.counts.conflict)&&counts.size){
      counts=new Map();
      $('#hnotice').hidden=false;$('#hnotice').textContent='实领尚未核实，已清除原复点值。请先完成实领复核。';
    }
    calculate();
  }
  function calculate(prefer,line){
    report=api.plan(kit,receipt,counts).report;
    bins=new Map(report.groups.map(x=>[x.index,[]]));
    for(const t of report.lines)bins.get(t.index).push(t);
    const s=report.summary,blocked=s.state==='blocked';
    $('#rsummary').textContent=blocked?'待核实实领数量':'实领 '+fmt(s.actual)+' 件 · 复点 '+s.checked+' 处 · 仅试算';
    $('#rwork').hidden=blocked;
    message(blocked?'还有 '+s.pending+' 行未填、'+s.conflicts+' 行超可用。请先在实领明细中核实，暂停补退建议。':
      s.hold?'有 '+s.hold+' 件待定退库，原表没有库位标识，请核实后处理。':'');
    const stat=(a,b,c)=>'<div class="'+c+'"><small>'+a+'</small><b>'+fmt(b)+'</b> 件</div>';
    $('#rstats').innerHTML='<div class="rcap"><small>可配板数 · 实领 → 模拟</small><b>'+fmt(s.current)+' → '+fmt(s.projected)+'</b> / '+fmt(s.boards)+' 块</div>'+
      stat('建议补领',s.topUp,'radd')+stat('建议退回',s.returnQty,'rret')+stat('异库待核',s.paired,'rcvpair')+stat('仍缺',s.unresolved,'rgap');
    if(blocked){controls();return}
    const changed=report.groups.filter(x=>x.changed).length;
    const scope=$('#rcvscope').value;
    $('#rcvscope').innerHTML=[['changed','差异料号',changed],['all','全部料号',report.groups.length],['need','仍有缺口',report.groups.filter(g=>g.unresolved).length],
      ['check','可复点',report.groups.filter(g=>bins.get(g.index).some(t=>t.canCheck)).length]].map(([k,label,n])=>'<option value="'+k+'">'+label+' '+n+'</option>').join('');
    $('#rcvscope').value=prefer==null?(changed?'changed':'all'):scope;
    $('#rrules').innerHTML='<b>数量口径</b><p>同料在不同库位的少领和多领先配对核实，不生成调拨。净缺口优先从未领库位补齐，再用按量领用库位的余量，最后用已复点余量。</p>'+
      '<p>拟退数量不参与补领。未标库位、未复点的少领库位和多领库位均不提供补领余量。</p>';
    filter(prefer,line);
  }
  function filter(prefer,line){
    const q=$('#rfind').value.trim().toLowerCase(),scope=$('#rcvscope').value;
    const match=v=>v.toLowerCase().includes(q);
    const rank=x=>x.unresolved?0:x.topUp?1:x.returnQty||x.hold?2:x.paired?3:4;
    rows=report.groups.filter(g=>(scope==='all'||scope==='changed'&&g.changed||scope==='need'&&g.unresolved||scope==='check'&&bins.get(g.index).some(t=>t.canCheck))&&
      (!q||match(g.sku)||match(g.mpn)||bins.get(g.index).some(t=>match(t.location)||match('L'+t.line))))
      .sort((a,b)=>rank(a)-rank(b)||b.unresolved-a.unresolved||a.index-b.index);
    const x=rows.find(t=>t.index===prefer)||rows[0];
    offset=x?Math.floor(rows.indexOf(x)/size)*size:0;select(x,line);
  }
  function select(x,line){
    active=x;selected=null;
    $('#rlist').innerHTML=rows.slice(offset,offset+size).map(t=>
      '<button data-rgroup="'+t.index+'" class="rrow" aria-pressed="'+(t===x)+'"><span><b>'+esc(t.sku)+'</b><small>'+esc(t.mpn||'—')+'</small></span>'+
      '<span>'+fmt(t.planned)+'</span><span>'+fmt(t.actual)+'</span><b class="radd">'+fmt(t.topUp)+'</b><b class="rret">'+fmt(t.returnQty)+'</b><b class="'+(t.unresolved?'rgap':'')+'">'+fmt(t.unresolved)+'</b></button>').join('')||
      '<p>'+(report.summary.state==='balanced'?'所有实领行均相符，无需补退。':'当前筛选下没有料号。')+'</p>';
    $('#rrange').textContent=(rows.length?offset+1:0)+'–'+Math.min(rows.length,offset+size)+' / '+rows.length;
    $('#reditor').hidden=$('#rorigin').hidden=true;$('#rbins').innerHTML='';
    if(!x){$('#rdetail').textContent='可切换到全部料号查看。';controls();return}
    const entries=bins.get(x.index);
    selected=entries.find(t=>t.line===line)||entries.find(t=>t.canCheck)||entries.find(t=>t.returnQty||t.paired||t.topUp)||entries[0];
    const note=x.unresolved?'仍缺 '+fmt(x.unresolved)+' 件，模拟可配 '+fmt(x.capacity)+' 块。':x.hold?'有 '+fmt(x.hold)+' 件待核实退库位置。':
      x.paired?'异库待核 '+fmt(x.paired)+' 件，需对照实物核实。':x.returnQty?'多领部分建议退回原库位。':x.topUp?'按建议补领后可覆盖本次计划。':'本料数量相符。';
    $('#rdetail').innerHTML='<div class="line"><strong>'+esc(x.sku)+'</strong><small>'+esc(x.mpn||'—')+'</small></div>'+
      '<div class="rmath"><small>实领 + 补领 − 退回 = 模拟持有</small><div>'+fmt(x.actual)+' + '+fmt(x.topUp)+' − '+fmt(x.returnQty)+' = <b>'+fmt(x.projected)+'</b></div><p>'+note+'</p></div>';
    $('#rorigin').hidden=false;
    const list=entries.length>4?'<select aria-label="选择补退库位" id="rbinchoice">'+entries.map(t=>'<option value="'+t.line+'" '+(t===selected?'selected':'')+'>'+esc(t.location||'未标')+' · L'+t.line+' · '+api.reasons[t.reason]+' · 补 '+t.topUp+' 退 '+t.returnQty+'</option>').join('')+'</select>':'';
    $('#rbins').innerHTML=list+(entries.length>4?[selected]:entries).map(t=>
      '<button data-rbin="'+t.line+'" aria-pressed="'+(t===selected)+'"><span class="line"><b>'+esc(t.location||'未标库位')+' · L'+t.line+'</b><small>'+api.reasons[t.reason]+'</small></span>'+
      '<span class="rbinvalues">应领 '+fmt(t.take)+' · 实领 '+fmt(t.actual)+' · 账面余量 '+fmt(t.book)+'</span>'+
      (t.verifiedQty!=null?'<span>复点 '+fmt(t.verifiedQty)+' 件　</span>':'')+
      (t.paired?'<span>异库待核 '+fmt(t.paired)+' 件　</span>':'')+
      (t.topUp?'<b class="radd">补领 '+fmt(t.topUp)+' 件</b>':'')+(t.returnQty?'<b class="rret">退回 '+fmt(t.returnQty)+' 件</b>':'')+'</button>').join('');
    $('#reditor').hidden=!selected.canCheck;
    $('#rlabel').textContent='复点可用余量 · '+(selected.location||'未标')+'（0–'+fmt(selected.book)+' 件）';
    $('#rqty').value=selected.verifiedQty==null?'':String(selected.verifiedQty);
    controls();
  }
  function apply(){
    if(!report||!selected?.canCheck)return;
    const v=$('#rqty').value.trim();
    if(v&&(!/^\d{1,9}$/.test(v)||Number(v)>selected.book)){
      message('复点可用余量须为 0 至 '+fmt(selected.book)+' 件的整数，请剔除已占用和安全库存。');return;
    }
    if(!v)counts.delete(selected.line);else counts.set(selected.line,Number(v));
    dirty=false;calculate(active.index,selected.line);
  }
  $('#rlist').onclick=e=>{
    const b=e.target.closest('[data-rgroup]');if(!dirty&&report&&b)select(report.groups[+b.dataset.rgroup]);
  };
  $('#rbins').onclick=e=>{
    const b=e.target.closest('[data-rbin]');if(!dirty&&active&&b)select(active,+b.dataset.rbin);
  };
  $('#rbins').onchange=e=>{if(active&&e.target.id==='rbinchoice'){if(!dirty)select(active,+e.target.value);else e.target.value=String(selected.line)}};
  $('#rfind').oninput=$('#rcvscope').onchange=()=>filter();
  $('#rcvprev').onclick=()=>{if(offset){offset-=size;select(rows[offset])}};
  $('#rcvnext').onclick=()=>{if(offset+size<rows.length){offset+=size;select(rows[offset])}};
  $('#rqty').oninput=()=>{
    dirty=$('#rqty').value!==String(selected.verifiedQty??'');
    message(dirty?'请更新试算或取消编辑。当前数字仍按已确认的复点值计算。':'');controls();
  };
  $('#rqty').onkeydown=e=>{if(e.key==='Enter')apply()};
  $('#rapply').onclick=apply;
  $('#rundo').onclick=()=>{dirty=false;calculate(active.index,selected.line)};
  $('#rorigin').onclick=()=>{if(active&&!dirty)back(active.sku,selected.kind==='unused'?undefined:selected.line)};
  $('#rjson').onclick=()=>{
    if(!report||dirty)return;
    if(new Blob([JSON.stringify(report,null,2)]).size>67108864)message('当前补退记录超过 64 MiB，只能留档，无法整份回读。');
    download('boarddelta-recovery.json',report);
  };
  $('#rxlsx').onclick=()=>{
    if(!report||dirty||report.summary.state==='blocked')return;
    try{
      const bytes=BoardDraftExcel.recovery(report),a=document.createElement('a');
      a.download='boarddelta-recovery.xlsx';
      a.href=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }catch(e){message(e.message)}
  };
  return {clear,refresh,editing:()=>dirty,checks:()=>counts};
}
