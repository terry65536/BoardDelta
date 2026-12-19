'use strict';
function draftPanel($,esc,download){
  let project=null,variant=null,r=null,grouped=true,rows=[],offset=0,active=null,member=0;
  const size=6,page=8;
  const short=(v,n=48)=>{const s=String(v??'')||'—';return esc(s.length>n?s.slice(0,n)+'…':s)};
  const fmt=n=>n.toLocaleString('en-US');
  const label=g=>'G'+String(g.index+1).padStart(3,'0');
  const tag=k=>'<span class="gdtag '+k+'">'+BoardBomDraft.labels[k]+'</span>';
  const stock=stockPanel($,esc,download,i=>{
    if(!r?.groups[i])return;
    $('#gdscope').value='groups';$('#gdfind').value='';
    grouped=true;rows=r.groups;offset=Math.floor(i/size)*size;select(rows[i]);
  });
  function empty(){
    stock.invalidate();
    r=active=null;rows=[];offset=member=0;
    $('#gdresult').hidden=true;$('#gderror').hidden=true;$('#gderror').textContent='';
    for(const id of ['gdsummary','gdlist','gdhead','gdrefs','gdrange','gdsource','gddetail','gdnotes','gdscope','gdhint'])$('#'+id).innerHTML='';
    $('#gdfind').value='';$('#gdjson').disabled=$('#gdxlsx').disabled=true;
  }
  function clear(){
    empty();stock.reset();project=variant=null;$('#gd').hidden=$('#gdopen').hidden=true;$('#gdproject').textContent='';
  }
  function reset(demo=false){
    clear();$('#gdboards').value=demo?'10':'1';$('#gdspare').value=demo?'5':'0';
  }
  function show(p,v,auto){
    project=p;variant=v;$('#gdopen').hidden=auto;
    const mode=$('#bcase').value;
    if(['kit','stock','receipt','recover','handoff','queue','dispatch','transfer','balance','shelf','reconcile'].includes(mode))stock.demo(mode!=='stock',['receipt','recover','handoff'].includes(mode));
    if(auto)calculate();
  }
  function message(s){
    $('#gderror').hidden=false;$('#gderror').textContent=s;
  }
  function calculate(){
    if(!project)return;
    $('#gdopen').hidden=true;$('#gd').hidden=false;
    empty();
    try{
      r=project.draft({variant,boards:$('#gdboards').value,spare:$('#gdspare').value}).report;
    }catch(e){message(e.message);return}
    const s=r.summary,ready=r.status==='ready',partial=ready?'':'已计入';
    $('#gdproject').textContent=($('#bcase').value!=='blank'?'示例 · ':'')+r.board.title+' / '+(r.variant?.title||'基础设计');
    $('#gdresult').hidden=false;$('#gdjson').disabled=false;$('#gdxlsx').disabled=!ready;
    const stat=(k,title,n)=>'<button data-gdstat="'+k+'" '+(!n?'disabled':'')+'><b>'+fmt(n)+'</b>'+title+'</button>';
    $('#gdsummary').innerHTML='<div class="gdtotal '+r.status+'"><small>'+(ready?'备料合计':'已计入小计')+'　·　'+fmt(r.batch.boards)+' 块板</small>'+
      '<strong>'+fmt(s.total)+'</strong> 件</div><div class="gdcalc"><small>'+partial+'净需求 + 备用件</small><b>'+fmt(s.net)+' <i>+</i> '+fmt(s.spare)+'</b></div>'+
      '<div><b>'+fmt(s.parts)+'</b>每板件数</div>'+stat('groups','物料组',s.groups)+stat('blocked','待核实',s.blocked)+stat('excluded','已排除',s.excluded);
    $('#gdnotes').hidden=ready;
    $('#gdnotes').textContent=ready?'':'暂停 Excel 导出。'+(s.blocked?s.blocked+' 条待核实记录未计入。':'')+r.notes.slice(0,3).join('　');
    $('#gdhint').textContent=s.implicit?s.implicit+' 个元件未明确标记是否加入 BOM，按图板配对计入。':'仅供核对。请结合原工程和独立物料表确认。';
    $('#gdscope').innerHTML=[['groups','物料分组',s.groups],['blocked','待核实',s.blocked],['excluded','已排除',s.excluded]].filter(e=>e[2]).map(([k,n,c])=>'<option value="'+k+'">'+n+' '+c+'</option>').join('');
    $('#gdscope').value=s.blocked?'blocked':s.groups?'groups':'excluded';
    filter();stock.refresh(r);
  }
  function filter(){
    if(!r)return;
    const scope=$('#gdscope').value,q=$('#gdfind').value.trim().toLowerCase();
    grouped=scope==='groups';
    const match=x=>String(x??'').toLowerCase().includes(q);
    const hit=t=>Object.values(t.values).some(match)||(grouped?t.indices.some(i=>match(r.records[i].ref)):match(t.ref));
    rows=(grouped?r.groups:r.records.filter(t=>t.kind===scope)).filter(t=>!q||hit(t));
    offset=0;
    const first=grouped&&!q?rows.reduce((a,b)=>!a||b.total>a.total?b:a,null):rows[0];
    if(first)offset=Math.floor(rows.indexOf(first)/size)*size;
    select(first);
  }
  function select(t){
    active=t;member=0;
    const q=$('#gdfind').value.trim().toLowerCase();
    if(t&&grouped&&q)member=Math.max(0,t.indices.findIndex(i=>r.records[i].ref.toLowerCase()===q));
    $('#gdhead').innerHTML=grouped?'<span>料号 / 位号</span><span>单板</span><span>净需求</span><span>备用</span><span>合计</span>':'<span>位号 / 料号</span><span>计入状态</span>';
    $('#gdhead').className=grouped?'gdrow':'gdrow gdshort';
    $('#gdlist').innerHTML=rows.slice(offset,offset+size).map(x=>{
      const id=short(x.values.sku||x.values.mpn,42);
      const start='<button data-gdi="'+x.index+'" aria-pressed="'+(x===t)+'" class="gdrow';
      if(!grouped)return start+' gdshort"><span><b>'+short(x.ref||'无位号')+'</b><small>'+id+'</small></span>'+tag(x.kind)+'</button>';
      const refs=x.indices.slice(0,5).map(i=>r.records[i].ref).join(' · ')+(x.indices.length>5?' …':'');
      return start+'"><span><b>'+id+'</b><small>'+short(refs,52)+'</small></span><span>'+fmt(x.perBoard)+'</span><span>'+fmt(x.net)+'</span><span>'+fmt(x.spare)+'</span><strong>'+fmt(x.total)+'</strong></button>';
    }).join('')||'<p>没有符合条件的记录</p>';
    $('#gdrange').textContent=(rows.length?offset+1:0)+'–'+Math.min(rows.length,offset+size)+' / '+rows.length;
    $('#gdprev').disabled=offset===0;$('#gdnext').disabled=offset+size>=rows.length;detail();
  }
  function detail(){
    const t=active;
    if(!t){$('#gddetail').textContent='请选择其他分组或位号';$('#gdrefs').innerHTML=$('#gdsource').innerHTML='';return}
    const rec=grouped?r.records[t.indices[member]]:t;
    let body='<div class="line"><strong>'+short(t.values.sku||t.values.mpn||rec.ref||'缺少位号',65)+'</strong>'+(grouped?'<small>'+label(t)+'</small>':tag(t.kind))+'</div>'+
      '<p>'+(t.values.mpn||t.values.value||t.values.pkg?[t.values.mpn,t.values.value,t.values.pkg].filter(Boolean).map(v=>short(v)).join('　·　'):'未采用未经核实的物料信息')+'</p>';
    if(grouped)body+='<div class="gdmath"><small>每板 × 板数　+　备用 '+r.batch.spare+'%</small><br><b>'+fmt(t.perBoard)+' × '+fmt(r.batch.boards)+' + '+fmt(t.spare)+' = <em>'+fmt(t.total)+'</em></b> 件</div>';
    else body+='<div class="gdreason">'+(t.issues.length?esc(t.issues.join('。')):'工程标记排除，未计入备料。')+'</div>';
    $('#gddetail').innerHTML=body;
    const begin=Math.floor(member/page)*page;
    const parts=grouped?t.indices:[t.index];
    $('#gdrefs').innerHTML='<div class="line"><small>位号来源　'+parts.length+' 个</small>'+
      (parts.length>page?'<div><button data-gdstep="-1" '+(!begin?'disabled':'')+'>‹</button> <button data-gdstep="1" '+(begin+page>=parts.length?'disabled':'')+'>›</button></div>':'')+'</div>'+
      '<div class="gdchips">'+parts.slice(begin,begin+page).map((n,i)=>'<button data-gdref="'+(begin+i)+'" aria-pressed="'+(n===rec.index)+'">'+short(r.records[n].ref||'无位号',32)+'</button>').join('')+'</div>';
    const at=t=>t?short(t.file)+' · L'+t.line:'—';
    const field=rec.fields.sku||rec.fields.mpn;
    const source=[['原理图',at(rec.source)],['PCB',at(rec.pcb)],['料号',field&&rec.source?at({file:rec.source.file,line:field.line}):'—']];
    if(rec.override.length)source.push(['装配方案',rec.override.slice(0,4).map(at).join('、')]);
    $('#gdsource').innerHTML=source.map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('');
  }
  $('#gdopen').onclick=calculate;
  $('#gdclose').onclick=()=>{$('#gd').hidden=true;$('#gdopen').hidden=false;empty()};
  $('#gdcalc').onclick=calculate;
  for(const id of ['gdboards','gdspare']){
    $('#'+id).oninput=()=>{empty();message('参数已更改，请点“重新计算”。')};
    $('#'+id).onkeydown=e=>{if(e.key==='Enter')calculate()};
  }
  $('#gdscope').onchange=$('#gdfind').oninput=filter;
  $('#gdsummary').onclick=e=>{
    const btn=e.target.closest('[data-gdstat]');
    if(r&&btn&&!btn.disabled){stock.plain();$('#gdscope').value=btn.dataset.gdstat;$('#gdfind').value='';filter()}
  };
  $('#gdlist').onclick=e=>{
    const b=e.target.closest('[data-gdi]');
    if(r&&b)select((grouped?r.groups:r.records)[Number(b.dataset.gdi)]);
  };
  $('#gdrefs').onclick=e=>{
    if(!active||!grouped)return;
    const step=e.target.closest('[data-gdstep]'),p=e.target.closest('[data-gdref]');
    if(!step&&!p)return;
    const i=p?+p.dataset.gdref:(Math.floor(member/page)+Number(step.dataset.gdstep))*page;
    if(active.indices[i]!==undefined){member=i;detail()}
  };
  $('#gdprev').onclick=()=>{if(offset){offset-=size;select(rows[offset])}};
  $('#gdnext').onclick=()=>{if(offset+size<rows.length){offset+=size;select(rows[offset])}};
  $('#gdjson').onclick=()=>{if(r)download('boarddelta-draft.json',r)};
  $('#gdxlsx').onclick=()=>{
    if(r?.status!=='ready')return;
    try{
      const bytes=BoardDraftExcel.build(r),a=document.createElement('a');
      a.download='boarddelta-draft.xlsx';
      a.href=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }catch(e){message(e.message)}
  };
  return {reset,clear,show};
}
