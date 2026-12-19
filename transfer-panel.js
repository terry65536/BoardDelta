'use strict';
function transferPanel($,esc,download,trace,refreshParent){
  const api=BoardTransfer,fmt=n=>n==null?'—':n.toLocaleString('en-US'),key=BoardDispatch.key;
  const size=4;
  let strategy='sequence',alternative=null,sequence=null;
  let q=null,audit=null,r=null,checks=new Map(),selected=null,staged=null,rows=[];
  let offset=0,step=0,dirty=false,busy=false,verified=false,stamp=0;
  let minima=new Map(),visibleCount=0;
  let joint=false,inventory=new Map();
  const shelf=shelfPanel($,esc,fmt,(line,n)=>{
    if(n===null)inventory.delete(line);else inventory.set(line,n);
    message();render(selected&&key(selected),line);
  },controls);
  function invalidateShelf(){
    if(inventory.size)message('保底或余料复点已修改。请重新核实各库存行的仓余。');
    inventory=new Map();joint=false;shelf.clear();
  }
  const guard=protectPanel($,esc,fmt,(lot,n)=>{
    if(n===null)minima.delete(lot);else minima.set(lot,n);
    strategy='capacity';step=0;message();invalidateShelf();render(selected&&key(selected));
  },controls);
  const post=reconcilePanel($,esc,download,refreshParent,message);
  const locked=()=>post.locked()||dirty||busy||!!staged||guard.editing()||shelf.editing();
  function message(text=''){$('#trmessage').textContent=text;$('#trmessage').hidden=!text}
  function controls(){
    const lock=locked();
    $('#acopen').hidden=!BoardReconcile.ready(r);$('#acopen').disabled=lock;
    $('#sfbase').disabled=$('#sfjoin').disabled=lock;
    $('#trwork').hidden=!r||r.summary.blocked;
    $('#trwork').inert=busy||!!staged;
    $('#trblocked').hidden=!r?.summary.blocked;
    $('#trpreview').hidden=!staged;
    $('#trload').disabled=$('#trsave').disabled=$('#trexcel').disabled=lock||!r||r.summary.blocked;
    $('#trform').hidden=!selected;
    $('#trundo').hidden=!dirty;
    $('#trapply').disabled=!dirty;$('#trtrace').disabled=lock;
    for(const k of ['filter','sources','pages'])$('#tr'+k).inert=lock;
    $('#trright').inert=lock;
    guard.controls(dirty||busy||!!staged);
    $('#trseq').disabled=lock||!!minima.size;$('#trbest').disabled=lock;
    refreshParent();
  }
  function clear(){
    post.clear();shelf.clear();joint=false;inventory=new Map();
    guard.clear();minima=new Map();visibleCount=0;
    strategy='sequence';alternative=sequence=null;
    stamp++;q=audit=r=selected=staged=null;dirty=busy=verified=false;
    checks=new Map();rows=[];step=offset=0;
    $('#trview').hidden=true;$('#trqty').value=$('#trfind').value=$('#trfile').value='';
    $('#trscope').value='all';
    for(const k of ['title','key','sources','stats','lots','reason','change','moves','info','label','caption','progress','diff','proof','trade'])$('#tr'+k).textContent='';
    message();
  }
  function show(plan,current,example,demo){
    if(['reconcile','balance','shelf'].includes(demo))strategy='capacity';
    if(demo==='shelf'||demo==='reconcile'){
      ({checks,minima}=BoardShelf.demo());joint=verified=true;inventory=new Map();
      if(demo==='reconcile')inventory.set(2,1);
    }
    q=plan;audit=current;
    $('#trview').hidden=false;
    $('#trtitle').textContent=(example?'模拟实领 · ':'')+BoardQueue.modes[q.mode]+' · 已分配 '+fmt(q.summary.boards)+' 块';
    $('#trkey').textContent='排料 '+audit.report.planId.slice(0,12)+' · '+fmt(q.summary.deferred)+' 块待配，另计';
    render(selected&&key(selected));
    if(demo==='reconcile')post.open(q,audit,r,true);
  }
  $('#acopen').onclick=()=>{if(!locked()&&BoardReconcile.ready(r))post.open(q,audit,r,false)};
  function render(prefer,line){
    alternative=api.build(q,audit,checks,'capacity',minima,joint?inventory:undefined).report;
    sequence=null;
    active(prefer,line);
  }
  function chooseShelf(value){
    if(locked()||joint===value||!r?.verifiedGaps?.length)return;
    joint=value;verified=true;step=0;message();render(selected&&key(selected));
  }
  $('#sfbase').onclick=()=>chooseShelf(false);
  $('#sfjoin').onclick=()=>chooseShelf(true);
  function active(prefer,line){
    r=strategy==='capacity'?alternative:(sequence??=api.build(q,audit,checks).report);
    const s=r.summary;
    if(s.blocked){
      $('#trreason').textContent='还有 '+s.pending+' 条实领未填，'+s.over+' 个库存行超可用。核实后再试算，未填不能按零处理。';
      controls();return;
    }
    $('#sfnav').hidden=!r.verifiedGaps?.length;
    $('#sfbase').setAttribute('aria-pressed',String(!joint));
    $('#sfjoin').setAttribute('aria-pressed',String(joint));
    $('#sfcontext').textContent=joint?'只补足急单保底。仅用已复点的批次余料和原库位仓余。':
      inventory.size?'保留 '+inventory.size+' 行仓余复点。修改保底或批次余料将重置仓余。':'调剂仍有缺口，可另行复点原库位仓余。';
    $('#sfview').hidden=!joint;
    $('#trstats').hidden=$('#trgrid').hidden=$('#pf').hidden=joint;
    if(joint){
      $('#trcompare').hidden=true;
      $('#trhint').textContent='仅供试算，未扣账。补领来源数字为已核实可用件数。保存复点可同时保留保底要求与仓余。';
      $('#trexcel').textContent='导出急单补领表';
      shelf.draw(r,line);controls();return;
    }
    guard.draw(r);
    $('#trhint').textContent=(strategy==='capacity'?'板数优先，板数相同则少调件，再按原顺序。':'按排料顺序试算。')+'仅在同一库存行内调剂。修改实领、改变方案或关闭前请保存复点。';
    $('#trexcel').textContent=r.protection?'导出急单保底表':strategy==='capacity'?'导出板数优先对比表':'导出调剂对比表';
    const stat=(title,value,aside,cls)=>'<div class="'+cls+'"><small>'+title+'</small><b>'+fmt(value)+' <em>/ '+fmt(s.boards)+' 块</em></b><small>'+aside+'</small></div>';
    $('#trstats').innerHTML=stat('当前实领可配',s.current,'原实领 '+fmt(s.counted)+' 件','')+
      stat('账面试算',s.estimate,s.estimate===null?'未达保底':'假设可调 '+fmt(s.estimateQty)+' 件','trassume')+
      stat('按复点试算',s.verified,s.verified===null?'未达保底':'拟调 '+fmt(s.verifiedQty)+' 件 · 可多配 '+fmt(s.verified-s.current)+' 块','trchecked');
    $('#trprogress').textContent='已复点 '+s.checked+' / '+s.candidates+' 行';
    $('#trempty').hidden=!!s.candidates;$('#tredit').hidden=!s.candidates;
    if(!s.candidates)$('#trempty').textContent=s.current===s.boards?'全部已分配批次均可配齐，无需为增加板数调剂。':
      '缺料批次没有同一库存原行的净多领来源。请回到跨批实领核对缺口。';
    filter(prefer);moves();
  }
  function filter(prefer){
    const scope=$('#trscope').value,term=$('#trfind').value.trim().toLowerCase();
    rows=r.sources.filter(x=>(scope==='all'||(scope==='open')===(x.verified===null))&&
      (!term||[x.lot,'L'+x.line,x.sku,x.location,x.mpn].some(t=>t&&t.toLowerCase().includes(term))));
    const row=rows.find(x=>key(x)===prefer)||rows[0];
    offset=row?Math.floor(rows.indexOf(row)/size)*size:0;
    select(row);
  }
  function select(x){
    selected=x;
    $('#trsources').innerHTML=rows.slice(offset,offset+size).map(t=>'<button data-trkey="'+esc(key(t))+'" aria-pressed="'+(x===t)+'">'+
      '<span><b>'+esc(t.sku)+'</b><small>'+esc(t.lot)+' · '+esc(t.location||'未标库位')+' · L'+t.line+'</small></span>'+
      '<span>上限 '+fmt(t.limit)+' 件</span><strong>'+(t.verified===null?'未复点':'可调 '+fmt(t.verified)+' 件')+'</strong></button>').join('')||'<p>当前筛选下无来源。</p>';
    $('#trpages').hidden=rows.length<=size;$('#trprev').disabled=offset===0;$('#trnext').disabled=offset+size>=rows.length;
    $('#trrange').textContent=(offset+1)+'–'+Math.min(offset+size,rows.length)+' / '+rows.length;
    if(x){
      $('#trlabel').textContent=x.lot+' 可调件数';
      $('#trinfo').textContent=x.sku+'　应领 '+fmt(x.take)+' 件，实领 '+fmt(x.actual)+' 件。本行最多调出 '+fmt(x.limit)+' 件。';
      $('#trqty').value=x.verified??'';
    }
    controls();
  }
  function switchTo(next){
    if(locked()||!r||r.summary.blocked||strategy===next||minima.size)return;
    strategy=next;step=0;message();active(selected&&key(selected));
  }
  $('#trseq').onclick=()=>switchTo('sequence');
  $('#trbest').onclick=()=>switchTo('capacity');
  function compare(){
    const kind=verified?'verified':'estimate',base=verified?'sequenceVerified':'sequenceEstimate';
    const s=alternative.summary,c=alternative.comparison[kind],change=s[kind]-c.sequence,saving=c.sequenceQty-s[kind+'Qty'];
    function option(sel,chosen,title,n,qty){
      const b=$(sel);b.setAttribute('aria-pressed',String(chosen));
      b.innerHTML='<span>'+title+'</span><b>'+fmt(n)+' 块 <small>调 '+fmt(qty)+' 件</small></b>'+
        '<i aria-hidden="true"><em style="width:'+100*n/s.boards+'%"></em></i>';
    }
    option('#trseq',strategy==='sequence','按原顺序',c.sequence,c.sequenceQty);
    option('#trbest',strategy==='capacity','板数优先',s[kind],s[kind+'Qty']);
    const diff=change?'可多配 '+fmt(change)+' 块':saving?'可少调 '+fmt(saving)+' 件':'两种策略产量相同';
    $('#trdiff').textContent=(verified?'复点对比':'账面对比')+' · '+diff;
    const empty=verified&&!s.checked&&s.candidates;
    $('#trproof').className=c.optimal?'':'trlimited';
    $('#trproof').textContent=empty?'待复点':c.optimal?'板数优先已证最优':'未证最优 · 上界 '+fmt(c.upper)+' 块';
    const shift=alternative.lots.filter(j=>j.pick&&j[kind]!==j[base]);
    const list=shift.slice(0,5).map(j=>j.lot+' 批 '+fmt(j[base])+' → '+fmt(j[kind])+' 块').join('，');
    $('#trtrade').textContent=empty?'请填入复点数量。账面假设中的余料不会自动计为可调。':
      shift.length?'改用板数优先后，'+list+(shift.length>5?' 等 '+shift.length+' 批有变化':'')+'。':
      '先比较总板数，再比较调剂件数。同分时优先满足排在前面的批次。';
    $('#trcaption').textContent=(strategy==='capacity'?'板数优先':'按原顺序')+' · '+(verified?
      '只计已复点的余料，按下列顺序接续试算。':'假设候选余料均可用，未采用复点限制。');
  }
  function moves(){
    const gaps=r.protection?guard.show(verified):[];
    if(!r.protection){$('#trheadline').textContent='调剂建议';compare()}
    const list=gaps.length?gaps:verified?r.verifiedMoves:r.estimateMoves;
    visibleCount=list.length;
    if(step>=visibleCount)step=0;
    $('#trrough').setAttribute('aria-pressed',String(!verified));
    $('#trreal').setAttribute('aria-pressed',String(verified));

    const side=(lot,from,to)=>'<span><b>'+esc(lot)+'</b><small>'+fmt(from)+' → '+fmt(to)+' 件</small></span>';
    const empty=verified&&r.sources.length&&!checks.size?'请先在“多领余料复点”中填写实际可调数量。':'当前没有可以增加可配板数的调剂建议。';
    const m=list[step];
    $('#trmoves').className=gaps.length?'pfblocked':'';
    if(gaps.length)guard.gap(m);
    else $('#trmoves').innerHTML=m?'<div class="trmaterial"><b>'+esc(m.sku)+'</b><small>'+esc(m.location||'未标库位')+' · 库存 L'+m.line+'</small></div>'+
      '<div class="trpath">'+side(m.from,m.fromBefore,m.fromAfter)+'<strong>调出 '+fmt(m.qty)+' 件<i aria-hidden="true"></i></strong>'+
      side(m.to,m.toBefore,m.toAfter)+'</div>':'<p>'+empty+'</p>';
    $('#trmpages').hidden=list.length<=1;$('#trmprev').disabled=step===0;$('#trmnext').disabled=step+1>=list.length;
    $('#trmrange').textContent=(gaps.length?'缺料 ':'建议 ')+(step+1)+' / '+list.length;
    if(r.protection)return;
    if(strategy==='capacity'){
      $('#trlots').innerHTML='<div class="trlot trboth"><span>批次</span><span>当前</span><span>原顺序</span><span>板数优先</span></div>'+
        r.lots.filter(j=>j.pick).map(j=>{
          const after=verified?j.verified:j.estimate,prev=verified?j.sequenceVerified:j.sequenceEstimate;
          const delta=after-prev,mark=delta?'<em>'+(delta>0?'+':'')+fmt(delta)+'</em>':'';
          return '<div class="trlot trboth '+(delta>0?'trgain':delta<0?'trcost':'')+'"><b>'+esc(j.lot)+'</b><span>'+fmt(j.current)+'</span><span>'+fmt(prev)+'</span><b>'+fmt(after)+mark+'</b></div>';
        }).join('');
      return;
    }
    $('#trlots').innerHTML='<div class="trlot"><span>批次</span><span>当前可配</span><span>试算可配</span><span>增加</span></div>'+
      r.lots.filter(j=>j.pick).map(j=>{
        const after=verified?j.verified:j.estimate,plus=after-j.current;
        return '<div class="trlot '+(plus?'trgain':'')+'"><b>'+esc(j.lot)+'</b><span>'+fmt(j.current)+'</span><b>'+fmt(after)+'</b><b>'+(plus?'+'+fmt(plus):'—')+'</b></div>';
      }).join('');
  }
  function apply(){
    if(!selected||!dirty||busy||staged)return;
    const x=selected,n=$('#trqty').value;
    if(n!==''&&(!/^\d{1,9}$/.test(n)||Number(n)>x.limit)){message('本行可调数量须在 0 至 '+x.limit+' 件之间，尚未复点请留空。');return}
    if(n==='')checks.delete(key(x));else checks.set(key(x),Number(n));
    dirty=false;verified=true;step=0;message('已更新复点试算。原始实领数量保持不变。');invalidateShelf();render(key(x));
  }
  $('#trback').onclick=()=>{
    const t=audit.report.rows.find(x=>x.state==='over')||audit.report.rows.find(x=>x.actual===null);
    trace(t?key(t):undefined);
  };
  $('#trtrace').onclick=()=>{if(selected&&!locked())trace(key(selected))};
  $('#trrough').onclick=()=>{verified=false;step=0;moves()};
  $('#trreal').onclick=()=>{verified=true;step=0;moves()};
  $('#trmprev').onclick=()=>{if(step>0){step--;moves()}};
  $('#trmnext').onclick=()=>{if(step+1<visibleCount){step++;moves()}};
  $('#trmoves').onclick=e=>{
    if(e.target.id!=='pfsource'||locked())return;
    const item=(verified?r.verifiedGaps:r.estimateGaps)[step];
    $('#trscope').value='all';$('#trfind').value=item.sku;
    filter(key(r.sources.find(s=>s.sku===item.sku)));
    $('#trqty').focus();
  };
  $('#trsources').onclick=e=>{const b=e.target.closest('[data-trkey]');if(b&&!locked())select(rows.find(t=>key(t)===b.dataset.trkey))};
  $('#trfind').oninput=$('#trscope').onchange=()=>filter();
  $('#trprev').onclick=()=>{if(offset){offset-=size;select(rows[offset])}};
  $('#trnext').onclick=()=>{if(offset+size<rows.length){offset+=size;select(rows[offset])}};
  $('#trqty').oninput=()=>{dirty=true;message();controls()};
  $('#trqty').onkeydown=e=>{if(e.key==='Enter')apply()};
  $('#trapply').onclick=apply;
  $('#trundo').onclick=()=>{dirty=false;message();select(selected)};
  $('#trsave').onclick=()=>{
    const obj=api.archive(audit,checks,minima,joint||inventory.size?inventory:undefined);
    if(new Blob([JSON.stringify(obj,null,2)]).size>67108864){message('复点文件超过 64 MiB，请导出对比表留档。');return}
    download('boarddelta-transfer-checks.json',obj);
  };
  $('#trload').onclick=()=>$('#trfile').click();
  $('#trfile').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f||locked()||!r)return;
    const token=++stamp;busy=true;controls();message('正在比对排料和全部实领数量…');
    try{
      if(!/\.json$/i.test(f.name)||f.size>67108864)throw Error('请使用 64 MiB 以内的复点 JSON');
      const json=await f.text();if(token!==stamp)return;
      staged=api.session(q,audit,json);message();
      const wanted=[...staged.minima].map(([k,n])=>k+' 批 ≥ '+fmt(n)+' 块').join('，');
      $('#trchange').textContent=f.name+' · 排料与实领一致。将用 '+staged.checks.size+' 行复点替换当前 '+checks.size+' 行。'+
        (wanted?'同时恢复保底要求，'+wanted+'。':minima.size?'此文件不含保底，采用后将解除当前全部保底。':'');
      if(staged.shelfChecks)$('#trchange').textContent+=' 同时载入 '+staged.shelfChecks.size+' 行仓余复点，打开补领试算。';
      else if(inventory.size)$('#trchange').textContent+=' 旧文件不含仓余，采用后将清空当前仓余复点。';
    }catch(e){if(token===stamp)message(e.message+'。原复点已保留。')}
    finally{if(token===stamp){busy=false;controls()}}
  };
  $('#trcancel').onclick=()=>{staged=null;message('已保留当前复点。');controls()};
  $('#trcommit').onclick=()=>{
    if(!staged)return;
    checks=staged.checks;minima=staged.minima;if(minima.size)strategy='capacity';
    shelf.clear();joint=!!staged.shelfChecks;inventory=staged.shelfChecks||new Map();
    staged=null;verified=true;step=0;
    $('#trfind').value='';$('#trscope').value='all';render();message('复点已恢复。原实领保持不变。');
  };
  $('#trexcel').onclick=()=>{
    try{
      const bytes=BoardDraftExcel.transfer(r),a=document.createElement('a');
      a.download='boarddelta-transfer.xlsx';
      a.href=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }catch(e){message(e.message)}
  };
  return {locked,show,clear};
}
