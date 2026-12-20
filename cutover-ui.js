'use strict';
(()=>{
  const $=id=>document.getElementById(id),api=BoardCutover;
  const layout=CutoverLayout.replace('@@APP_BODY@@',()=>document.currentScript.textContent);
  const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
  const n=v=>v===null?'—':v.toLocaleString('en-US'),label={add:'新增贴装',remove:'移除贴装',replace:'换料'};
  const diff=v=>v>0?'+'+n(v):n(v);
  const missing=v=>v?'<span class="neg">'+n(v)+' 件</span>':'<span class="qty">齐</span>';
  const skuBtn=v=>v?'<button class="choose" data-sku="'+esc(v)+'">'+esc(v)+'</button>':'—';
  let a=null,r,dirty=false,busy=false,editing=false,undo=[],pos=0;
  const per=8;
  function error(msg=''){$('error').textContent=msg;$('error').hidden=!msg}
  function controls(){
    const locked=!a||busy||editing||!$('setup').hidden;
    for(const id of ['excel','save','json','allOld','allNew','fill','undo','maximum','sku','trace'])$(id).disabled=locked;
    $('undo').disabled||=!undo.length;
    $('maximum').disabled||=r?.summary.max===null;
    $('fill').disabled||=r?.summary.feasible;
    $('load').disabled=busy||editing;
    $('new').disabled=busy||editing||!$('setup').hidden;
    $('editBar').hidden=!editing;$('work').classList.toggle('editing',editing);
    $('ledger').inert=editing||busy;$('work').inert=$('setup').inert=busy;
    $('saved').textContent=dirty?'更改未保存':'仅本机使用';
  }
  async function task(fn){
    if(busy)return;
    busy=true;error();controls();
    try{await fn()}catch(e){error(e.message+(a?'。原方案已保留。':''))}
    finally{busy=false;controls()}
  }
  function metric(title,num,unit,detail,kind=''){
    return '<div class="'+kind+'"><span>'+title+'</span><b>'+num+'<i>'+unit+'</i></b><small>'+detail+'</small></div>';
  }
  function summary(){
    const s=r.summary,b=s.blocked,changed=r.changes;
    $('meta').textContent=r.board+'   /   '+(r.ticket||'未填写单号')+'   ·   备用 '+r.basisPoints/100+'%   ·   '+n(s.changes)+' 个位号变化';
    $('headline').textContent=b?b+' 批无法保住原目标':s.feasible?'可配新版 '+n(s.next)+' 块、旧版 '+n(s.old)+' 块':
      (s.next===s.goal?'全换新版':'当前方案')+'缺 '+n(s.missing)+' 件，最多可换 '+n(s.max)+' 块新版';
    $('metrics').innerHTML=metric('原产量目标',n(s.goal),'块',r.lots.length+' 批 · 不跨批借料')+
      metric('本次新版',n(s.next),'块','保留旧版 '+n(s.old)+' 块')+
      metric('可行新版范围',b?'—':s.min===s.max?n(s.max):n(s.min)+' – '+n(s.max),'块',b?'有批次无法达标':'保住各批目标','ok')+
      metric('本次仍缺',n(s.missing),'件','已模拟补入 '+n(s.extra)+' 件',s.missing?'warn':'ok');
    const tips=[];
    if(s.sourceStatus!=='match')tips.push('原终盘仍有待核项，本次只沿用实点数量。');
    if(changed.length){
      const first=changed[0];tips.push(first.ref+'　'+(first.old||'未贴装')+' → '+(first.next||'未贴装')+(changed.length>1?' 等 '+n(changed.length)+' 处变更。':'。'));
    }else tips.push('两版贴装位号和供应商料号一致。');
    if(s.shortLots)tips.push('当前 '+n(s.shortLots)+' 批缺料，涉及 '+n(s.shortSkus)+' 种料号。');
    if(s.reduced||s.increased)tips.push('相比全用旧版，增加需求 '+n(s.increased)+' 件，减少需求 '+n(s.reduced)+' 件。');
    if(!s.shortLots&&s.newMissing)tips.push('若全部换成新版，还缺 '+n(s.newMissing)+' 件。');
    $('note').classList.toggle('warn',s.sourceStatus!=='match'||!s.feasible);$('note').textContent=tips.join(' ');
    $('files').textContent='旧版 '+r.oldFile+'　/　新版 '+r.newFile+'　/　终盘 '+r.finalId.slice(0,12)+'。旧版按料号和每板用量匹配，位号与规格请对照工程。';
  }
  const input=(kind,i,val,lot,title)=>'<input inputmode="numeric" autocomplete="off" aria-label="'+esc(lot)+' 批'+title+'" data-'+kind+'="'+i+'" value="'+val+'">';
  function batches(){
    $('lots').innerHTML=r.lots.map((t,i)=>{
      const range=t.max===null?'无解':t.min===t.max?n(t.min):n(t.min)+' – '+n(t.max);
      return '<div class="lot"><b>'+esc(t.lot)+' 批</b><span>'+n(t.goal)+'</span><span>'+range+'</span>'+
        input('split',i,t.next,t.lot,'新版板数')+'<span>'+n(t.old)+'</span>'+missing(t.missing)+'</div>';
    }).join('');
    const blocking=r.lots.find(t=>t.max===null),limited=r.lots.find(t=>t.next>t.max||t.next<t.min);
    $('rangeNote').textContent=blocking?blocking.lot+' 批的数量约束无法同时满足，请查 '+[...new Set([blocking.lower,blocking.upper].filter(Boolean))].join('、')+'。':
      limited?limited.lot+' 批受 '+(limited.next>limited.max?limited.upper:limited.lower)+' 限制。选择“按上限分配”可在不降低各批目标的前提下尽量多配新版。':
      '每批总板数固定。两版共用同一料号时，在本批合并净用量后向上取整备用件。';
  }
  function stock(){
    const sku=$('sku').value,material=r.materials.find(t=>t.sku===sku);
    const rows=r.rows.filter(t=>t.sku===sku);
    $('extra').innerHTML=rows.map((t,i)=>'<div class="stock"><b>'+esc(t.lot)+' 批</b><span>'+(t.unlisted?'未列':n(t.actual))+
      '</span><span>'+n(t.need)+'</span>'+input('add',i,t.extra,t.lot,'试补件数')+missing(t.missing)+'</div>').join('');
    $('trace').hidden=!material.changedRefs;
    $('trace').textContent='查关联位号 · '+material.refs.slice(0,3).join('、')+(material.changedRefs>3?' 等 '+n(material.changedRefs)+' 处':'')+' ↓';
    $('skuNote').textContent='单板 '+n(material.before)+' → '+n(material.after)+' 件。'+
      (rows.some(t=>t.unlisted)?'未列入该批终盘的物料按 0 件可用试算。':'')+'“试补当前缺口”会补齐清单中所有料号，仅用于模拟。';
  }
  function ledger(){
    const scope=$('scope').value,search=$('find').value.toLowerCase().trim(),all=['changes','materials'].includes(scope);
    $('lot').disabled=all;const lot=all?'':$('lot').value;
    const matches=v=>String(v??'').toLowerCase().includes(search);
    const hit=new Set();
    if(search)for(const t of r.changes)if(matches(t.ref)){hit.add(t.old);hit.add(t.next)}
    const exact=scope==='changes'&&$('find').dataset.exact;
    const data=(scope==='gaps'?r.rows.filter(t=>t.missing):scope==='extra'?r.rows.filter(t=>t.extra):r[scope]).filter(t=>(!lot||t.lot===lot)&&
      (exact?t.old===exact||t.next===exact:!search||(scope==='changes'?[t.ref,t.old,t.next].some(matches):matches(t.sku)||hit.has(t.sku))));
    let head=['料号','批次','实点计入','模拟试补','净量 + 备用','合计需求','仍缺'];
    let line=t=>[skuBtn(t.sku),esc(t.lot)+' 批',t.unlisted?'未列':n(t.actual),n(t.extra),n(t.net)+' + '+n(t.spare),n(t.need),missing(t.missing)];
    let tip='点料号可查看各批试补。未列入该批终盘的料号按 0 件计，不代表仓库没有。';
    if(scope==='changes'){
      head=['位号','变化','旧版料号','旧表原行','新版料号','新表原行','单板用量'];
      const bySku=new Map(r.materials.map(t=>[t.sku,t]));
      line=t=>[esc(t.ref),label[t.kind],skuBtn(t.old),t.oldLine?'L'+t.oldLine:'—',skuBtn(t.next),t.newLine?'L'+t.newLine:'—',t.next?n(bySku.get(t.next).after)+' 件':'—'];
      tip='按位号与供应商料号比较。原行为输入 BOM 表格的行号。末列是新版中该料号的单板合计。';
    }else if(scope==='materials'){
      head=['料号','旧版单板','新版单板','实点计入','模拟试补','需求变化','仍缺'];
      line=t=>[skuBtn(t.sku),n(t.before),n(t.after),n(t.held),n(t.extra),diff(t.need-t.oldNeed),missing(t.missing)];
      tip='需求变化与全用旧版相比。各批先算缺口再合计，不能用另一批的余量抵扣。';
    }
    $('tip').textContent=tip;
    if(pos>=data.length)pos=0;
    $('list').innerHTML=data.length?'<div class="item head">'+head.map(h=>'<span>'+h+'</span>').join('')+'</div>'+
      data.slice(pos,pos+per).map(t=>'<div class="item">'+line(t).map((v,i)=>'<span><i>'+head[i]+'</i>'+v+'</span>').join('')+'</div>').join(''):
      '<p>'+(!search&&!lot&&scope==='gaps'?'在当前试算条件下，各批均能达到目标。':'没有符合条件的记录。')+'</p>';
    $('range').textContent=data.length?(pos+1)+'–'+Math.min(pos+per,data.length)+' / '+data.length:'0 条';
    $('pages').hidden=data.length<=per;$('prev').disabled=!pos;$('next').disabled=pos+per>=data.length;
  }
  function reset(){pos=0;delete $('find').dataset.exact;$('scope').value=r.summary.missing?'gaps':r.changes.length?'changes':'materials';$('lot').value='';$('find').value='';ledger()}
  function render(fresh=false){
    r=a.report;editing=false;error();
    if(fresh){
      $('sku').innerHTML=r.materials.map(t=>'<option value="'+esc(t.sku)+'">'+esc(t.sku)+'　'+esc([t.value,t.pkg].filter(Boolean).join(' · '))+'</option>').join('');
      $('sku').value=(r.rows.find(t=>t.missing)||r.materials.find(t=>t.delta>0)||r.materials[0]).sku;
      $('lot').innerHTML='<option value="">全部批次</option>'+r.lots.map(t=>'<option>'+esc(t.lot)+'</option>').join('');
    }
    summary();batches();stock();reset();controls();
  }
  function open(next){
    $('setup').hidden=true;$('work').hidden=false;a=next;undo=[];dirty=false;render(true);
  }
  function change(options,remember=true){
    const next=api.compute(a.ctx,options);
    if(remember){
      if(JSON.stringify(a.options)===JSON.stringify(next.options)){render();return}
      undo.push(a.options);if(undo.length>20)undo.shift();
    }
    a=next;dirty=true;render();
  }
  function setSplit(fn){change({...a.options,split:r.lots.map(fn)})}
  $('maximum').onclick=()=>setSplit(t=>t.max);
  $('allOld').onclick=()=>setSplit(()=>0);$('allNew').onclick=()=>setSplit(t=>t.goal);
  $('undo').onclick=()=>{if(undo.length)change(undo.pop(),false)};
  $('fill').onclick=()=>{
    const extra=r.rows.filter(t=>t.extra||t.missing).map(t=>[t.lot,t.sku,t.extra+t.missing]);
    try{change({...a.options,extra})}catch(e){error('试补数量超出上限。'+e.message)}
  };
  $('lots').oninput=$('extra').oninput=e=>{
    editing=true;
    e.target.removeAttribute('aria-invalid');
    $('editBar').querySelector('span').textContent='正在编辑，结果尚未更新。按回车或点应用试算。';
    controls();
  };
  $('discard').onclick=()=>render();
  function apply(){
    const split=[],extra=a.options.extra.filter(t=>t[1]!==$('sku').value);
    let message='';
    for(const el of document.querySelectorAll('[data-split],[data-add]')){
      const isBoard=el.hasAttribute('data-split'),i=+(el.dataset.split??el.dataset.add),lot=r.lots[i];
      const max=isBoard?lot.goal:999999999;
      el.removeAttribute('aria-invalid');
      if(!/^(0|[1-9]\d{0,8})$/.test(el.value)||Number(el.value)>max){
        el.setAttribute('aria-invalid','true');
        message||=lot.lot+' 批'+(isBoard?'新版板数':'试补件数')+'须填 0 至 '+n(max)+' 的整数。';continue;
      }
      const v=Number(el.value);
      if(isBoard)split.push(v);else if(v)extra.push([lot.lot,$('sku').value,v]);
    }
    if(message){$('editBar').querySelector('span').textContent=message;return}
    change({split,extra});
  }
  $('apply').onclick=apply;
  $('lots').onkeydown=$('extra').onkeydown=e=>{if(editing&&!e.isComposing&&e.key==='Enter')apply()};
  $('sku').onchange=stock;
  $('list').onclick=e=>{const b=e.target.closest('[data-sku]');if(b){$('sku').value=b.dataset.sku;stock();$('supply').scrollIntoView({block:'nearest'});$('sku').focus({preventScroll:true})}};
  $('trace').onclick=()=>{
    $('scope').value='changes';$('lot').value='';$('find').value=$('sku').value;
    $('find').dataset.exact=$('sku').value;pos=0;ledger();$('ledger').scrollIntoView({block:'nearest'});
  };
  $('scope').onchange=$('lot').onchange=$('find').oninput=()=>{pos=0;delete $('find').dataset.exact;ledger()};
  $('reset').onclick=reset;$('prev').onclick=()=>{pos-=per;ledger()};$('next').onclick=()=>{pos+=per;ledger()};
  function start(){
    $('setup').hidden=false;$('cancel').hidden=!a;$('work').hidden=true;
    for(const id of ['base','before','after']){
      const el=$(id);el.value='';
      el.onchange=()=>{el.nextElementSibling.textContent=el.files[0]?.name||'选择文件'};
      el.onchange();
    }
    error();controls();
  }
  $('new').onclick=start;$('cancel').onclick=()=>{$('setup').hidden=true;$('work').hidden=false;error();controls()};
  const allow=()=>!dirty||confirm('当前方案尚未保存，载入后会替换本页数据。是否继续？');
  $('run').onclick=()=>{
    const [f,x,y]=['base','before','after'].map(id=>$(id).files[0]);
    if(!f||!x||!y){error('请先选择一份终盘进度和两版 BOM。');return}
    if(!allow())return;
    task(async()=>{
      if(!/\.(json|html)$/i.test(f.name)||f.size>34*1024*1024)throw Error('请选择不超过 34 MiB 的终盘进度');
      const ctx=await api.webBuild({final:BoardFinal.parse(await f.text()),oldBom:await CutoverBom.webRead(x),newBom:await CutoverBom.webRead(y)});
      open(api.compute(ctx));
    });
  };
  $('load').onclick=()=>$('file').click();
  $('file').onchange=()=>{
    const f=$('file').files[0];$('file').value='';if(!f||!allow())return;
    task(async()=>{
      if(!/\.(html|json)$/i.test(f.name)||f.size>50*1024*1024)throw Error('请选择不超过 50 MiB 的试算存档');
      open(await api.webOpen(api.parse(await f.text())));
    });
  };
  function send(ext,data){
    const type={xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',html:'text/html;charset=utf-8',json:'application/json'}[ext];
    const url=URL.createObjectURL(new Blob([data],{type})),link=document.createElement('a');
    link.download='boarddelta-cutover.'+ext;link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
  }
  $('excel').onclick=()=>task(()=>send('xlsx',cutoverSheet(r)));
  for(const id of ['json','save'])$(id).onclick=()=>task(async()=>{
    const doc=await api.webSave(a);
    if(id==='json')send('json',JSON.stringify(doc));else send('html',api.page(layout,doc));
    dirty=false;
  });
  const raw=$('boarddelta-cutover').textContent.trim();
  start();if(raw&&raw!=='null')task(async()=>open(await api.webOpen(api.parse(raw))));
})();
