'use strict';
function dispatchPanel($,esc,download){
  const api=BoardDispatch,size=6,fmt=n=>n==null?'—':n.toLocaleString('en-US');
  let q=null,stock=null,id='',audit=null,counts=new Map(),active=null,rows=[],offset=0;
  let stamp=0,dirty=false,staged=null,busy=false,simulated=false;
  const transfer=transferPanel($,esc,download,(key)=>{
    view(true);message();jump('all','',key);
  },controls);
  function showTrial(demo){
    if(!audit||staged||dirty||busy||transfer.locked())return;
    $('#qboard').hidden=$('#qdview').hidden=true;
    $('#qdplan').setAttribute('aria-pressed','false');$('#qdopen').setAttribute('aria-pressed','false');
    $('#trtab').setAttribute('aria-pressed','true');
    $('#qdnote').textContent='仅作调剂试算，保留原始实领记录。';
    transfer.show(q,audit,simulated,demo);
  }
  function message(s=''){$('#qdmessage').textContent=s;$('#qdmessage').hidden=!s}
  function view(on){
    $('#trview').hidden=true;$('#trtab').setAttribute('aria-pressed','false');
    $('#qdview').hidden=!on;$('#qboard').hidden=on;
    $('#qdplan').setAttribute('aria-pressed',String(!on));
    $('#qdopen').setAttribute('aria-pressed',String(on));
    $('#qdnote').textContent=on?'同一库存行跨批合计。实领变更后须重新复点。':audit?.report.summary.entered?
      '更改策略、批次或库存会清空跨批记录，请先保存进度。':
      q&&!q.picks.length?'当前没有可分配的领料行。':'分批方案确定后，可进入跨批实领核对共享库存。';
  }
  function controls(){
    const lock=dirty||busy||!!staged||transfer.locked();
    $('#qdwork').hidden=!audit;$('#qdpreview').hidden=!staged;
    $('#qdwork').inert=busy||!!staged;
    $('#qdplan').disabled=lock;$('#trtab').disabled=$('#qdopen').disabled=!q?.picks.length||lock;
    $('#qdload').disabled=$('#qdblank').disabled=$('#qdjson').disabled=$('#qdexcel').disabled=lock||!audit;
    for(const key of ['scope','lot','find'])$('#qd'+key).disabled=lock;
    for(const key of ['peers','list','stats','lots'])$('#qd'+key).inert=lock;
    $('#qdprev').disabled=lock||offset===0;$('#qdnext').disabled=lock||offset+size>=rows.length;
    $('#qdundo').hidden=!dirty;
    $('#qdapply').disabled=!dirty;$('#qdedit').hidden=!active;
  }
  function clear(){
    transfer.clear();stamp++;q=stock=audit=active=staged=null;counts=new Map();id='';rows=[];offset=0;
    busy=dirty=simulated=false;
    for(const key of ['key','title','stats','lots','change','hint','detail','peers','label','range','list','lot'])$('#qd'+key).textContent='';
    $('#qdqty').value=$('#qdfile').value=$('#qdfind').value='';$('#qdscope').value='all';
    message();view(false);controls();
  }
  function bind(next,snapshot){
    if(!q||stock!==snapshot||q.mode!==next.mode||JSON.stringify(q.lots)!==JSON.stringify(next.lots))clear();
    q=next;stock=snapshot;view(false);controls();
  }
  async function open(demo=false){
    if(!q?.picks.length||busy||staged||dirty)return;
    view(true);
    if(audit)return;
    const token=++stamp;
    busy=true;controls();message('正在核对排料方案与库存来源…');
    try{
      const hash=await api.webId(q,stock);if(token!==stamp)return;
      id=hash;simulated=!!demo;counts=['shelf','balance','reconcile'].includes(demo)?BoardBalance.example(q):demo==='transfer'?BoardTransfer.example(q):demo?api.example(q):new Map();
      $('#qdlot').innerHTML='<option value="">全部批次</option>'+q.lots.filter(j=>j.pick).map(j=>'<option value="'+esc(j.lot)+'">'+esc(j.lot)+'</option>').join('');
      $('#qdlot').value='';
      $('#qdkey').textContent=BoardQueue.modes[q.mode]+' · 排料 '+id.slice(0,12)+' · '+fmt(q.summary.deferred)+' 块待配';
      message();render();
    }catch(e){if(token===stamp)message(e.message)}
    finally{if(token===stamp){busy=false;controls()}}
    if(token===stamp&&['shelf','balance','transfer','reconcile'].includes(demo))showTrial(demo);
  }
  function render(prefer){
    if(audit&&audit.report.rows.some(t=>(counts.get(api.key(t))??null)!==t.actual))transfer.clear();
    audit=api.check(q,id,counts);
    const {summary:s,lots}=audit.report;
    $('#qdtitle').textContent=(simulated?'模拟回填 · ':'')+'已分配 '+fmt(s.boards)+' 块 · 应领 '+fmt(s.planned)+' 件';
    const stat=(scope,label,value,hint,cls='')=>'<button class="'+cls+'" data-dscope="'+scope+'"><small>'+label+'</small><b>'+value+'</b><small>'+hint+'</small></button>';
    $('#qdstats').innerHTML=stat('all','已填实领',fmt(s.counted)+' 件',s.entered+' / '+s.lines+' 行')+
      stat('over','已超可用',s.over+' 行','已超 '+fmt(s.excess)+' 件',s.over?'qdred':'')+
      stat('risk','预计不足',s.risk+' 行','预计差 '+fmt(s.atRisk)+' 件',s.risk?'qdgold':'')+
      stat('pending','未填',s.pending+' 行','按批次逐行核实')+
      stat('attention','实领可配',fmt(s.capacity)+' / '+fmt(s.boards),s.capacity===null?'待核实':'块 · 限已分配','qdgreen');
    $('#qdlots').innerHTML=lots.map(j=>'<button data-dlot="'+esc(j.lot)+'" '+(j.pick?'':'disabled')+'><b>'+esc(j.lot)+'</b>'+
      '<span>'+(j.pick?'实领 '+fmt(j.counted)+' / '+fmt(j.planned)+' 件':'待配 '+fmt(j.deferred)+' 块')+'</span><small>'+
      (!j.pick?'本次未分配':j.over?'涉及超限，暂停核算':j.pending?'还有 '+j.pending+' 行未填':'实领可配 '+fmt(j.capacity)+' / '+fmt(j.pick)+' 块'+(j.limiter?' · '+esc(j.limiter.sku)+' 缺 '+fmt(j.limiter.missing)+' 件':''))+'</small></button>').join('');
    $('#qdhint').textContent='共用 '+fmt(s.shared)+' 个库存行。'+(s.pending||s.over?'处理超限和未填后再汇总板数。':'不同批次之间不抵消差异。')+'更改方案或关闭前请保存进度。';
    filter(prefer);
  }
  const alert=x=>x.state==='over'||x.state==='risk';
  const rank=x=>x.state==='over'?0:x.state==='risk'?1:x.kind==='pending'?2:x.kind!=='match'?3:4;
  function filter(prefer){
    const scope=$('#qdscope').value,lot=$('#qdlot').value,term=$('#qdfind').value.trim().toLowerCase();
    rows=audit.report.rows.filter(x=>(!lot||lot===x.lot)&&
      (!term||[x.sku,x.mpn,x.lot,x.location,'L'+x.line].some(v=>v&&v.toLowerCase().includes(term)))&&
      (scope==='all'||scope==='attention'&&(alert(x)||x.kind!=='match')||
        scope==='pending'&&x.actual===null||scope==='difference'&&x.delta!==null&&x.delta!==0||
        (scope==='over'||scope==='risk')&&scope===x.state)).sort((a,b)=>rank(a)-rank(b)||a.line-b.line);
    const x=rows.find(t=>api.key(t)===prefer)||rows[0];
    offset=x?Math.floor(rows.indexOf(x)/size)*size:0;
    select(x);
  }
  function jump(scope,lot='',prefer){
    $('#qdlot').value=lot;$('#qdscope').value=scope;$('#qdfind').value='';filter(prefer);
  }
  function select(x){
    active=x;controls();
    const field=(a,b)=>'<span title="'+esc(a)+' · '+esc(b)+'"><b>'+esc(a)+'</b><small>'+esc(b)+'</small></span>';
    $('#qdlist').innerHTML=rows.slice(offset,offset+size).map(t=>{
      const type=alert(t)?t.state:t.kind;
      return '<button class="qdrow" data-dkey="'+esc(api.key(t))+'" aria-pressed="'+(x===t)+'">'+field(t.lot,'L'+t.line)+field(t.sku,t.location||'未标库位')+
        '<span>'+fmt(t.take)+'</span><b>'+fmt(t.actual)+'</b><span class="qdtag '+type+'">'+api.labels[type]+'</span></button>';
    }).join('')||'<p>当前范围没有记录，请切换筛选条件。</p>';
    $('#qdrange').textContent=(rows.length?offset+1:0)+'–'+Math.min(offset+size,rows.length)+' / '+rows.length;
    if(!x){$('#qddetail').textContent='点上方统计数字可切换筛选范围。';$('#qdpeers').textContent='';return}
    const bin=audit.bins.get(x.line),linked=audit.byLine.get(x.line);
    const text=bin.state==='over'?'已填合计超过可用量 '+fmt(-bin.balance)+' 件，请核实各批记录。':
      bin.state==='risk'?'未填批次若再领 '+fmt(bin.unfilled)+' 件，预计还差 '+fmt(-bin.forecast)+' 件。':
      bin.pending?'另有 '+bin.pending+' 批未填，按计划领用后预计余 '+fmt(bin.forecast)+' 件。':
      '该行全部填完，按实领估算余 '+fmt(bin.balance)+' 件。';
    $('#qddetail').innerHTML='<div class="line"><strong>'+esc(x.sku)+'</strong><small>原表 L'+x.line+' · '+esc(x.location||'未标库位')+'</small></div>'+
      '<div class="qdproof '+bin.state+'"><b>初始可用 '+fmt(bin.available)+' 件　已填 '+fmt(bin.counted)+' 件</b><p>'+text+'</p></div>';
    $('#qdpeers').innerHTML=linked.map(t=>'<button data-dpeer="'+esc(api.key(t))+'" aria-pressed="'+(x===t)+'"><b>'+esc(t.lot)+'</b>'+
      '<span>应领 '+fmt(t.take)+'</span><strong>'+(t.actual===null?'未填':'实领 '+fmt(t.actual))+'</strong></button>').join('');
    $('#qdlabel').textContent='编辑 '+x.lot+' · L'+x.line+' 实领件数';
    $('#qdqty').value=x.actual??'';
  }
  function apply(){
    if(!active||busy||staged||!dirty)return;
    try{
      const k=api.key(active);counts.set(k,BoardReceipt.qty($('#qdqty').value));dirty=false;
      render(k);message('已更新 '+k+'，同一库存行涉及的批次已重新核算。');
    }catch(e){message(e.message)}
  }
  $('#qdplan').onclick=()=>view(false);
  $('#qdopen').onclick=()=>open();
  $('#trtab').onclick=async()=>{if(!audit)await open();showTrial()};
  $('#qdscope').onchange=$('#qdlot').onchange=$('#qdfind').oninput=()=>filter();
  $('#qdprev').onclick=()=>{if(offset){offset-=size;select(rows[offset])}};
  $('#qdnext').onclick=()=>{if(offset+size<rows.length){offset+=size;select(rows[offset])}};
  $('#qdlist').onclick=e=>{const b=e.target.closest('[data-dkey]');if(b)select(rows.find(x=>api.key(x)===b.dataset.dkey))};
  $('#qdpeers').onclick=e=>{const b=e.target.closest('[data-dpeer]');if(b)jump('all','',b.dataset.dpeer)};
  $('#qdstats').onclick=e=>{const b=e.target.closest('[data-dscope]');if(b)jump(b.dataset.dscope)};
  $('#qdlots').onclick=e=>{
    const b=e.target.closest('[data-dlot]');if(!b||b.disabled)return;
    const lot=b.dataset.dlot,limiter=audit.report.lots.find(j=>j.lot===lot)?.limiter;
    const row=limiter&&audit.report.rows.find(t=>t.lot===lot&&t.sku===limiter.sku&&t.kind==='short');
    jump('all',lot,row?api.key(row):undefined);
  };
  $('#qdqty').oninput=()=>{dirty=true;controls();message('请确认实领数量或撤销编辑。')};
  $('#qdqty').onkeydown=e=>{if(e.key==='Enter')apply()};
  $('#qdapply').onclick=apply;
  $('#qdundo').onclick=()=>{dirty=false;message();select(active)};
  $('#qdload').onclick=()=>$('#qdfile').click();
  $('#qdfile').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';
    if(!f||!audit||busy||staged||dirty)return;
    const token=++stamp;busy=true;controls();message('正在核对批次、库存行和排料校验码…');
    const plan=q,hash=id;
    try{
      BoardReceipt.checkSize(f.name,f.size);
      let incoming;
      if(/\.xlsx$/i.test(f.name)){
        const book=await BoardWorkbook.open(f.name,await f.arrayBuffer());
        if(!book.names.includes('分批回填'))throw Error('请使用跨批实领的“分批回填”工作表');
        incoming=api.fromSheet(plan,hash,await book.sheet('分批回填'));
      }else if(/\.json$/i.test(f.name))incoming=api.fromJSON(plan,hash,await f.text());
      else throw Error('只接受跨批实领 XLSX 或 JSON');
      if(token!==stamp)return;
      const s=api.check(plan,hash,incoming).report.summary;
      const changes=audit.report.rows.filter(t=>incoming.get(api.key(t))!==t.actual);
      const clearCount=changes.filter(t=>incoming.get(api.key(t))===null).length;
      staged=incoming;message();
      $('#qdchange').textContent=f.name+' · 将替换 '+changes.length+' 行，其中清空 '+clearCount+' 行。导入后已填 '+s.entered+' 行，超可用 '+s.over+' 行，预计不足 '+s.risk+' 行。';
    }catch(err){if(token===stamp)message(err.message+'。已保留当前记录。')}
    finally{if(token===stamp){busy=false;controls()}}
  };
  $('#qdcancel').onclick=()=>{staged=null;message('已保留当前记录。');controls()};
  $('#qdcommit').onclick=()=>{
    if(!staged)return;
    counts=staged;staged=null;simulated=false;
    $('#qdscope').value='all';$('#qdlot').value=$('#qdfind').value='';
    render();message('已采用回填。请核实异常，未执行出入库。');
  };
  function excel(blank){
    try{
      const bytes=BoardDraftExcel.dispatch(blank?api.check(q,id).report:audit.report),a=document.createElement('a');
      a.download=blank?'boarddelta-dispatch-template.xlsx':'boarddelta-dispatch.xlsx';
      a.href=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }catch(e){message(e.message)}
  }
  $('#qdblank').onclick=()=>excel(true);
  $('#qdexcel').onclick=()=>excel(false);
  $('#qdjson').onclick=()=>download('boarddelta-dispatch.json',api.archive(audit.report));
  return {clear,bind,open};
}
