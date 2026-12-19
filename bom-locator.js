'use strict';
function bomLocator($,esc,jump,showMissing){
  const {labels}=BoardBom,{draw,measure}=BoardBomMap;
  let audit=null,active=null,side='top',zoom=1,rowIndex=0;
  const narrow=typeof matchMedia==='function'?matchMedia('(max-width:600px), (min-width:901px) and (max-width:1040px)'):null;
  const rawClose=()=>{$('#blraw').hidden=true;$('#blorigin').textContent=$('#bltext').textContent=''};
  const cut=(s,n=28)=>esc(String(s||'—').length>n?String(s).slice(0,n)+'…':s||'—');
  const unit=n=>measure(n)+' mm';
  function reset(){
    audit=active=null;side='top';zoom=1;rowIndex=0;rawClose();
    $('#bloc').hidden=$('#blmissing').hidden=$('#blback').hidden=true;
    for(const id of ['blmeta','blsvg','blpeers'])$('#'+id).innerHTML='';
  }
  function current(){
    return active&&active.location.side===side?active.location:null;
  }
  function paint(){
    if(!audit||!audit.report.positions.summary.located)return;
    const {positions}=audit.report;
    for(const face of ['top','bottom']){
      const btn=$('#bl'+face);
      btn.textContent=(face==='top'?'顶层 ':'底层 ')+positions.summary[face];
      btn.disabled=!positions.summary[face];btn.setAttribute('aria-pressed',String(face===side));
    }
    $('#blmiss').textContent='未定位 '+positions.summary.unplaced;
    $('#blmiss').disabled=!positions.summary.unplaced;
    $('#blfit').textContent=zoom===1?'全图':zoom+'×';
    $('#blout').disabled=$('#blfit').disabled=zoom===1;
    $('#blin').disabled=!current()||zoom>=16;
    $('#blsvg').innerHTML=draw(audit.report,labels,{index:current()?.index??-1,side,zoom,narrow:narrow?.matches});
  }
  function show(next,ev,record){
    rawClose();
    if(next!==audit){reset();audit=next}
    active=ev;rowIndex=record;
    if(!audit)return;
    const s=audit.report.positions.summary;
    $('#bloc').hidden=!s.located;
    $('#blmissing').hidden=!!s.located;
    $('#blback').hidden=!s.located||!active;
    if(!s.located)$('#blmissing').textContent='当前没有已核实的 PCB 原点。可在位号清单中查看未定位原因。';
    if(!s[side])side=s.top?'top':'bottom';
    const loc=active?.location;
    if(loc&&loc.side!=='unplaced'){
      if(side!==loc.side)zoom=1;
      side=loc.side;
    }else zoom=1;
    paint();
    $('#blpeers').hidden=!active?.nearby.length;
    $('#bldetail').disabled=!active;$('#blsource').hidden=!loc?.source;
    $('#blpeers').innerHTML='';
    if(!active){$('#blmeta').textContent='当前筛选没有结果，点击图上位号可查看全部记录。';return}
    const t=active.item,r=active.records[rowIndex],e=active.project.length===1?active.project[0]:null;
    const k=t.diff.find(f=>r&&t.discrepancies.some(d=>d.index===r.index&&d.fields.includes(f)))||
      (r?.values.sku?'sku':r?.values.mpn?'mpn':e?.fields.sku?'sku':'mpn');
    const address=r?.addresses?.[k]||('L'+r?.line);
    const actual=e?.fields[k]?.value,diff=t.discrepancies.some(d=>d.index===r?.index&&d.fields.includes(k));
    const info=r?(diff?cut(actual)+' → <em>'+cut(r.values[k])+'</em>':cut(r.values[k]))+'　·　'+esc(address):
      cut(actual)+'　·　无对应表行';
    let body='<div class="line"><strong>'+cut(t.ref||'无有效位号')+'</strong><span class="btag '+t.kind+'">'+labels[t.kind]+'</span></div>'+
      '<p>'+esc(BoardBomTable.names[k])+'　'+info+'</p>';
    if(loc.side==='unplaced')body+='<p>未定位　'+esc(loc.message)+'</p>';
    else body+='<div class="blxy"><div>X · mm<b>'+measure(loc.xMm)+'</b></div><div>Y · mm<b>'+measure(loc.yMm)+'</b></div></div>'+
      '<small>'+(side==='top'?'顶层':'底层')+'　'+(loc.angle===null?'角度未知':loc.angle+'°')+'　·　原点 ('+loc.x+', '+loc.y+') mil</small>';
    $('#blmeta').innerHTML=body;
    if(loc.source)$('#blsource').textContent=loc.source.file+' · L'+loc.source.line;
    if(active.nearby.length)$('#blpeers').innerHTML='<small>同面近邻 · 原点间距</small><div>'+
      active.nearby.map(p=>'<button data-bl="'+p.index+'">'+cut(p.ref,14)+'<small>'+unit(p.distanceMm)+'</small></button>').join('')+'</div>';
  }
  function switchSide(to){
    if(!audit||side===to&&current())return;
    const p=audit.report.positions.items.find(x=>x.side===to);
    if(p){zoom=1;jump(p.index)}
  }
  $('#bltop').onclick=()=>switchSide('top');
  $('#blbottom').onclick=()=>switchSide('bottom');
  $('#blmiss').onclick=showMissing;
  $('#blin').onclick=()=>{if(current()){zoom=Math.min(16,zoom*2);paint()}};
  $('#blout').onclick=()=>{zoom=Math.max(1,zoom/2);paint()};
  $('#blfit').onclick=()=>{zoom=1;paint()};
  $('#blpeers').onclick=$('#blsvg').onclick=e=>{
    const mark=e.target.closest('[data-bl],[data-bllabel]');
    if(mark&&audit)jump(Number(mark.dataset.bl??mark.dataset.bllabel));
  };
  $('#blsvg').onkeydown=e=>{
    if(!['Enter',' '].includes(e.key))return;
    const mark=e.target.closest('[data-bl]');
    if(!mark)return;
    e.preventDefault();const n=Number(mark.dataset.bl);
    jump(n);$('#blsvg').querySelector('[data-bl="'+n+'"]')?.focus();
  };
  $('#blsource').onclick=()=>{
    if(!audit||!active?.location.source)return;
    const src=audit.lineAt(active.item.index,'origin');
    $('#blorigin').textContent=src.file+' · L'+src.line;
    $('#bltext').textContent=src.body.length>20000?src.body.slice(0,20000)+'…':src.body;
    $('#blraw').hidden=false;$('#blraw').scrollIntoView({block:'nearest'});
  };
  $('#blclose').onclick=rawClose;
  $('#bldetail').onclick=()=>$('#bdesk').scrollIntoView({block:'start'});
  $('#blback').onclick=()=>$('#bloc').scrollIntoView({block:'start'});
  $('#blexport').onclick=()=>{
    if(!audit?.report.positions.summary.located)return;
    const svg=draw(audit.report,labels,{index:current()?.index??-1,side,exported:true,rowIndex});
    const a=document.createElement('a');a.download='boarddelta-bom-'+side+'.svg';
    a.href=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  };
  narrow?.addEventListener('change',paint);
  return {reset,show};
}
