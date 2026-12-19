'use strict';
function rescuePanel($,esc,download,back){
  const api=BoardRescue,fmt=n=>n==null?'—':n.toLocaleString('en-US'),size=3;
  let proposal=null,core=null,r=null,run=null,checks=new Map(),dirty=false,busy=false,stage=null,generation=0,pos=0;
  const put=(id,s)=>$('#rs'+id).textContent=s;
  const message=(s='')=>{put('msg',s);$('#rsmsg').hidden=!s};
  function controls(){
    const lock=dirty||busy||!!stage;
    for(const id of ['back','load','save','excel','export','line','compare'])$('#rs'+id).disabled=lock;
    $('#rswork').inert=busy||!!stage;
    $('#rsstage').hidden=!stage;$('#rsset').disabled=$('#rsundo').hidden=!dirty;
    $('#rsprev').disabled=lock||pos===0;$('#rsnext').disabled=lock||pos+size>=(run?.report.steps.length||0);
  }
  function clear(){
    generation++;proposal=core=r=run=stage=null;dirty=busy=false;pos=0;checks=new Map();
    $('#rsjump').hidden=$('#rsentry').hidden=$('#rsview').hidden=true;
    for(const id of ['id','change','status','reason','stats','progress','line','math','max','gaps','lots','moves','steps','range','note'])put(id,'');
    $('#rsqty').value=$('#rsfile').value='';message();controls();
  }
  function bind(next,observed,model){
    if(core===next)return;
    const reset=!!checks.size;
    clear();
    if(!api.eligible(next.report))return;
    core=next;r=observed;proposal=model;
    $('#rsjump').hidden=$('#rsentry').hidden=false;
    if(reset)message('调出上限已变，请重新核实仓余。');
  }
  function open(){
    if(!core)return;
    try{
      if(!run)run=api.analyze(core,r,checks);
      draw();$('#fxview').hidden=true;$('#rsview').hidden=false;
    }catch(err){$('#fxerror').hidden=false;$('#fxerror').textContent=err.message}
  }
  const metric=(label,n,unit)=>'<div><small>'+label+'</small><b>'+fmt(n)+' <em>'+unit+'</em></b></div>';
  function select(){
    const t=run.report.rows.find(x=>String(x.line)===$('#rsline').value);
    $('#rsedit').hidden=!t;$('#rsempty').hidden=!!t;
    if(t){
      $('#rsmath').innerHTML=metric('初始可用',t.available,'件')+metric('各批实点',t.count,'件')+metric('账面仓余',t.balance,'件');
      $('#rsqty').value=t.checked??'';put('max','/ '+fmt(t.balance)+' 件');
    }
    dirty=false;controls();
  }
  function steps(){
    const list=run.report.steps;
    $('#rssteps').innerHTML=list.slice(pos,pos+size).map(t=>'<div class="rs'+t.kind+'"><div class="line"><b>'+
      (t.kind==='stock'?'仓余':esc(t.from)+' 批')+' → '+esc(t.to)+' 批</b><strong>'+fmt(t.qty)+' 件</strong></div><p>'+
      esc(t.sku)+' · '+esc(t.location||'未标库位')+' · L'+t.line+'</p><small>步骤 '+t.step+'　来源 '+fmt(t.fromBefore)+' → '+fmt(t.fromAfter)+
      ' 件　接收方 '+fmt(t.toBefore)+' → '+fmt(t.toAfter)+' 件</small></div>').join('')||
      '<p>缺口尚未全部覆盖，暂不列出步骤。</p>';
    $('#rspages').hidden=list.length<=size;
    put('range',(pos+1)+'–'+Math.min(pos+size,list.length)+' / '+list.length);controls();
  }
  function draw(){
    const {status,summary:s,lots,rows,materials}=run.report;
    put('id','方案 '+r.proposalId.slice(0,10)+' · 调低上限 '+s.limited+' 行');
    $('#rshero').className='rs'+status;
    put('status',s.feasible?'各批均可达标，最少补领 '+fmt(s.withdrawn)+' 件':
      status==='check'?'需复点仓余，仍缺 '+fmt(s.missing)+' 件':'可用量不足，仍缺 '+fmt(s.missing)+' 件');
    put('reason',s.feasible?'可配板数从 '+fmt(s.current)+' 块增至 '+fmt(s.projected)+' 块，各批均不减配。':
      status==='check'?'按账面余量有机会补齐。只有本次核实的仓余才能用于试算。':
      '即使未核实的账面仓余全部可用，仍有 '+fmt(s.bestMissing)+' 件未覆盖。');
    $('#rsstats').innerHTML=metric('当前可配',s.current,'块')+metric('保产目标',s.goal,'块')+metric('本次预计',s.projected,'块');
    put('progress','已复点 '+s.checked+' / '+s.lines+' 行');
    const last=$('#rsline').value;
    $('#rsline').innerHTML=rows.map(t=>'<option value="'+t.line+'">'+esc(t.sku)+' · '+esc(t.location)+' · L'+t.line+
      '　'+(t.checked===null?'未复点':'核实 '+fmt(t.checked)+' 件')+'</option>').join('');
    if(rows.some(t=>String(t.line)===last))$('#rsline').value=last;
    $('#rsgaps').innerHTML='<div><span>料号</span><span>纠偏后缺</span><span>已覆盖</span><span>仍缺</span></div>'+
      materials.filter(t=>t.gap>0).map(t=>'<div><b>'+esc(t.sku)+'</b><span>'+fmt(t.gap)+'</span><span>'+fmt(t.covered)+'</span><b>'+fmt(t.missing)+'</b></div>').join('');
    $('#rslots').innerHTML='<div><span>批次</span><span>当前</span><span>恢复试算</span><span>保产目标</span><span>本次预计</span></div>'+
      lots.map(t=>'<div class="'+(t.projected>t.count?'rsgain':t.restore!==null&&t.restore<t.count?'rsretain':'')+'"><b>'+esc(t.lot)+'</b><span>'+fmt(t.count)+
      '</span><span>'+fmt(t.restore)+'</span><span>'+fmt(t.goal)+'</span><b>'+fmt(t.projected)+'</b></div>').join('');
    put('moves',s.feasible?'调剂 '+fmt(s.transferred)+' 件 · 补领 '+fmt(s.withdrawn)+' 件':'待补齐');
    put('note',s.feasible?'各批持有量由 '+fmt(s.count)+' 件增至 '+fmt(s.finalCount)+' 件，与原试算数量仍有 '+fmt(s.remaining)+' 行差异。':
      '仅考虑合计抵消且库位明确的库存行。合计不符的 '+fmt(s.excluded)+' 行需另行核查。');
    pos=0;select();steps();
  }
  function apply(){
    if(!dirty||!run||stage||busy)return;
    const raw=$('#rsqty').value,line=Number($('#rsline').value),x=run.report.rows.find(t=>t.line===line);
    if(!x)return;
    if(raw!==''&&(!/^\d{1,9}$/.test(raw)||+raw>x.balance)){message('请输入 0 至 '+fmt(x.balance)+' 的整数，未核实留空。');return}
    const next=new Map(checks);if(raw==='')next.delete(line);else next.set(line,+raw);
    try{run=api.analyze(core,r,next);checks=next;draw();message()}catch(err){message(err.message)}
  }
  function close(toBase){
    if(dirty||busy||stage)return;
    $('#rsview').hidden=true;message();
    if(toBase)back();else $('#fxview').hidden=false;
  }
  $('#rsback').onclick=()=>close(true);$('#rscompare').onclick=()=>close(false);
  $('#rsline').onchange=()=>{message();select()};
  $('#rsqty').oninput=()=>{dirty=true;message();controls()};
  $('#rsqty').onkeydown=e=>{if(e.key==='Enter')apply()};
  $('#rsset').onclick=apply;$('#rsundo').onclick=()=>{message();select()};
  $('#rsprev').onclick=()=>{if(pos){pos-=size;steps()}};
  $('#rsnext').onclick=()=>{if(pos+size<run.report.steps.length){pos+=size;steps()}};
  $('#rssave').onclick=()=>{
    if(new Blob([JSON.stringify(run.archive,null,2)]).size>67108864){message('复点 JSON 超过 64 MiB，请分批核对。');return}
    download('boarddelta-reserves.json',run.archive);
  };
  $('#rsexport').onclick=async()=>{
    if(!run||!proposal||dirty||busy||stage)return;
    const id=generation;
    busy=true;controls();message('正在独立重算原方案和保产结果…');
    try{
      const doc=await BoardReplay.webSave(proposal,run);if(id!==generation)return;
      const html=BoardReplay.page(BoardReplayTemplate,doc),a=document.createElement('a');
      a.download='boarddelta-replay.html';
      a.href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
      message('已核对复盘数据。下载的 HTML 可直接离线打开，包含库存和批次记录。');
    }catch(e){if(id===generation)message(e.message)}
    finally{if(id===generation){busy=false;controls()}}
  };
  $('#rsexcel').onclick=()=>{
    try{
      const data=BoardDraftExcel.rescue(run.report),a=document.createElement('a');
      a.download='boarddelta-rescue.xlsx';
      a.href=URL.createObjectURL(new Blob([data],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }catch(e){message(e.message)}
  };
  $('#rsload').onclick=()=>$('#rsfile').click();
  $('#rsfile').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f||!core||busy||dirty||stage)return;
    busy=true;controls();message('正在核对原方案、实点记录和调出上限…');
    const id=generation;
    try{
      if(!/\.json$/i.test(f.name)||f.size>67108864)throw Error('请选择不超过 64 MiB 的保产复点 JSON');
      const text=await f.text();if(id!==generation)return;
      const vals=api.restore(core.report,text),next=api.analyze(core,r,vals),s=next.report.summary;
      const changes=next.report.rows.filter((t,i)=>t.checked!==run.report.rows[i].checked).length;
      put('change',f.name+' · 将改变 '+changes+' 行，复点 '+s.checked+' / '+s.lines+' 行。'+
        (s.feasible?'预计可配 '+fmt(s.projected)+' 块。':'仍缺 '+fmt(s.missing)+' 件。'));
      stage={vals,next};message();
    }catch(err){if(id===generation)message(err.message+'。当前复点已保留。')}
    finally{if(id===generation){busy=false;controls()}}
  };
  $('#rscancel').onclick=()=>{stage=null;controls();message('已保留当前复点。')};
  $('#rsuse').onclick=()=>{if(stage){checks=stage.vals;run=stage.next;stage=null;draw();message('已恢复保产复点，仅更新本页试算。')}};
  return {clear,bind,open};
}
