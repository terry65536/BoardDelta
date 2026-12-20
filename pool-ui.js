'use strict';
(()=>{
  const $=id=>document.getElementById(id),api=BoardPool;
  const layout=PoolLayout.replace('@@APP_BODY@@',()=>document.currentScript.textContent);
  const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');

  const n=v=>v==null?'—':v.toLocaleString('en-US');
  const set=(id,value)=>{$(id).textContent=value};
  const per=7,history=[];
  let a=null,dirty=false,busy=false,editing=false,pos=0;
  function error(msg=''){set('error',msg);$('error').hidden=!msg}
  function controls(){
    const lock=busy||editing||!a;
    for(const id of ['save','json','excel'])$(id).disabled=lock;
    $('plan').disabled=lock||!a.plan;
    $('load').disabled=busy;$('choose').disabled=busy;
    $('result').inert=lock;$('controls').inert=busy;
    $('edit').hidden=!editing;$('undo').hidden=!history.length;
    set('saved',dirty||editing?'更改未保存':'仅本机使用');
  }
  async function task(fn){
    if(busy)return;
    busy=true;error();controls();
    try{await fn()}catch(e){error(e.message+(a?'。原试算结果已保留。':''))}
    finally{busy=false;controls()}
  }
  function points(){
    const {curve,summary:s}=a.report;
    const max=Math.max(1,curve.reduce((v,t)=>Math.max(v,t.cost),0));
    $('points').innerHTML=curve.slice(pos,pos+per).map(t=>{
      const active=t.next===s.next;
      return '<button class="pt '+(active?'focus':t.gap?'short':'')+'" data-cost="'+t.cost+'" title="试分 '+n(t.cost)+' 件，最多可换的板数可能更多">'+
        '<span>'+n(t.next)+' 块</span><i><b style="width:'+100*t.cost/max+'%"></b></i><span>'+n(t.cost)+'</span><small>'+
        (active?'建议':t.gap?'缺 '+n(t.gap):'够用')+'</small></button>';
    }).join('')||'<small>有批次缺其他料或超出试补上限，当前没有可行组合。</small>';
    $('pager').hidden=curve.length<=per;
    $('prev').disabled=pos===0;$('next').disabled=pos+per>=curve.length;
    set('position',Math.floor(pos/per)+1+' / '+Math.ceil(curve.length/per));
  }
  function render(){
    const {summary:s,lots,curve,basisPoints,board,ticket}=a.report,u=s.upgrade;
    set('meta',[board,ticket,'备用 '+basisPoints/100+'%'].filter(Boolean).join('　/　'));
    set('title',s.sku+' · 限量分配');
    $('warn').hidden=s.sourceStatus==='match';
    set('resultLabel',s.feasible?'最多可换新版':'各批目标无法同时达成');
    $('score').innerHTML=s.feasible?n(s.next)+' <span>/ '+n(s.goal)+' 块</span>':'未达标';
    $('strip').hidden=!s.feasible;
    $('strip').innerHTML=!s.feasible?'':s.goal<=36?Array.from({length:s.goal},(_,i)=>'<i class="'+(i<s.next?'on':'')+'"></i>').join(''):
      '<i style="background:linear-gradient(to right,#65e6c9 '+100*s.next/s.goal+'%,#4b6b73 0)"></i>';
    set('story',s.feasible?'保留旧版 '+n(s.old)+' 块 · '+n(BigInt(s.ways))+' 种同等分法':s.blocked?n(s.blocked)+' 批受其他条件限制':'当前件数不足以保产');
    $('spent').innerHTML=n(s.spent)+' <span>/ '+n(s.quantity)+' 件</span>';
    set('remain',s.feasible?'未分 '+n(s.left)+' 件':'暂不分配');
    $('boost').hidden=!u;
    const block=lots.find(t=>t.min===null);
    const candidate=block&&[block.lower,block.upper].find(v=>v&&v!==s.sku);
    $('redirect').hidden=!candidate;
    if(candidate){
      set('redirect','改试 '+candidate+' →');
      $('redirect').onclick=()=>{$('sku').value=candidate;simulate(0)};
    }
    if(u){
      set('rise',(s.feasible?'再换 '+n(u.next-s.next)+' 块':'保住各批目标')+'还差 '+n(u.gap)+' 件');
      set('explain','合计至少 '+n(u.cost)+' 件，可做 '+n(u.next)+' 块新版、'+n(u.old)+' 块旧版。');
      set('boost','试分 '+n(u.cost)+' 件 →');
    }else if(s.blocked){
      set('rise','仅补该料无法保产');
      set('explain',candidate?block.lot+' 批受 '+candidate+' 限制。改试时从 0 件开始。':'请核对下方批次约束和试补上限。');
    }else{
      set('rise',s.next===s.goal?'各批均可切换新版':'已到本料号的上限');
      set('explain',s.next===s.goal?'在本次假设下，所有批次目标均可满足。':'继续增加该料也无法多换。请核对下方批次约束。');
    }
    $('lots').innerHTML='<div class="row head"><span>批次</span><span>目标</span><span>新版</span><span>旧版</span><span>原可用</span><span>本次分</span></div>'+
      lots.map(t=>'<div class="row"><b>'+esc(t.lot)+'</b><span>'+n(t.goal)+'</span><strong>'+n(t.next)+'</strong><span>'+n(t.old)+'</span><span>'+n(t.available)+'</span>'+
        (t.give?'<em>+'+n(t.give)+'</em>':'<span>'+n(t.give)+'</span>')+'</div>').join('');
    set('rule','原可用含实点和原试补。'+(s.free===null?'不加料无法保产。':'不加料最多换 '+n(s.free)+' 块。')+
      (s.feasible?'同样省料时'+(s.priority?'优先 '+s.priority+' 批。':'优先前面的批次。'):''));
    $('limits').innerHTML=lots.map(t=>{
      const reasons=[...new Set([t.lower,t.upper].filter(Boolean))].join('、');
      const limit=t.min===null?'无可行组合':'新版 '+n(t.min)+' 至 '+n(t.max)+' 块';
      return '<p><b>'+esc(t.lot)+'</b>　'+limit+(reasons?' · 约束 '+esc(reasons):'')+(t.capped?' · 同批试补限 999,999,999 件':'')+
        '<br>原选新版 '+n(t.prior)+' 块 · 实点 '+(t.unlisted?'未列，按 0':n(t.actual))+' · 原试补 '+n(t.extra)+
        (s.feasible?'<br>净量 '+n(t.net)+' + 备用 '+n(t.spare)+' = 需求 '+n(t.need)+' 件，批内余 '+n(t.available+t.give-t.need)+' 件':'')+'</p>';
    }).join('');
    $('limits').parentElement.open=!s.feasible||s.ceiling<s.goal;
    const idx=curve.findIndex(t=>t.next===(s.next??u?.next));
    pos=idx<0?0:per*Math.floor(idx/per);points();
  }
  function reset(){
    $('sku').value=a.options.sku;$('quantity').value=a.options.quantity;$('priority').value=a.options.priority??'';
    editing=false;error();controls();
  }
  function open(b){
    const r=b.base.report;
    $('sku').replaceChildren(...r.materials.map(m=>new Option(m.sku+'  ·  '+m.before+' → '+m.after,m.sku)));
    $('priority').replaceChildren(new Option('按原批次顺序',''),...r.lots.map(t=>new Option(t.lot+' 批',t.lot)));
    a=b;history.length=0;dirty=false;$('empty').hidden=true;$('work').hidden=false;
    reset();render();
  }
  function recalc(){
    const q=$('quantity').value.trim();
    if(!/^\d{1,12}$/.test(q)){error('请填写 0 到 999999999999 之间的整数件数。');return}
    task(()=>{
      const b=api.compute(a.base,{sku:$('sku').value,quantity:Number(q),priority:$('priority').value||null});
      if(JSON.stringify(b.options)!==JSON.stringify(a.options)){
        history.push(a.options);if(history.length>12)history.shift();
      }
      a=b;
      dirty=true;reset();render();
    });
  }
  function edit(){
    editing=true;error();controls();
  }
  $('sku').onchange=$('priority').onchange=$('quantity').oninput=edit;
  $('quantity').onkeydown=e=>{if(e.key==='Enter')recalc();if(e.key==='Escape')reset()};
  $('run').onclick=recalc;$('reset').onclick=reset;
  function simulate(q){$('quantity').value=q;edit();recalc()}
  $('undo').onclick=()=>task(()=>{
    a=api.compute(a.base,history.at(-1));
    history.pop();dirty=true;reset();render();
  });
  $('boost').onclick=()=>simulate(a.report.summary.upgrade.cost);
  $('points').onclick=e=>{
    const b=e.target.closest('[data-cost]');
    if(b)simulate(b.dataset.cost);
  };
  $('prev').onclick=()=>{pos-=per;points()};$('next').onclick=()=>{pos+=per;points()};
  $('choose').onclick=$('load').onclick=()=>$('file').click();
  $('file').onchange=()=>{
    const f=$('file').files[0];$('file').value='';
    if(!f||(dirty||editing)&&!confirm('放弃未保存的更改并载入另一份方案？'))return;
    task(async()=>{
      if(!/\.(html|json)$/i.test(f.name)||f.size>51*1024*1024)throw Error('请选择不超过 51 MiB 的 HTML 或 JSON 存档');
      open(await api.webOpen(api.parse(await f.text())));
    });
  };
  function send(ext,data,name="pool"){
    const type={xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',html:'text/html;charset=utf-8',json:'application/json'}[ext];
    const url=URL.createObjectURL(new Blob([data],{type})),link=document.createElement('a');
    link.download='boarddelta-'+name+'.'+ext;link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
  }
  $('excel').onclick=()=>task(()=>send('xlsx',poolSheet(a.report)));
  for(const id of ['json','save'])$(id).onclick=()=>task(async()=>{
    const doc=await api.webSave(a);
    if(id==='json')send('json',JSON.stringify(doc));else send('html',api.page(layout,doc));
    dirty=false;
  });
  $('plan').onclick=()=>task(async()=>send('json',JSON.stringify(await BoardCutover.webSave(a.plan)),'cutover'));
  const raw=$('boarddelta-pool').textContent.trim();
  $('empty').hidden=false;controls();
  if(raw&&raw!=='null')task(async()=>open(await api.webOpen(api.parse(raw))));
})();
