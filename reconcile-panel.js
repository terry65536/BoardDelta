'use strict';
function reconcilePanel($,esc,download,refresh,notify){
  const api=BoardReconcile,dp=BoardDispatch,fmt=n=>n==null?'—':n.toLocaleString('en-US');
  const diff=n=>n==null?'—':(n>0?'+':'')+fmt(n),size=5;
  let plan=null,r=null,values=new Map(),stage=null,busy=false,dirty=false,active=false,generation=0;
  let choices=[],selected=null,pos=0,isDemo=false,index=new Map(),related=new Map();
  const correction=correctPanel($,esc,download);
  const lock=()=>dirty||busy||!!stage;
  function message(s=''){$('#acmsg').hidden=!s;$('#acmsg').textContent=s}
  function controls(){
    $('#acback').disabled=$('#acexcel').disabled=$('#acsave').disabled=lock();
    $('#acfiles').inert=$('#fxentry').inert=lock();
    $('#acwork').inert=!!stage||busy;
    $('#acpreview').hidden=!stage;
    $('#acset').disabled=!dirty;$('#acundo').hidden=!dirty;
    for(const id of ['filter','list','pages','right'])$('#ac'+id).inert=lock();
    refresh();
  }
  function clear(){
    correction.clear();
    generation++;plan=r=stage=selected=null;active=busy=dirty=isDemo=false;
    values=new Map();choices=[];index.clear();related.clear();pos=0;
    $('#acview').hidden=true;$('#trmain').hidden=false;
    $('#acfind').value=$('#acqty').value=$('#acfile').value='';
    for(const id of ['msg','change','status','reason','stats','list','lots','evidence','peers','label','id','material','bin'])$('#ac'+id).textContent='';
  }
  async function open(q,audit,report,seed){
    if(active||busy)return;
    busy=true;refresh();
    const id=++generation;
    try{
      const next=await api.webPlan(q,audit,report);
      if(id!==generation)return;
      const same=plan?.signature.hash===next.signature.hash,previous=!!plan;
      plan=next;
      if(!same){
        values=seed?api.example(plan,'wrong'):new Map();isDemo=seed;
        $('#acdemo').value=seed?'wrong':'blank';
      }
      $('#acdemo').hidden=!isDemo;
      active=true;$('#trmain').hidden=true;$('#acview').hidden=false;
      $('#acid').textContent=(isDemo?'模拟数据 · ':'')+'复核 '+plan.signature.hash.slice(0,12);
      message(previous&&!same?'试算条件已变，请重新导入或填写本方案的实点。':'');
      reset();
    }catch(e){active=false;$('#acview').hidden=true;$('#trmain').hidden=false;notify(e.message)}
    finally{if(id===generation){busy=false;controls()}}
  }
  function reset(){
    $('#acscope').value='attention';$('#acfind').value='';
    calculate();
  }
  function calculate(prefer){
    r=api.check(plan,values).report;
    correction.prepare(plan.q,r);
    const s=r.summary;
    index=new Map(r.bins.map(t=>[t.line,t]));related=new Map();
    for(const t of r.rows){
      if(!related.has(t.line))related.set(t.line,[]);
      related.get(t.line).push(t);
    }
    const missed=r.lots.filter(j=>j.floor==='miss');
    const alert=missed.slice(0,3).map(j=>j.lot+' 批少 '+fmt(j.minimum-j.count)+' 块').join('，');
    const headline=r.status==='over'?'有 '+s.over+' 个库存行超出可用量':
      r.status==='pending'?'还有 '+fmt(s.pending)+' 行待实点':
      r.status==='match'?'全部 '+fmt(s.lines)+' 行与试算相符':
      (s.sameTotal&&s.sameCapacity?'总量和板数相符，':'')+(missed.length?alert+(missed.length>3?' 等':''):'有 '+s.differences+' 行数量不符');
    $('#acsummary').className='ac'+r.status;
    $('#acstatus').textContent=headline;
    const hidden=r.bins.find(t=>t.hidden);
    $('#acreason').textContent=r.status==='over'?'受影响批次暂停计算，请核对实点或原库存。':
      r.status==='pending'?'空白不计作 0。未填完的批次暂不判断保底。':
      r.status==='match'?'逐批实点与预计数量一致。数量核对无法证明交接过程。':
      hidden?hidden.sku+' · L'+hidden.line+' 有 '+fmt(hidden.offsetQty)+' 件批次差异互相抵消。请核对各批持有量。':
      '较试算多 '+fmt(s.extra)+' 件，少 '+fmt(s.short)+' 件。请按批次及原行核对。';
    const stat=(label,a,b,unit)=>'<div><small>'+label+'</small><b>'+fmt(a)+' <em>/ '+fmt(b)+' '+unit+'</em></b></div>';
    $('#acstats').innerHTML=stat('实点 / 试算',s.count,s.target,'件')+stat('可配 / 试算',s.boardsCount,s.boardsTarget,'块')+
      stat('达标 / 保底',s.floorCount?s.floorCount-s.floorMiss-s.floorUnknown:null,s.floorCount||null,'批');
    $('#acprogress').textContent='已实点 '+fmt(s.entered)+' / '+fmt(s.lines)+' 行';
    $('#acfloor').textContent=s.floorMiss+' 批未达标 · '+s.floorUnknown+' 批待核实';
    $('#aclots').innerHTML='<div><span>批次</span><span>调剂前</span><span>试算</span><span>实点</span><span>保底</span></div>'+
      r.lots.map(j=>'<div class="aclot-'+j.floor+'"><b>'+esc(j.lot)+'</b><span>'+fmt(j.before)+'</span><span>'+fmt(j.target)+'</span><b>'+fmt(j.count)+'</b><span>'+fmt(j.minimum)+'</span></div>').join('');
    if(r.status==='match'&&$('#acscope').value==='attention')$('#acscope').value='all';
    filter(prefer);
  }
  function filter(prefer){
    const term=$('#acfind').value.trim().toLowerCase(),mode=$('#acscope').value;
    choices=r.rows.filter(t=>(mode==='all'||mode==='attention'&&(t.kind!=='equal'||t.over)||
      mode==='hidden'&&t.diff&&index.get(t.line).hidden||mode==='pending'&&t.count===null)&&
      (!term||[t.sku,t.lot,t.location,t.mpn,'L'+t.line].some(v=>v&&v.toLowerCase().includes(term))));
    const rank=t=>t.over?0:t.diff&&index.get(t.line).hidden?1:t.diff?2:t.count===null?3:4;
    if(mode==='attention')choices.sort((x,y)=>rank(x)-rank(y));
    const i=Math.max(0,choices.findIndex(t=>dp.key(t)===prefer));
    pos=Math.floor(i/size)*size;
    select(choices[i]);
  }
  function select(t){
    selected=t;
    $('#aclist').innerHTML=choices.slice(pos,pos+size).map(x=>'<button class="acrow ac'+x.kind+'" data-ackey="'+esc(dp.key(x))+'" aria-pressed="'+(x===t)+'"><span><b>'+
      esc(x.lot)+' 批 · '+esc(x.sku)+'</b><small>'+esc(x.location||'未标库位')+' · L'+x.line+(x.over?' · 超可用':'')+'</small></span><span>'+fmt(x.target)+'</span><b>'+fmt(x.count)+'</b><strong>'+diff(x.diff)+'</strong></button>').join('')||'<p>当前筛选没有记录。</p>';
    $('#acpages').hidden=choices.length<=size;
    $('#acprev').disabled=!pos;$('#acnext').disabled=pos+size>=choices.length;
    $('#acrange').textContent=(pos+1)+'–'+Math.min(pos+size,choices.length)+' / '+choices.length;
    $('#acedit').hidden=$('#acdetail').hidden=!t;
    if(t){
      $('#acqty').value=t.count??'';
      $('#aclabel').textContent=t.lot+' 批 · '+t.sku+' · L'+t.line+' 调剂后实点';
      const b=index.get(t.line);
      $('#acmaterial').textContent='L'+t.line+' · '+t.sku;
      $('#acbin').textContent='实点 '+fmt(b.count)+' / 试算 '+fmt(b.target)+' 件';
      const peers=related.get(t.line);
      $('#acpeers').innerHTML=peers.map(x=>'<button data-peer="'+esc(dp.key(x))+'" aria-pressed="'+(x===t)+'" class="ac'+x.kind+'">'+
        '<b>'+esc(x.lot)+' 批</b><span>'+fmt(x.count)+' 件</span><strong>'+diff(x.diff)+'</strong></button>').join('');
      const expected=t.steps.map(i=>{
        const a=r.steps[i-1];
        return '步骤 '+i+'　'+(a.kind==='shelf'?'仓余':a.from+' 批')+' → '+a.to+' 批 '+fmt(a.qty)+' 件';
      });
      $('#acevidence').textContent='原实领 '+fmt(t.before)+' 件，试算 '+fmt(t.target)+' 件。'+
        (expected.length?'预计关联'+expected.join('，')+'。':'试算没有改变这一行。')+
        (b.hidden?' 同一原行合计相符，请核对批次标签。':'');
    }
    controls();
  }
  function apply(){
    if(!selected||!dirty||stage||busy)return;
    const raw=$('#acqty').value;
    if(raw!==''&&!/^\d{1,9}$/.test(raw)){message('请输入 0 至 999999999 的整数，未实点请留空。');return}
    const k=dp.key(selected);
    values.set(k,raw===''?null:Number(raw));dirty=false;
    if(isDemo)$('#acid').textContent='演练已编辑 · 复核 '+plan.signature.hash.slice(0,12);
    isDemo=false;$('#acdemo').hidden=true;
    message('已更新此页实点。原实领、试算和库存记录保持不变。');
    calculate(k);
  }
  function saveExcel(blank){
    try{
      const bytes=BoardDraftExcel.reconcile(r,blank),a=document.createElement('a');
      a.download=blank?'boarddelta-after-template.xlsx':'boarddelta-after.xlsx';
      a.href=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }catch(err){message(err.message)}
  }
  $('#acback').onclick=()=>{
    if(lock())return;
    active=false;$('#acview').hidden=true;$('#trmain').hidden=false;refresh();
  };
  $('#acdemo').onchange=e=>{if(isDemo&&!lock()){values=api.example(plan,e.target.value);message();reset()}};
  $('#acscope').onchange=$('#acfind').oninput=()=>filter();
  $('#acprev').onclick=()=>{if(pos){pos-=size;select(choices[pos])}};
  $('#acnext').onclick=()=>{if(pos+size<choices.length){pos+=size;select(choices[pos])}};
  $('#aclist').onclick=e=>{const b=e.target.closest('[data-ackey]');if(b&&!lock())select(choices.find(t=>dp.key(t)===b.dataset.ackey))};
  $('#acpeers').onclick=e=>{
    const b=e.target.closest('[data-peer]');if(!b||lock())return;
    $('#acscope').value='all';$('#acfind').value='';filter(b.dataset.peer);
  };
  $('#acqty').oninput=()=>{dirty=true;message();controls()};
  $('#acqty').onkeydown=e=>{if(e.key==='Enter')apply()};
  $('#acset').onclick=apply;
  $('#acundo').onclick=()=>{dirty=false;message();select(selected)};
  $('#actemplate').onclick=()=>saveExcel(true);
  $('#acexcel').onclick=()=>saveExcel(false);
  $('#acsave').onclick=()=>{
    const data=api.archive(r);
    if(new Blob([JSON.stringify(data,null,2)]).size>67108864){message('实点 JSON 超过 64 MiB，请分批核对。');return}
    download('boarddelta-after.json',data);
  };
  $('#acload').onclick=()=>$('#acfile').click();
  $('#acfile').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f||lock()||!plan)return;
    const id=++generation,base=plan;busy=true;controls();message('正在核对排料、方案和全部回填行…');
    try{
      BoardReceipt.checkSize(f.name,f.size);
      let incoming;
      if(/\.xlsx$/i.test(f.name)){
        const book=await BoardWorkbook.open(f.name,await f.arrayBuffer());
        if(!book.names.includes('复核回填'))throw Error('请使用含“复核回填”工作表的文件');
        incoming=api.fromSheet(base,await book.sheet('复核回填'));
      }else if(/\.json$/i.test(f.name))incoming=api.fromJSON(base,await f.text());
      else throw Error('仅接受复核回填 XLSX 或 JSON');
      if(id!==generation)return;
      const next=api.check(base,incoming).report;
      const changes=next.rows.filter((x,i)=>x.count!==r.rows[i].count).length;
      $('#acchange').textContent=f.name+' · 将改变 '+changes+' 行，未填 '+next.summary.pending+' 行。核对结果为'+api.labels[next.status]+'。';
      stage=incoming;message();
    }catch(e){if(id===generation)message(e.message+'。当前实点已保留。')}
    finally{if(id===generation){busy=false;controls()}}
  };
  $('#accancel').onclick=()=>{stage=null;controls();message('已保留当前实点。')};
  $('#acuse').onclick=()=>{
    if(!stage)return;
    values=stage;stage=null;isDemo=false;$('#acdemo').hidden=true;
    $('#acid').textContent='复核 '+plan.signature.hash.slice(0,12);
    reset();message('已载入实点，仅作数量复核。');
  };
  return {open,clear,locked:()=>active||busy};
}
