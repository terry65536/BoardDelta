'use strict';
function correctPanel($,esc,download){
  const api=BoardCorrect,dp=BoardDispatch,fmt=x=>x==null?'—':x.toLocaleString('en-US');
  const signed=x=>x==null?'—':(x>0?'+':'')+fmt(x);
  let q=null,r=null,result=null,caps=new Map(),mode='keep',pos=0,list=[],dirty=false,sourceIndex=new Map();
  const perPage=4;
  let core=null,proposal=null;
  const rescue=rescuePanel($,esc,download,()=>visible(false));
  function connect(){
    if(!core)core=api.compare(q,r,caps);
    result=core.report;
    rescue.bind(core,r,proposal);
  }
  const put=(id,s)=>{$('#fx'+id).textContent=s};
  function visible(on){
    $('#fxview').hidden=!on;$('#acbar').hidden=$('#acwork').hidden=on;
    if(on)$('#acmsg').hidden=true;
  }
  function error(text=''){$('#fxerror').hidden=!text;put('error',text)}
  function lock(on){
    dirty=on;$('#rsopen').disabled=on;
    for(const id of ['back','save','excel','source','prev','next','keep','restore'])$('#fx'+id).disabled=on;
    $('#fxset').disabled=$('#fxundo').hidden=!on;
    if(!on){$('#fxprev').disabled=pos===0;$('#fxnext').disabled=pos+perPage>=list.length}
  }
  function clear(){
    rescue.clear();core=proposal=null;visible(false);q=r=result=null;caps=new Map();list=[];pos=0;sourceIndex.clear();error();lock(false);
    for(const id of ['intro','code','status','explain','keep','restore','lots','paths','impact','source','max','note','title','change','qty','range','route'])put(id,'');
    $('#fxcap').value='';$('#fxopen').disabled=true;
  }
  function prepare(plan,report){
    clear();proposal=plan;q=plan.q;r=report;
    const blocked=!!(r.summary.pending||r.summary.over);
    $('#fxopen').disabled=blocked;
    if(!blocked&&r.summary.hidden&&r.lots.some(t=>t.count<t.target))connect();
    put('intro',blocked?'核对未填或超可用行后，可比较纠偏方案。':
      r.summary.hidden?'比较两种纠偏方案，查看哪些批次会少配板。可逐行限制调出量。':
      '可比较各批板数目标。只有原行合计相符的正负差额可用于纠偏。');
  }
  function explain(){
    const s=result.summary,t=s.restore,kind=result.status;
    $('#fxsummary').className='fx'+kind;
    const affected=result.restore.lots.filter(j=>j.change<0);
    const lost=affected.slice(0,2).map(t=>t.lot+' 批少配 '+fmt(-t.change)+' 块').join('，')+(affected.length>2?' 等':'');
    const recovered=result.restore.lots.filter(j=>j.change>0);
    const gain=recovered.slice(0,2).map(t=>t.lot+' 批增配 '+fmt(t.change)+' 块').join('，')+(recovered.length>2?' 等':'');
    const change=t.projected===s.boards?'总板数仍为 '+fmt(s.boards)+' 块。':'总板数由 '+fmt(s.boards)+' 块变为 '+fmt(t.projected)+' 块。';
    const header=kind==='met'?'各批已达到原试算板数':kind==='possible'?'可保住各批现有板数，最少移动 '+fmt(s.keep.qty)+' 件':
      kind==='infeasible'?'两种方案均有缺口':gain+'，'+lost;
    put('status',header);
    put('explain',kind==='tradeoff'?'无法同时保住各批现有板数。若选择恢复试算，'+change:
      kind==='met'?(s.differences?'仍有 '+fmt(s.differences)+' 行件数与试算不符，请另行复核。':'逐行数量也已相符，无需纠偏。'):
      kind==='possible'?'逐批达到原试算板数，并保留已有可配能力。请核对来源批次和可调数量。':
      '在当前上限内，恢复原试算板数仍缺 '+fmt(t.missing)+' 件。整套方案不列步骤。');
    put('code','原实点 '+fmt(s.count)+' 件 · '+fmt(s.boards)+' 块 · 方案 '+result.proposalId.slice(0,10));
    put('note','合计抵消 '+fmt(s.hidden)+' 行 · 排除合计不符 '+fmt(s.excluded)+' 行 · 已调低上限 '+fmt(s.limited)+' 行');
  }
  function draw(){
    const active=result[mode],s=active.summary;
    for(const id of ['keep','restore']){
      const t=result[id].summary,b=$('#fx'+id);
      b.setAttribute('aria-pressed',String(id===mode));
      const detail=t.feasible?'移动 '+fmt(t.qty)+' 件 · 可配 '+fmt(t.projected)+' 块':'仍缺 '+fmt(t.missing)+' 件';
      b.innerHTML='<span><b>'+api.names[id]+'</b><small>'+(id==='keep'?'各批达到原试算，且不低于当前':'各批达到原试算，允许部分批次减少')+'</small></span><strong class="'+(t.feasible?t.lost?'fxwarn':'fxok':'fxwarn')+'">'+detail+'</strong>';
    }
    put('title',api.names[mode]+' · 可配板数');
    put('change',s.feasible?'增加 '+fmt(s.gained)+' 块 · 减少 '+fmt(s.lost)+' 块':'不可行 · 暂无预计值');
    $('#fxlots').innerHTML='<div><span>批次</span><span>原试算</span><span>当前</span><span>目标</span><span>预计</span><span>增减</span></div>'+
      active.lots.map(j=>'<div class="'+(j.change>0?'fxup':j.change<0?'fxdown':'')+'"><b>'+esc(j.lot)+'</b><span>'+fmt(j.target)+'</span><span>'+fmt(j.count)+'</span><span>'+fmt(j.goal)+'</span><b>'+fmt(j.projected)+'</b><strong>'+signed(j.change)+'</strong></div>').join('');
    put('impact',!s.feasible?'缺口按料号合计。为避免只完成部分调整，本方案不生成任何步骤。':
      (s.remaining?'预计仍有 '+fmt(s.remaining)+' 行件数与原试算不同。':'预计各行件数均与原试算相符。')+(s.lost?'本方案会减少部分批次的可配板数，需核实交期。':'板数按各批物料数量与原备用比例重算。'));
    put('route',s.feasible?'预计纠偏步骤':'尚未覆盖的物料');
    put('qty',s.feasible?fmt(s.steps)+' 步 · 最少移动 '+fmt(s.qty)+' 件':'仍缺 '+fmt(s.missing)+' 件');
    list=s.feasible?active.steps:active.materials.filter(t=>t.missing);
    pos=0;drawPaths();
  }
  function drawPaths(){
    const feasible=result[mode].summary.feasible;
    $('#fxpaths').innerHTML=list.slice(pos,pos+perPage).map(x=>feasible?
      '<div class="fxstep"><div class="line"><b>'+esc(x.from)+' 批 → '+esc(x.to)+' 批</b><strong>'+fmt(x.qty)+' 件</strong></div><p>'+esc(x.sku)+'　·　'+esc(x.location||'未标库位')+'　·　L'+x.line+'</p><small>步骤 '+x.step+'　调出方 '+fmt(x.fromBefore)+' → '+fmt(x.fromAfter)+' 件　接收方 '+fmt(x.toBefore)+' → '+fmt(x.toAfter)+' 件</small></div>':
      '<div class="fxgap"><div class="line"><b>'+esc(x.sku)+'</b><strong>缺 '+fmt(x.missing)+' 件</strong></div><small>各批合计需要补足 '+fmt(x.required)+' 件，按本方案可覆盖 '+fmt(x.required-x.missing)+' 件。</small></div>').join('')||'<p>本方案无需移动物料。</p>';
    $('#fxpages').hidden=list.length<=perPage;
    put('range',(pos+1)+'–'+Math.min(pos+perPage,list.length)+' / '+list.length);
    $('#fxprev').disabled=!pos;$('#fxnext').disabled=pos+perPage>=list.length;
  }
  function select(){
    const src=sourceIndex.get($('#fxsource').value);
    if(src){
      $('#fxcap').value=src.limit;
      put('max','/ '+fmt(src.diff)+' 件');
    }
    error();lock(false);
  }
  function update(first=false){
    try{
      connect();
      if(first)mode=result.status==='tradeoff'?'restore':'keep';
      const key=$('#fxsource').value;
      const sources=result.sources;
      sourceIndex=new Map(sources.map(t=>[dp.key(t),t]));
      $('#fxeditor').hidden=!sources.length;
      $('#fxsource').innerHTML=sources.map(x=>'<option value="'+esc(dp.key(x))+'">'+esc(x.lot)+' 批 · '+esc(x.sku)+' · L'+x.line+'　上限 '+fmt(x.limit)+' / '+fmt(x.diff)+'</option>').join('');
      if(sourceIndex.has(key))$('#fxsource').value=key;
      explain();draw();select();visible(true);
    }catch(e){
      if(first){$('#acmsg').hidden=false;$('#acmsg').textContent=e.message}
      else error(e.message);
    }
  }
  function apply(){
    if(!dirty)return;
    const k=$('#fxsource').value,src=sourceIndex.get(k),val=$('#fxcap').value;
    if(!src||!/^\d{1,9}$/.test(val)||+val>src.diff){error('请输入 0 至 '+fmt(src?.diff)+' 的整数。');return}
    if(src.limit!==+val)core=null;
    caps.set(k,+val);update();
  }
  $('#rsjump').onclick=()=>{if(!dirty&&core&&BoardRescue.eligible(core.report)){update(true);rescue.open()}};
  $('#rsopen').onclick=()=>{if(!dirty)rescue.open()};
  $('#fxopen').onclick=()=>{if(q&&r&&!$('#fxopen').disabled)update(true)};
  $('#fxback').onclick=()=>{if(!dirty)visible(false)};
  $('#fxkeep').onclick=()=>{if(!dirty){mode='keep';draw()}};
  $('#fxrestore').onclick=()=>{if(!dirty){mode='restore';draw()}};
  $('#fxsource').onchange=select;
  $('#fxcap').oninput=()=>{error();lock(true)};
  $('#fxcap').onkeydown=e=>{if(e.key==='Enter')apply()};
  $('#fxset').onclick=apply;$('#fxundo').onclick=select;
  $('#fxprev').onclick=()=>{if(pos&&!dirty){pos-=perPage;drawPaths()}};
  $('#fxnext').onclick=()=>{if(pos+perPage<list.length&&!dirty){pos+=perPage;drawPaths()}};
  $('#fxsave').onclick=()=>{if(!dirty)download('boarddelta-correct.json',result)};
  $('#fxexcel').onclick=()=>{
    if(dirty)return;
    try{
      const data=BoardDraftExcel.correct(result),a=document.createElement('a');
      a.download='boarddelta-correct.xlsx';
      a.href=URL.createObjectURL(new Blob([data],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }catch(e){error(e.message)}
  };
  return {clear,prepare};
}
