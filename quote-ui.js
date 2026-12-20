'use strict';
(()=>{
  const $=id=>document.getElementById(id),api=BoardQuote;
  const layout=QuoteLayout.replace('@@APP_BODY@@',()=>document.currentScript.textContent);
  const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');

  const n=v=>v==null?'—':v.toLocaleString('en-US');
  const set=(id,value)=>{$(id).textContent=value};
  const history=[];
  let a=null,dirty=false,busy=false,editing=false;
  const amount=v=>v==null?'—':'¥'+n(Math.floor(v/100))+'.'+String(v%100).padStart(2,'0');
  function error(msg=''){set('error',msg);$('error').hidden=!msg}
  function controls(){
    const lock=busy||editing||!a;
    for(const id of ['save','json','excel'])$(id).disabled=lock;
    $('plan').disabled=lock||!a.plan;
    $('load').disabled=$('choose').disabled=busy;
    $('result').inert=lock;$('controls').inert=busy;
    $('edit').hidden=!editing;$('undo').hidden=!history.length;
    set('saved',editing||dirty?'更改未保存':'仅本机试算');
  }
  async function task(fn){
    if(busy)return;
    busy=true;error();controls();
    try{await fn()}catch(e){error(e.message+(a?'。上次试算仍保留。':''))}
    finally{busy=false;controls()}
  }
  const reasons={ok:'符合当前条件',covered:'无需额外补料',blocked:'原方案没有可用补法',missing:'没有足量报价',
    budget:'预算不足',deadline:'交期太短',conflict:'预算与交期无法同时满足',both:'预算和交期均需调整'};
  function render(){
    const {board,ticket,summary:s,routes,requests,lines,lots}=a.report;
    const byId=id=>routes.find(t=>t.id===id),pick=byId(s.selected),timely=byId(s.byTime),affordable=byId(s.byBudget);
    const notices=[];
    if(s.sourceStatus!=='match')notices.push('原终盘仍待核。');
    if(s.unpriced)notices.push(n(s.unpriced)+' 行缺报价或供货不足，仅比较可足量报价的补法。');
    $('warn').hidden=!notices.length;set('warn',notices.join('　'));
    set('title',board+' · 采购比选');
    set('meta',[ticket,'至少 '+n(s.target)+' 块新版',n(s.vendorCount)+' 家报价','本地模拟'].filter(Boolean).join('　/　'));
    set('headline',pick?'符合条件的最低总价':'当前无可选方案');
    set('cost',amount(s.total));
    set('sum',pick?'货款 '+amount(pick.goods)+' + 运费 '+amount(pick.freight):'未生成到货方案');
    $('boards').innerHTML=n(s.next)+' <span>/ '+n(s.goal)+' 块</span>';
    const split=lots.filter(t=>t.next).map(t=>t.lot+' × '+n(t.next)).join('、');
    set('split',pick?split||'保留旧版':'当前新版 '+n(s.current)+' 块');
    set('advice',pick&&s.reason==='ok'?n(s.days)+' 天到齐 · '+n(pick.vendors)+' 家供货':reasons[s.reason]);
    const fast=routes[0],cheap=routes.filter(t=>t.frontier).at(-1);
    const info=[];
    if(s.reason==='covered')info.push('当前数量已达目标，模拟采购为零。');
    else if(pick){
      if(fast.days<pick.days)info.push('比最快方案省 '+amount(fast.total-pick.total)+'。');
      if(cheap.days>pick.days)info.push('放宽到 '+n(cheap.days)+' 天可再省 '+amount(pick.total-cheap.total)+'。');
      if(!info.length)info.push('按最晚到齐时间计算，整单运费已合并。');
    }else if(!fast)info.push(s.reason==='blocked'?'请先在联合分配中核对目标和未参与分配的物料。':'请按下方缺口补充报价。');
    else{
      if(timely)info.push('保持交期需再加 '+amount(timely.over)+'。');
      if(affordable)info.push('保持预算需再等 '+n(affordable.late)+' 天。');
      if(!info.length)info.push('最早 '+fast.days+' 天，最低总价 '+amount(cheap.total)+'，详见各档。');
    }
    set('detail',info.join(''));
    const max=fast?.total||1;
    const label=t=>t.items.map(v=>v.sku+' × '+n(v.buy)).join('、')||'无需采购';
    $('frontier').innerHTML=routes.filter(t=>t.frontier).map(t=>{
      const status=[t.late?'晚 '+n(t.late)+' 天':'',t.over?'超 '+amount(t.over):''].filter(Boolean).join(' · ');
      return '<button data-days="'+t.days+'" class="route '+(t===pick?'selected':status?'bad':'')+'"><b>'+n(t.days)+' 天</b><i><span style="width:'+
        t.total*100/max+'%"></span></i><b>'+amount(t.total)+'</b><small>'+esc(label(t))+'　'+(t===pick?'当前推荐':status||'可选')+'</small></button>';
    }).join('')||'<small>暂无覆盖全部缺口的报价。</small>';
    $('other').innerHTML=routes.map(t=>'<p>选项 '+t.choice+' · '+n(t.days)+' 天 · '+amount(t.total)+'<br>'+
      esc(t.items.map(v=>v.sku+' × '+n(v.buy)+' · '+v.vendor).join('，'))+'</p>').join('')||'<small>暂无报价方案</small>';
    $('items').innerHTML=lines.map(t=>'<div class="line"><b>'+esc(t.sku)+'</b><strong>× '+n(t.buy)+'</strong><span>'+esc(t.vendor)+'</span>'+
      '<b class="price">'+amount(t.cost)+'</b><small>缺 '+n(t.need)+' 件 · 起订 '+n(t.min)+' · 整包 '+n(t.pack)+' · 比缺口多 '+n(t.excess)+' 件</small>'+
      '<small>报价 L'+t.line+' · '+n(t.start)+' 件起 · ¥'+(t.price/10000).toFixed(4)+' / 件 · 到货 '+t.days+' 天</small></div>').join('')||
      '<p class="hint">'+(pick?'原分配已足量。':'请核对需求与报价。')+'</p>';
    set('freight',lines.length?'运费合计 '+amount(pick.freight)+'，按供应商合并。整包数量已计入模拟到货并重新分配。':'');
    $('cover').innerHTML=requests.map(t=>'<p class="'+(t.issue?'bad':'')+'">选项 '+t.choice+'　'+esc(t.sku)+' × '+n(t.need)+'　'+
      (t.issue||t.valid+' 家可足量供货')+'</p>').join('')||'<small>无补料清单</small>';
    $('review').open=!!s.unpriced;
    set('hint','需求涉及 '+([...new Set(requests.map(t=>t.sku))].join('、')||'无待补料号')+'。按模板顺序粘贴含表头的 CSV 或 TSV。');
  }
  function reset(){
    $('raw').value=a.options.raw;$('days').value=a.options.deadline??'';
    $('budget').value=a.options.budget??'';$('minimum').checked=a.options.minimumOnly;
    editing=false;error();controls();
  }
  function open(b){
    a=b;history.length=0;dirty=false;$('empty').hidden=true;$('work').hidden=false;
    $('editor').hidden=!!a.options.raw.trim()||!a.report.requests.length;
    reset();render();
  }
  function update(b,undo=false){
    if(undo)history.pop();
    else if(JSON.stringify(b.options)!==JSON.stringify(a.options)){
      history.push(a.options);if(history.length>12)history.shift();
    }
    a=b;dirty=true;reset();render();
  }
  function edited(){editing=true;error();controls()}
  $('days').oninput=$('budget').oninput=$('raw').oninput=$('minimum').onchange=edited;
  $('editQuote').onclick=()=>{$('editor').hidden=!$('editor').hidden};
  $('import').onclick=()=>$('upload').click();
  $('template').onclick=()=>send('csv','\uFEFF'+BoardQuoteSolver.header.join(',')+'\r\n');
  $('upload').onchange=()=>{
    const f=$('upload').files[0];$('upload').value='';if(!f)return;
    task(async()=>{
      if(!/\.(csv|tsv)$/i.test(f.name)||f.size>524288)throw Error('请选择不超过 512 KiB 的 UTF-8 CSV 或 TSV');
      const raw=await f.text();BoardQuoteSolver.parse(raw);
      $('raw').value=raw;edited();
    });
  };
  $('run').onclick=()=>task(()=>{
    const d=$('days').value.trim(),budget=$('budget').value.trim()||null;
    if(d&&!/^\d{1,4}$/.test(d))throw Error('请填写非负整数天数');
    const raw=$('raw').value;
    update(api.compute(a.base,{raw,deadline:d?Number(d):null,budget,minimumOnly:$('minimum').checked}));
    if(a.report.summary.selected)$('editor').hidden=true;
  });
  $('reset').onclick=reset;
  $('undo').onclick=()=>task(()=>update(api.compute(a.base,history.at(-1)),true));
  $('frontier').onclick=e=>{
    const btn=e.target.closest('[data-days]');
    if(btn)task(()=>update(api.compute(a.base,{...a.options,deadline:Number(btn.dataset.days)})));
  };
  $('choose').onclick=$('load').onclick=()=>$('file').click();
  $('file').onchange=()=>{
    const f=$('file').files[0];$('file').value='';
    if(!f||(dirty||editing)&&!confirm('放弃未保存的更改并载入另一份方案？'))return;
    task(async()=>{
      if(!/\.(html|json)$/i.test(f.name)||f.size>55*1024*1024)throw Error('请选择不超过 55 MiB 的 HTML 或 JSON 存档');
      open(await api.webOpen(api.parse(await f.text())));
    });
  };
  function send(ext,data,name="quote"){
    const type={csv:'text/csv;charset=utf-8',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',html:'text/html;charset=utf-8',json:'application/json'}[ext];
    const url=URL.createObjectURL(new Blob([data],{type})),link=document.createElement('a');
    link.download='boarddelta-'+name+'.'+ext;link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
  }
  $('excel').onclick=()=>task(()=>send('xlsx',quoteSheet(a)));
  for(const id of ['json','save'])$(id).onclick=()=>task(async()=>{
    const doc=await api.webSave(a);
    if(id==='json')send('json',JSON.stringify(doc));else send('html',api.page(layout,doc));
    dirty=false;
  });
  $('plan').onclick=()=>task(async()=>send('json',JSON.stringify(await BoardJoint.webSave(a.plan)),'joint'));
  const raw=$('boarddelta-quote').textContent.trim();
  $('empty').hidden=false;controls();
  if(raw&&raw!=='null')task(async()=>open(await api.webOpen(api.parse(raw))));
})();
