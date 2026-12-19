'use strict';
function bomRecheckPanel($,esc,download,jump,getAudit,resume){
  const {labels,compare}=BoardBomRecheck,states=BoardBom.labels,names=BoardBomTable.names;
  const size=6;
  let example=false,fixed=null,report=null,pick=null,list=[],offset=0,which=[0,0];
  const clip=(s,n=80)=>esc(String(s??'—').length>n?String(s).slice(0,n)+'…':s==null||s===''?'—':s);
  const source=r=>r.source.file+(r.source.sheet?' / '+r.source.sheet:'');
  const line=r=>'L'+r.line+(r.end!==r.line?'–'+r.end:'');
  const tag=t=>'<span class="rvtag '+t.kind+'">'+labels[t.kind]+'</span>';
  const entry=(t,k)=>t[k]===null?null:report[k].items[t[k]];
  function pair(){
    if(!fixed){$('#rvpair').innerHTML='';return}
    const box=(title,r)=>'<div><small>'+title+(r?'　·　表头 L'+r.source.header:'')+'</small>'+
      (r?'<b>'+clip(source(r),120)+'</b><span>'+r.summary.review+' 项待查</span>':
        '<b>请选择另一份表或切换工作表</b><span>固定后，工程及装配方案保持不变。</span>')+'</div>';
    $('#rvpair').innerHTML=box('修订前',fixed.report)+'<i aria-hidden="true">→</i>'+box('修订后',report?.after);
  }
  function invalidate(){
    report=pick=null;list=[];offset=0;
    $('#rvdata').hidden=$('#rvpin').hidden=$('#rvcurrent').hidden=true;
    for(const k of ['rvitems','rvstats','rvdetail','rvscope','rvnotes','rvrange'])$('#'+k).innerHTML='';
    $('#rvfind').value='';pair();
  }
  function reset(){
    example=false;fixed=null;invalidate();$('#rev').hidden=true;$('#rvproject').textContent='';
  }
  function pin(a,demo=false){
    if(!a||fixed)return;
    example=demo;fixed=a;invalidate();$('#rev').hidden=false;$('#bplan').disabled=true;
    $('#rvproject').textContent=($('#bcase').value==='blank'?'':'示例工程 · ')+a.report.board.title+' · '+(a.report.variant?.title||'基础设计')+' · 工程已固定';
    $('#rvload').textContent=example?'使用自己的工程':'选择修订后文件';
  }
  function show(audit){
    if(!fixed){$('#rvpin').hidden=false;return}
    $('#bplan').disabled=true;
    report=compare(fixed,audit).report;
    $('#rvdata').hidden=$('#rvcurrent').hidden=false;pair();
    const {counts:c,attention}=report.summary;
    const status=report.status==='match';
    const muted=c.unpaired?'unpaired':'removed';
    $('#rvstats').innerHTML='<div class="'+(status?'passed':'review')+'"><b>'+(status?'复验通过':'仍需复核')+'</b><span>待查 '+report.summary.before+' → '+report.summary.after+'</span></div>'+
      ['introduced','changed','persisting','corrected',muted].map(k=>
        '<button class="'+k+'" data-rvstat="'+k+'" '+(!c[k]?'disabled':'')+'><b>'+c[k]+'</b><span>'+labels[k]+'</span></button>').join('');
    $('#rvnotes').hidden=!report.notes.length;
    $('#rvnotes').textContent=report.notes.join('　');
    const categories={attention:'问题与修正',all:'全部记录',...labels};
    const tally={attention,all:report.items.length,...c};
    $('#rvscope').innerHTML=Object.entries(categories).filter(([k])=>tally[k]).map(([k,title])=>
      '<option value="'+k+'">'+title+' '+tally[k]+'</option>').join('');
    $('#rvscope').value=attention?'attention':'all';$('#rvfind').value='';filter();
  }
  function filter(){
    if(!report)return;
    const scope=$('#rvscope').value,q=$('#rvfind').value.trim().toLowerCase();
    list=report.items.filter(t=>(scope==='all'||scope===t.kind||scope==='attention'&&t.kind!=='stable')&&(!q||t.ref?.toLowerCase().includes(q)));
    offset=0;render(list[0]);
  }
  function render(t){
    pick=t;which=[0,0];
    $('#rvitems').innerHTML=list.slice(offset,offset+size).map(x=>
      '<button data-rvi="'+x.index+'" aria-pressed="'+(x===t)+'"><b>'+clip(x.ref||'无有效位号',28)+'</b>'+tag(x)+'</button>').join('')||'<p>没有符合条件的记录</p>';
    $('#rvrange').textContent=(list.length?offset+1:0)+'–'+Math.min(offset+size,list.length)+' / '+list.length;
    $('#rvprev').disabled=!offset;$('#rvnext').disabled=offset+size>=list.length;
    detail();
  }
  function detail(){
    $('#rvjump').hidden=!pick||pick.after===null;
    if(!pick){$('#rvdetail').innerHTML='<p>请更换筛选条件</p>';return}
    const t=pick,sides=['before','after'],data=sides.map(k=>entry(t,k));
    const rows=sides.map((k,i)=>report[k].lines[data[i]?.lines[which[i]]]);
    const area=(k,i)=>{
      const x=data[i],row=rows[i],n=x?.lines.length||0;
      const step=n>1?'<div class="rvstep"><button data-rvside="'+i+'" data-rvstep="-1" aria-label="'+(i?'新版':'旧版')+'上一行" '+(which[i]?'':'disabled')+'>‹</button> '+(which[i]+1)+' / '+n+
        ' <button data-rvside="'+i+'" data-rvstep="1" aria-label="'+(i?'新版':'旧版')+'下一行" '+(which[i]+1<n?'':'disabled')+'>›</button></div>':'';
      return '<div><small>'+(i?'修订后':'修订前')+' · '+(row?line(row):'无表行')+'</small><b>'+(x?states[x.kind]:'无对应记录')+'</b>'+step+'</div>';
    };
    const keys=Object.keys(names).filter(k=>report.before.source.columns[k]>=0);
    const val=(r,k)=>r?'<div><b>'+clip(r.values[k],180)+'</b>'+(r.addresses?'<small>'+r.addresses[k]+'</small>':'')+
      (k==='qty'?'<small>去重位号 '+r.unique+' 个</small>':'')+'</div>':'<div>—</div>';
    const details=keys.map(k=>'<div class="rvg'+(t.changedFields.includes(k)?' rvdiff':'')+'"><span>'+names[k]+'</span>'+
      val(rows[0],k)+val(rows[1],k)+'</div>').join('');
    const notes=data.map((item,i)=>{
      if(!item)return '';
      const v=[...item.alerts,...(rows[i]?.warnings||[])];
      if(item.diff.length)v.unshift(item.diff.map(k=>names[k]).join('、')+'与工程不符');
      return v.length?'<p>'+(i?'修订后':'修订前')+'　'+clip(v.join('。'),270)+'</p>':'';
    }).join('');
    $('#rvdetail').innerHTML='<div class="rvg rvhead"><div><strong>'+clip(t.ref||'无位号',36)+'</strong>'+tag(t)+'</div>'+sides.map(area).join('')+'</div>'+
      details+(notes?'<div class="rvwhy">'+notes+'</div>':'');
    const pos=report.after.positions.items[t.after];
    $('#rvjump').textContent=pos&&pos.side!=='unplaced'?'查看新版板上位置 ↓':'查看新版核对明细 ↓';
  }
  function printable(){
    if(!report)return;
    const {before,after,summary,items}=report;
    const keys=Object.keys(names).filter(k=>k!=='ref'&&report.after.source.columns[k]>=0);
    const side=(t,k)=>{
      const a=entry(t,k);
      if(!a)return '<td>无对应记录</td>';
      const r=report[k];
      return '<td><b>'+states[a.kind]+'</b>　'+clip([...a.diff.map(n=>names[n]+'不符'),...a.alerts].join('、')||' ',220)+
        a.lines.map(i=>{
          const row=r.lines[i];
          return '<p>'+line(row)+'　'+clip(row.values.ref,90)+'<br>'+keys.map(n=>names[n]+(row.addresses?' '+row.addresses[n]:'')+' '+clip(row.values[n],100)).join('　')+
            (row.warnings.length?'<br>'+clip(row.warnings.join('、'),180):'')+'</p>';
        }).join('')+'</td>';
    };
    const rows=items.filter(t=>t.kind!=='stable').map(t=>'<tr><th>'+clip(t.ref||'无有效位号')+'<br>'+labels[t.kind]+'</th>'+side(t,'before')+side(t,'after')+'</tr>').join('');
    const css='body{font:14px/1.55 system-ui;color:#173949;max-width:1040px;margin:22px auto;padding:0 14px;overflow-wrap:anywhere}h1{font-size:24px}table{width:100%;table-layout:fixed;border-collapse:collapse}th,td{padding:8px;vertical-align:top;text-align:left;border:1px solid #cddadd}th{color:#00685c;background:#f1f8f6}th:first-child{width:17%}tr{break-inside:avoid}p{margin:6px 0 12px}td p{margin:5px 0;border-top:1px solid #dfeaea}';
    const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\'"><title>物料表改单复验单</title><style>'+css+'</style><body>'+
      '<h1>改单复验 · '+(report.status==='match'?'复验通过':'仍需复核')+'</h1><b>'+esc(after.board.title)+' · '+esc(after.variant?.title||'基础设计')+'</b>'+
      '<p>待查 '+summary.before+' → '+summary.after+'　'+Object.entries(summary.counts).map(([k,n])=>labels[k]+' '+n).join('　')+'</p>'+
      report.notes.map(s=>'<p>'+esc(s)+'</p>').join('')+
      '<p>以下列出涉及问题的全部记录，省略持续通过项。长字段仅预览，完整内容见复验 JSON。</p>'+
      '<table><thead><tr><th>位号</th><th>修订前<br>'+esc(source(before))+'</th><th>修订后<br>'+esc(source(after))+'</th></tr></thead><tbody>'+rows+'</tbody></table></body></html>';
    const a=document.createElement('a');a.download='boarddelta-recheck.html';a.href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  }
  $('#rvpin').onclick=()=>pin(getAudit());
  $('#rvstop').onclick=()=>{reset();resume()};
  $('#rvload').onclick=()=>{if(example){$('#bclear').onclick();return}$('#btable').value='';$('#btable').click()};
  $('#rvscope').onchange=$('#rvfind').oninput=filter;
  $('#rvstats').onclick=e=>{
    const btn=e.target.closest('[data-rvstat]');
    if(report&&btn&&!btn.disabled){$('#rvscope').value=btn.dataset.rvstat;$('#rvfind').value='';filter()}
  };
  $('#rvitems').onclick=e=>{
    const btn=e.target.closest('[data-rvi]');
    if(report&&btn)render(report.items[+btn.dataset.rvi]);
  };
  $('#rvprev').onclick=()=>{if(offset){offset-=size;render(list[offset])}};
  $('#rvnext').onclick=()=>{if(offset+size<list.length){offset+=size;render(list[offset])}};
  $('#rvdetail').onclick=e=>{
    const btn=e.target.closest('[data-rvstep]');
    if(!btn||!pick)return;
    const i=Number(btn.dataset.rvside),j=which[i]+Number(btn.dataset.rvstep);
    if(entry(pick,i?'after':'before')?.lines[j]!==undefined){which[i]=j;detail()}
  };
  $('#rvjump').onclick=()=>{
    if(!pick||pick.after===null)return;
    jump(pick.after,which[1]);
    const pos=report.after.positions.items[pick.after];
    $(pos.side==='unplaced'?'#bdesk':'#bloc').scrollIntoView({block:'start'});
  };
  $('#rvjson').onclick=()=>{if(report)download('boarddelta-recheck.json',report)};
  $('#rvprint').onclick=printable;
  return {reset,show,pin,invalidate,pinned:()=>!!fixed,example:()=>example};
}
