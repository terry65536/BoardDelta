'use strict';
function stockPanel($,esc,download,jump){
  let draft=null,table=null,book=null,report=null,active=null,rows=[],offset=0,generation=0;
  const size=6,labels=BoardStock.labels;
  const fmt=n=>n==null?'—':n.toLocaleString('en-US');
  const short=(s,n=48)=>esc(s?.length>n?s.slice(0,n)+'…':s||'—');
  const group=x=>draft.groups[x.index],ref=i=>draft.records[i].ref;
  const kit=kitPanel($,esc,download,index=>{
    toggle(true);
    if(index===undefined)return;
    $('#stscope').value='all';$('#stfind').value='';filter();
    offset=Math.floor(rows.findIndex(t=>t.index===index)/size)*size;
    select(report.items[index]);
  });
  const queue=queuePanel($,esc,download);
  let seedReceipt=false,seedDispatch=false;
  function toggle(on,kitting=false,receiving=false,planning=false){
    $('#qpanel').hidden=!planning;
    $('#qtab').setAttribute('aria-pressed',String(planning));
    $('#hr').hidden=!receiving;
    $('#htab').setAttribute('aria-pressed',String(receiving));
    $('#ktab').setAttribute('aria-pressed',String(kitting));
    $('#kit').hidden=!kitting;$('#stbody').hidden=!on||kitting||receiving||planning;
    $('#st').hidden=$('#stactions').hidden=!on;
    $('#gdplain').hidden=on;
    $('#stplain').setAttribute('aria-pressed',String(!on));
    $('#sttab').setAttribute('aria-pressed',String(on&&!kitting&&!receiving&&!planning));
  }
  function notice(s=''){
    $('#stnotice').hidden=!s;$('#stnotice').textContent=s;
  }
  function clear(){
    kit.clear();queue.clear();
    report=active=null;rows=[];offset=0;
    $('#stresult').hidden=$('#stjson').disabled=$('#stxlsx').disabled=true;
    for(const k of ['stats','list','lines','detail','hint','scope','range'])$('#st'+k).innerHTML='';
    $('#stfind').value='';notice();
  }
  function invalidate(){
    draft=null;$('#sttemplate').disabled=true;clear();
  }
  function reset(){
    generation++;seedReceipt=seedDispatch=false;invalidate();queue.reset();table=book=null;toggle(false);
    $('#stbook').hidden=true;$('#stsheet').innerHTML='';
    $('#stheader').value=$('#stname').textContent=$('#stfile').value='';
  }
  function demo(kitting=false,receiving=false){
    seedDispatch=['shelf','balance','transfer','reconcile'].includes($('#bcase').value)?$('#bcase').value:$('#bcase').value==='dispatch';
    seedReceipt=receiving&&['recover','handoff'].includes($('#bcase').value)?$('#bcase').value:receiving;
    table=BoardBomTable.parse(kitting?{name:'Orbit-kit.csv',raw:BoardKitSample}:{name:'Orbit-stock.csv',raw:BoardStockSample});
    $('#stname').textContent='模拟库存 · '+table.file;const planning=!!seedDispatch||$('#bcase').value==='queue';
    toggle(true,kitting&&!receiving&&!planning,receiving,planning);
  }
  function refresh(r){
    draft=r;clear();$('#sttemplate').disabled=r.status!=='ready';
    if(!table){
      notice(book?'请指定库存工作表和表头行。':'请导入库存 XLSX、CSV 或 TSV。按供应商料号逐项匹配，库存为零请填 0。可先下载当前工程的模板。');
      return;
    }
    try{report=BoardStock.plan(r,table).report}catch(e){notice(e.message);return}
    const {summary:s,source,status}=report,n=s.counts,ready=status==='ready';
    $('#stresult').hidden=$('#stjson').disabled=false;$('#stxlsx').disabled=!ready;
    const msg=[];
    if(r.status!=='ready')msg.push('工程草稿尚需核实');
    if(n.blocked)msg.push(n.blocked+' 组库存待核实，涉及 '+fmt(s.unknown)+' 件需求');
    if(!ready)msg.push('仅展示已核实组小计，暂停测算工作簿导出');
    if(source.defaults.length)msg.push(source.defaults.join('，'));
    notice(msg.join('。'));kit.refresh(report,undefined,seedReceipt);seedReceipt=false;queue.refresh(report,seedDispatch);seedDispatch=false;
    const portion=s.evaluated?Math.round(s.used*1000/s.evaluated)/10:0;
    $('#ststats').innerHTML='<div><div class="line"><span>库存抵扣 <b>'+fmt(s.used)+'</b></span><span>缺口 <b>'+fmt(s.gap)+'</b></span></div>'+
      '<div class="stbar" aria-hidden="true"><i style="width:'+portion+'%"></i></div></div>'+
      '<div><small>建议采购'+(ready?'':'小计')+'</small><strong>'+fmt(s.buy)+'</strong> 件</div>'+
      '<div><small>其中多购</small><b>'+fmt(s.extra)+'</b> 件</div>'+
      '<div><small>需采购 / 总组数</small><b>'+(n.exact+n.rounded)+'</b> / '+report.items.length+'</div>';
    $('#sthint').textContent=(source.sheet?source.sheet+' · ':'')+'表头 L'+source.header+' · 未参与 '+s.unusedRows+' 行。'+
      '下单前请复核库存与包装规则。';
    $('#stscope').innerHTML=[['all','全部物料',report.items.length],['buy','需采购',n.rounded+n.exact],
      ...Object.entries(labels).map(([k,v])=>[k,v,n[k]])].filter(t=>t[2]||t[0]==='all')
      .map(([k,v,z])=>'<option value="'+k+'">'+v+' '+z+'</option>').join('');
    $('#stscope').value='all';filter();
  }
  function filter(){
    if(!report)return;
    const q=$('#stfind').value.toLowerCase().trim(),scope=$('#stscope').value;
    const match=s=>s?.toLowerCase().includes(q);
    const rank={blocked:0,rounded:1,exact:2,covered:3};
    rows=report.items.filter(x=>(scope==='all'||scope===x.kind||scope==='buy'&&x.buy>0)&&
      (!q||match(x.sku)||match(x.mpn)||group(x).indices.some(i=>match(ref(i)))||x.sources.some(s=>match(s.location))))
      .sort((a,b)=>rank[a.kind]-rank[b.kind]||b.buy-a.buy||a.index-b.index);
    offset=0;select(rows[0]);
  }
  function select(item){
    active=item;
    $('#stlist').innerHTML=rows.slice(offset,offset+size).map(x=>{
      const ids=group(x).indices,refs=ids.slice(0,5).map(ref).join(' · ')+(ids.length>5?' …':'');
      return '<button data-st="'+x.index+'" aria-pressed="'+(x===active)+'" class="strow '+x.kind+'"><span><b>'+short(x.sku)+'</b><small>'+short(refs)+'</small></span>'+
        [x.need,x.used,x.gap].map(n=>'<span>'+fmt(n)+'</span>').join('')+'<strong>'+(x.buy==null?'待核实':fmt(x.buy))+'</strong></button>';
    }).join('')||'<p>没有符合条件的记录</p>';
    $('#strange').textContent=(rows.length?offset+1:0)+'–'+Math.min(offset+size,rows.length)+' / '+rows.length;
    $('#stprev').disabled=!offset;$('#stnext').disabled=offset+size>=rows.length;
    $('#stjump').hidden=!item;$('#stlines').innerHTML='';
    if(!item){$('#stdetail').textContent='请选择其他物料';return}
    const x=item;
    let body='<div class="line"><strong>'+short(x.sku,70)+'</strong><span class="gdtag '+x.kind+'">'+labels[x.kind]+'</span></div>'+
      '<p>'+short(x.mpn)+'　·　'+short(group(x).values.pkg)+'</p>';
    if(x.kind==='blocked')body+='<div class="gdreason">'+x.issues.slice(0,8).map(t=>esc(t)).join('<br>')+(x.issues.length>8?'<br>详见 JSON':'')+'</div>';
    else body+='<div class="gdmath"><small>需求 − 抵扣 = 缺口</small><br><b>'+fmt(x.need)+' − '+fmt(x.used)+' = <em>'+fmt(x.gap)+'</em></b>'+
      '<div>起订 '+fmt(x.moq)+' 件　·　每 '+fmt(x.pack)+' 件一包</div>'+
      (x.buy?'<b>'+fmt(x.buy/x.pack)+' 包 × '+fmt(x.pack)+' = <em>'+fmt(x.buy)+' 件</em></b><br>比缺口多 '+fmt(x.extra)+' 件':'<b>库存充足，无需采购</b>')+'</div>';
    $('#stdetail').innerHTML=body;
    const direct=report.source.mode==='available';
    if(x.sources.length)$('#stlines').innerHTML='<div class="line"><small>'+(direct?'直接可用':'账面 − 占用 − 安全库存')+'</small><b>可用 '+fmt(x.available)+'</b></div>'+
      x.sources.slice(0,8).map(s=>'<div class="line"><span>'+short(s.location||'未分库位',28)+' · L'+s.line+'</span><b>'+
      (direct?'':[s.onHand,s.reserved,s.safety].map(fmt).join(' − ')+' → ')+fmt(s.available)+'</b></div>').join('')+
      (x.sources.length>8?'<small>仅列前 8 个库位，其余见 JSON</small>':'');
  }
  async function apply(){
    if(!book)return;
    const id=++generation,key=$('#stsheet').value,line=$('#stheader').value.trim();
    table=null;clear();
    if(!key){notice('请先选择库存工作表。');return}
    try{
      if(line&&!/^[1-9]\d{0,6}$/.test(line))throw Error('库存表头行号无效');
      const sheet=await book.sheet(key);
      if(generation!==id)return;
      table=BoardStock.select(sheet,line?Number(line):undefined);
      $('#stheader').value=String(table.header);
      if(draft)refresh(draft);
    }catch(e){if(generation===id)notice(e.message)}
  }
  $('#stpick').onclick=()=>$('#stfile').click();
  $('#stfile').onchange=async e=>{
    const file=e.target.files[0];if(!file||!draft)return;
    const id=++generation;
    e.target.value='';book=table=null;clear();$('#stbook').hidden=true;
    $('#stname').textContent=file.name;$('#stheader').value='';
    notice('正在读取库存表…');
    try{
      if(file.size>8388608)throw Error('库存文件不能超过 8 MiB');
      if(/\.xlsx$/i.test(file.name)){
        const loaded=await BoardWorkbook.open(file.name,await file.arrayBuffer());
        if(id!==generation)return;
        book=loaded;$('#stbook').hidden=false;
        $('#stsheet').innerHTML='<option value="">选择工作表</option>'+book.names.map(name=>'<option value="'+esc(name)+'">'+esc(name)+'</option>').join('');
        $('#stsheet').value=book.names.length===1?book.names[0]:'';
        return apply();
      }
      const raw=await file.text();
      if(id!==generation)return;
      table=BoardBomTable.parse({name:file.name,raw});
      if(draft)refresh(draft);
    }catch(err){if(id===generation)notice(err.message)}
  };
  $('#stsheet').onchange=()=>{$('#stheader').value='';return apply()};
  $('#stheader').oninput=()=>{generation++;table=null;clear();notice('表头已修改，请点“应用”。')};
  $('#stapply').onclick=apply;
  $('#qtab').onclick=()=>{toggle(true,false,false,true);queue.show()};
  $('#htab').onclick=()=>toggle(true,false,true);
  $('#ktab').onclick=()=>toggle(true,true);
  $('#stplain').onclick=()=>toggle(false);$('#sttab').onclick=()=>toggle(true);
  $('#stscope').onchange=$('#stfind').oninput=filter;
  $('#stlist').onclick=e=>{
    const btn=e.target.closest('[data-st]');
    if(report&&btn)select(report.items[+btn.dataset.st]);
  };
  $('#stprev').onclick=()=>{if(offset){offset-=size;select(rows[offset])}};
  $('#stnext').onclick=()=>{if(offset+size<rows.length){offset+=size;select(rows[offset])}};
  $('#stjump').onclick=()=>{if(active){toggle(false);jump(active.index)}};
  $('#stjson').onclick=()=>{if(report)download('boarddelta-stock.json',report)};
  function save(template){
    if(draft?.status!=='ready'||(!template&&report?.status!=='ready'))return;
    try{
      const bytes=template?BoardDraftExcel.template(draft):BoardDraftExcel.build(draft,report);
      const a=document.createElement('a');
      a.download=template?'boarddelta-stock-template.xlsx':'boarddelta-stock.xlsx';
      a.href=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }catch(e){notice(e.message)}
  }
  $('#stxlsx').onclick=()=>save(false);$('#sttemplate').onclick=()=>save(true);
  return {reset,invalidate,refresh,demo,plain:()=>toggle(false)};
}
