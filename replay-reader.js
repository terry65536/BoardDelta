'use strict';
(()=>{
  const $=id=>document.getElementById(id),api=BoardReplay,fmt=n=>n==null?'—':n.toLocaleString('en-US');
  const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
  const phases={initial:'原调剂',restore:'恢复试算',rescue:'保产补料'};
  let data=null,book=null,r=null,selected='',pos=0,version=0;
  const perPage=7;
  function alertText(s=''){$('alert').hidden=!s;$('alert').textContent=s}
  function download(name,bytes,type){
    const url=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement('a');
    a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  function draw(){
    const s=r.summary,feasible=s.feasible;
    $('case').hidden=false;$('empty').hidden=true;
    $('source').textContent=r.board.title+'   /   '+r.lots.length+' 批 · '+fmt(s.lines)+' 行实点';
    $('headline').textContent=feasible?'补领 '+fmt(s.withdrawn)+' 件，'+r.lots.length+' 批均可达到板数目标':
      r.status==='check'?'仓余尚待复点，仍缺 '+fmt(s.missing)+' 件':'当前限制下仍缺 '+fmt(s.missing)+' 件';
    $('reference').innerHTML=r.stages.slice(0,3).map(x=>'<div><span>'+x.name+'</span><strong>'+fmt(x.boards)+' <em>块</em></strong><small>'+fmt(x.qty)+' 件</small></div>').join('');
    $('options').innerHTML=r.stages.slice(3).map(x=>'<div class="'+(x.boards===null?'hold':'')+'"><span>'+x.name+'</span><strong>'+fmt(x.boards)+' <em>块</em></strong><small>'+fmt(x.qty)+' 件</small></div>').join('');
    $('summary').className=feasible?'':'hold';
    const diff=s.differences?'实点有 '+fmt(s.differences)+' 行与原试算不同。':'';
    $('summary').textContent=diff+(feasible?'保产方案预计调剂 '+fmt(s.transferred)+' 件，补领 '+fmt(s.withdrawn)+' 件，仍有 '+fmt(s.remaining)+' 行数量差异。':
      r.status==='check'?'未复点的账面余量不能直接用于补料。':'没有完整的保产方案，不列部分步骤。');
    $('proof').textContent='复盘编号 '+r.caseId.slice(0,12)+' · 原方案 '+r.proposalId.slice(0,12);
    $('lot').innerHTML='<option value="">全部批次</option>'+r.lots.map(t=>'<option>'+esc(t.lot)+'</option>').join('');
    const first=r.lots.find(t=>t.count<t.target)||r.lots[0];
    focus(first.lot);reset();
  }
  function focus(lot){
    selected=lot;
    const j=r.lots.find(t=>t.lot===lot);
    $('lots').innerHTML=r.lots.map(t=>'<button class="lot" data-id="'+esc(t.lot)+'" aria-pressed="'+(t.lot===lot)+'"><b>'+esc(t.lot)+'</b><span>'+fmt(t.before)+'</span><span>'+fmt(t.target)+'</span><span class="'+
      (t.count<t.target?'neg':'')+'">'+fmt(t.count)+'</span><span class="'+(t.restore!==null&&t.restore<t.count?'neg':'')+'">'+fmt(t.restore)+'</span><span>'+fmt(t.projected)+'</span></button>').join('');
    $('who').textContent=j.lot+' 批 · 数量依据';
    const explain=j.restore!==null&&j.restore<j.count?'恢复试算会少配 '+fmt(j.count-j.restore)+' 块。':
      j.count<j.target?'当前比原试算少配 '+fmt(j.target-j.count)+' 块。':'已达到原试算板数。';
    const post=j.projected===null?'保产方案仍有缺口。':'保产后预计可配 '+fmt(j.projected)+' 块。';
    const issues=r.rows.filter(t=>t.lot===lot&&(t.diff||t.remaining));
    const steps=r.steps.filter(t=>t.to===lot||t.from===lot);
    const stepName=t=>t.from===null?'仓余':esc(t.from)+' 批';
    $('detail').innerHTML='<p>'+explain+post+'</p>'+issues.slice(0,2).map(t=>'<div><b>'+esc(t.sku)+' · L'+t.line+'</b><small>原试算 '+fmt(t.target)+' 件，实点 '+fmt(t.count)+' 件，保产后 '+fmt(t.final)+' 件</small></div>').join('')+
      (steps.length?'<div>'+steps.slice(0,4).map(t=>'<small>'+phases[t.phase]+' · '+esc(t.sku)+'　'+stepName(t)+' → '+esc(t.to)+' 批 '+fmt(t.qty)+' 件</small>').join('')+'</div>':'')+
      (issues.length>2||steps.length>4?'<small>此处只列部分记录，完整数据见逐行核对。</small>':'');
  }
  function reset(){
    $('scope').value='differences';$('lot').value='';$('find').value='';pos=0;render();
  }
  function render(){
    const scope=$('scope').value;
    $('lot').disabled=scope==='stock';
    if($('lot').disabled)$('lot').value='';
    const lot=$('lot').value,term=$('find').value.trim().toLowerCase();
    const items=(scope==='differences'?r.rows.filter(t=>t.diff):scope==='remaining'?r.rows.filter(t=>t.remaining):r[scope]).filter(t=>
      (!lot||t.lot===lot||t.from===lot||t.to===lot)&&(!term||[t.sku,t.location,'L'+t.line].some(v=>v&&v.toLowerCase().includes(term))));
    const labels=scope==='steps'?['料号 / 原行','所属试算','来源','接收批次','件数']:
      scope==='stock'?['料号 / 原行','初始可用','账面仓余','本次核实','预计补领']:
      scope==='sources'?['批次 / 料号','原试算','实点','多出','调出上限']:['批次 / 料号','原实领','原试算','实点','恢复','保产'];
    function row(t){
      const values=scope==='steps'?[phases[t.phase],t.from??'仓余',t.to,t.qty]:
        scope==='stock'?[t.available,t.balance,t.checked,t.used]:
        scope==='sources'?[t.target,t.count,t.diff,t.limit]:[t.before,t.target,t.count,t.restore,t.final];
      const lead=(t.lot?esc(t.lot)+' 批 · ':'')+esc(t.sku);
      return '<div class="ledger" data-scope="'+scope+'"><span><b>'+lead+'</b><small>L'+t.line+(t.location?' · '+esc(t.location):'')+'</small></span>'+
        values.map((v,i)=>'<span class="'+(labels[i+1]==='实点'&&t.diff<0?'neg':labels[i+1]==='保产'&&t.remaining?'pos':'')+'"><i>'+labels[i+1]+'</i>'+(typeof v==='string'?esc(v):fmt(v))+'</span>').join('')+'</div>';
    }
    const note=!r.summary.feasible&&scope==='remaining'?'尚无可行保产方案，不能判断预计差异。':'当前筛选没有记录。';
    $('list').innerHTML=items.length?'<div data-scope="'+scope+'" class="ledger labels">'+labels.map(t=>'<span>'+t+'</span>').join('')+'</div>'+items.slice(pos,pos+perPage).map(row).join(''):'<p>'+note+'</p>';
    $('pages').hidden=items.length<=perPage;$('prev').disabled=!pos;$('next').disabled=pos+perPage>=items.length;
    $('range').textContent=items.length?(pos+1)+'–'+Math.min(pos+perPage,items.length)+' / '+items.length:'0 条';
  }
  const pairApi=BoardReplayPair;
  const layout=BoardReplayLayout.replace('@@APP_BODY@@',()=>document.currentScript.textContent);
  let paired=null,showingPair=false;
  const panel=pairPanel($,esc,fmt,inspect);
  function controls(loading){
    $('start').disabled=$('load').disabled=loading;
    $('other').hidden=showingPair;$('other').disabled=loading||!r;
    $('json').disabled=$('excel').disabled=loading||!r&&!showingPair;
    $('reverse').disabled=$('pairSave').disabled=$('returnPair').disabled=loading;
    $('pairCards').inert=loading;
    $('excel').textContent=showingPair?'导出对照表':'导出补料表';
    $('json').textContent=showingPair?'保存双档 JSON':'保存 JSON';
    $('singleNav').hidden=showingPair||!paired;
  }
  function inspect(side){
    const left=side==='A';
    book=left?paired.left:paired.right;data=left?paired.doc.left:paired.doc.right;r=book.report;
    $('singleName').textContent=left?'基准档 A':'对照档 B';
    showingPair=false;$('pair').hidden=true;alertText();draw();controls(false);
  }
  function showPair(result){
    paired=result;showingPair=true;
    $('case').hidden=$('empty').hidden=true;$('pair').hidden=false;
    panel.show(paired);
  }
  async function read(input,compare=false){
    const n=++version;alertText();controls(true);
    $('loading').textContent='正在重新计算…';
    try{
      const doc=api.parse(await input,!compare);
      if(compare||doc?.schema===pairApi.schema){
        const result=compare?await pairApi.webCompare(data,doc):await pairApi.webOpen(doc);
        if(n!==version)return;
        showPair(result);
      }else{
        const out=await api.webOpen(doc);if(n!==version)return;
        data=doc;book=out;r=out.report;paired=null;showingPair=false;$('pair').hidden=true;
        draw();
      }
    }catch(e){
      if(n!==version)return;
      alertText(e.message+(r||paired?'。仍显示上一份已核对的记录。':'。请另选一份完整复盘。'));
      $('loading').textContent='无法完成复盘';
    }finally{if(n===version)controls(false)}
  }
  $('reverse').onclick=async()=>{
    if(!paired)return;
    const n=++version;controls(true);alertText();
    try{
      const result=await pairApi.webCompare(paired.doc.right,paired.doc.left);
      if(n===version)showPair(result);
    }catch(e){if(n===version)alertText(e.message)}
    finally{if(n===version)controls(false)}
  };
  $('returnPair').onclick=()=>{if(paired){alertText();showPair(paired);controls(false)}};
  $('pairSave').onclick=()=>{
    try{
      download('boarddelta-pair.html',api.page(layout,paired.doc),'text/html;charset=utf-8');
    }catch(e){alertText(e.message)}
  };
  $('load').onclick=$('start').onclick=()=>$('file').click();
  $('other').onclick=()=>$('otherFile').click();
  $('file').onchange=$('otherFile').onchange=e=>{
    const f=e.target.files[0],compare=e.target.id==='otherFile';e.target.value='';if(!f)return;
    const limit=compare?18:35;
    if(!/\.(json|html)$/i.test(f.name)||f.size>limit*1024*1024){alertText('请选择不超过 '+limit+' MiB 的复盘 HTML 或 JSON。');return}
    read(f.text(),compare);
  };
  $('json').onclick=()=>download(showingPair?'boarddelta-pair.json':'boarddelta-replay.json',JSON.stringify(showingPair?paired.doc:data),'application/json');
  $('excel').onclick=()=>{
    try{
      const bytes=showingPair?BoardDraftExcel.replayPair(paired.report):BoardDraftExcel.rescue(book.rescue);
      download(showingPair?'boarddelta-pair.xlsx':'boarddelta-rescue.xlsx',bytes,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    }catch(e){alertText(e.message)}
  };
  $('lots').onclick=e=>{const b=e.target.closest('[data-id]');if(b)focus(b.dataset.id)};
  $('drill').onclick=()=>{$('scope').value='rows';$('lot').value=selected;$('find').value='';pos=0;render();$('ledger').scrollIntoView({block:'start'})};
  $('scope').onchange=$('lot').onchange=$('find').oninput=()=>{pos=0;render()};
  $('prev').onclick=()=>{pos-=perPage;render()};$('next').onclick=()=>{pos+=perPage;render()};
  $('clear').onclick=reset;
  const content=$('boarddelta-replay').textContent.trim();
  if(content&&content!=='null')read(content);else $('loading').textContent='打开保产复盘';
})();
