'use strict';
(()=>{
  const $=id=>document.getElementById(id),api=BoardExchange,sheets=BoardExchangeSheet;
  const layout=ExchangeLayout.replace('@@APP_BODY@@',()=>document.currentScript.textContent);
  const txt=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
  const num=n=>n===null?'—':n.toLocaleString('en-US'),value=n=>n===null?'未填':num(n);
  const diff=n=>n>0?'+'+num(n):num(n);
  let ctx=null,entries=[],ticket='',r=null,dirty=false,busy=false,invalid=false,shown=[],pos=0,pending=null;
  const per=8,formats={xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',json:'application/json',html:'text/html;charset=utf-8'};
  function error(msg=''){$('error').textContent=msg;$('error').hidden=!msg}
  function controls(){
    $('load').disabled=$('start').disabled=busy;
    for(const id of ['sent','received','upload','save','excel','json','find','scope','prev','next','clear']){
      $(id).disabled=busy||!ctx||invalid;
    }
    $('prev').disabled||=pos===0;$('next').disabled||=pos+per>=shown.length;
    $('ticket').readOnly=busy||!!ctx?.ticket||entries.some(t=>t[1]!==null||t[2]!==null);
    $('list').inert=busy;
    $('saved').textContent=dirty?'更改未保存':'仅本机使用';
  }
  async function task(fn){
    if(busy)return;
    error();busy=true;controls();
    try{await fn()}catch(e){error(e.message+(ctx?'。原记录已保留。':''))}
    finally{busy=false;controls()}
  }
  function metric(title,v,caption,unit='件'){
    return '<div><span>'+title+'</span><strong>'+num(v)+(v!==null?'<em>'+unit+'</em>':'')+'</strong><small>'+caption+'</small></div>';
  }
  function summary(){
    const s=r.summary,a=s.total;
    $('caseName').textContent=r.board+'   /   保产补料   ·   复盘 '+r.caseId.slice(0,12);
    $('headline').textContent=s.offset?'收发合计相等，仍有 '+num(s.unequal)+' 步不符':
      s.review?num(s.review)+' 步需核对'+(s.pending?'，另有 '+num(s.pending)+' 步待填报':''):
      s.pending?'还有 '+num(s.pending)+' 步待填报':'全部 '+num(a)+' 步收发与计划相符';
    $('totals').innerHTML=metric('计划总量',s.planned,num(a)+' 个步骤')+
      metric('发出合计',s.sent,'已填 '+s.sentLines+' / '+a)+metric('接收合计',s.received,'已填 '+s.receivedLines+' / '+a);
    $('gaps').innerHTML=metric('收少于发',s.less,'逐步合计')+metric('收多于发',s.more,'逐步合计')+metric('与计划相符',s.match,'共 '+a+' 步','步');
    for(const id of ['gaps','note'])$(id).classList.toggle('warn',s.review>0);
    const notes=[];
    if(s.cancelled)notes.push('合计时，少收的 '+num(s.cancelled)+' 件与多收的 '+num(s.cancelled)+' 件相互抵消。请逐步核对两端记录。');
    else if(s.unequal)notes.push('有 '+s.unequal+' 步收发数量不同，先核对来源、原行和填报数量。');
    if(s.deviation)notes.push('有 '+s.deviation+' 步双方填报相同，但与计划不同。');
    if(s.pending)notes.push('仅双填步骤计算收发差异。某一端填完全部步骤后才显示该端合计。');
    $('note').textContent=notes.join('')||'发出、接收与计划逐步相符。此结果只说明记录一致，请另行核对实物和凭证。';
  }
  function outcome(t){
    const missing=t.sent===null?(t.received===null?'两端未填':'未填发出'):'未填接收';
    const partial=t.sentDelta??t.receivedDelta;
    const tip=t.state==='pending'?missing+(partial?'，已填端比计划 '+diff(partial)+' 件':''):t.state==='match'?'均为 '+num(t.qty)+' 件':
      t.delta?(t.delta>0?'收多于发 ':'收少于发 ')+num(Math.abs(t.delta))+' 件':'两端均比计划 '+diff(t.sentDelta)+' 件';
    return '<b>'+api.states[t.state]+'</b><small>'+tip+'</small>';
  }
  function row(t){
    const form=(k,label)=>'<label><i>'+label+'</i><input aria-label="第 '+t.step+' 步'+label+'" inputmode="numeric" autocomplete="off" data-step="'+t.step+'" data-col="'+k+'" value="'+(entries[t.step-1][k]??'')+'" placeholder="未填"></label>';
    return '<div class="row" data-id="'+t.step+'"><span class="step"><b>'+String(t.step).padStart(2,'0')+'</b>'+api.routes[t.kind]+'</span>'+
      '<span class="material"><b>'+txt(t.sku)+'</b><small>L'+t.line+' · '+txt(t.location)+'</small></span>'+
      '<span class="path">'+(t.from===null?'仓余':txt(t.from)+' 批')+'<i>→</i>'+txt(t.to)+' 批</span>'+
      '<span class="planned"><i>计划</i><b>'+num(t.qty)+'</b></span>'+form(1,'发出')+form(2,'接收')+
      '<div class="outcome '+t.state+'">'+outcome(t)+'</div></div>';
  }
  function render(){
    const scope=$('scope').value,term=$('find').value.trim().toLowerCase();
    shown=r.rows.filter(t=>(scope==='all'||scope===t.state)&&(!term||[t.sku,t.location,t.from===null?'仓余':t.from,t.to,'L'+t.line,api.routes[t.kind]].some(x=>x.toLowerCase().includes(term))));
    if(pos>=shown.length)pos=0;
    $('list').innerHTML=shown.length?shown.slice(pos,pos+per).map(row).join(''):'<p>没有符合筛选条件的步骤。</p>';
    $('range').textContent=shown.length?(pos+1)+'–'+Math.min(shown.length,pos+per)+' / '+shown.length:'0 条';
    $('pages').hidden=shown.length<=per;controls();
  }
  function reset(){$('scope').value='all';$('find').value='';pos=0;render()}
  function update(){
    dirty=true;invalid=false;error();
    const next=entries.slice();
    const fail=(el,msg)=>{el.setAttribute('aria-invalid','true');if(!invalid)error(msg);invalid=true};
    const id=$('ticket');id.removeAttribute('aria-invalid');
    try{api.validTicket(id.value)}catch(e){fail(id,e.message)}
    for(const input of $('list').querySelectorAll('input')){
      input.removeAttribute('aria-invalid');
      const i=+input.dataset.step-1;
      try{
        if(next[i]===entries[i])next[i]=entries[i].slice();
        next[i][input.dataset.col]=api.quantity(input.value);
      }catch(e){fail(input,'第 '+(i+1)+' 步，'+e.message)}
    }
    $('balance').hidden=$('note').hidden=invalid;
    if(invalid){
      $('headline').textContent='请先修正标出的输入';
      for(const el of $('list').querySelectorAll('.outcome'))el.textContent='待修正';
      controls();return;
    }
    ticket=id.value;entries=next;
    r=api.analyze(ctx,entries,ticket).report;summary();
    for(const el of $('list').querySelectorAll('.row')){
      const t=r.rows[+el.dataset.id-1],out=el.querySelector('.outcome');
      out.className='outcome '+t.state;out.innerHTML=outcome(t);
    }
    if($('scope').value!=='all')$('range').textContent='编辑中，重新筛选可刷新列表';
    controls();
  }
  async function load(input){
    const fresh=await api.webOpen(api.parse(await input));
    ctx=fresh;entries=ctx.entries;ticket=ctx.ticket;r=ctx.report;dirty=invalid=false;
    $('ticket').value=ticket;$('ticket').removeAttribute('aria-invalid');
    $('work').hidden=$('balance').hidden=$('note').hidden=false;$('empty').hidden=true;
    summary();reset();
  }
  function send(name,data){
    const url=URL.createObjectURL(new Blob([data],{type:formats[name.split('.').at(-1)]}));
    const a=document.createElement('a');a.href=url;a.download='boarddelta-'+name;a.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
  }
  $('load').onclick=$('start').onclick=()=>$('file').click();
  $('file').onchange=()=>{
    const f=$('file').files[0];$('file').value='';if(!f)return;
    if(dirty&&!confirm('当前更改未保存。继续载入会替换本页记录，是否继续？'))return;
    task(async()=>{
      if(!/\.(json|html)$/i.test(f.name)||f.size>34*1024*1024)throw Error('请选择不超过 34 MiB 的单档复盘或收发进度');
      await load(f.text());
    });
  };
  $('list').oninput=$('ticket').oninput=update;
  $('scope').onchange=$('find').oninput=()=>{pos=0;render()};
  $('prev').onclick=()=>{pos-=per;render()};$('next').onclick=()=>{pos+=per;render()};
  $('clear').onclick=reset;
  for(const side of ['sent','received'])$(side).onclick=()=>task(()=>send(side+'.xlsx',sheets.template(r,side)));
  $('excel').onclick=()=>task(()=>send('exchange.xlsx',sheets.report(r)));
  for(const button of ['save','json'])$(button).onclick=()=>task(async()=>{
    const doc=await api.webSave(ctx,entries,ticket);
    if(button==='json')send('exchange.json',JSON.stringify(doc));
    else send('exchange.html',api.page(layout,doc));
    dirty=false;
  });
  $('upload').onclick=()=>$('sheet').click();
  $('sheet').onchange=()=>{
    const f=$('sheet').files[0];$('sheet').value='';if(!f)return;
    task(async()=>{
      if(!/\.xlsx$/i.test(f.name)||f.size>8388608)throw Error('请选择不超过 8 MiB 的 XLSX 回填表');
      const part=await sheets.webRead(f.name,new Uint8Array(await f.arrayBuffer()),r);
      const p=sheets.preview(entries,part);
      pending=p;
      $('pTitle').textContent='预览'+sheets.sides[p.side]+'回填 · '+p.changes.length+' 步变化';
      $('pSummary').textContent=(ticket?'单号 '+ticket:'未填写单号，请核对是否为同一次交接')+'。将替换 '+p.replaced+' 个已有数量，清空 '+p.cleared+' 个。另一端保持原值。';
      $('pRows').innerHTML=p.changes.map(t=>'<div><span>第 '+t.step+' 步 · '+txt(r.rows[t.step-1].sku)+'</span><b>'+value(t.before)+' → '+value(t.after)+'</b></div>').join('');
      $('accept').disabled=!p.changes.length;$('preview').showModal();
    });
  };
  $('cancel').onclick=()=>$('preview').close();
  $('preview').onclose=()=>{pending=null};
  $('accept').onclick=()=>{
    if(!pending)return;
    entries=pending.next;dirty=true;r=api.analyze(ctx,entries,ticket).report;
    $('preview').close();summary();reset();
  };
  const raw=$('boarddelta-replay').textContent.trim();
  if(raw&&raw!=='null')task(()=>load(raw));
})();
