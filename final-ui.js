'use strict';
(()=>{
  const $=id=>document.getElementById(id),api=BoardFinal,sheet=BoardFinalSheet,ex=BoardExchange;
  const layout=FinalLayout.replace('@@APP_BODY@@',()=>document.currentScript.textContent);
  const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
  const n=x=>x===null?'—':x.toLocaleString('en-US'),show=x=>x===null?'未盘':n(x);
  const tag=(t,k='')=>'<span class="tag '+k+'">'+t+'</span>';
  const delta=x=>'<b class="'+(x<0?'neg':x>0?'pos':'')+'">'+(x>0?'+':'')+n(x)+'</b>';
  const key=t=>t.sku+' '+(t.location??'')+' L'+(t.line??'');
  const matches=(t,s)=>t.line&&/^L[1-9][0-9]*$/i.test(s.trim())?t.line===Number(s.trim().slice(1)):key(t).toLowerCase().includes(s.trim().toLowerCase());
  const per=8;
  let ctx,r,counts,dirty=false,invalid=false,busy=false,blind=false,editRows=[],pos=0,page=0,selected,preview;
  function error(msg=''){$('error').hidden=!msg;$('error').textContent=msg}
  function controls(){
    $('load').disabled=$('start').disabled=busy;
    for(const id of ['save','json','excel','blind','review','batch','search','back','more','blank','upload','nextBlank'])$(id).disabled=busy||!ctx||invalid;
    $('excel').hidden=!!ctx&&blind;
    $('back').disabled||=!pos;$('more').disabled||=pos+per>=editRows.length;
    $('nextBlank').disabled||=!counts.some(t=>t[2]===null);
    $('edit').inert=busy;
    $('saved').textContent=dirty?'更改未保存':'仅本机使用';
  }
  async function task(fn){
    if(busy)return;
    busy=true;controls();error();
    try{await fn()}catch(e){error(e.message+(ctx?'。原记录已保留。':''))}
    finally{busy=false;controls()}
  }
  function metric(title,value,unit,note,kind=''){
    return '<div class="'+kind+'"><span>'+title+'</span><b>'+value+'<i>'+unit+'</i></b><small>'+note+'</small></div>';
  }
  function summary(){
    const s=r.summary,lost=r.lots.filter(j=>j.lost);
    const subject=lost.length===1?lost[0].lot+' 批':lost.length+' 个批次';
    $('headline').textContent=s.over?n(s.over)+' 个库存原行超出可用量':
      s.pending?'还剩 '+n(s.pending)+' 行未盘':
      s.lost?(s.actual===s.plan?'总数相符，':'')+subject+'少配 '+n(s.lost)+' 块':
      s.openSteps||s.pendingSteps?'板数达标，收发步骤仍待核对':
      s.planDifferences?'板数达标，仍有 '+s.planDifferences+' 行偏离计划':'终盘、收发和计划逐行相符';
    $('metrics').innerHTML=metric('终盘可配',n(s.boards),'块','目标 '+n(s.goal)+' 块',s.lost?'warn':s.boards===null?'':'ok')+
      metric('实点合计',n(s.actual),'件','计划 '+n(s.plan)+' 件',s.over?'warn':'')+
      metric('偏离计划',n(s.planDifferences),'行','偏离收发推算 '+n(s.recordDifferences)+' 行',s.planDifferences?'warn':'')+
      metric('收发待核',n(s.openSteps+s.pendingSteps),'步',s.pendingSteps?'含 '+s.pendingSteps+' 步未填全':'共 '+r.steps.length+' 步',s.exchangeStatus==='match'?'ok':'warn');
    const j=r.lots.find(t=>t.over)||r.lots.find(t=>t.pending)||lost[0]||r.lots.find(t=>t.differences)||
      r.lots.find(t=>r.steps.some(z=>z.state!=='match'&&z.to===t.lot))||r.lots[0];
    focus(j.lot);
  }
  function focus(lot){
    selected=lot;
    const j=r.lots.find(t=>t.lot===lot);
    $('lots').innerHTML=r.lots.map(t=>{
      const state=t.over?tag('超用','warn'):t.pending?tag('未盘完','wait'):t.lost?tag('少 '+n(t.lost)+' 块','warn'):
        t.differences?tag('有差异','wait'):!t.pick?tag('未分配','wait'):tag('达标');
      return '<button class="lot" data-lot="'+esc(t.lot)+'" aria-pressed="'+(lot===t.lot)+'"><b>'+esc(t.lot)+' 批</b><span>'+n(t.goal)+'</span><b>'+n(t.boards)+'</b><span>'+state+'</span></button>';
    }).join('');
    $('who').textContent=lot+' 批 · '+(j.lost?'缺料依据':'核对依据');
    const gaps=r.gaps.filter(t=>t.lot===lot),g=gaps[0],changes=r.rows.filter(t=>t.lot===lot&&(t.planDelta||t.recordDelta));
    const open=r.steps.filter(t=>t.state!=='match'&&(t.from===lot||t.to===lot));
    const lead=j.over?'关联原行超出初始可用量，暂停计算。':j.pending?'还有 '+n(j.pending)+' 行未盘，暂不计算板数。':
      g?esc(g.sku)+' 还缺 '+n(g.missing)+' 件'+(gaps.length>1?'，共缺 '+gaps.length+' 种料':''):
      !j.pick?'本批未分配板数。':'目标 '+n(j.goal)+' 块，实点可配 '+n(j.boards)+' 块';
    const lines=[];
    if(g)lines.push('净用量 '+n(g.net)+' 件，备用 '+n(g.spare)+' 件，共需 '+n(g.need)+' 件。终盘实有 '+n(g.actual)+' 件。');
    const row=changes.find(t=>t.sku===g?.sku)||changes[0];
    let detail='';
    if(row){
      lines.push(esc(row.sku)+' · L'+row.line+'　计划 '+n(row.plan)+'，收发推算 '+n(row.reported)+'，实点 '+n(row.actual)+'。');
      const bin=r.bins.find(t=>t.line===row.line);
      if(bin.offset){
        const peer=r.rows.find(t=>t.line===row.line&&t.planDelta*row.planDelta<0);
        lines.push('L'+row.line+' 合计相符，'+(peer?esc(peer.lot)+' 批有反向差异。':'批次间有差异。')+'请按批复查。');
      }
      detail='<button class="jump" data-line="'+row.line+'">对照 L'+row.line+' 各批数量 →</button>';
    }
    if(open.length)lines.push('关联的收发记录仍有 '+open.length+' 步需核对。');
    if(!lines.length&&!j.pending&&!j.over)lines.push('本批各行均已核对。可配板数按批次已分配板数封顶。');
    $('why').innerHTML='<p class="lead '+(j.over||g?'warn':'')+'">'+lead+'</p>'+lines.map(x=>'<p class="detail">'+x+'</p>').join('')+detail;
  }
  function ledger(){
    const scope=$('scope').value,all=scope==='bins',lot=all?'':$('lot').value,term=$('find').value;
    $('lot').disabled=all;
    const s=r.summary;
    const list=(scope==='pending'?r.rows.filter(t=>t.actual===null):scope==='differences'?r.rows.filter(t=>t.planDelta||t.recordDelta||t.over):r[scope])
      .filter(t=>(!lot||[t.lot,t.from,t.to].includes(lot))&&matches(t,term));
    let labels=['物料 / 原行','批次','计划','推算','终盘','与计划差','与推算差','状态'];
    let note='推算按上次实点减发出、加接收。差值按终盘减对应数量计算。横线表示依据不足。';
    const item=t=>'<b>'+esc(t.sku)+'</b><small>L'+t.line+' · '+esc(t.location)+'</small>';
    let cells=t=>[item(t),esc(t.lot)+' 批',n(t.plan),n(t.reported),'<b>'+n(t.actual)+'</b>',delta(t.planDelta),delta(t.recordDelta),
      tag(api.states[t.state],t.state==='match'?'':t.state==='pending'?'wait':'warn')];
    if(scope==='bins'){
      labels=['物料 / 原行','初始可用','计划','推算','终盘','少于计划','多于计划','状态'];
      note='同一库存原行内比较各批次。收发越界表示推算持有量为负、推算合计超过初始可用，或仓余发出超过核实量。';
      cells=t=>[item(t),n(t.available),n(t.plan),n(t.reported),n(t.actual),n(t.less),n(t.more),
        t.over?tag('超用','warn'):t.impossible?tag('收发越界','warn'):t.actual===null?tag('未盘完','wait'):t.cancelled?tag('抵消 '+t.cancelled,'warn'):t.planDelta||t.recordDelta?tag('有差异','warn'):tag('已盘')];
    }else if(scope==='steps'){
      labels=['物料 / 原行','步骤','发出方','接收方','计划','发出','接收','状态'];
      note='收发数量来自进度原件。各步差异分别保留，实点达标也需单独核实。';
      cells=t=>[item(t),t.step+' · '+ex.routes[t.kind],t.from===null?'仓余':esc(t.from)+' 批',esc(t.to)+' 批',n(t.qty),n(t.sent),n(t.received),tag(ex.states[t.state],t.state==='match'?'':'warn')];
    }else if(scope==='gaps'){
      labels=['物料','批次','目标板数','净用量','备用数','总需求','实点','仍缺'];
      note='只列已盘完且原行未超用的批次。按保产目标计算，备用件在各批按料号向上取整。';
      cells=t=>[esc(t.sku),esc(t.lot)+' 批',n(t.goal),n(t.net),n(t.spare),n(t.need),n(t.actual),tag(n(t.missing)+' 件','warn')];
    }else if(scope==='pending')note='仅列还没有独立实点的行。请回到盲盘录入继续填写。';
    if(s.impossible&&scope!=='bins')note='有 '+s.impossible+' 个原行的收发推算越界，请查看库存原行。'+note;
    if(s.unknown&&['rows','differences'].includes(scope))note+=' 另有 '+s.unknown+' 行缺少收发依据。';
    $('note').classList.toggle('warn',!!s.impossible);$('note').textContent=note;
    if(page>=list.length)page=0;
    $('range').textContent=list.length?(page+1)+'–'+Math.min(page+per,list.length)+' / '+list.length:'0 行';
    $('list').innerHTML=list.length?'<div class="item head">'+labels.map(x=>'<span>'+x+'</span>').join('')+'</div>'+
      list.slice(page,page+per).map(t=>'<div class="item">'+cells(t).map((v,i)=>'<span>'+(i?'<i>'+labels[i]+'</i>':'')+v+'</span>').join('')+'</div>').join(''):'<p>当前筛选下没有记录。</p>';
    $('pages').hidden=list.length<=per;$('prev').disabled=!page;$('next').disabled=page+per>=list.length;
  }
  function jump(scope='rows',lot='',term='',scroll=false){
    $('scope').value=scope;$('lot').value=lot;$('find').value=term;page=0;ledger();
    if(scroll)$('detail').scrollIntoView({block:'start'});
  }
  function progress(){
    const total=counts.length;
    $('headline').textContent=invalid?'请先修正标出的输入':'已盘 '+n(counts.filter(t=>t[2]!==null).length)+' / '+n(total)+' 行';
  }
  function renderEdit(){
    const lot=$('batch').value,term=$('search').value;
    editRows=ctx.ranges.filter(i=>(!lot||r.rows[i].lot===lot)&&matches(r.rows[i],term));
    if(pos>=editRows.length)pos=0;
    $('inputRange').textContent=editRows.length?(pos+1)+'–'+Math.min(editRows.length,pos+per)+' / '+editRows.length:'0 行';
    $('edit').innerHTML=editRows.length?'<div class="countrow head"><span>批次</span><span>料号</span><span>库位</span><span>原行</span><span>实点件数</span></div>'+
      editRows.slice(pos,pos+per).map(i=>{
        const t=r.rows[i];
        return '<div class="countrow"><b>'+esc(t.lot)+' 批</b><span>'+esc(t.sku)+'</span><span>'+esc(t.location)+'</span><span>L'+t.line+
          '</span><label><i>实点件数</i><input inputmode="numeric" autocomplete="off" aria-label="'+esc(t.lot)+' 批 L'+t.line+' 实点" data-row="'+i+'" placeholder="未盘" value="'+(counts[i][2]??'')+'"></label></div>';
      }).join(''):'<p>当前筛选没有记录。</p>';
    $('editNav').hidden=editRows.length<=per;progress();controls();
  }
  function mode(isBlind){
    blind=isBlind;error();
    $('entry').hidden=!blind;$('result').hidden=blind;
    $('blind').setAttribute('aria-pressed',blind);$('review').setAttribute('aria-pressed',!blind);
    if(blind)renderEdit();
    else{
      r=api.analyze(ctx,counts).report;
      const s=r.summary;
      summary();jump(s.over?'bins':s.pending?'pending':s.planDifferences||s.recordDifferences?'differences':s.openSteps||s.pendingSteps?'steps':'rows');
    }
    controls();
  }
  $('edit').oninput=()=>{
    invalid=false;error();dirty=true;
    for(const el of $('edit').querySelectorAll('input')){
      const i=+el.dataset.row;el.removeAttribute('aria-invalid');
      try{counts[i][2]=ex.quantity(el.value)}
      catch(e){el.setAttribute('aria-invalid','true');if(!invalid)error(counts[i][0]+' 批 L'+counts[i][1]+'，'+e.message);invalid=true}
    }
    progress();controls();
  };
  $('edit').onkeydown=e=>{
    if(e.key!=='Enter'||invalid||e.isComposing)return;
    const index=editRows.indexOf(+e.target.dataset.row);
    if(index<0||index+1>=editRows.length)return;
    if(index+1>=pos+per){pos+=per;renderEdit()}
    $('edit').querySelector('[data-row="'+editRows[index+1]+'"]').focus();
  };
  $('nextBlank').onclick=()=>{
    const i=counts.findIndex(t=>t[2]===null);
    if(i<0)return;
    $('batch').value='';$('search').value='';pos=Math.floor(i/per)*per;renderEdit();
    $('edit').querySelector('[data-row="'+i+'"]').focus();
  };
  $('batch').onchange=$('search').oninput=()=>{pos=0;renderEdit()};
  $('back').onclick=()=>{pos-=per;renderEdit()};$('more').onclick=()=>{pos+=per;renderEdit()};
  $('lots').onclick=e=>{const b=e.target.closest('[data-lot]');if(b)focus(b.dataset.lot)};
  $('why').onclick=e=>{const b=e.target.closest('[data-line]');if(b)jump('rows','','L'+b.dataset.line,true)};
  $('look').onclick=()=>jump('rows',selected,'',true);
  $('scope').onchange=$('lot').onchange=$('find').oninput=()=>{page=0;ledger()};
  $('prev').onclick=()=>{page-=per;ledger()};$('next').onclick=()=>{page+=per;ledger()};
  $('reset').onclick=()=>jump();$('blind').onclick=()=>mode(true);$('review').onclick=()=>mode(false);
  async function load(data){
    const fresh=await api.webOpen(api.parse(await data));
    ctx=fresh;r=ctx.report;counts=ctx.counts.map(t=>t.slice());ctx.ranges=counts.map((_,i)=>i);
    dirty=invalid=false;pos=0;
    $('meta').textContent=r.board+'   /   '+(r.ticket||'未填写单号')+'   ·   收发 '+r.exchangeId.slice(0,12);
    $('batch').innerHTML=$('lot').innerHTML='<option value="">全部批次</option>'+r.lots.map(t=>'<option>'+esc(t.lot)+'</option>').join('');
    $('search').value='';$('empty').hidden=true;$('work').hidden=false;
    mode(!r.summary.entered);
  }
  $('start').onclick=$('load').onclick=()=>$('file').click();
  $('file').onchange=()=>{
    const f=$('file').files[0];$('file').value='';if(!f)return;
    if(dirty&&!confirm('有尚未保存的实点，继续载入将替换本页记录。是否继续？'))return;
    task(async()=>{
      if(!/\.(json|html)$/i.test(f.name)||f.size>34*1024*1024)throw Error('请选择不超过 34 MiB 的进度 HTML 或 JSON');
      await load(f.text());
    });
  };
  $('upload').onclick=()=>$('sheet').click();
  $('sheet').onchange=()=>{
    const f=$('sheet').files[0];$('sheet').value='';if(!f)return;
    task(async()=>{
      if(!/\.xlsx$/i.test(f.name)||f.size>8388608)throw Error('请选择不超过 8 MiB 的 XLSX 回填表');
      const next=await sheet.webRead(f.name,new Uint8Array(await f.arrayBuffer()),r);
      const changes=[];
      next.forEach(([lot,line,b],i)=>{const a=counts[i][2];if(a!==b)changes.push({lot,line,a,b})});
      preview=next;
      $('pTitle').textContent='终盘回填 · '+changes.length+' 行变化';
      $('pSummary').textContent='采用后将替换 '+changes.filter(t=>t.a!==null&&t.b!==null).length+' 行已有数量，清空 '+changes.filter(t=>t.b===null).length+' 行。请核对单号 '+(r.ticket||'（未填写）')+'。';
      $('changes').innerHTML=changes.slice(0,100).map(t=>'<div><span>'+esc(t.lot)+' 批 · L'+t.line+'</span><b>'+show(t.a)+' → '+show(t.b)+'</b></div>').join('')+(changes.length>100?'<p>仅预览前 100 行，采用后将更新全部差异。</p>':'');
      $('accept').disabled=!changes.length;$('preview').showModal();
    });
  };
  $('cancel').onclick=()=>$('preview').close();
  $('accept').onclick=()=>{counts=preview;dirty=true;$('preview').close();pos=0;renderEdit()};
  function send(name,data){
    const type={xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',html:'text/html;charset=utf-8',json:'application/json'}[name.split('.').at(-1)];
    const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');
    a.href=url;a.download='boarddelta-'+name;a.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
  }
  $('blank').onclick=()=>task(()=>send('blind.xlsx',sheet.template(r)));
  $('excel').onclick=()=>task(()=>send('final.xlsx',sheet.report(r)));
  for(const id of ['save','json'])$(id).onclick=()=>task(async()=>{
    const doc=await api.webSave(ctx,counts);
    if(id==='json')send('final.json',JSON.stringify(doc));
    else send('final.html',api.page(layout,doc));
    dirty=false;
  });
  const raw=$('boarddelta-replay').textContent.trim();
  if(raw&&raw!=='null')task(()=>load(raw));
})();
