'use strict';
function pairPanel($,esc,fmt,inspect){
  const api=BoardReplayPair,pageSize=5;
  const text=(id,value)=>$(id).textContent=value;
  const count=(n,unit)=>n==null?'—':fmt(n)+unit;
  let r=null,pos=0,items=[];
  function headline(){
    const {left:a,right:b,summary:s}=r;
    if(s.reason==='same')return '两份复盘相同';
    if(s.reason==='evidence')return '缺口相同，仓余核实状态不同';
    if(s.feasibilityChanged){
      if(b.feasible)return '从缺 '+fmt(a.missing)+' 件到可配 '+fmt(b.boards)+' 块';
      return '从可配 '+fmt(a.boards)+' 块到缺 '+fmt(b.missing)+' 件';
    }
    if(a.feasible&&b.feasible&&a.boards===b.boards&&a.transferred!==b.transferred){
      const diff=b.transferred-a.transferred;
      return '同样可配 '+fmt(a.boards)+' 块，调剂'+(diff>0?'多':'少')+' '+fmt(Math.abs(diff))+' 件';
    }
    if(s.reason==='offset')return '两档结论相同，单换一组条件会改变结果';
    if(s.reason==='observations')return fmt(s.count)+' 行实点发生变化';
    return fmt(s.changes)+' 条输入变化，保产可行性不变';
  }
  function card(tag){
    const isA=tag==='A',v=isA?r.left:r.right;
    const title=isA?'基准档':'对照档';
    const metric=(k,n)=>'<div><small>'+k+'</small><b>'+n+'</b></div>';
    $(isA?'leftCard':'rightCard').innerHTML='<div class="cardTop"><div><span>'+tag+'</span><b>'+title+'</b><small>'+v.caseId.slice(0,10)+'</small></div>'+
      '<button data-inspect="'+tag+'">查看原档 ↗</button></div><div class="cardData">'+
      '<div class="result '+(v.feasible?'isReady':'isShort')+'"><small>'+api.statusText[v.status]+'</small><strong>'+
        (v.feasible?'可配 '+fmt(v.boards)+' 块':'缺 '+fmt(v.missing)+' 件')+'</strong></div>'+
      metric('预计持有',count(v.held,' 件'))+metric('调剂',count(v.transferred,' 件'))+metric('补领',count(v.withdrawn,' 件'))+'</div>';
  }
  function evidence(){
    const {summary:s,cross}=r;
    text('proofTitle',cross.length?'交叉试算':'核对依据');
    text('proofLabel',cross.length?'整组替换 · 固定实点':'逐档重算');
    if(cross.length){
      const cell=t=>'<button aria-pressed="false" class="mx '+(t.feasible?'ok':'warn')+'" data-matrix="'+t.mode+'"><small>'+
        ({base:'基准 A',caps:'只换上限',stock:'只换复点',both:'对照 B'})[t.mode]+'</small><b>'+
        (t.feasible?'可配 '+fmt(t.boards)+' 块':'缺 '+fmt(t.missing)+' 件')+'</b><small>'+
        (t.feasible?'补领 '+fmt(t.withdrawn)+' 件':api.statusText[t.status])+'</small></button>';
      $('matrix').innerHTML='<div class="matrixGrid"><span>条件来源</span><span>A 档复点</span><span>B 档复点</span>'+
        '<span>A 档上限</span>'+cell(cross[0])+cell(cross[2])+'<span>B 档上限</span>'+cell(cross[1])+cell(cross[3])+'</div>';
      const note=!s.cap?'两份档案的调出上限相同，两行结果应一致。':!s.reserve?'两份档案的仓余复点相同，两列结果应一致。':'只有左上和右下是原档组合。';
      text('pairNote',note+' 点选结果可查看缺口计算。交叉组合仅供试算。');
    }else{
      const key=(k,n)=>'<div><span>'+k+'</span><b>'+fmt(n)+' 行</b></div>';
      $('matrix').innerHTML='<div class="countProof">'+key('批次实点变化',s.count)+key('调出上限或适用范围变化',s.cap)+key('仓余复点或适用范围变化',s.reserve)+'</div>';
      text('pairNote',s.reason==='same'?'两份输入一致，无需替换条件。':'实点变化可能让某批多出可调物料，或使某个库位无需复点。只有一档具备条件时，另一档显示“不适用”。');
    }
  }
  const value=v=>v===null?'—':typeof v==='number'?fmt(v):esc(v);
  function row(t,scope){
    let title='',subtitle='',x,y;
    if(scope==='changes'){
      title=api.names[t.kind]+' · '+(t.lot!==null?esc(t.lot)+' 批':'L'+t.line);
      subtitle=esc(t.sku)+' · L'+t.line+' · '+esc(t.location||'未标库位');
      x=api.quantity(t,true);y=api.quantity(t,false);
    }else if(scope==='steps'){
      title=(t.from===null?'仓余':esc(t.from)+' 批')+' → '+esc(t.to)+' 批';
      subtitle=esc(t.sku)+' · L'+t.line+(t.kind==='stock'?' · 补领':' · 调剂');
      x=t.before;y=t.after;
    }else if(scope==='lots'){
      title=esc(t.lot)+' 批';subtitle='目标 '+fmt(t.goalLeft)+' / '+fmt(t.goalRight)+' 块';
      x=t.left;y=t.right;
    }else{
      title=esc(t.sku);subtitle='仅纠偏后缺 '+fmt(t.gapLeft)+' / '+fmt(t.gapRight)+' 件';
      x=t.missingLeft;y=t.missingRight;
    }
    const delta=typeof x==='number'&&typeof y==='number'?y-x:null;
    return '<div class="pairRow"><span><b>'+title+'</b><small>'+subtitle+'</small></span><span>'+value(x)+'</span><b>'+value(y)+'</b><strong class="'+
      (delta===null?'':delta>0?'pos':delta<0?'neg':'')+'">'+(delta>0?'+':'')+value(delta)+'</strong></div>';
  }
  function render(){
    const mode=$('pairScope').value,q=$('pairFind').value.trim().toLowerCase();
    const labels={changes:'输入变化',steps:'路径',lots:'批次',materials:'料号'};
    const unit=mode==='lots'?'块':'件';
    items=r[mode].filter(t=>!q||[t.sku,t.lot,t.from,t.to,t.location,t.line?'L'+t.line:'',api.names[t.kind],t.kind==='stock'?'仓余':''].some(x=>x&&x.toLowerCase().includes(q)));
    const head='<div class="pairRow labels"><span>'+labels[mode]+'</span><span>A / '+unit+'</span><span>B / '+unit+'</span><span>差值</span></div>';
    $('pairList').innerHTML=head+(items.slice(pos,pos+pageSize).map(t=>row(t,mode)).join('')||'<p>当前筛选没有记录。</p>');
    text('pairRange',items.length?(pos+1)+'–'+Math.min(pos+pageSize,items.length)+' / '+items.length:'0 条');
    $('pairPages').hidden=items.length<=pageSize;
    $('pairPrev').disabled=pos===0;$('pairNext').disabled=pos+pageSize>=items.length;
    text('pairTip',({changes:'差值为 B 减 A。未复点与已确认的 0 件分开记录。不适用表示该档没有对应输入行。',
      steps:'用同一库存原行、来源和接收批次匹配路径。横线表示该档无可行方案。0 表示有方案但未使用此路径。',
      lots:'按各自实点重算保产后的可配板数。横线表示该档没有可行方案。',
      materials:'列出补料后仍未覆盖的件数。下方说明依次列出 A、B 仅靠批间纠偏时的缺口。'})[mode]);
  }
  function show(pair){
    r=pair.report;
    text('pairTitle',r.board.title+'   /   双档复盘 · '+r.summary.changes+' 条输入变化');
    text('pairHeadline',headline());
    card('A');card('B');
    text('pairReason',r.summary.explanation);
    text('pairId','对照编号 '+r.pairId.slice(0,12)+' · 原方案 '+r.proposalId.slice(0,12));
    evidence();
    $('pairScope').value='changes';$('pairFind').value='';pos=0;render();
  }
  $('matrix').onclick=e=>{
    const target=e.target.closest('[data-matrix]');if(!target)return;
    const v=r.cross.find(t=>t.mode===target.dataset.matrix);if(!v)return;
    for(const b of $('matrix').querySelectorAll('[data-matrix]'))b.setAttribute('aria-pressed',String(b===target));
    const type=v.mode==='base'||v.mode==='both'?'原档组合':'交叉试算';
    const detail=v.status==='check'?'尚未复点的仓余仍可能补齐。':v.feasible?'预计需调剂 '+fmt(v.transferred)+' 件。':'即使未核实的余量都可用，仍缺 '+fmt(v.bestMissing)+' 件。';
    text('pairNote',type+' · '+v.caps+' 档上限、'+v.stock+' 档复点。仅靠纠偏缺 '+fmt(v.gap)+' 件，已核实仓余可覆盖 '+fmt(v.gap-v.missing)+' 件，仍缺 '+fmt(v.missing)+' 件。'+detail);
  };
  $('pairCards').onclick=e=>{const b=e.target.closest('[data-inspect]');if(b)inspect(b.dataset.inspect)};
  $('pairScope').onchange=()=>{pos=0;$('pairFind').value='';render()};
  $('pairFind').oninput=()=>{pos=0;render()};
  $('pairPrev').onclick=()=>{if(pos){pos-=pageSize;render()}};
  $('pairNext').onclick=()=>{if(pos+pageSize<items.length){pos+=pageSize;render()}};
  return {show};
}
