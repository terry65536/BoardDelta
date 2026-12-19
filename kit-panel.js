'use strict';
function kitPanel($,esc,download,trace){
  const receipt=receiptPanel($,esc,download,trace);
  let current=null,edited=false,pending=false,focus=null,active=null,byLimit=[],rows=[],page=0,groupPage=0;
  const size=7,groupSize=6,checked=new Set();
  const fmt=n=>n==null?'—':n.toLocaleString('en-US');
  const short=(v,n=56)=>esc(v?.length>n?v.slice(0,n)+'…':v||'—');
  function warn(t=''){$('#kwarn').textContent=t;$('#kwarn').hidden=!t}
  function clear(){
    receipt.clear();$('#htab').disabled=false;
    current=focus=active=null;page=groupPage=0;edited=pending=false;checked.clear();
    rows=[];byLimit=[];
    $('#kview').hidden=$('#kxlsx').disabled=$('#kjson').disabled=true;
    $('#klot').value=$('#kfind').value=$('#kcount').value='';
    for(const k of ['stats','detail','list','caption','groups','done','hint','range','span'])$('#k'+k).innerHTML='';
    warn();
  }
  function overview(){
    const s=current.summary;
    const pct=s.capacity==null?0:100*s.capacity/s.target;
    const message=s.state==='unknown'?'请先核实工程或库存表':s.next?'还差 <b>'+fmt(s.nextGap)+'</b> 件 · '+s.blockers+' 种':'已覆盖整批需求';
    $('#kstats').innerHTML='<div><small>现有库存可齐套</small><div><strong>'+fmt(s.capacity)+'</strong> / '+fmt(s.target)+' 块</div>'+
      '<div class="kmeter"><i style="width:'+pct+'%"></i></div></div>'+
      '<div><small>'+(s.next?'补至 '+fmt(s.next)+' 块':'齐套状态')+'</small><div>'+message+'</div></div>'+
      '<div><small>本次领用'+(!edited&&s.pick?' · '+fmt(s.pick)+' 块':'')+'</small><div><strong>'+(edited?'—':fmt(s.total))+'</strong> 件</div></div>'+
      '<div><small>净用 + 备用</small><div>'+(edited||s.net==null?'—':'<b>'+fmt(s.net)+'</b> + <b>'+fmt(s.spare)+'</b>')+'</div></div>';
  }
  function refresh(stock,n,seed=false,lot=''){
    const next=BoardKit.plan(stock,n,seed==='handoff'?BoardHandoff.exampleLot:lot).report;
    clear();current=next;$('#klot').value=current.lot||'';receipt.refresh(current,seed);
    const s=current.summary,ready=current.status==='ready';
    $('#kview').hidden=$('#kjson').disabled=false;
    $('#kbar').hidden=$('#kxlsx').disabled=!ready;
    $('#kwork').hidden=s.state==='unknown';
    $('#kcaption').textContent='批次号区分大小写。更改批次或计划会重置进度，请先保存。';
    $('#khint').textContent='同料按库存表行序分配，按库位显示。仅在本页核对，未扣账。';
    if(s.state==='unknown'){
      warn('无法核实齐套板数，请在“库存与缺口”或“工程用量”中检查待核实项。');
    }else{
      $('#kcount').value=String(s.pick);$('#kcount').max=String(s.capacity);
      $('#klimit').textContent='上限 '+fmt(s.target)+' 块';
      byLimit=current.items.slice().sort((a,b)=>a.limit-b.limit||b.nextGap-a.nextGap||a.index-b.index);
      groups(byLimit[0]);filter();
      if(!s.capacity)warn('现有库存不足一套，领料单已暂停。可在各料明细查看首块缺口。');
      else if(s.unlocated)warn(fmt(s.unlocated)+' 行没有库位标识，请按库存表原行核实。');
    }
    overview();
  }
  function filter(reset=true){
    if(!current||edited)return;
    if(reset)page=0;
    const q=$('#kfind').value.trim().toLowerCase(),d=current.stock.draft;
    const match=s=>s.toLowerCase().includes(q);
    const hits=q?new Set(current.items.filter(t=>match(t.sku)||match(t.mpn)||
      d.groups[t.index].indices.some(i=>match(d.records[i].ref))).map(t=>t.index)):null;
    rows=current.picks.filter(p=>(!pending||!checked.has(p.line))&&(focus==null||focus===p.index)&&
      (!q||hits.has(p.index)||match(p.location)));
    if(page>=rows.length)page=Math.max(0,Math.floor((rows.length-1)/size)*size);
    $('#kpending').setAttribute('aria-pressed',String(pending));
    $('#kdone').textContent='已核对 '+checked.size+' / '+current.picks.length+' 行';
    $('#klist').innerHTML=rows.slice(page,page+size).map(p=>{
      const done=checked.has(p.line);
      return '<button class="krow" data-kline="'+p.line+'" title="'+esc((p.location||'未标库位')+' · '+p.sku+' · '+p.mpn+' · L'+p.line)+'" aria-pressed="'+done+'"><span><i>'+(done?'✓':'')+'</i></span>'+
        '<span><b>'+short(p.location||'未标库位')+'</b><small>L'+p.line+'</small></span>'+
        '<span><b>'+short(p.sku)+'</b><small>'+short(p.mpn)+'</small></span><span>'+fmt(p.available)+'</span>'+
        '<strong>'+fmt(p.take)+'</strong><span>'+fmt(p.after)+'</span></button>';
    }).join('')||'<p>'+(!current.picks.length?'尚无可领用的物料':pending&&checked.size===current.picks.length?'全部领料行已核对':'当前筛选下没有领料行')+'</p>';
    $('#krange').textContent=(rows.length?page+1:0)+'–'+Math.min(rows.length,page+size)+' / '+rows.length;
    $('#kprev').disabled=!page;$('#knext').disabled=page+size>=rows.length;
    $('#kfocus').textContent=focus==null?'筛选领料行':'显示全部领料行';
  }
  function groups(x){
    active=x;
    const s=current.summary,d=current.stock.draft;
    $('#kgroups').innerHTML=byLimit.slice(groupPage,groupPage+groupSize).map(t=>
      '<button data-kgroup="'+t.index+'" aria-pressed="'+(x===t)+'" class="'+(t.nextGap?'short':'')+'"><b>'+short(t.sku)+'</b>'+
      '<span class="kmeter"><i style="width:'+(100*t.limit/s.target)+'%"></i></span><span>'+fmt(t.limit)+' 块</span></button>').join('');
    $('#kpages').hidden=byLimit.length<=groupSize;
    $('#kspan').textContent=(groupPage+1)+'–'+Math.min(byLimit.length,groupPage+groupSize)+' / '+byLimit.length;
    $('#kgprev').disabled=!groupPage;$('#kgnext').disabled=groupPage+groupSize>=byLimit.length;
    const ids=d.groups[x.index].indices;
    const refs=ids.slice(0,5).map(i=>d.records[i].ref).join(' · ')+(ids.length>5?' …':'');
    $('#kdetail').innerHTML='<div class="line"><b>'+esc(x.sku)+'</b><small>'+short(refs)+'</small></div>'+
      '<p>每板 '+fmt(x.perBoard)+' 件　可用 '+fmt(x.available)+' 件</p>'+
      (s.next?'<p>'+fmt(s.next)+' 块需 '+fmt(x.nextNeed)+' 件，'+(x.nextGap?'<em>缺 '+fmt(x.nextGap)+' 件</em>':'库存足够')+'</p>':'')+
      '<p>整批 '+fmt(s.target)+' 块需 '+fmt(x.targetNeed)+' 件，'+(x.targetGap?'缺 '+fmt(x.targetGap)+' 件':'库存足够')+'</p>';
    $('#kfocus').hidden=!s.pick;
  }
  function edit(){
    if(!current)return;
    $('#htab').disabled=true;
    edited=true;$('#kwork').hidden=$('#kxlsx').disabled=$('#kjson').disabled=true;
    overview();warn('板数或批次号已编辑，请点“重算”更新本次领料。');
  }
  function apply(n){
    if(!current)return;
    const lot=$('#klot').value;
    if(lot===(current.lot||'')&&String(current.summary.pick)===(n===undefined?String(current.summary.capacity):n)){
      $('#htab').disabled=false;
      edited=false;$('#kcount').value=String(current.summary.pick);
      $('#kwork').hidden=$('#kxlsx').disabled=$('#kjson').disabled=false;
      warn(current.summary.unlocated?'请按库存表原行核实未标明的库位。':'');overview();return;
    }
    try{refresh(current.stock,n,false,lot)}catch(e){edit();warn(e.message)}
  }
  $('#klot').oninput=$('#kcount').oninput=edit;
  $('#klot').onkeydown=$('#kcount').onkeydown=e=>{if(e.key==='Enter')apply($('#kcount').value)};
  $('#kapply').onclick=()=>apply($('#kcount').value);
  $('#kmax').onclick=()=>apply();
  $('#kfind').oninput=()=>{focus=null;filter()};
  $('#kpending').onclick=()=>{pending=!pending;filter()};
  $('#klist').onclick=e=>{
    const btn=e.target.closest('[data-kline]');if(!current||edited||!btn)return;
    const line=+btn.dataset.kline;
    if(checked.has(line))checked.delete(line);else checked.add(line);
    filter(false);
    if(!pending)$('#klist').querySelector('[data-kline="'+line+'"]')?.focus({preventScroll:true});
  };
  $('#kprev').onclick=()=>{if(page){page-=size;filter(false)}};
  $('#knext').onclick=()=>{if(page+size<rows.length){page+=size;filter(false)}};
  $('#kgroups').onclick=e=>{
    const b=e.target.closest('[data-kgroup]');if(!current||!b)return;
    groups(current.items[+b.dataset.kgroup]);
    if(focus!=null){focus=active.index;filter()}
  };
  function turn(dir){
    groupPage+=dir*groupSize;groups(byLimit[groupPage]);
    if(focus!=null){focus=active.index;filter()}
  }
  $('#kgprev').onclick=()=>{if(groupPage)turn(-1)};
  $('#kgnext').onclick=()=>{if(groupPage+groupSize<byLimit.length)turn(1)};
  $('#kfocus').onclick=()=>{
    focus=focus==null?active.index:null;$('#kfind').value='';pending=false;filter();
  };
  $('#ktrace').onclick=()=>{if(active)trace(active.index)};
  $('#kjson').onclick=()=>{
    if(current&&!edited)download('boarddelta-kit.json',checked.size?{...current,checkedLines:[...checked].sort((a,b)=>a-b)}:current);
  };
  $('#kxlsx').onclick=()=>{
    if(current?.status!=='ready'||edited)return;
    try{
      const bytes=BoardDraftExcel.kit(current,checked),a=document.createElement('a');
      a.download='boarddelta-kit.xlsx';
      a.href=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }catch(e){warn(e.message)}
  };
  return {clear,refresh};
}
