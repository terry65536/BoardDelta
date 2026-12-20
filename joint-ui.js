'use strict';
(()=>{
  const $=id=>document.getElementById(id),api=BoardJoint;
  const layout=JointLayout.replace('@@APP_BODY@@',()=>document.currentScript.textContent);
  const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');

  const n=v=>v==null?'—':v.toLocaleString('en-US');
  const set=(id,value)=>{$(id).textContent=value};
  const per=4,history=[];
  let a=null,dirty=false,busy=false,editing=false,pos=0;
  function error(msg=''){set('error',msg);$('error').hidden=!msg}
  function controls(){
    const lock=busy||editing||!a;
    for(const id of ['save','json','excel'])$(id).disabled=lock;
    $('plan').disabled=lock||!a.plan;
    $('load').disabled=busy;$('choose').disabled=busy;
    $('result').inert=lock;$('controls').inert=busy;
    $('edit').hidden=$('reset').hidden=!editing;$('undo').hidden=!history.length;
    set('saved',dirty||editing?'更改未保存':'仅本机使用');
  }
  async function task(fn){
    if(busy)return;
    busy=true;error();controls();
    try{await fn()}catch(e){error(e.message+(a?'。原试算结果已保留。':''))}
    finally{busy=false;controls()}
  }
  function origin(k){
    const m=a.report.materials.find(t=>t.sku===k),x=m.examples[0];
    const part=[m.mpn,m.value,m.pkg].filter(Boolean).join(' · ');
    const lines=x?[x.oldLine?'旧表 L'+x.oldLine:'',x.newLine?'新表 L'+x.newLine:''].filter(Boolean).join(' → '):'';
    return esc([part,x?x.ref+(m.changedRefs>1?' 等 '+n(m.changedRefs)+' 处':'')+' · '+lines:''].filter(Boolean).join('　'));
  }
  function choices(){
    const {choices,lots}=a.report;
    $('choices').innerHTML=choices.slice(pos,pos+per).map(t=>{
      const parts=t.add.map(([k,q])=>'<span>'+esc(k)+' <strong>+'+n(q)+'</strong><small>'+origin(k)+'</small></span>').join('');
      const split=t.split.map((q,i)=>q?esc(lots[i].lot)+' × '+n(q):'').filter(Boolean).join('、');
      return '<article class="pick"><div><small>方案 '+t.id+' · 补 '+n(t.units)+' 件</small><b>'+n(t.next)+' 块新版</b></div>'+
        '<h3>'+parts+'</h3><small>新版分到 '+(split||'无')+'</small><button data-try="'+t.id+'">按此补料试算 →</button></article>';
    }).join('');
    $('pager').hidden=choices.length<=per;
    $('prev').disabled=!pos;$('next').disabled=pos+per>=choices.length;
    set('page',1+pos/per+' / '+Math.ceil(choices.length/per));
  }
  function render(){
    const {summary:s,lots,rows,materials,board,ticket,basisPoints}=a.report;
    set('meta',[ticket,'备用 '+basisPoints/100+'%','实点与原试补锁定'].filter(Boolean).join('　/　'));
    set('title',board+' · 多料联合分配');
    $('warn').hidden=s.sourceStatus==='match';
    $('score').innerHTML=s.feasible?n(s.next)+' <span>/ '+n(s.goal)+' 块</span>':'暂无法保产';
    $('strip').hidden=!s.feasible;
    $('strip').innerHTML=!s.feasible?'':s.goal<=36?Array.from({length:s.goal},(_,i)=>'<i class="'+(i<s.next?'on':'')+'"></i>').join(''):
      '<i style="background:linear-gradient(to right,#65e6c9 '+100*s.next/s.goal+'%,#4b6b73 0)"></i>';
    set('story',s.feasible?'保留旧版 '+n(s.old)+' 块 · '+n(BigInt(s.ways))+' 种同等分法':s.blocked?n(s.blocked)+' 批受其他条件限制':'现有件数无法保住各批目标');
    $('usage').innerHTML=materials.map(t=>'<div class="mat"><div>'+esc(t.sku)+'<i><b style="width:'+
      (t.quantity?100*t.spent/t.quantity:0)+'%"></b></i></div><div><span>'+n(t.spent)+' / '+n(t.quantity)+'</span><small>'+
      (s.feasible?'余 '+n(t.left)+' 件':'暂未分')+'</small></div></div>').join('');
    set('goal',s.target?'至少换 '+n(s.target)+' 块新版':'保住各批总产量');
    $('flag').classList.toggle('ok',s.met);
    set('flag',s.met?'当前已满足':s.choiceCount?'至少再补 '+n(s.minimum)+' 件':'仅补这些料无法达标');
    const blocker=lots.find(t=>t.min===null)||lots.find(t=>t.max<t.goal);
    const detail=blocker?[blocker.lower,blocker.upper].filter(Boolean):[];
    set('note',s.met?(s.next===s.goal?'当前可全部换为新版。':'可提高希望达到的新版板数，查看下一档所需物料。'):
      s.choiceCount===1?'以下为所需的最小补料组合，件数在本次待分量之外。':
      s.choiceCount?'共 '+n(s.choiceCount)+' 种补法，任选一种即可。以下按新增总件数排序。':
      (blocker?blocker.lot+' 批受 '+[...new Set(detail)].join('、')+' 限制。':'')+'请检查下方批次限制。');
    pos=0;choices();
    set('plan',s.feasible?'导出当前 '+n(s.next)+' 块新版方案':'导出改版方案');
    const forLot=t=>rows.filter(v=>v.lot===t.lot);
    $('lots').innerHTML='<div class="lot"><span>批次</span><span>目标</span><span>新版</span><span>旧版</span><span>本次分料</span></div>'+
      lots.map(t=>{
        const parts=forLot(t).filter(v=>v.give).map(v=>'<span>'+esc(v.sku)+' +'+n(v.give)+'</span>').join('');
        return '<div class="lot"><b>'+esc(t.lot)+'</b><span>'+n(t.goal)+'</span><strong>'+n(t.next)+'</strong><span>'+n(t.old)+'</span><em>'+
          (parts||(s.feasible?'无需新增':'—'))+'</em></div>';
      }).join('');
    set('rule',(s.free===null?'不加料无法保产。':'不加料最多换 '+n(s.free)+' 块。')+
      (s.feasible?'已逐料复算。'+(s.priority?'同等条件优先 '+s.priority+' 批。':'同等条件按原批次顺序。'):''));
    $('limits').innerHTML=lots.map(t=>{
      const keys=[...new Set([t.lower,t.upper].filter(Boolean))].join('、');
      return '<p><b>'+esc(t.lot)+'</b>　'+(t.min===null?'无可行组合':'新版范围 '+n(t.min)+' 至 '+n(t.max)+' 块')+
        (keys?' · 约束 '+esc(keys):'')+(t.capped?' · 触及单批试补限额':'')+
        forLot(t).map(v=>'<br>'+esc(v.sku)+' · '+(origin(v.sku)?origin(v.sku)+' · ':'')+'实点 '+(v.unlisted?'未列，按 0':n(v.actual))+' · 原试补 '+n(v.extra)+
          (s.feasible?' · 本次分 '+n(v.give)+' · 净量 '+n(v.net)+' + 备用 '+n(v.spare)+' = '+n(v.need):'')).join('')+'</p>';
    }).join('');
    $('limits').parentElement.open=!!s.blocked||!s.met&&!s.choiceCount;
  }
  let catalog;
  function edits(){editing=true;error();controls()}
  function lines(){return Array.from($('inputs').children)}
  function size(){
    $('add').disabled=lines().length>=Math.min(6,catalog.size);
    lines().forEach(d=>d.querySelector('button').disabled=lines().length===1);
  }
  function append(k,q){
    const line=document.createElement('div');
    line.innerHTML='<div class="formrow"><input list="parts" aria-label="供应商料号" autocomplete="off" class="sku">'+
      '<input inputmode="numeric" aria-label="待分件数" autocomplete="off" class="qty">'+
      '<button aria-label="移除本行">×</button></div><div class="description"></div>';
    const sku=line.querySelector('.sku'),qty=line.querySelector('.qty');
    sku.value=k;qty.value=q;
    function describe(){
      const m=catalog.get(sku.value.trim());
      line.lastElementChild.textContent=m?'单板 '+m.before+' → '+m.after+' 件　原试补 '+n(m.extra)+' 件':'请从方案中选择料号';
    }
    sku.oninput=()=>{describe();edits()};
    qty.oninput=edits;
    line.querySelector('button').onclick=()=>{line.remove();size();edits()};
    $('inputs').append(line);describe();return sku;
  }
  function reset(){
    $('inputs').replaceChildren();
    for(const [k,q] of a.options.supplies)append(k,q);
    $('priority').value=a.options.priority??'';$('target').value=a.options.target??'';
    size();editing=false;error();controls();
  }
  function open(b){
    const r=b.base.report;
    catalog=new Map(r.materials.map(m=>[m.sku,m]));
    $('parts').innerHTML=r.materials.map(t=>'<option value="'+esc(t.sku)+'">'+t.before+' → '+t.after+'</option>').join('');
    $('priority').replaceChildren(new Option('按原批次顺序',''),...r.lots.map(t=>new Option(t.lot+' 批',t.lot)));
    a=b;history.length=0;dirty=false;$('empty').hidden=true;$('work').hidden=false;
    reset();render();
  }
  function update(b,undo=false){
    if(undo)history.pop();
    else if(JSON.stringify(b.options)!==JSON.stringify(a.options)){
      history.push(a.options);if(history.length>12)history.shift();
    }
    a=b;dirty=true;reset();render();
  }
  function integer(value){
    if(!/^\d{1,12}$/.test(value.trim()))throw Error('件数和板数请填写非负整数');
    return Number(value);
  }
  $('add').onclick=()=>{
    const used=new Set(lines().map(line=>line.querySelector('.sku').value.trim()));
    const rest=[...catalog.values()].filter(m=>!used.has(m.sku));
    const item=rest.find(t=>t.after>t.before)||rest.find(t=>t.missing)||rest[0];
    if(item){const f=append(item.sku,0);size();edits();f.focus();f.select()}
  };
  $('priority').onchange=$('target').oninput=edits;
  $('controls').onkeydown=e=>{
    if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();$('run').click()}
    if(e.key==='Escape')reset();
  };
  $('run').onclick=()=>task(()=>{
    const supplies=lines().map(line=>[line.querySelector('.sku').value.trim(),integer(line.querySelector('.qty').value)]);
    const target=$('target').value.trim();
    update(api.compute(a.base,{supplies,priority:$('priority').value||null,target:target?integer(target):null}));
  });
  $('reset').onclick=reset;
  $('undo').onclick=()=>task(()=>update(api.compute(a.base,history.at(-1)),true));
  $('choices').onclick=e=>{
    const b=e.target.closest('[data-try]');
    if(b)task(()=>update(api.tryChoice(a,Number(b.dataset.try))));
  };
  $('prev').onclick=()=>{pos-=per;choices()};$('next').onclick=()=>{pos+=per;choices()};
  $('choose').onclick=$('load').onclick=()=>$('file').click();
  $('file').onchange=()=>{
    const f=$('file').files[0];$('file').value='';
    if(!f||(dirty||editing)&&!confirm('放弃未保存的更改并载入另一份方案？'))return;
    task(async()=>{
      if(!/\.(html|json)$/i.test(f.name)||f.size>51*1024*1024)throw Error('请选择不超过 51 MiB 的 HTML 或 JSON 存档');
      open(await api.webOpen(api.parse(await f.text())));
    });
  };
  function send(ext,data,name="joint"){
    const type={xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',html:'text/html;charset=utf-8',json:'application/json'}[ext];
    const url=URL.createObjectURL(new Blob([data],{type})),link=document.createElement('a');
    link.download='boarddelta-'+name+'.'+ext;link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
  }
  $('excel').onclick=()=>task(()=>send('xlsx',jointSheet(a.report)));
  for(const id of ['json','save'])$(id).onclick=()=>task(async()=>{
    const doc=await api.webSave(a);
    if(id==='json')send('json',JSON.stringify(doc));else send('html',api.page(layout,doc));
    dirty=false;
  });
  $('plan').onclick=()=>task(async()=>send('json',JSON.stringify(await BoardCutover.webSave(a.plan)),'cutover'));
  const raw=$('boarddelta-joint').textContent.trim();
  $('empty').hidden=false;controls();
  if(raw&&raw!=='null')task(async()=>open(await api.webOpen(api.parse(raw))));
})();
