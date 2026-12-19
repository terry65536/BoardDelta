'use strict';
function handoffPanel($,esc,context,adopt){
  const api=BoardHandoff,fmt=n=>n==null?'—':n.toLocaleString('en-US');
  const size=7,rank={conflict:0,selected:1,pending:2,same:3,single:4};
  let parts=[],prefs=new Map(),audit=null,busy=false,applied=false,stamp=0,active=null,offset=0,rows=[];
  function notice(t=''){$('#jhmessage').textContent=t;$('#jhmessage').hidden=!t}
  function controls(){
    $('#jhload').disabled=busy;
    $('#jhuse').disabled=busy||applied||!audit?.report.summary.canApply;
    $('#jhexcel').disabled=busy||!audit;
    $('#jhundo').hidden=applied||!active?.selected;
    $('#jhundo').disabled=busy;
    $('#jhprev').disabled=!offset;$('#jhnext').disabled=offset+size>=rows.length;
    $('#jhcontent').hidden=!audit;$('#jhempty').hidden=!!audit;
  }
  function clear(){
    stamp++;busy=applied=false;parts=[];prefs=new Map();audit=active=null;offset=0;rows=[];
    $('#jhfind').value=$('#jhfiles').value='';
    for(const key of ['stats','scope','list','range','detail','choices','sources','hint'])$('#jh'+key).innerHTML='';
    notice();controls();
  }
  function start(incoming){
    const {kit,key}=context();
    const result=api.build(kit,key,incoming);
    clear();parts=incoming;audit=result;
    $('#jhsources').innerHTML=audit.report.sources.map(t=>'<div class="line"><b>#'+t.id+'　'+esc(t.name)+'</b><small>已填 '+t.filled+' 行</small></div>').join('');
    render();
  }
  function render(prefer){
    const {report:r}=audit,s=r.summary,n=s.classes;
    const stat=(name,val,extra,kind)=>'<div class="'+kind+'"><small>'+name+'</small><b>'+fmt(val)+'</b> '+extra+'</div>';
    $('#jhstats').innerHTML=stat('合并小计',s.confirmed?s.total:null,'件','jhsum')+
      stat('待选择',n.conflict,'行','jhwarn')+stat('多份一致',n.same,'行','')+
      stat('未填',n.pending,'行','')+stat('实领可配',s.capacity,'/ '+r.receipt.summary.boards+' 块','');
    const scope=$('#jhscope').value;
    $('#jhscope').innerHTML=[['all','全部库存行',s.lines],...Object.entries(api.labels).map(([k,v])=>[k,v,n[k]])]
      .map(([k,label,num])=>'<option value="'+k+'">'+label+' '+num+'</option>').join('');
    $('#jhscope').value=prefer==null?'all':scope;
    const warning=!r.lot?'未指定批次，请另核对日期和批号。':'';
    const over=s.overAvailable?s.overAvailable+' 行超可用，暂停板数测算。':'';
    $('#jhhint').textContent=warning+over+(applied?'已采用到实领明细。修改实领或重算计划前，请先导出留档。':
      n.conflict?'有 '+n.conflict+' 行数量不同，须先选定来源。当前只能导出交接复核表。':
      '将采用 '+s.confirmed+' 行，未填 '+n.pending+' 行。采用后仍须核实实领差异，修改记录前请导出交接表。');
    filter(prefer);
  }
  function filter(prefer){
    const scope=$('#jhscope').value,q=$('#jhfind').value.trim().toLowerCase();
    rows=audit.report.rows.filter(x=>(scope==='all'||scope===x.kind)&&
      (!q||[x.sku,x.location,x.mpn,'L'+x.line].some(t=>t.toLowerCase().includes(q))))
      .sort((a,b)=>rank[a.kind]-rank[b.kind]||a.line-b.line);
    const first=rows.find(x=>x.line===prefer)||rows[0];
    offset=first?Math.floor(rows.indexOf(first)/size)*size:0;select(first);
  }
  function select(x){
    active=x;controls();
    $('#jhlist').innerHTML=rows.slice(offset,offset+size).map(t=>'<button class="jhrow" data-jhline="'+t.line+'" aria-pressed="'+(x===t)+'"><span>L'+t.line+'</span>'+
      '<span><b>'+esc(t.sku)+'</b><small>'+esc(t.location||'未标库位')+'</small></span><span>'+fmt(t.take)+'</span><b>'+fmt(t.actual)+'</b>'+
      '<span class="jhtag '+t.kind+'">'+api.labels[t.kind]+'</span></button>').join('')||'<p>当前筛选下没有记录</p>';
    $('#jhrange').textContent=(rows.length?offset+1:0)+'–'+Math.min(rows.length,offset+size)+' / '+rows.length;
    if(!x){$('#jhdetail').textContent='请调整筛选条件';$('#jhchoices').innerHTML='';return}
    const conflict=x.choices.length>1;
    const help=conflict?(x.selected?'已选来源 #'+x.selected+'，采用 '+fmt(x.actual)+' 件。':'各来源数量不同，请核实后选择一份。'):
      x.kind==='pending'?'所有来源均留空，请在实领明细补录。':x.kind==='same'?'相同填报只计一次，未叠加数量。':'只有一份记录填了数量，其余留空。';
    $('#jhdetail').innerHTML='<div class="line"><strong>'+esc(x.sku)+'</strong><small>库存 L'+x.line+'</small></div>'+
      '<p>'+esc(x.location||'未标库位')+' · '+esc(x.mpn||'未标型号')+' · 应领 '+fmt(x.take)+' 件 · 可用 '+fmt(x.available)+' 件</p>'+
      '<div class="jhcallout '+x.kind+'">'+help+'</div>';
    $('#jhchoices').innerHTML=audit.report.sources.map(src=>{
      const v=parts[src.id-1].counts.get(x.line)??null;
      const can=!applied&&conflict&&v!==null;
      return '<button data-jhsource="'+src.id+'" aria-pressed="'+(src.id===x.selected)+'" '+(can?'':'disabled')+'>'+
        '<span><small>来源 #'+src.id+(v>x.available?' · 超可用':'')+'</small><b>'+esc(src.name)+'</b></span>'+
        '<strong>'+(v==null?'未填':fmt(v)+' 件')+'</strong><span>'+(src.id===x.selected?'✓ 已选':can?'选择':'')+'</span></button>';
    }).join('');
  }
  function choose(source){
    if(!active||applied||busy)return;
    if(source)prefs.set(active.line,source);else prefs.delete(active.line);
    const {kit,key}=context();
    audit=api.build(kit,key,parts,prefs);notice();render(active.line);
  }
  $('#jhlist').onclick=e=>{const b=e.target.closest('[data-jhline]');if(b)select(rows.find(t=>t.line===+b.dataset.jhline))};
  $('#jhchoices').onclick=e=>{const b=e.target.closest('[data-jhsource]');if(b&&!b.disabled)choose(+b.dataset.jhsource)};
  $('#jhundo').onclick=()=>choose(null);
  $('#jhprev').onclick=()=>{if(offset){offset-=size;select(rows[offset])}};
  $('#jhnext').onclick=()=>{if(offset+size<rows.length){offset+=size;select(rows[offset])}};
  $('#jhfind').oninput=$('#jhscope').onchange=()=>filter();
  $('#jhlot').onclick=()=>{$('#ktab').onclick();$('#klot').focus()};
  $('#jhload').onclick=()=>$('#jhfiles').click();
  $('#jhfiles').onchange=async e=>{
    const files=Array.from(e.target.files);e.target.value='';
    if(!files.length||busy)return;
    const {kit,key,current}=context();if(!current)return;
    const id=++stamp;busy=true;controls();notice('正在逐份核对计划、批次和库存行…');
    try{
      const here=current.summary.entered>0;
      api.limits(files,here);
      const next=here?[{name:'当前实领明细',counts:new Map(current.items.map(t=>[t.line,t.actual]))}]:[];
      for(const f of files){
        let counts;
        try{
          if(/\.xlsx$/i.test(f.name)){
            const book=await BoardWorkbook.open(f.name,await f.arrayBuffer());
            if(!book.names.includes('实领回填'))throw Error('缺少实领回填工作表');
            counts=BoardReceipt.fromSheet(kit,key,await book.sheet('实领回填'));
          }else counts=BoardReceipt.fromJSON(kit,key,await f.text());
        }catch(err){throw Error(f.name+' · '+err.message)}
        if(id!==stamp)return;
        next.push({name:f.name,counts});
      }
      start(next);
      notice('已校验 '+next.length+' 份记录。'+(here?'当前已填明细作为来源 #1。':'')+'采用前不会改动实领明细。');
    }catch(err){if(id===stamp)notice(err.message+'。未更改实领或已有交接结果。')}
    finally{if(id===stamp){busy=false;controls()}}
  };
  $('#jhexcel').onclick=()=>{
    if(!audit||busy)return;
    try{
      const bytes=BoardDraftExcel.handoff(audit.report),a=document.createElement('a');
      a.download='boarddelta-handoff.xlsx';
      a.href=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }catch(err){notice(err.message)}
  };
  $('#jhuse').onclick=()=>{
    if(!audit?.report.summary.canApply||applied||busy)return;
    applied=true;render(active?.line);adopt(audit.counts);
  };
  return {clear,demo:()=>start(api.demo(context().kit))};
}
