'use strict';
function shelfPanel($,esc,fmt,record,refresh){
  let data=null,row=null,dirty=false,start=0;
  const size=4;
  const hint='留空表示未复点，填 0 表示已确认不可用。每条原库存行只计算一次。';
  function clear(){
    data=row=null;dirty=false;start=0;
    $('#sfqty').value='';
    for(const id of ['summary','progress','line','math','label','tip','head','counter','steps','lots','context'])$('#sf'+id).textContent='';
    $('#sfview').hidden=$('#sfnav').hidden=true;
  }
  function controls(){
    $('#sfline').disabled=dirty;
    $('#sfout').inert=dirty;
    $('#sfapply').disabled=!dirty;
    $('#sfundo').hidden=!dirty;
  }
  function select(line){
    const t=data.rows.find(x=>x.line===line)||data.rows[0];
    dirty=false;row=t;
    $('#sfempty').hidden=!!t;$('#sfform').hidden=!t;
    if(t){
      $('#sfline').value=String(t.line);
      $('#sfmath').innerHTML=[['初始可用',t.available],['各批实领',t.counted],['账面仓余',t.balance]].map(([k,v])=>'<div><small>'+k+'</small><b>'+fmt(v)+'</b></div>').join('');
      $('#sflabel').textContent=t.location+' · L'+t.line+' 核实可补领件数（最多 '+fmt(t.balance)+'）';
      $('#sfqty').value=t.verified??'';
      $('#sftip').textContent=hint;$('#sfqty').setAttribute('aria-invalid','false');
    }
    controls();
  }
  function page(){
    const ok=data.summary.feasible;
    const all=ok?data.steps:data.materials.filter(g=>g.missing);
    const first=start+1,last=Math.min(start+size,all.length);
    $('#sfhead').textContent=ok?'联合试算步骤':'保底仍缺的物料';
    $('#sfcounter').textContent=first+'–'+last+' / '+all.length;
    $('#sfprev').disabled=!start;$('#sfnext').disabled=last===all.length;$('#sfpages').hidden=all.length<=size;
    $('#sfsteps').innerHTML=all.slice(start,last).map((x,i)=>{
      if(!ok)return '<div class="sfshort"><div class="line"><b>'+esc(x.sku)+'</b><strong>仍缺 '+fmt(x.missing)+' 件</strong></div><div>调剂后缺 '+fmt(x.gap)+' 件，已核实仓余可覆盖 '+fmt(x.covered)+' 件。</div><div>'+
        (x.bestMissing?'即使其余候选行全可用，还缺 '+fmt(x.bestMissing)+' 件。':'请核实该料号的原库位余量。')+'</div>';
      const from=x.kind==='shelf'?'仓余':esc(x.from)+' 批';
      return '<div class="sfstep '+x.kind+'"><i>'+String(start+i+1).padStart(2,'0')+'</i><div><b>'+esc(x.sku)+'</b>　'+from+' → '+esc(x.to)+' 批'+
        '<small>'+esc(x.location||'未标库位')+' · L'+x.line+'　来源 '+fmt(x.fromBefore)+' → '+fmt(x.fromAfter)+'　接收 '+fmt(x.toBefore)+' → '+fmt(x.toAfter)+'</small></div>'+
        '<strong>'+(x.kind==='shelf'?'补领':'调剂')+' '+fmt(x.qty)+' 件</strong></div>';
    }).join('');
  }
  function draw(r,preferred){
    data=r.shelf;start=0;
    const s=data.summary,ok=s.feasible;
    const targets=r.protection.targets.map(x=>x.lot+' 批 ≥ '+fmt(x.minimum)+' 块').join('，');
    const label=ok?'全部保底可满足':s.bestMissing?'仓余仍不足':'需核实仓余';
    const note=ok?'按复点调剂 '+fmt(s.transferred)+' 件，最少再补领 '+fmt(s.withdrawn)+' 件。':
      '仅调剂还差 '+fmt(s.gap)+' 件。'+(s.bestMissing?'本情景暂不生成步骤。':'请先确认现场可用量。');
    const stat=(k,n,u)=>'<div><small>'+k+'</small><b>'+fmt(n)+' <em>'+u+'</em></b></div>';
    $('#sfsummary').className=ok?'sfready':'';
    $('#sfsummary').innerHTML='<div><strong>'+label+'</strong><p>'+esc(targets)+'</p><p>'+note+'</p></div><div id="sfstats">'+
      stat('当前可配',s.current,'块')+stat(ok?'最少补领':'仍缺',ok?s.withdrawn:s.missing,'件')+stat('保底试算',s.projected,'块')+'</div>';
    $('#sfprogress').textContent='已复点 '+s.checked+' / '+s.candidates+' 行';
    $('#sfline').innerHTML=data.rows.map(t=>'<option value="'+t.line+'">'+esc(t.sku)+' · '+esc(t.location)+' · L'+t.line+'　'+
      (t.verified===null?'未复点':'可用 '+fmt(t.verified)+' 件')+'</option>').join('');
    select(preferred??row?.line);
    page();
    $('#sflots').innerHTML='<div><span>批次</span><span>当前</span><span>保底</span><span>试算后</span></div>'+
      data.lots.map(j=>'<div class="'+(j.minimum?'sffloor':'')+'"><b>'+esc(j.lot)+'</b><span>'+fmt(j.current)+'</span><span>'+fmt(j.minimum)+'</span><b>'+fmt(j.projected)+'</b></div>').join('');
  }
  function apply(){
    if(!row||!dirty)return;
    const value=$('#sfqty').value;
    if(value!==''&&(!/^\d{1,9}$/.test(value)||Number(value)>row.balance)){
      $('#sftip').textContent='请输入 0 到 '+fmt(row.balance)+' 的整数，试算尚未更新。';
      $('#sfqty').setAttribute('aria-invalid','true');return;
    }
    dirty=false;record(row.line,value===''?null:Number(value));
  }
  $('#sfqty').oninput=()=>{dirty=true;$('#sftip').textContent='更新试算后才能保存或导出。';controls();refresh()};
  $('#sfqty').onkeydown=e=>{if(e.key==='Enter')apply();if(e.key==='Escape'){select(row.line);refresh()}};
  $('#sfapply').onclick=apply;
  $('#sfundo').onclick=()=>{select(row.line);refresh()};
  $('#sfline').onchange=e=>select(+e.target.value);
  $('#sfprev').onclick=()=>{if(start){start-=size;page()}};
  $('#sfnext').onclick=()=>{if(!$('#sfnext').disabled){start+=size;page()}};
  return {draw,clear,editing:()=>dirty};
}
