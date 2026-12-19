'use strict';
function crossPanel($,esc,download){
  const kinds={review:'需核实',all:'全部',paired:'已配对',changed:'字段不同',uncertain:'身份或资料异常',schOnly:'仅原理图',pcbOnly:'仅 PCB',uncovered:'范围待查',ok:'一致',excluded:'不转 PCB'};
  const reasons={schOnly:'当前 PCB 中没有相同的 Unique ID。请核对位号、转换设置与版本。',pcbOnly:'索引列出的原理图页已读全，未找到相同的 Unique ID。请核对板上独立元件。',uncovered:'原理图范围尚未核实，暂不判断板上元件是否多出。',excluded:'原理图标记为不转 PCB，该项单独列出。',ok:'所查字段一致。'};
  const names={Designator:'位号',Device:'器件 ID',Footprint:'封装',Value:'标称值','Manufacturer Part':'制造商料号','Supplier Part':'供应商料号','Unique ID':'唯一标识','Convert to PCB':'转 PCB'};
  const cfg=[['xsch','选择 .esch2 文件'],['xpcb','选择 .epcb2 文件'],['xidx','用 .eprj3 核实页数']];
  const limit=6,words={match:'所查字段一致',partial:'核对范围不完整',review:'需要复核'};
  const review=r=>!['ok','excluded'].includes(r.kind);
  const value=v=>v?esc(v.value===''?'（空字符串）':v.value):'—';
  const ev=v=>v?'<small>'+esc(v.source)+' · L'+v.line+(v.nullLine?'　空值 L'+v.nullLine:'')+'</small>':'';
  const info=r=>r.alerts.length?r.alerts.join(' · '):reasons[r.kind]||r.diff.map(k=>names[k]).join('、')+'不同';
  const title=r=>r.left&&r.right&&r.left.ref!==r.right.ref?(r.left.ref||'—')+' → '+(r.right.ref||'—'):r.ref||'未标位号';
  const src=c=>c?esc(c.file)+' · L'+c.line:'未配对';
  const tags=r=>'<span class="xb '+r.kind+'">'+kinds[r.kind]+'</span>';
  let rep=null,audit=null,active=null,list=[],offset=0,scope='review',generation=0,chosen=[[],[],[]];
  function switchPanel(show){
    $('#vc').hidden=true;$('#goVar').setAttribute('aria-pressed','false');
    $('#xc').hidden=!show;$('#boardMain').hidden=show;
    $('#goCross').setAttribute('aria-pressed',String(show));$('#goBoard').setAttribute('aria-pressed',String(!show));
  }
  $('#goVar').onclick=()=>{
    $('#vc').hidden=false;$('#xc').hidden=$('#boardMain').hidden=true;
    $('#goCross').setAttribute('aria-pressed','false');$('#goBoard').setAttribute('aria-pressed','false');$('#goVar').setAttribute('aria-pressed','true');
  };
  $('#goCross').onclick=()=>switchPanel(true);
  $('#goBoard').onclick=()=>switchPanel(false);
  function msg(t,err=false){
    audit=null;rep=null;active=null;list=[];closeSource();$('#xresult').hidden=true;
    $('#xmsg').hidden=!t;$('#xmsg').className=err?'xerr':'';
    $('#xmsg').textContent=t;
    for(const k of ['xtotals','xlist','xpair','xmatrix','xsheets','xcoverage'])$('#'+k).innerHTML='';
  }
  function buttons(s){
    const ct=s.counts;
    const n=s.review+ct.uncovered;
    const numbers={review:n,all:rep.rows.length,paired:s.paired,...ct};
    $('#xscope').innerHTML=Object.keys(kinds).filter(k=>k==='all'||k==='review'||numbers[k]).map(k=>'<option value="'+k+'">'+kinds[k]+'  '+numbers[k]+'</option>').join('');
    scope=n?'review':'all';$('#xscope').value=scope;
    const a=rep.coverage;
    const pages=rep.sheets.length+' / '+(a.expected??'?')+' 页';
    $('#xtotals').innerHTML='<div class="xsignal '+rep.status+'"><strong>'+words[rep.status]+'</strong><small>'+esc(rep.board.title)+'　'+pages+'</small></div>'+
      [['paired','已配对',s.paired],['changed','字段不同',ct.changed],['schOnly','仅原理图',ct.schOnly],[a.complete?'pcbOnly':'uncovered',a.complete?'仅 PCB':'范围待查',ct.pcbOnly+ct.uncovered],['uncertain','异常',ct.uncertain]].map(([key,label,count])=>
      '<button data-xs="'+key+'" '+(!count?'disabled':'')+'><strong>'+count+'</strong><small>'+label+'</small></button>').join('');
    const reminders=[];
    if(!a.complete)reminders.push(a.index?'未读入 '+a.missing.map(t=>t.title).join('、')+'。':'未提供工程索引，无法确认原理图是否齐全。');
    if(ct.uncovered)reminders.push(ct.uncovered+' 个 PCB 元件暂不判为单侧。');
    reminders.push(...rep.notes.map(t=>(t.file?t.file+' L'+t.line+'　':'')+t.message));
    $('#xcoverage').hidden=!reminders.length;$('#xcoverage').textContent=reminders.join(' ');
    $('#xsheets').innerHTML=rep.sheets.concat(rep.board).map(p=>'<p><b>'+esc(p.file)+'</b>　'+esc(p.title)+'　'+p.count+' 条　<code>'+esc(p.uuid)+'</code></p>').join('')+
      '<p>工程索引　'+esc(a.index||'未提供')+'　·　明确不转 PCB '+ct.excluded+' 条　·　未标注身份等信息的辅助对象 '+s.ignored+' 条。</p>'+
      '<p>仅使用两侧唯一的 Unique ID 配对。属性依次取自 ATTR、COMPONENT、同文件 DEVICE。null 回退到下一来源，空字符串保留。位号相同不代表身份相同。</p>';
  }
  function filter(){
    const q=$('#xfind').value.trim().toLowerCase();
    list=rep.rows.filter(r=>(scope==='all'||scope==='paired'&&r.left&&r.right||scope==='review'&&review(r)||r.kind===scope)&&
      (!q||[r.ref,r.uid,r.left?.ref,r.right?.ref,r.left?.title,r.left?.file,r.left?.id,r.right?.id].some(v=>v?.toLowerCase().includes(q))));
    offset=0;pick(list[0]);
  }
  function closeSource(){
    $('#xsource').hidden=true;$('#xraw').textContent='';$('#xorigin').textContent='';
  }
  $('#xclose').onclick=closeSource;
  $('#xmatrix').onclick=e=>{
    const button=e.target.closest('[data-xsid]');if(!button||!audit||!active)return;
    const {xsid,xkey,xnull}=button.dataset;
    const src=audit.lineAt(active.index,xsid,xkey,xnull==='1');
    $('#xorigin').textContent=src.file+' · L'+src.line+'　'+names[xkey];
    $('#xraw').textContent=src.body.length>20000?src.body.slice(0,20000)+'…（长记录仅预览前 20,000 个字符）':src.body;
    $('#xsource').hidden=false;$('#xsource').scrollIntoView({block:'nearest'});
  };
  function pick(r){
    closeSource();
    active=r;
    const part=list.slice(offset,offset+limit);
    $('#xlist').innerHTML=part.map(t=>'<button data-xi="'+t.index+'" aria-pressed="'+(r===t)+'"><span><b>'+esc(title(t))+'</b>'+tags(t)+'</span><small>'+
      esc((t.left?.title||'PCB')+'  /  '+(t.diff.length?t.diff.map(k=>names[k]).join('、'):t.uid||'无标识'))+'</small></button>').join('')||'<p>没有符合条件的元件</p>';
    $('#xback').disabled=offset===0;$('#xmore').disabled=offset+limit>=list.length;
    $('#xrange').textContent=(part.length?offset+1:0)+'–'+(offset+part.length)+' / '+list.length;
    $('#xaction').hidden=!r;
    if(!r){
      $('#xpair').innerHTML='<p>没有可显示的记录</p>';$('#xmatrix').innerHTML='';return;
    }
    const {left:l,right:b}=r;
    const node=(t,name)=>'<div><small>'+name+'　'+(t?esc(t.title):'')+'</small><strong>'+esc(t?.ref||'—')+'</strong><span>'+src(t)+'</span></div>';
    $('#xpair').innerHTML='<div class="xrail">'+node(l,'原理图')+
      '<div class="xlink"><svg width="136" height="26" viewBox="0 0 136 26" aria-hidden="true"><path d="M6 13H47L56 4H80L89 13H130" stroke="#6edbca" fill="none" stroke-width="1.5" '+(l&&b?'':'stroke-dasharray="4 4"')+'/>'+
      '<g fill="#143d4c" stroke="#70e6d0" stroke-width="2"><circle cx="6" cy="13" r="4"/><circle cx="130" cy="13" r="4"/></g></svg><code>'+esc(r.uid||'无 ID')+'</code></div>'+
      node(b,'PCB')+'</div><div class="xremark">'+tags(r)+'<span>'+esc(info(r))+'</span></div>';
    const keys=[...BoardCheck.fields,'Unique ID',...(l?.skip?['Convert to PCB']:[])];
    keys.sort((a,b)=>Number(r.diff.includes(b))-Number(r.diff.includes(a)));
    const cell=(t,k)=>{
      const attr=t?.fields[k];
      const source=(label,flag)=>'<button class="xln" data-xsid="'+(t===l?'left':'right')+'" data-xkey="'+esc(k)+'" data-xnull="'+flag+'">'+esc(label)+'</button>';
      const detail=attr?'<small>'+source(attr.source+' · L'+attr.line,0)+(attr.nullLine?' '+source('空值 L'+attr.nullLine,1):'')+'</small>':'';
      return '<div><b>'+value(attr)+'</b>'+detail+'</div>';
    };
    $('#xmatrix').innerHTML='<div class="xm xt"><span>字段</span><span>原理图</span><span>PCB</span></div>'+
      keys.map(k=>'<div class="xm'+(r.diff.includes(k)?' xd':'')+'"><span>'+names[k]+'</span>'+cell(l,k)+cell(b,k)+'</div>').join('');
  }
  function render(files){
    const result=BoardCheck.analyze(files);
    audit=result;rep=result.report;$('#xfind').value='';$('#xinv').open=false;
    $('#xmsg').hidden=true;$('#xresult').hidden=false;
    buttons(rep.summary);filter();
  }
  function labels(){
    cfg.forEach(([id,prompt],i)=>{
      const files=chosen[i],name=files.length?files[0].name+(files.length>1?' 等 '+files.length+' 页':''):prompt;
      $('#'+id+'Name').textContent=name;
    });
  }
  function init(mode){
    generation++;chosen=[[],[],[]];cfg.forEach(([k])=>$('#'+k).value='');
    $('#xcase').value=mode;
    msg('请选取同一工程的原理图页和 PCB。附上工程索引可核实页数。');
    if(mode!=='blank'){
      const files=BoardCheckCases.example(mode);
      chosen=[files.slice(2),[files[1]],[files[0]]];render(files);
    }
    labels();
  }
  cfg.forEach(([key],i)=>$('#'+key).onchange=async event=>{
    const incoming=Array.from(event.target.files);
    if(!incoming.length)return;
    if($('#xcase').value!=='blank')init('blank');
    const token=++generation;
    chosen[i]=incoming;labels();
    msg('请继续选择原理图页和 PCB。原理图请一次多选。');
    if(!chosen[0].length||!chosen[1].length)return;
    try{
      const files=chosen.flat();
      if(chosen[0].length>256||files.some(f=>f.size>33554432)||files.reduce((s,f)=>s+f.size,0)>67108864)throw Error('每份不超过 32 MiB，共计最多 64 MiB、256 页。');
      msg('正在本机读取所选文件…');
      const raw=await Promise.all(files.map(async f=>({name:f.name,raw:await f.text()})));
      if(token===generation)render(raw);
    }catch(e){if(token===generation)msg('无法联查　'+e.message,true)}
  });
  $('#xcase').onchange=e=>init(e.target.value);$('#xreset').onclick=()=>init('blank');
  $('#xscope').onchange=e=>{if(rep){scope=e.target.value;filter()}};
  $('#xfind').oninput=()=>{if(rep)filter()};
  $('#xtotals').onclick=e=>{const t=e.target.closest('[data-xs]');if(t&&rep){scope=t.dataset.xs;$('#xscope').value=scope;$('#xfind').value='';filter()}};
  $('#xlist').onclick=e=>{const t=e.target.closest('[data-xi]');if(t&&rep)pick(rep.rows[Number(t.dataset.xi)])};
  $('#xback').onclick=()=>{if(offset){offset-=limit;pick(list[offset])}};
  $('#xmore').onclick=()=>{if(offset+limit<list.length){offset+=limit;pick(list[offset])}};
  $('#xone').onclick=()=>{if(active&&rep)download('boarddelta-pair.json',{board:rep.board,coverage:rep.coverage,item:active})};
  $('#xjson').onclick=()=>{if(rep)download('boarddelta-cross.json',rep)};
  $('#xsheet').onclick=()=>{
    if(!rep)return;
    const rows=rep.rows.filter(review);
    const head='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\'"><title>板差 · 图板复核单</title>'+
      '<style>body{max-width:900px;margin:3em auto;padding:0 16px;color:#162e3b;font:15px/1.6 system-ui;overflow-wrap:anywhere}article{break-inside:avoid;border-top:1px solid #c2d7db;padding-bottom:18px}h1,b{color:#006459}h2{font-size:18px}small{display:block;color:#566e73}div{display:grid;grid-template-columns:22% 39% 39%;border-top:1px solid #e0eaed;padding:6px 0}span{padding-right:8px}p{color:#4a585f}</style><body>';
    const card=r=>{
      const ks=r.diff.length?r.diff:BoardCheck.fields;
      const item=(t,k)=>'<span>'+value(t?.fields[k])+ev(t?.fields[k])+'</span>';
      return '<article><h2>'+esc(title(r))+'　'+kinds[r.kind]+'</h2><p>'+esc(info(r))+'　ID '+esc(r.uid||'—')+'</p>'+
        '<div><b>字段</b><b>原理图<br>'+src(r.left)+'</b><b>PCB<br>'+src(r.right)+'</b></div>'+
        ks.concat('Unique ID').map(k=>'<div><span>'+names[k]+'</span>'+item(r.left,k)+item(r.right,k)+'</div>').join('')+'</article>';
    };
    const html=head+'<h1>图板复核单　'+esc(rep.board.title)+'</h1><b>'+words[rep.status]+'　·　'+rows.length+' 条待查（含范围待查）</b>'+
      '<p>'+esc(rep.board.file)+'　'+rep.sheets.map(t=>esc(t.file)).join('、')+'　'+rep.sheets.length+' / '+(rep.coverage.expected??'?')+' 页</p><p>'+esc($('#xcoverage').textContent)+'</p>'+
      '<p>按唯一标识配对 '+rep.summary.paired+' 个，明确不转板 '+rep.summary.counts.excluded+' 个。仅查元件字段，未核实电气连通与装配变体。DEVICE 取自同文件器件定义。</p>'+
      rows.map(card).join('')+'</body></html>';
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));a.download='boarddelta-cross.html';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  };
  init('drift');
  return files=>{
    init('blank');
    const group=ext=>files.filter(t=>t.name.toLowerCase().endsWith(ext)).map(t=>new File([t.raw],t.name,{type:'text/plain'}));
    chosen=[group('.esch2'),group('.epcb2'),group('.eprj3')];
    labels();render(files);switchPanel(true);
  };
}
