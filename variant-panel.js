'use strict';
function variantPanel($,esc,download,transfer,useBom){
  const labels=BoardVariants.labels;
  const names={Device:'器件 ID',Footprint:'封装',Value:'标称值','Manufacturer Part':'制造商料号','Supplier Part':'供应商料号'};
  const input=[['vevar','.evar'],['vsch','.esch2'],['vpcb','.epcb2'],['vidx','.eprj3']];
  const show=s=>s==null||s===''?'—':esc(s);
  const mark=t=>'<span class="vtag '+t.kind+'">'+labels[t.kind]+'</span>';
  const note=t=>t.flags.join(' · ')||(t.kind==='swap'?'器件 ID 改变，候选封装标识与 PCB 相同。':'器件 ID 与基础记录相同。');
  const planMatch=(t,choice)=>choice==='all'||(choice==='orphan'?t.variant==null:t.variant===report.variants[Number(choice)]?.uuid);
  const max=6;
  let audit=null,report=null,files=[],chosen=[[],[],[],[]],generation=0,active=null,rows=[],offset=0;
  const close=()=>{$('#vsource').hidden=true;$('#vraw').textContent=$('#vtitle').textContent=''};
  function clear(message,err=false){
    audit=report=active=null;files=[];rows=[];offset=0;close();
    $('#vresult').hidden=true;$('#vmsg').hidden=!message;$('#vmsg').className=err?'verror':'';$('#vmsg').textContent=message;
    for(const k of ['vlist','vcounts','vband','vinfo','vlinks','vwarn','vplan','vtype','vtotal'])$('#'+k).innerHTML='';
  }
  function fileNames(){
    input.forEach(([id,ext],i)=>{
      const list=chosen[i];
      $('#'+id+'Name').textContent=list.length?list[0].name+(list.length>1?' 等 '+list.length+' 页':''):'选择 '+ext;
    });
  }
  const from=(t,side,k)=>{
    if(side==='after')return k==='Device'?t.requested:t.after?.fields[k];
    const item=side==='base'?t.schematic:t.pcb;
    return item?.fields[k]?.value;
  };
  function matrix(t){
    const mk=(k,s)=>'<b>'+show(from(t,s,k))+'</b>';
    return '<div class="vg vh"><span>核对字段</span><span>基础原理图</span><span>变体器件定义</span><span>当前 PCB</span></div>'+
      Object.keys(names).map(k=>{
        const change=from(t,'base',k)!==from(t,'after',k)&&!!(k==='Device'?t.requested:t.after);
        return '<div class="vg'+(k==='Footprint'&&t.different?' vang':change?' ved':'')+'"><span>'+names[k]+'</span>'+
          mk(k,'base')+mk(k,'after')+mk(k,'pcb')+'</div>';
      }).join('');
  }
  function focus(t){
    active=t;close();
    $('#vlist').innerHTML=rows.slice(offset,offset+max).map(r=>
      '<button data-vi="'+r.index+'" aria-pressed="'+(r===t)+'"><span class="line"><strong>'+show(r.ref||r.component)+'</strong>'+mark(r)+'</span><small>'+
        show(r.pageTitle||r.page)+'　'+show(r.previous)+' → '+show(r.requested)+'</small></button>').join('')||'<p>没有符合条件的记录</p>';
    $('#vrange').textContent=(rows.length?offset+1:0)+'–'+Math.min(rows.length,offset+max)+' / '+rows.length;
    $('#vprev').disabled=offset===0;$('#vnext').disabled=offset+max>=rows.length;
    $('#vproof').hidden=!t;
    if(!t){$('#vband').innerHTML='<p>当前筛选没有覆盖记录</p>';$('#vinfo').innerHTML='';return}
    const device=(label,id,v,side)=>'<div class="vchip '+side+'"><small>'+label+'</small><b>'+show(v?.fields['Manufacturer Part']||v?.title||id)+'</b><span>'+show(v?.fields.Footprint||(!v?'定义未找到':'封装未记录'))+'</span></div>';
    $('#vband').innerHTML='<div class="line"><div><strong>'+show(t.ref||t.component)+'</strong>　'+show(t.variantTitle||'未归属')+' / '+show(t.pageTitle||t.page)+'</div>'+mark(t)+'</div>'+
      '<div class="vpath">'+device('原理图所引器件',t.previous,t.before,'old')+
      '<svg viewBox="0 0 112 30" width="112" height="30" aria-hidden="true"><path d="M6 22H39L55 6H101M92 0L102 6L92 12" stroke="#75dccc" stroke-width="2" fill="none"/><circle cx="6" cy="22" r="4" fill="#75dccc"/></svg>'+
      device('变体所引器件',t.requested,t.after,'new')+'</div><div class="vnote">'+esc(note(t))+(t.extra.length?'　'+esc(t.extra.join('、')):'')+'</div>';
    $('#vinfo').innerHTML=matrix(t);
    const link=(s,k,line)=>line?'<button data-vline="'+s+'">'+k+' L'+line+'</button>':'';
    $('#vlinks').innerHTML=link('change','覆盖',t.line)+link('group','分组',t.groupLine)+link('variant','方案',t.variantLine)+
      link('schematic','原理图',t.schematic?.fields.Device?.line)+link('pcb','板上封装',t.pcb?.fields.Footprint?.line)+
      link('before','原器件',t.before?.line)+link('after','新器件',t.after?.line);
  }
  function filter(){
    if(!report)return;
    const p=$('#vplan').value,k=$('#vtype').value,q=$('#vfind').value.trim().toLowerCase();
    rows=report.rows.filter(t=>planMatch(t,p)&&(!k||k==='all'||k===t.kind)&&
      (!q||[t.ref,t.pcb?.ref,t.pageTitle,t.previous,t.requested,t.component,t.uid,t.variantTitle,t.schematic?.file].some(v=>v?.toLowerCase().includes(q))));
    offset=0;focus(rows.slice(0,max).find(t=>t.kind==='conflict')||rows[0]);
  }
  function plan(){
    if(!report)return;
    const id=$('#vplan').value;
    $('#vbom').disabled=!report.variants[Number(id)];
    const all=report.rows.filter(t=>planMatch(t,id));
    const count=all.filter(t=>t.kind!=='same').length;
    $('#vtotal').textContent=report.variants.length+' 个方案　'+all.length+' 条 · '+count+' 待查　基础'+({match:'一致',review:'需复核',partial:'未读全'})[report.baseline.status];
    const tally=new Map();
    for(const t of all)tally.set(t.kind,(tally.get(t.kind)||0)+1);
    $('#vtype').innerHTML='<option value="all">全部 '+all.length+'</option>'+[...tally].map(([k,n])=>'<option value="'+k+'">'+labels[k]+' '+n+'</option>').join('');
    $('#vtype').value='all';$('#vfind').value='';
    const delta=report.deltas.filter(d=>planMatch(d,id)),n=all.filter(t=>t.countable).length;
    $('#vcounts').innerHTML='<div class="line"><h2>器件引用增减</h2><small>按方案分别统计 · 计入 '+n+' 条替换，排除 '+(count-n)+' 条待查记录</small></div>'+
      (delta.length?'<div class="vstats">'+delta.map(d=>{
        const one=report.rows[d.indices[0]],def=one.previous===d.id?one.before:one.after;
        const refs=d.indices.slice(0,6).map(i=>report.rows[i].ref).join('、');
        return '<div><span class="'+(d.net>0?'vplus':'vminus')+'">'+(d.net>0?'+':'')+d.net+'</span><div><b>'+show(def?.title||d.id)+'</b>　<code>'+esc(d.id)+'</code><small>'+show(one.variantTitle)+' · '+esc(refs)+(d.indices.length>6?' 等 '+d.indices.length+' 个':'')+'</small></div></div>';
      }).join('')+'</div>':'<p>当前方案没有可计入的替换记录。</p>');
    filter();
  }
  function run(raw){
    const data=BoardVariants.analyze(raw);
    files=raw;audit=data;report=data.report;
    const s=report.summary,warnings=[];
    if(!report.coverage.complete)warnings.push('原理图页范围未核实，暂停增减统计。'+(report.coverage.missing.length?'缺页 '+report.coverage.missing.map(t=>t.title).join('、'):'请补充工程索引。'));
    if(report.baseline.status==='review')warnings.push('基础图板有待复核项，请联查基础图板。');
    if(s.unassigned)warnings.push('有 '+s.unassigned+' 条记录未归属，请查看未归属项。');
    warnings.push(...report.issues.slice(0,4).map(i=>(i.line?'L'+i.line+' ':'')+i.message));
    if(s.issues>4)warnings.push('共 '+s.issues+' 处文件提示，详见完整报告。');
    $('#vwarn').hidden=!warnings.length;$('#vwarn').textContent=warnings.join('　');
    $('#vplan').innerHTML=report.variants.map((v,i)=>'<option value="'+i+'">'+esc(v.title)+' · '+v.review+' 待查</option>').join('')+
      (s.unassigned?'<option value="orphan">未归属 · '+s.unassigned+'</option>':'')+'<option value="all">全部方案 · '+s.review+' 待查</option>';
    $('#vplan').value=s.unassigned?'all':report.variants.length?'0':'all';
    $('#vmsg').hidden=true;$('#vresult').hidden=false;
    plan();
  }
  function group(raw){
    return input.map(([,ext])=>raw.filter(f=>f.name.toLowerCase().endsWith(ext)));
  }
  function init(mode){
    generation++;chosen=[[],[],[],[]];input.forEach(([id])=>$('#'+id).value='');$('#vfolder').value='';
    $('#vcase').value=mode;clear('请选择同一工程的 .evar、原理图页和 PCB。附上 .eprj3 索引可以核实页数。');
    if(mode!=='blank'){
      const raw=BoardVariantCases.example(mode);chosen=group(raw);run(raw);
    }
    fileNames();
  }
  async function read(){
    const token=++generation;
    clear('请继续选择装配变体、原理图页和 PCB。原理图请一次多选。');
    fileNames();
    if(!chosen[0].length||!chosen[1].length||!chosen[2].length)return;
    try{
      const a=chosen.flat();
      if(chosen[1].length>256||a.some(f=>f.size>33554432)||a.reduce((n,f)=>n+f.size,0)>67108864)throw Error('每份最多 32 MiB，合计 64 MiB、256 页。');
      clear('正在本机读取…');
      const raw=await Promise.all(a.map(async f=>({name:f.name,raw:await f.text()})));
      if(token===generation)run(raw);
    }catch(e){if(token===generation)clear('无法核对　'+e.message,true)}
  }
  input.forEach(([k],i)=>$('#'+k).onchange=e=>{
    const list=Array.from(e.target.files);if(!list.length)return;
    if($('#vcase').value!=='blank')init('blank');
    chosen[i]=list;return read();
  });
  $('#vfolder').onchange=async e=>{
    const all=Array.from(e.target.files);if(!all.length)return;
    init('blank');const token=generation;
    try{
      const byPath=new Map(all.map(f=>[f.webkitRelativePath.split('/').slice(1).join('/'),f]));
      const take=rx=>[...byPath].filter(([p])=>rx.test(p)).map(([,f])=>f);
      const idx=take(/^[^/]+\.eprj3$/i),pcb=take(/^pcb\/[^/]+\.epcb2$/i);
      if(idx.length!==1||pcb.length!==1||idx[0].size>33554432)throw Error('目录需要一个工程索引和一个 PCB，或逐项选择文件。');
      const profile=JSON.parse(await idx[0].text())?.profile;
      if(generation!==token)return;
      const entries=Object.values(profile?.schematics||{});
      if(entries.length!==1||typeof entries[0]?.name!=='string'||/[\\/]/.test(entries[0].name))throw Error('目录需包含一份明确的原理图。');
      const list=[...byPath].filter(([p])=>{
        const parts=p.split('/');
        return parts.length===3&&parts[0]==='sch'&&parts[1]===entries[0].name;
      }).map(([,f])=>f);
      const [ev,sch]=group(list);
      if(ev.length!==1||!sch.length)throw Error('原理图目录需要一份 .evar 和对应原理图页。');
      chosen=[ev,sch,pcb,idx];return read();
    }catch(e){if(token===generation)clear('无法读取目录　'+e.message,true)}
  };
  $('#vreset').onclick=()=>init('blank');$('#vcase').onchange=e=>init(e.target.value);
  $('#vplan').onchange=plan;$('#vtype').onchange=$('#vfind').oninput=filter;
  $('#vlist').onclick=e=>{const b=e.target.closest('[data-vi]');if(b&&report)focus(report.rows[Number(b.dataset.vi)])};
  $('#vprev').onclick=()=>{if(offset>0){offset-=max;focus(rows[offset])}};
  $('#vnext').onclick=()=>{if(offset+max<rows.length){offset+=max;focus(rows[offset])}};
  $('#vlinks').onclick=e=>{
    const b=e.target.closest('[data-vline]');if(!b||!active)return;
    const src=audit.lineAt(active.index,b.dataset.vline);
    $('#vtitle').textContent=src.file+' · L'+src.line;
    $('#vraw').textContent=src.body.length>20000?src.body.slice(0,20000)+'…（仅预览前 20,000 个字符）':src.body;
    $('#vsource').hidden=false;$('#vsource').scrollIntoView({block:'nearest'});
  };
  $('#vclose').onclick=close;
  $('#vbom').onclick=()=>{const p=report?.variants[Number($('#vplan').value)];if(p)return useBom(files,p.uuid)};
  $('#vbase').onclick=()=>{if(report)transfer(files.filter(t=>!/\.evar$/i.test(t.name)))};
  $('#vsave').onclick=()=>{if(active)download('boarddelta-variant-item.json',{board:report.board,file:report.file,coverage:report.coverage,item:active})};
  $('#vjson').onclick=()=>{if(report)download('boarddelta-variants.json',report)};
  $('#vprint').onclick=()=>{
    if(!report)return;
    const r=report,s=r.summary;
    const card=t=>'<article><h3>'+esc(t.variantTitle||'未归属')+'　'+show(t.ref||t.component)+'　'+labels[t.kind]+'</h3><p>'+esc(note(t))+
      (t.extra.length?'　'+esc(t.extra.join('、')):'')+'</p>'+matrix(t)+
      '<p>'+esc(r.file)+' L'+t.line+' · 原理图 '+show(t.schematic?.file)+' L'+show(t.schematic?.line)+' · PCB '+esc(r.board.file)+' L'+show(t.pcb?.line)+'</p></article>';
    const css='body{font:14px/1.65 system-ui;margin:24px auto;max-width:910px;padding:0 14px;overflow-wrap:anywhere;color:#183949}h1,h3{color:#005c55}article{break-inside:avoid;border-top:1px solid #bcd0d4;margin-top:24px}p{font-size:13px}.vg{display:grid;grid-template-columns:21% repeat(3,minmax(0,1fr));gap:6px;border-top:1px solid #dfebed;padding:6px}.vh{background:#e5f4f1}.vang{background:#fff2e5;color:#993900}.ved b:nth-child(3){color:#00705e}';
    const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\'"><title>装配变体复核单</title><style>'+css+'</style><body>'+
      '<h1>装配变体复核单</h1><b>'+esc(r.board.title)+' · '+esc(r.file)+'　'+s.variants+' 个方案　'+s.total+' 条覆盖　'+s.review+' 条待查</b>'+
      '<p>基础图板 '+r.baseline.status+'　原理图 '+r.sheets.length+' / '+(r.coverage.expected??'?')+' 页。仅列直接覆盖记录，未判断实际装配与采购数量。</p>'+
      '<p>'+esc($('#vwarn').textContent)+'</p>'+
      r.variants.map(t=>'<p><b>'+esc(t.title)+'</b>　'+esc(t.uuid)+'　'+t.review+' 条待查，'+t.omitted+' 条未计入器件引用增减。'+
        r.deltas.filter(d=>d.variant===t.uuid).map(d=>esc(d.id)+' '+(d.net>0?'+':'')+d.net).join('、')+'</p>').join('')+
      r.rows.map(card).join('')+'</body></html>';
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));a.download='boarddelta-variants.html';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  };
  init('mix');
}
