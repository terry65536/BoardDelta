'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const data=JSON.parse($('bundle').textContent);
  const all=[
    ['index','工程核对','对照 BOM、装配变体、电路图与 PCB，定位改动证据。'],
    ['reader','调剂复盘','回看领料、复点及补料过程，比较两个版本的结果。'],
    ['exchange','收发核对','核对发出与接收数量，查找单据之间的差异。'],
    ['final','独立终盘','对照实点和推算数量，确认各批还能配多少板。'],
    ['cutover','改版试算','对比两份单板 BOM，试算每批新旧版的可行范围。'],
    ['pool','限量分配','只有一种新料时，计算最省件数和下一档缺口。'],
    ['joint','联合分配','同时分配多种物料，列出可互相替代的补料组合。'],
    ['quote','采购比选','比较报价、包装和交期，按模拟到货量复算。']
  ];
  const names=new Map(all.map(([key,title])=>[key,title]));
  const special={demo:['joint','示例 · 联合分配'],demoQuote:['quote','示例 · 采购比选'],
    demoPlan:['joint','示例 · 到货复算'],arrived:['joint','到货复算'],pcb:['index','示例 · PCB 核对']};
  const next={cutover:['joint','交给联合分配'],pool:['joint','交给联合分配'],joint:['quote','比较采购报价'],
    quote:['arrived','复算到货后分配'],demo:['demoQuote','带入模拟报价'],demoQuote:['demoPlan','复算到货后分配']};
  const sessions=new Map();
  let current=null,busy=false;
  const kind=k=>special[k]?.[0]||k,label=k=>special[k]?.[1]||names.get(k);
  function button(k,name){
    const b=document.createElement('button');b.dataset.open=k;b.textContent=name;return b;
  }
  for(const [i,[k,title,text]] of all.entries()){
    const b=button(k,title);b.className='tool';
    b.innerHTML='<small>0'+(i+1)+'<i>↗</i></small><b>'+title+'</b><span>'+text+'</span>';
    $('tools').append(b);
  }
  function notice(msg=''){$('notice').hidden=!msg;$('notice').textContent=msg}
  function show(k){
    current=k;
    for(const [key,f] of sessions)f.hidden=key!==k;
    $('panes').hidden=$('nav').hidden=!k;
    $('version').hidden=$('landing').hidden=!!k;
    document.body.classList.toggle('active',!!k);
    if(k){
      const keys=[...sessions.keys(),...all.map(t=>t[0]).filter(t=>!sessions.has(t))];
      $('jump').replaceChildren(...keys.map(key=>new Option(label(key),key)));
      $('jump').value=k;$('pass').hidden=!next[k];
      $('pass').textContent=next[k]?.[1]||'';
      document.title='板差 · '+label(k);
    }else{
      document.title='板差 · 离线工作台';
      $('sessions').hidden=!sessions.size;
      $('sessions').replaceChildren('继续上次操作',...Array.from(sessions.keys(),t=>button(t,label(t))));
    }
    window.scrollTo(0,0);
  }
  async function navigate(key,transfer=false){
    if(busy)return;
    busy=true;notice();$('pass').disabled=$('jump').disabled=true;
    let fresh;
    try{
      if(!key){show(null);return}
      if(sessions.has(key)&&!transfer){show(key);return}
      const name=kind(key);
      let raw=key==='demo'?JSON.stringify(data.sample):null;
      if(transfer){
        raw=await sessions.get(current).contentWindow.boardDesk.exportDoc();
        if(sessions.has(key)&&!confirm('已有“'+label(key)+'”页面。重新带入会替换其中未保存的更改，确认继续？'))return;
      }
      // Only our compiled tools are executable. Imported files are validated
      // and passed as serialized records, never used as a frame URL or markup.
      fresh=document.createElement('iframe');fresh.hidden=true;fresh.title=label(key);fresh.dataset.desk='boarddelta';
      await new Promise((ok,fail)=>{
        fresh.onload=ok;fresh.onerror=()=>fail(Error('无法启动内置工具'));
        fresh.srcdoc=data.modules[name];$('panes').append(fresh);
      });
      const w=fresh.contentWindow;
      if(raw){
        if(!w.boardDesk)throw Error('当前浏览器未允许工作台传递，请用各工具的 JSON 导入导出。');
        await w.boardDesk.importDoc(raw,key==='demoQuote'?data.quotes:null);
      }
      if(key==='pcb'){
        w.document.getElementById('goBoard').click();
        const drop=w.document.getElementById('case');drop.value='extra';drop.dispatchEvent(new w.Event('change'));
      }
      sessions.get(key)?.remove();sessions.set(key,fresh);fresh=null;
      show(key);
    }catch(e){fresh?.remove();notice(e.message);if(current)$('jump').value=current}
    finally{busy=false;$('pass').disabled=$('jump').disabled=false}
  }
  $('home').onclick=$('back').onclick=()=>navigate(null);
  $('jump').onchange=e=>navigate(e.target.value);
  $('pass').onclick=()=>navigate(next[current][0],true);
  $('landing').onclick=e=>{const b=e.target.closest('button[data-open]');if(b)navigate(b.dataset.open)};
  show(null);
})();
