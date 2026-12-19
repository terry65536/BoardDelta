'use strict';
function recordPanel($,esc,download,selected,toggle){
  const names=BoardRecords.groups,actions={modified:'修改',added:'新增',removed:'移除'};
  let audit=null,items=[],order=[],current=0,offset=0;
  const lookup=new Map(),rows=new Map();
  const key=(type,id)=>JSON.stringify([type,id]);
  const entry=i=>items[i];
  const active=()=>entry(order[current]);
  const pageSize=5;
  const source=line=>line?'L'+line:'未记录';
  const idFor=p=>key(p.type,p.id);
  const label=p=>p.heading+' · '+actions[p.action];
  function refresh(){
    const p=active();if(!p)return;
    const found=selected.has(rows.get(idFor(p)));
    $('#recPick').textContent=found?'已选入 · 取消':'选入清单';
    $('#recPick').setAttribute('aria-pressed',String(found));
  }
  function fieldPage(){
    const p=active();if(!p)return;
    const fields=p.count<=12?p.preview.slice(offset,offset+pageSize):audit.records({index:p.index,offset,limit:pageSize}).items;
    $('#recDetail').innerHTML='<div class="line"><h3>'+esc(label(p))+'<code>'+esc(p.type)+'</code></h3><span class="tag '+(p.approved?'pass':'')+'">'+(p.approved?'已匹配':'未匹配')+'</span></div>'+
      '<p class="recId">ID　'+esc(p.id)+'　 ·　'+source(p.src)+' → '+source(p.dst)+'</p>'+
      '<div class="recDiff recTitles"><span>字段路径</span><span>改版前</span><span></span><span>改版后</span></div>'+
      fields.map(t=>{
        const j=t.path.lastIndexOf('/')+1;
        return '<div class="recDiff"><code>'+esc(t.path.slice(0,j))+'<strong>'+esc(t.path?t.path.slice(j):'整条记录')+'</strong></code>'+
          '<span class="recWas"><span class="mini">改版前</span>'+esc(t.before)+'</span><i>→</i><span class="recNow"><span class="mini">改版后</span>'+esc(t.after)+'</span></div>';
      }).join('')+'<p class="recHint">逐字段比较保存的原始值，未换算单位。整条记录共同匹配清单。证据文件包含两版原始内容，请留意工程保密要求。</p>';
    $('#recPager').hidden=p.count<=pageSize;
    $('#recRange').textContent='字段 '+(offset+1)+'–'+(offset+fields.length)+' / '+p.count;
    $('#fieldsPrev').disabled=!offset;$('#fieldsNext').disabled=offset+fields.length>=p.count;
    refresh();
  }
  function render(){
    const n=order.length;
    $('#recGrid').hidden=!n;$('#recEmpty').hidden=!!n;
    $('#recEmpty').textContent=items.length?'没有符合筛选条件的记录。':'通用核对范围内的记录内容一致。';
    $('#recCount').textContent='记录　'+(n?current+1:0)+' / '+n;
    $('#recPrev').disabled=$('#recNext').disabled=n<2;
    const start=Math.floor(current/7)*7;
    $('#recList').innerHTML=order.slice(start,start+7).map((idx,i)=>{
      const p=items[idx];
      return '<button data-record="'+(start+i)+'" aria-pressed="'+(idx===order[current])+'" title="'+esc(p.id)+'"><i class="'+(p.approved?'matched':'')+'"></i>'+
        '<span><b>'+esc(p.heading)+'　'+esc(p.type)+'</b><small>'+esc(p.id)+'</small></span><em>'+p.count+'</em></button>';
    }).join('');
    if(!n){$('#recDetail').innerHTML='';return}
    fieldPage();
  }
  function filter(index){
    if(!audit)return;
    const term=$('#recSearch').value.trim().toLowerCase(),group=$('#recGroup').value;
    order=[];
    for(const p of items){
      if((group!=='all'&&group!==p.group)||($('#recPending').checked&&p.approved))continue;
      if(term&&![p.id,p.type,p.heading].some(s=>s.toLowerCase().includes(term)))continue;
      order.push(p.index);
    }
    offset=0;current=index===undefined?0:Math.max(0,order.indexOf(index));render();
  }
  function reset(){ $('#recGroup').value='all';$('#recSearch').value='';$('#recPending').checked=false }
  $('#recGroup').onchange=$('#recPending').onchange=$('#recSearch').oninput=()=>filter();
  function select(i){if(order[i]!==undefined){current=i;offset=0;render()}}
  $('#recList').onclick=e=>{const t=e.target.closest('[data-record]');if(t)select(Number(t.dataset.record))};
  $('#recPrev').onclick=()=>select((current-1+order.length)%order.length);
  $('#recNext').onclick=()=>select((current+1)%order.length);
  $('#fieldsPrev').onclick=()=>{offset=Math.max(0,offset-pageSize);fieldPage()};
  $('#fieldsNext').onclick=()=>{if(active()&&offset+pageSize<active().count){offset+=pageSize;fieldPage()}};
  $('#recSave').onclick=()=>{
    if(!active())return;
    download('boarddelta-record.json',{board:audit.report.board,...audit.recordEvidence(active().index)});
  };
  $('#recPick').onclick=()=>{if(active())toggle(rows.get(idFor(active())))};
  return {refresh,
    update(a){
      audit=a;current=0;offset=0;items=[];order=[];rows.clear();lookup.clear();
      $('#records').hidden=true;$('#recInventory').open=false;
      for(const k of ['#recDetail','#recTypes','#recList','#recGroup'])$(k).innerHTML='';
      if(!a?.report.records.summary.types)return;
      const {summary:s,types,items:changes}=a.report.records;
      items=changes;
      $('#recordCount').textContent=s.types+' 类　'+s.changed+' 条变化　'+s.fields+' 处差异';
      $('#recGroup').innerHTML='<option value="all">全部类别</option>'+Object.entries(names).filter(([k])=>types.some(t=>t.group===k))
        .map(([k,name])=>'<option value="'+k+'">'+esc(name)+'</option>').join('');
      $('#recTypes').innerHTML=types.map(t=>'<span><code>'+esc(t.type)+'</code><b>'+t.base+' → '+t.head+'　变化 '+t.changed+'</b></span>').join('');
      items.forEach(p=>lookup.set(idFor(p),p));
      a.report.rows.forEach((row,i)=>{if(row.kind==='record')rows.set(JSON.stringify(row.id),i)});
      $('#records').hidden=false;reset();filter();
    },
    focusRow(row){
      if(row.kind!=='record')return;
      const p=lookup.get(JSON.stringify(row.id));if(!p)return;
      reset();filter(p.index);$('#records').scrollIntoView({block:'start'});
    },
    field(row,k){
      const p=lookup.get(JSON.stringify(row.id));
      return p?p.preview[0][k]+(p.count>1?'　等 '+p.count+' 处':''):'';
    }
  };
}
