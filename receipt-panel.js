'use strict';
function receiptPanel($,esc,download,trace){
  const api=BoardReceipt,fmt=n=>n==null?'—':n.toLocaleString('en-US');
  const recovery=recoveryPanel($,esc,download,(sku,line)=>{
    display(false);$('#hfind').value=sku;$('#hscope').value='all';filter(line);
  },controls);
  const handoff=handoffPanel($,esc,download,()=>({kit,key,current:r}),merged=>{
    const keep=new Map(recovery.checks());
    for(const t of r.items)if(t.actual!==merged.get(t.line))keep.delete(t.line);
    counts=new Map(merged);
    $('#hfind').value='';
    $('#hplan').textContent='交接 · 本次 '+fmt(kit.summary.pick)+' 块 · 应领 '+fmt(kit.summary.total)+' 件';
    render('all',undefined,keep,true);display(false);
    message('已采用交接数量，请核实实领差异并保存。未执行出入库。');
  });
  function display(show,merge=false){
    $('#rview').hidden=!show;$('#hauditbody').hidden=show||merge;
    $('#jhview').hidden=$('#jhload').hidden=$('#jhrestore').hidden=!merge;
    $('#hpick').hidden=$('#rsummary').hidden=merge;
    $('#jhtab').setAttribute('aria-pressed',String(merge));
    $('#hresolve').setAttribute('aria-pressed',String(show));$('#haudit').setAttribute('aria-pressed',String(!show&&!merge));
  }
  $('#jhtab').onclick=()=>{display(false,true);message()};
  $('#haudit').onclick=()=>display(false);
  $('#hresolve').onclick=()=>display(true);
  const size=7,rank={conflict:0,short:1,extra:2,pending:3,match:4};
  let kit=null,key='',counts=null,r=null,rows=[],active=null,offset=0,version=0,dirty=false,staged=null,busy=false;
  const diff=n=>n>0?'+'+fmt(n):fmt(n);
  const badge=t=>'<span class="hflag '+t+'">'+api.labels[t]+'</span>';
  function message(s=''){$('#hnotice').textContent=s;$('#hnotice').hidden=!s}
  function controls(){
    const locked=dirty||!!staged||busy||!r;
    $('#jhtab').disabled=$('#hresolve').disabled=$('#haudit').disabled=locked||recovery.editing();
    $('#rwork').inert=busy||!!staged;
    $('#hpick').disabled=locked||recovery.editing();
    for(const id of ['hfind','hscope','htrace'])$('#'+id).disabled=locked;
    $('#hjson').disabled=$('#hxlsx').disabled=dirty||busy||!r;
    $('#htemplate').disabled=!r||busy;
    $('#hundo').hidden=!dirty;
    $('#hqty').disabled=$('#happly').disabled=busy||!!staged||!active;
    $('#hprev').disabled=locked||offset===0;$('#hnext').disabled=locked||offset+size>=rows.length;
    $('#hpreview').hidden=!staged;
  }
  function clear(){
    handoff.clear();recovery.clear();display(false);
    version++;busy=dirty=false;kit=r=active=counts=staged=null;rows=[];key='';offset=0;
    $('#hview').hidden=true;$('#hfile').value=$('#hqty').value=$('#hfind').value='';
    for(const id of ['hplan','hkey','hscope','hlist','hstats','hdetail','hgroup','hrange','hpreviewtxt'])$('#'+id).innerHTML='';
    controls();message();
  }
  async function refresh(k,seed){
    const stamp=version;
    if(k.status!=='ready'){message('请先在“齐套与领料”中确认有可领用的板数。');return}
    message('正在核对领料计划…');
    try{
      const id=await api.webId(k);
      if(stamp!==version)return;
      kit=k;key=id;
      const demo=seed&&k.summary.pick===6&&k.picks.length===7;
      counts=demo&&seed!=='handoff'?(seed==='recover'?BoardRecovery.example(k):api.example(k)):new Map();
      $('#hplan').textContent=(demo?'模拟实领 · ':'')+'本次 '+fmt(kit.summary.pick)+' 块 · 应领 '+fmt(kit.summary.total)+' 件';
      $('#hkey').textContent=(kit.lot?'批次 '+kit.lot:'批次未指定')+' · 计划 '+key.slice(0,12)+' · 备用 '+k.stock.draft.batch.spare+'%';
      $('#hview').hidden=false;message();render('all');display(seed==='recover',seed==='handoff');
      if(demo&&seed==='handoff')handoff.demo();
    }catch(e){if(version===stamp)message(e.message)}
  }
  function render(scope,prefer,recounts=new Map(),fromHandoff=false){
    if(!fromHandoff)handoff.clear();
    r=api.check(kit,key,counts).report;
    recovery.refresh(kit,r,recounts);
    const s=r.summary,n=s.counts,attention=s.lines-n.match;
    const total=(label,value,unit,c='')=>'<div class="'+c+'"><small>'+label+'</small><b>'+fmt(value)+'</b> '+unit+'</div>';
    $('#hstats').innerHTML=total('实领可配',s.capacity,'/ '+fmt(s.boards)+' 块','hcap')+
      total(n.pending?'已填实领':'实领合计',s.entered?s.counted:null,'件')+total('逐行少领',s.short,'件','hminus')+total('逐行多领',s.extra,'件','hplus')+
      total('待查行',attention,'/ '+s.lines);
    $('#hscope').innerHTML=[['all','全部记录',s.lines],['attention','全部待查',attention],...Object.entries(api.labels).map(([k,v])=>[k,v,n[k]])]
      .map(([k,v,num])=>'<option value="'+k+'">'+v+' '+num+'</option>').join('');
    $('#hscope').value=scope;
    $('#hhint').textContent=(n.pending||n.conflict?'未填 '+n.pending+' 行，超可用 '+n.conflict+' 行，暂停齐套测算。':'差异逐行统计，齐套按同料汇总。')+
      '重算或切换工程、库存前请保存。未扣账。';
    filter(prefer);
  }
  function filter(prefer){
    const q=$('#hfind').value.trim().toLowerCase(),scope=$('#hscope').value;
    rows=r.items.filter(x=>(scope==='all'||scope===x.kind||scope==='attention'&&x.kind!=='match')&&
      (!q||[x.sku,x.mpn,x.location,'L'+x.line].some(t=>t.toLowerCase().includes(q))))
      .sort((a,b)=>rank[a.kind]-rank[b.kind]||Math.abs(b.delta)-Math.abs(a.delta)||a.line-b.line);
    const chosen=rows.find(t=>t.line===prefer)||rows[0];
    offset=chosen?Math.floor(rows.indexOf(chosen)/size)*size:0;select(chosen);
  }
  function select(x){
    active=x;
    $('#hlist').innerHTML=rows.slice(offset,offset+size).map(t=>'<button class="hrow" data-hline="'+t.line+'" aria-pressed="'+(t===x)+'">'+
      '<span>'+esc(t.location||'未标')+'</span><span><b>'+esc(t.sku)+'</b><small>L'+t.line+'</small></span><span>'+fmt(t.take)+'</span><strong>'+
      fmt(t.actual)+'</strong><span>'+diff(t.delta)+'</span>'+badge(t.kind)+'</button>').join('')||'<p>当前筛选下没有实领行</p>';
    $('#hrange').textContent=(rows.length?offset+1:0)+'–'+Math.min(rows.length,offset+size)+' / '+rows.length;
    $('#hedit').hidden=!x;controls();
    if(!x){$('#hdetail').textContent='请选择其他分类或清空搜索';$('#hqty').value='';return}
    const g=r.groups[x.index],peers=r.items.filter(p=>p.index===x.index);
    $('#hdetail').innerHTML='<div class="line"><strong>'+esc(x.sku)+'</strong>'+badge(x.kind)+'</div><p>'+esc(x.mpn||'无型号')+' · '+esc(x.location||'未标库位')+' · 库存 L'+x.line+'</p>'+
      '<div class="hmath"><span>可用 <b>'+fmt(x.available)+'</b></span><span>应领 <b>'+fmt(x.take)+'</b></span><span>差额 <b>'+diff(x.delta)+'</b></span></div>';
    $('#hqty').value=x.actual==null?'':String(x.actual);
    const reason=x.kind==='conflict'?'实领超出库位可用量，请核实原始记录。':g.pending||g.conflicts?'本组含未填或超可用记录。':
      g.capacity<r.summary.boards?'按实领数量和备用比例，本料只够 '+fmt(g.capacity)+' 块。':
      g.short&&g.extra?'同料合计够用，仍需复核库位差异。':'本料可覆盖本次计划。';
    $('#hgroup').innerHTML='<div class="line"><b>同料汇总</b><small>'+peers.length+' 个库位</small></div><p>应领 '+fmt(g.planned)+' 件 · 已填 '+fmt(g.counted)+' 件</p><p>'+reason+'</p>'+
      peers.slice(0,5).map(p=>'<div class="line hpeer"><span>'+esc(p.location||'未标')+' · L'+p.line+'</span><b>'+fmt(p.actual)+' / '+fmt(p.take)+'</b></div>').join('')+
      (peers.length>5?'<small>仅列前 5 行，完整结果见导出文件。</small>':'');
  }
  function apply(){
    if(!r||!active||busy||staged)return;
    let value;
    try{value=api.qty($('#hqty').value.trim())}catch(e){message(e.message);return}
    const others=rows.filter(t=>t!==active);
    const next=others.find(t=>t.kind==='pending')||others.find(t=>t.kind!=='match')||rows[rows.indexOf(active)+1]||active;
    const changed=value!==active.actual&&recovery.checks().has(active.line);
    const keep=new Map(recovery.checks());
    if(changed)keep.delete(active.line);
    counts.set(active.line,value);dirty=false;message(changed?'已清除本行原复点值，请重新核实余量。':'');
    render($('#hscope').value,next.line,keep);
    if(active){$('#hqty').focus({preventScroll:true});$('#hqty').select()}
  }
  $('#hqty').oninput=()=>{
    dirty=$('#hqty').value!==String(active?.actual??'');
    message(dirty?'请确认数量或撤销编辑。修改实领后，本行原复点值将清除。':'');controls();
  };
  $('#hqty').onkeydown=e=>{if(e.key==='Enter')apply()};
  $('#happly').onclick=apply;
  $('#hundo').onclick=()=>{dirty=false;message();select(active)};
  $('#hfind').oninput=$('#hscope').onchange=()=>filter();
  $('#hlist').onclick=e=>{
    const b=e.target.closest('[data-hline]');
    if(!b||dirty||busy||staged||!r)return;
    select(rows.find(t=>t.line===+b.dataset.hline));message();
  };
  $('#hprev').onclick=()=>{if(offset){offset-=size;select(rows[offset])}};
  $('#hnext').onclick=()=>{if(offset+size<rows.length){offset+=size;select(rows[offset])}};
  $('#htrace').onclick=()=>{if(active)trace(active.index)};
  $('#hpick').onclick=()=>$('#hfile').click();
  $('#hfile').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';
    if(!r||!f||dirty||busy||staged||recovery.editing())return;
    const stamp=++version;busy=true;controls();message('正在核对计划与库存来源…');
    try{
      api.checkSize(f.name,f.size);
      let values,checks=new Map(),isRecovery=false;
      if(/\.xlsx$/i.test(f.name)){
        const book=await BoardWorkbook.open(f.name,await f.arrayBuffer());
        if(!book.names.includes('实领回填'))throw Error('请使用实领回填模板');
        const sheet=await book.sheet('实领回填');
        if(stamp!==version)return;
        values=api.fromSheet(kit,key,sheet);
      }else if(/\.json$/i.test(f.name)){
        const raw=await f.text();
        if(stamp!==version)return;
        const restored=BoardRecovery.restore(kit,key,raw);
        values=restored.counts;checks=restored.checks;isRecovery=restored.saved;
      }else throw Error('请选择实领 XLSX 或 JSON');
      const {summary:s,items}=api.check(kit,key,values).report;
      const changes=items.filter(t=>t.actual!==(counts.get(t.line)??null)).length;
      staged={values,checks,isRecovery};message();
      $('#hpreviewtxt').textContent=f.name+' · 已填 '+s.entered+'/'+s.lines+' 行，实领 '+fmt(s.counted)+' 件。采用后将替换当前记录，其中 '+changes+' 行有变化。复点记录将更新为 '+checks.size+' 行。';
    }catch(err){if(version===stamp)message(err.message+' 当前记录已保留。')}
    finally{if(version===stamp){busy=false;controls()}}
  };
  $('#hcancel').onclick=()=>{staged=null;controls();message('已保留当前记录。')};
  $('#huse').onclick=()=>{
    if(!staged)return;
    const {values,checks,isRecovery}=staged;
    counts=values;staged=null;$('#hfind').value='';
    $('#hplan').textContent='回填 · 本次 '+fmt(kit.summary.pick)+' 块 · 应领 '+fmt(kit.summary.total)+' 件';
    render('all',undefined,checks);display(isRecovery);message('已按当前领料计划重新核对，未扣账。');
  };
  function excel(blank){
    if(!r||busy||(!blank&&dirty))return;
    try{
      const doc=blank?api.check(kit,key,new Map()).report:r;
      const bytes=BoardDraftExcel.receipt(doc),a=document.createElement('a');
      a.download=blank?'boarddelta-receipt-template.xlsx':'boarddelta-receipt.xlsx';
      a.href=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }catch(e){message(e.message)}
  }
  $('#hjson').onclick=()=>{
    if(!r||dirty||busy)return;
    if(new Blob([JSON.stringify(r,null,2)]).size>67108864){message('JSON 超过 64 MiB，只能留档，无法整份回读。')}
    download('boarddelta-receipt.json',r);
  };
  $('#htemplate').onclick=()=>excel(true);
  $('#hxlsx').onclick=()=>excel(false);
  return {refresh,clear};
}
