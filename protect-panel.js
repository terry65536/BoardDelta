'use strict';
// Guard settings are part of the local observation session. An uncommitted
// numeric edit locks exports and navigation just like an unfinished recount.
function protectPanel($,esc,fmt,update,refresh){
  let report=null,editing=false,chosen='';
  function clear(){
    chosen='';editing=false;report=null;
    for(const k of ['batch','help','targets','result'])$('#pf'+k).textContent='';
    $('#pfqty').value='';$('#pfresult').hidden=true;
    $('#trcompare').hidden=false;$('#trmoves').className='';
    $('#trheadline').textContent='调剂建议';
  }
  function controls(disabled){
    $('#pf').inert=disabled;
    $('#pfundo').hidden=!editing;
    $('#pftargets').inert=editing;
    $('#pfbatch').disabled=editing;
    $('#trleft').inert=editing;
  }
  function reset(){
    editing=false;
    const j=report.lots.find(t=>t.lot===chosen);
    $('#pfqty').value=j.minimum??Math.min(j.pick,j.current+1);
    $('#pfset').textContent=j.minimum?'更新保底':'设置保底';
    $('#pfhelp').textContent=chosen+' 批已分配 '+fmt(j.pick)+' 块。'+(report.protection?
      '先满足全部保底，再争取多配板。点击批次标签可解除，保存复点会一并保存保底。':
      '按急单最低可配板数填写。设置后自动使用板数优先，可添加多个批次。');
    $('#pfqty').setAttribute('aria-invalid','false');
  }
  function draw(r){
    report=r;
    const rows=r.lots.filter(j=>j.pick);
    const risk=rows.find(j=>j.sequenceEstimate>j.estimate);
    if(!rows.some(j=>j.lot===chosen))chosen=(risk||rows.find(j=>j.current<j.pick)||rows[0]).lot;
    $('#pfbatch').innerHTML=rows.map(j=>'<option value="'+esc(j.lot)+'">'+esc(j.lot)+' 批</option>').join('');
    $('#pfbatch').value=chosen;
    $('#pftargets').innerHTML=(r.protection?.targets||[]).map(t=>'<button data-drop-min="'+esc(t.lot)+'" aria-label="解除 '+esc(t.lot)+' 批保底">'+
      esc(t.lot)+' 批 ≥ '+fmt(t.minimum)+' 块<i aria-hidden="true">×</i></button>').join('');
    $('#trcompare').hidden=!!r.protection;
    $('#pfresult').hidden=!r.protection;
    reset();
  }
  function apply(){
    const j=report.lots.find(t=>t.lot===chosen),s=$('#pfqty').value;
    if(!/^[1-9]\d{0,5}$/.test(s)||+s>j.pick){
      $('#pfhelp').textContent='请输入 1 至 '+fmt(j.pick)+' 的整数。现有方案保持不变。';
      $('#pfqty').setAttribute('aria-invalid','true');
      return;
    }
    editing=false;
    update(chosen,+s);
  }
  $('#pfbatch').onchange=e=>{chosen=e.target.value;reset()};
  $('#pfqty').oninput=()=>{editing=true;refresh()};
  $('#pfqty').onkeydown=e=>{
    if(e.key==='Enter')apply();
    if(e.key==='Escape'){reset();refresh()}
  };
  $('#pfset').onclick=apply;
  $('#pfundo').onclick=()=>{reset();refresh()};
  $('#pftargets').onclick=e=>{
    const b=e.target.closest('[data-drop-min]');
    if(b&&!editing)update(b.dataset.dropMin,null);
  };
  function show(verified){
    const r=report,kind=verified?'verified':'estimate',base=verified?'freeVerified':'freeEstimate';
    const p=r.protection[kind],gaps=r[kind+'Gaps'],n=r.summary[kind];
    const name=verified?'按复点':'按账面',box=$('#pfresult'),solution=r.comparison[kind];
    box.className=p.feasible?'':'pfblocked';
    const before='无保底 '+fmt(p.unrestricted)+' 块'+(p.unrestrictedOptimal?'':'（候选）');
    const result=p.feasible?before+' → 保底后 '+fmt(n)+' 块':'无法同时满足 · 还缺 '+fmt(p.missing)+' 件';
    let detail;
    if(p.feasible){
      const proof=solution.optimal?'已证最优':'未证最优，上界 '+fmt(solution.upper)+' 块';
      const delta=p.unrestricted-n;
      detail='已满足 '+r.protection.targets.length+' 批保底，'+proof+'。'+
        (delta>0?'比无保底方案少配 '+fmt(delta)+' 块。':delta===0?'总板数不变。':'比无保底候选多配 '+fmt(-delta)+' 块。');
    }else{
      detail=verified&&r.protection.estimate.feasible?
        '账面可满足。请核实下方缺料涉及的可调数量。':'仅靠现有同库存行余料无法满足，请核对缺料或调整保底。';
    }
    box.innerHTML='<strong>'+name+' · '+result+'</strong><span>'+detail+'</span>';
    $('#trheadline').textContent=p.feasible?'调剂建议':'保底缺口';
    $('#trcaption').textContent=p.feasible?(verified?'只用已复点可调量。':'仅作账面假设，尚未采用复点约束。')+'先满足全部保底，保留当前可配数。':
      '本情景暂停调剂建议。可调量已扣除同一批次在其他库位的缺口。';
    $('#trlots').innerHTML='<div class="trlot pfrow"><span>批次</span><span>当前</span><span>保底</span><span>无保底</span><span>保底后</span></div>'+
      r.lots.filter(j=>j.pick).map(j=>{
        const delta=p.feasible?j[kind]-j[base]:0;
        return '<div class="trlot pfrow '+(j.minimum?'pfmin ':'')+(delta>0?'trgain':delta<0?'trcost':'')+'"><b>'+
          esc(j.lot)+'</b><span>'+fmt(j.current)+'</span><b>'+fmt(j.minimum)+'</b><span>'+fmt(j[base])+'</span><b>'+fmt(j[kind])+'</b></div>';
      }).join('');
    return gaps;
  }
  function gap(g){
    const lots=g.targets.map(t=>esc(t.lot)+' 批需 '+fmt(t.qty)+' 件').join('，');
    $('#trmoves').innerHTML='<div class="trmaterial"><b>'+esc(g.sku)+'</b><strong>缺 '+fmt(g.missing)+' 件</strong></div>'+
      '<p>'+lots+'。共需 '+fmt(g.required)+' 件，最多可调 '+fmt(g.available)+' 件。</p><p>'+
      (g.shared?'多个批次争用同一余量，无法重复分配。':'同一库存原行的可调余料不足。')+'</p>'+
      (report.sources.some(t=>t.sku===g.sku)?'<button id="pfsource">查看该料号的余料</button>':'');
  }
  return {draw,controls,show,clear,gap,editing:()=>editing};
}
