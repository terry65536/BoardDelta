'use strict';
function queuePanel($,esc,download){
  const api=BoardQueue,fmt=n=>n.toLocaleString('en-US'),size=5;
  const clone=rows=>rows.map(({lot,boards})=>({lot,boards}));
  let stock=null,mode='best',jobs=[],last=[],r=null,rows=[],offset=0;
  const dispatch=dispatchPanel($,esc,download);
  function notice(s=''){$('#qnotice').textContent=s;$('#qnotice').hidden=!s}
  function clear(){
    dispatch.clear();stock=r=null;rows=[];offset=0;
    $('#qbody').hidden=true;
    for(const k of ['modes','explain','math','sum','jobs','list','head','tally','range','hint','which'])$('#q'+k).textContent='';
    $('#qfind').value='';$('#qscope').value='picks';notice();
  }
  function reset(){last=[];jobs=[];mode='best'}
  function refresh(s,seed){
    stock=s;
    if(['shelf','balance','reconcile'].includes(seed)){last=BoardBalance.jobs();mode='best'}
    if(!$('#qpanel').hidden)show();
    if(seed&&r)dispatch.open(seed);
  }
  function show(){
    if(!stock||!$('#qbody').hidden)return;
    if(stock.status!=='ready'){notice('请先在“库存与缺口”核实全部物料。暂不能分批。');return}
    const n=stock.draft.batch.boards;
    if(n<2){notice('分批排料至少需要 2 块板。请调整上方工程板数，再点“重新计算”。');return}
    jobs=last.reduce((a,j)=>a+j.boards,0)===n?clone(last):api.example(n);
    $('#qbody').hidden=false;
    solve();
  }
  function solve(){
    try{
      r=api.plan(stock,jobs,mode).report;
      dispatch.bind(r,stock);
      last=clone(r.lots);jobs=clone(last);notice();draw();
    }catch(e){dirty(e.message)}
  }
  function dirty(msg){
    r=null;
    $('#qmodes').hidden=$('#qright').hidden=$('#qmath').hidden=$('#qexplain').hidden=true;
    $('#trtab').disabled=$('#qdopen').disabled=$('#qjson').disabled=$('#qexcel').disabled=$('#qadd').disabled=true;
    $('#qundo').hidden=!last.length;$('#qcalc').disabled=false;
    $('#qjobs').className='qediting';
    $('#qhint').textContent='重算并核实结果后才可导出。';
    $('#qsum').textContent='目标 '+fmt(stock.draft.batch.boards)+' 块';
    notice(msg||'批次已编辑，请重算分配或撤销编辑。');
  }
  function draw(){
    const {summary:s,strategies,lots}=r;
    $('#qmodes').hidden=$('#qright').hidden=$('#qmath').hidden=$('#qexplain').hidden=false;
    $('#qjson').disabled=$('#qexcel').disabled=false;
    $('#qadd').disabled=lots.length>=12||lots.length>=s.target;
    $('#qundo').hidden=$('#qcalc').disabled=true;
    $('#qmodes').innerHTML=strategies.map(t=>'<button data-strategy="'+t.mode+'" aria-pressed="'+(mode===t.mode)+'">'+
      '<span>'+api.modes[t.mode]+'</span><b>'+fmt(t.boards)+'<small> / '+fmt(s.target)+' 块</small></b>'+
      '<i><em style="width:'+100*t.boards/s.target+'%"></em></i><small>完成 '+t.complete+' / '+s.lots+' 批</small></button>').join('');
    const diff=strategies[2].boards-strategies[0].boards;
    $('#qexplain').textContent=mode==='best'?'比较全部整批组合，优先板数，再看完整批次数，最后按原顺序。'+(diff?'比顺序整批多配 '+fmt(diff)+' 块。':'与顺序整批可配板数相同。'):
      mode==='whole'?'按列表顺序安排。若库存不足以完成整批，跳过该批，继续尝试下一批。':
      '依次给每批尽量多配。拆出的剩余板数单独备料，备用件会再次向上取整。';
    $('#qjobs').className='';
    $('#qjobs').innerHTML=lots.map((j,i)=>{
      const label=(i+1)+' 批';
      const button=(dir,text,title,lock)=>'<button data-qmove="'+dir+'" data-qi="'+i+'" title="'+title+'" aria-label="'+title+'第 '+label+'" '+(lock?'disabled':'')+'>'+text+'</button>';
      return '<div class="qjob"><span>'+(i+1)+'</span>'+
        '<input aria-label="第 '+label+'编号" data-qfield="lot" data-qi="'+i+'" value="'+esc(j.lot)+'" maxlength="40">'+
        '<input aria-label="第 '+label+'板数" data-qfield="boards" data-qi="'+i+'" value="'+j.boards+'" inputmode="numeric" maxlength="6">'+
        '<b class="qout '+(j.pick===0?'qwait':j.deferred?'qpart':'')+'">'+fmt(j.pick)+' / '+fmt(j.boards)+'</b>'+
        '<div class="qmoves">'+button(-1,'↑','上移',!i)+button(1,'↓','下移',i===lots.length-1)+button(0,'合','合并',lots.length<=2)+'</div></div>';
    }).join('');
    $('#qsum').textContent='计划 '+s.lots+' 批，共 '+fmt(s.target)+' 块　·　待配 '+fmt(s.deferred)+' 块';
    const waiting=lots.find(t=>t.deferred);
    $('#qmath').innerHTML='<b>分批后多备 '+fmt(s.extra)+' 件</b><p>一次备料 '+fmt(s.single)+' 件。分批共需 '+fmt(s.required)+' 件，其中本次领用 '+fmt(s.take)+' 件，待配还需 '+fmt(s.later)+' 件。</p>'+
      (waiting?'<p>按分配后余量，单独补齐 '+esc(waiting.lot)+' 还缺 '+waiting.blockers+' 种料，合计 '+fmt(waiting.gap)+' 件。</p>':'<p>全部批次均可配齐。</p>');
    $('#qtally').innerHTML=[['本次领用',s.take],['合并缺口',s.gap],['建议采购',s.buy]].map(([k,v])=>'<div><small>'+k+'</small><b>'+fmt(v)+'</b> 件</div>').join('');
    const which=$('#qwhich').value;
    $('#qwhich').innerHTML='<option value="">全部批次</option>'+lots.map(j=>'<option value="'+esc(j.lot)+'">'+esc(j.lot)+'</option>').join('');
    $('#qwhich').value=lots.some(j=>j.lot===which)?which:'';
    $('#qhint').textContent=(s.unlocated?s.unlocated+' 行未标明库位。':'')+'同一库存行接续分配。缺口按料号合并后依起订量和包装倍数凑整。仅供试算，未扣账。';
    filter();
  }
  function filter(){
    if(!r)return;
    const kind=$('#qscope').value,pick=kind==='picks',lot=$('#qwhich').value,find=$('#qfind').value.trim().toLowerCase();
    $('#qwhich').hidden=!pick;$('#qfilter').className=pick?'':'qbyitem';
    $('#qfind').placeholder=pick?'查料号、库位':'查料号、型号';
    rows=(pick?r.picks:r.items).filter(x=>(kind!=='short'||x.gap>0)&&(!pick||!lot||x.lot===lot)&&
      (!find||[x.sku,x.mpn,x.location,pick?'L'+x.line:null].some(v=>v&&v.toLowerCase().includes(find))));
    offset=0;page();
  }
  function page(){
    const pick=$('#qscope').value==='picks';
    const head=pick?['批次 / 原行','料号 / 库位','分配前','领用','余量']:['料号 / 型号','分批需求','可用','缺口','采购'];
    $('#qhead').className=pick?'qrow':'qrow qitem';
    $('#qhead').innerHTML=head.map(s=>'<span>'+s+'</span>').join('');
    const field=(a,b)=>'<span title="'+esc(a)+' · '+esc(b||'—')+'"><b>'+esc(a)+'</b><small>'+esc(b||'—')+'</small></span>';
    $('#qlist').innerHTML=rows.slice(offset,offset+size).map(x=>'<div class="qrow '+(pick?'':'qitem')+'">'+
      (pick?field(x.lot,'L'+x.line)+field(x.sku,x.location)+[x.before,x.take,x.after].map(n=>'<span>'+fmt(n)+'</span>').join(''):
        field(x.sku,x.mpn)+[x.total,x.available,x.gap,x.buy].map(n=>'<span>'+fmt(n)+'</span>').join(''))+'</div>').join('')||'<p>没有符合条件的记录</p>';
    $('#qrange').textContent=(rows.length?offset+1:0)+'–'+Math.min(rows.length,offset+size)+' / '+rows.length;
    $('#qprev').disabled=!offset;$('#qnext').disabled=offset+size>=rows.length;
  }
  $('#qjobs').oninput=e=>{
    const {qfield,qi}=e.target.dataset;
    if(qfield){jobs[+qi][qfield]=e.target.value;dirty()}
  };
  $('#qjobs').onkeydown=e=>{if(e.key==='Enter'&&e.target.dataset.qfield)solve()};
  $('#qjobs').onclick=e=>{
    const b=e.target.closest('[data-qmove]');if(!r||!b||b.disabled)return;
    const i=+b.dataset.qi,dir=+b.dataset.qmove;
    if(dir)[jobs[i],jobs[i+dir]]=[jobs[i+dir],jobs[i]];
    else{jobs[i?i-1:1].boards+=jobs[i].boards;jobs.splice(i,1)}
    solve();
  };
  $('#qadd').onclick=()=>{
    if(!r||$('#qadd').disabled)return;
    const n=Math.max(...jobs.map(t=>t.boards)),i=jobs.findIndex(x=>x.boards===n);
    let id=1;while(jobs.some(x=>x.lot==='LOT-'+id))id++;
    jobs[i].boards=Math.ceil(n/2);jobs.splice(i+1,0,{lot:'LOT-'+id,boards:Math.floor(n/2)});solve();
  };
  $('#qcalc').onclick=solve;
  $('#qundo').onclick=()=>{jobs=clone(last);solve()};
  $('#qmodes').onclick=e=>{const b=e.target.closest('[data-strategy]');if(b&&r){mode=b.dataset.strategy;solve()}};
  $('#qscope').onchange=$('#qwhich').onchange=$('#qfind').oninput=filter;
  $('#qprev').onclick=()=>{if(offset){offset-=size;page()}};
  $('#qnext').onclick=()=>{if(offset+size<rows.length){offset+=size;page()}};
  $('#qjson').onclick=()=>{if(r)download('boarddelta-queue.json',r)};
  $('#qexcel').onclick=()=>{
    if(!r)return;
    try{
      const data=BoardDraftExcel.queue(r),a=document.createElement('a');
      a.download='boarddelta-queue.xlsx';
      a.href=URL.createObjectURL(new Blob([data],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }catch(e){notice(e.message)}
  };
  return {clear,reset,refresh,show};
}
