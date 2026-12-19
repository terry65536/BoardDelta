'use strict';
function bomPanel($,esc,download){
  const {labels,compare}=BoardBom,{names}=BoardBomTable;
  const fields=Object.keys(compare);
  const inputs=['bsch','bpcb','bidx','bevar'];
  const short=(s,n=75)=>String(s).length>n?String(s).slice(0,n)+'…':String(s);
  const out=x=>x==null||x===''?'—':esc(x);
  const rowNo=r=>'L'+r.line+(r.end!==r.line?'–'+r.end:'');
  const badge=t=>'<span class="btag '+t.kind+'">'+labels[t.kind]+'</span>';
  const pending=t=>!['ok','excluded'].includes(t.kind);
  const limit=6;
  let bomFile=null,manual=[[],[],[],[]],generation=0,project=null,parsed=null,columns=null,editMap=null;
  let audit=null,report=null,active=null,view=[],offset=0,rowIndex=0;
  const draft=draftPanel($,esc,download);
  let fieldMismatch=false;
  const revision=bomRecheckPanel($,esc,download,(i,j)=>{
    jumpTo(i);
    if(j&&active?.records[j]){rowIndex=j;detail()}
  },()=>audit,()=>{
    if(project&&parsed&&(audit||fieldMismatch)){
      $('#bplan').disabled=!project.plans.length;compareNow();
    }
  });
  const locator=bomLocator($,esc,jumpTo,()=>{
    if(!report?.positions.summary.unplaced)return;
    $('#bscope').value='unplaced';$('#bfind').value='';filter();
  });
  function jumpTo(i){
    if(!report?.items[i])return;
    if(!view.includes(report.items[i])){
      $('#bscope').value='all';$('#bfind').value='';filter(i);return;
    }
    offset=Math.floor(view.indexOf(report.items[i])/limit)*limit;pick(report.items[i]);
  }
  function close(){$('#braw').hidden=true;$('#borigin').textContent=$('#bsrc').textContent=''}
  function clear(s='',error=false){
    fieldMismatch=false;draft.clear();revision.invalidate();locator.reset();close();audit=report=active=null;view=[];offset=rowIndex=0;
    $('#bmsg').hidden=!s;$('#bmsg').className=error?'berr':'';$('#bmsg').textContent=s;$('#bresult').hidden=true;
    for(const id of ['bsummary','bitems','bhero','bdiff','brow','bwarn','bnotes','brange'])$('#'+id).innerHTML='';
  }
  let book=null,sheet=null;
  function hideBook(){
    book=sheet=null;$('#bx').hidden=true;$('#bxpreview').hidden=true;$('#bxpreview').open=false;
    $('#bxsheet').innerHTML=$('#bxrows').innerHTML=$('#bxline').value=$('#bxinfo').textContent='';
  }
  function dropTable(){
    parsed=columns=editMap=null;$('#bmap').hidden=true;$('#bmap').open=false;$('#bmapBody').innerHTML='';
    $('#bplan').disabled=true;
  }
  function useHeader(restored=null){
    if(!sheet)return;
    dropTable();clear();
    try{
      const line=Number($('#bxline').value);
      parsed=sheet.select(line);
      $('#bxinfo').textContent=(sheet.header===line?'识别到表头':'手动表头')+' · 第 '+line+' 行　/　'+parsed.rows.length+' 条数据';
      $('#bxpreview').open=false;$('#bxapply').disabled=true;
      chooseMap(restored);$('#bplan').disabled=!project?.plans.length;compareNow();
    }catch(e){
      $('#bxpreview').open=true;$('#bxinfo').textContent='请核对行号';clear(e.message,true);
    }
  }
  async function readSheet(line,restored){
    const n=++generation,key=$('#bxsheet').value;
    sheet=null;dropTable();clear();
    $('#bxrows').innerHTML=$('#bxline').value='';
    $('#bxline').disabled=$('#bxapply').disabled=$('#bxpreview').hidden=true;
    $('#bxinfo').textContent=book.names.length+' 张可见工作表';
    if(!key){clear('请选择要核对的工作表。每次只核对一张表。');return}
    clear('正在读取工作表…');
    try{
      const ready=await book.sheet(key);
      if(n!==generation)return;
      sheet=ready;
      $('#bxrows').innerHTML=sheet.preview.map(({line,preview,candidate})=>
        '<button data-bx="'+line+'" title="'+esc(short(preview,180))+'"><b>'+line+(candidate?' • 表头':'')+'</b><span>'+esc(preview)+'</span></button>').join('');
      $('#bxpreview').hidden=$('#bxline').disabled=false;
      $('#bxline').value=String(line||sheet.header||'');
      if($('#bxline').value)useHeader(restored);
      else{
        $('#bxpreview').open=true;$('#bxinfo').textContent='待指定表头行';
        clear('未能确定唯一表头，请在预览中点选表头，或填入原表行号。');
      }
    }catch(e){if(n===generation)clear(e.message,true)}
  }
  function showBook(file,loaded,selected,line,restored){
    bomFile=file;book=loaded;
    $('#bfileName').textContent=file.name;$('#bx').hidden=false;
    $('#bxsheet').innerHTML='<option value="">请选择工作表</option>'+book.names.map(name=>'<option value="'+esc(name)+'">'+esc(name)+'</option>').join('');
    $('#bxsheet').value=book.names.includes(selected)?selected:book.names.length===1?book.names[0]:'';
    return readSheet(line,restored);
  }
  $('#bxsheet').onchange=()=>readSheet();
  $('#bxline').oninput=()=>{
    dropTable();$('#bxinfo').textContent='待应用表头行';$('#bxapply').disabled=false;clear('表头行已更改，请点“应用”。');
  };
  $('#bxline').onkeydown=e=>{if(e.key==='Enter')useHeader()};
  $('#bxapply').onclick=()=>useHeader();
  $('#bxrows').onclick=e=>{
    const row=e.target.closest('[data-bx]');
    if(row){$('#bxline').value=row.dataset.bx;useHeader()}
  };
  async function workbookDemo(){
    const n=++generation;
    clear('正在读取示例工作簿…');
    try{
      const name='Orbit.xlsx',data=Uint8Array.from(atob(BoardXlsxSample),c=>c.charCodeAt(0));
      const ready=await BoardWorkbook.open(name,data);
      if(n!==generation)return;
      setProject(BoardBomCases.sample('located').files);
      return showBook({name},ready,'试产复核');
    }catch(e){if(n===generation)clear(e.message,true)}
  }
  function chooseMap(restored=null){
    columns=restored;editMap={...(restored??parsed.auto)};
    $('#bmap').hidden=false;
    $('#bmapTitle').textContent='列映射 · '+parsed.headers.length+' 列';
    $('#bmapBody').innerHTML=Object.entries(names).map(([k,label])=>'<label>'+label+
      '<select aria-label="映射'+label+'" data-bcol="'+k+'"><option value="-1">不使用</option>'+
      parsed.headers.map((s,j)=>'<option value="'+j+'"'+(editMap[k]===j?' selected':'')+'>'+(parsed.sheet?BoardWorkbook.column(j):j+1)+' · '+esc(short(s||'空表头',36))+'</option>').join('')+
      '</select></label>').join('');
  }
  function reset(){
    generation++;draft.reset();revision.reset();hideBook();folder=upload=borrowed=null;clear();project=parsed=columns=editMap=bomFile=null;manual=[[],[],[],[]];
    for(const id of [...inputs,'bfolder','btable'])$('#'+id).value='';
    $('#bcase').value='blank';$('#bmanual').open=$('#bmap').open=false;$('#bmap').hidden=true;$('#bmapBody').innerHTML='';
    $('#bplan').innerHTML='<option value="">基础设计</option>';$('#bplan').value='';$('#bplan').disabled=true;
    $('#bprojectName').textContent='选择 .eprj3 工程目录';$('#bsourceFiles').textContent='';
    $('#bfileName').textContent='选择单板物料表';clear('选择工程目录和物料表。也可以展开“逐项选择工程文件”分别载入。');
  }
  function setProject(files,selected=null){
    project=null;
    $('#bprojectName').textContent='请检查工程文件';
    $('#bsourceFiles').textContent=files.map(f=>f.name).join('、');
    $('#bplan').innerHTML='<option value="">基础设计</option>';$('#bplan').value='';$('#bplan').disabled=true;
    project=BoardBom.prepare(files);
    $('#bprojectName').textContent=project.board.title+' · '+files.filter(f=>/\.esch2$/i.test(f.name)).length+' 页原理图';
    $('#bplan').innerHTML+=$optionList();
    function $optionList(){return project.plans.map((v,i)=>'<option value="'+i+'">'+esc(v.title)+' · '+esc(short(v.uuid,18))+'</option>').join('')}
    const j=project.plans.findIndex(v=>v.uuid===selected);
    $('#bplan').value=j>=0?String(j):'';
    $('#bplan').disabled=!project.plans.length;
  }
  function setTable(file){
    bomFile=file;parsed=columns=editMap=null;$('#bmap').hidden=true;$('#bmap').open=false;
    $('#bfileName').textContent=file.name;parsed=BoardBomTable.parse(file);chooseMap();
  }
  function compareNow(){
    clear();
    if(!project){clear('请载入原理图和 PCB，也可直接选取单板工程目录。');return}
    $('#bplan').disabled=revision.pinned()||!project.plans.length;
    const choice=$('#bplan').value,variant=choice===''?null:project.plans[Number(choice)].uuid;
    if(!parsed){
      if(!upload&&!book&&!revision.pinned()){
        if(borrowed)clear('请选择与工程对应的单板 BOM，或先查看工程物料草稿。');
        draft.show(project,variant,true);
      }else clear('请选择与工程对应的单板 BOM。');
      return;
    }
    try{
      audit=project.reconcile(parsed,{variant,columns:columns??undefined});report=audit.report;
    }catch(e){clear(e.message,true);$('#bmap').open=true;return}
    try{revision.show(audit)}
    catch(e){clear(e.message,true);fieldMismatch=true;$('#bmap').open=true;return}
    if(!revision.pinned())draft.show(project,variant,false);
    $('#bmsg').hidden=true;$('#bresult').hidden=false;
    const {summary:s,notes,source}=report;
    const stats=[['review','待查项',s.review],['part','字段不符',s.counts.part],['missing','表中缺失',s.counts.missing],['extra','仅物料表',s.counts.extra],['duplicate','位号重复',s.counts.duplicate],['qtyRows','数量异常行',s.quantityRows]];
    $('#bsummary').innerHTML='<div class="'+report.status+'"><b>'+(report.status==='match'?'所查字段一致':'需要复核')+'</b><small>'+s.rows+' 行 · '+s.unique+' 个表内位号</small></div>'+
      stats.map(([k,label,n])=>'<button data-bstat="'+k+'" '+(n?'':'disabled')+'><b>'+n+'</b><small>'+label+'</small></button>').join('');
    $('#bnotes').textContent=notes.slice(0,4).join('　')+(notes.length>4?' 等 '+notes.length+' 条提示，详见 JSON。':'');
    $('#bnotes').hidden=!notes.length;
    $('#bmapTitle').textContent='已映射 '+Object.values(source.columns).filter(i=>i>=0).length+' 列 · 调整列映射';
    const options={review:'待查项',all:'全部位号',...labels,unplaced:'未定位',qtyRows:'数量异常涉及项'};
    const tally={review:s.review,all:report.items.length,...s.counts,unplaced:report.positions.summary.unplaced,qtyRows:report.items.filter(t=>t.badQuantity).length};
    $('#bscope').innerHTML=Object.keys(options).filter(k=>tally[k]).map(k=>'<option value="'+k+'">'+options[k]+' '+tally[k]+'</option>').join('');
    $('#bscope').value=s.review?'review':'all';$('#bfind').value='';filter();
  }
  function filter(target){
    if(!report)return;
    const k=$('#bscope').value,q=$('#bfind').value.trim().toLowerCase();
    const contains=s=>s?.toLowerCase()?.includes(q);
    const hits=q?new Set(report.lines.filter(t=>contains(t.values.sku)||contains(t.values.mpn)).map(t=>t.index)):null;
    const baseHits=q?new Set(report.definitions.filter(t=>contains(t.fields.sku?.value)||contains(t.fields.mpn?.value)).map(t=>t.baseIndex)):null;
    view=report.items.filter(t=>(k==='all'||k==='review'&&pending(t)||k===t.kind||k==='unplaced'&&report.positions.items[t.index].side==='unplaced'||k==='qtyRows'&&t.badQuantity)&&
      (!q||contains(t.ref)||t.lines.some(i=>hits.has(i))||t.candidates.some(i=>baseHits.has(i))));
    const at=Number.isInteger(target)?view.indexOf(report.items[target]):-1;
    offset=at>=0?Math.floor(at/limit)*limit:0;pick(view[at>=0?at:0]);
  }
  function pick(t){
    close();rowIndex=0;active=t?audit.evidence(t.index):null;
    $('#bitems').innerHTML=view.slice(offset,offset+limit).map(x=>{
      const info=x.diff.length?x.diff.map(k=>names[k]).join('、'):x.kind==='duplicate'?'出现 '+x.mentions+' 次':
        x.badQuantity?'核对分组用量':x.lines.length?report.lines[x.lines[0]].values.sku||report.lines[x.lines[0]].values.mpn||'查看记录':'无对应表行';
      return '<button data-bi="'+x.index+'" aria-pressed="'+(x===t)+'"><span class="line"><b>'+out(x.ref||'无有效位号')+'</b>'+badge(x)+'</span><small>'+
        (x.lines.length?rowNo(report.lines[x.lines[0]])+'　':'')+esc(short(info))+'</small></button>';
    }).join('')||'<p>没有符合条件的条目</p>';
    $('#brange').textContent=(view.length?offset+1:0)+'–'+Math.min(view.length,offset+limit)+' / '+view.length;
    $('#bprev').disabled=!offset;$('#bnext').disabled=offset+limit>=view.length;
    detail();
  }
  function detail(){
    locator.show(audit,active,rowIndex);
    $('#bproof').hidden=!active;
    if(!active){$('#bhero').innerHTML='<p>请更换筛选条件</p>';for(const id of ['bdiff','bwarn','brow'])$('#'+id).innerHTML='';return}
    const {item:t,project:ps,records}=active,e=ps.length===1?ps[0]:null,r=records[rowIndex],mode=report.variant?.title||'基础设计';
    const origin=e?.source,key=report.source.columns.sku>=0&&(r?.values.sku||!r?.values.mpn)?'sku':'mpn';
    const source=origin?esc(origin.file)+' · L'+origin.line:ps.length?'同名位号 '+ps.length+' 条':'未配对';
    const dest=r?esc(report.source.file)+(report.source.sheet?' / '+esc(report.source.sheet):'')+' · '+rowNo(r):'表中无此位号';
    const linked=(k,s)=>'<button data-bline="'+k+'">'+esc(s)+'</button>';
    const v=x=>out(x??'—');
    $('#bhero').innerHTML='<div class="line"><div><strong>'+out(t.ref||'无有效位号')+'</strong>　'+esc(mode)+'</div>'+badge(t)+'</div>'+
      '<div class="bflow"><div><small>工程记录</small><b>'+v(e?.fields[key]?.value)+'</b><span>'+source+'</span></div>'+
      '<svg width="86" height="26" viewBox="0 0 86 26" aria-hidden="true"><path d="M5 13H25L36 3H50L61 13H81" stroke="#77dbc8" stroke-width="1.6" fill="none"/><g stroke="#81ebd4" fill="#16414c" stroke-width="2"><circle cx="5" cy="13" r="3.8"/><circle cx="81" cy="13" r="3.8"/></g></svg>'+
      '<div><small>单板 BOM</small><b>'+v(r?.values[key])+'</b><span>'+dest+'</span></div></div>';
    $('#bdiff').innerHTML='<div class="bg bh"><span>核对字段</span><span>工程取值</span><span>物料表取值</span></div>'+
      report.source.selectedFields.map(k=>{
        const f=e?.fields[k],changed=t.discrepancies.some(d=>d.index===r?.index&&d.fields.includes(k));
        const showPackage=k==='pkg'&&e?.footprint?.title&&r?.values.pkg!==f?.value;
        return '<div class="bg'+(changed?' bchanged':'')+'"><span>'+names[k]+'</span><div><b>'+v(showPackage?e.footprint.title:f?.value)+'</b>'+
          (f?'<small>'+linked(k,f.source+' · L'+f.line)+(showPackage?'　'+linked('pkgTitle','名称 L'+e.footprint.line):'')+'</small>':'')+'</div><div><b>'+v(r?.values[k])+'</b>'+
          (r?'<small>'+linked('table',(r.addresses?.[k]||rowNo(r))+' · '+short(report.source.headers[report.source.columns[k]],26))+'</small>':'')+'</div></div>';
      }).join('');
    const warnings=[...t.alerts,...(r?.warnings||[])];
    if(active.location.side==='unplaced')warnings.push('未定位　'+active.location.message);
    if(t.mentions>1&&t.discrepancies.length)warnings.push('字段异常行　'+t.discrepancies.slice(0,10).map(d=>rowNo(report.lines[d.index])).join('、'));
    if(e?.override?.length)warnings.push('变体记录 '+e.override.slice(0,6).map(t=>t.file+' L'+t.line+' → '+(t.requested||'未指定')).join('、'));
    if(ps.length>1)warnings.push(ps.slice(0,8).map(p=>(p.source||p.pcb).file+' L'+(p.source||p.pcb).line).join('、'));
    $('#bwarn').innerHTML=warnings.map(s=>'<p>'+esc(s)+'</p>').join('');
    const steps=records.length>1?'<div><button id="bup" data-bstep="-1" '+(rowIndex?'':'disabled')+'>‹</button> '+(rowIndex+1)+' / '+records.length+' <button id="bdown" data-bstep="1" '+(rowIndex+1<records.length?'':'disabled')+'>›</button></div>':'';
    $('#brow').innerHTML=r?'<div class="line"><b>表内分组　'+linked('table',rowNo(r))+'</b>'+steps+'</div>'+
      '<div class="line"><code>'+esc(short(r.values.ref,160))+'</code><span class="'+(r.qtyIssue?'berr':'')+'">表中用量 '+out(r.values.qty)+'　·　去重位号 '+r.unique+' 个</span></div>':
      '<p>'+(t.kind==='excluded'?'工程标记为排除项。':'表内没有对应记录，请核实版本、排除标记及导出范围。')+'</p>';
  }
  function init(mode){
    reset();if(mode==='blank')return;
    if(mode==='draft'||mode==='stock'||mode==='kit'||mode==='receipt'||mode==='recover'||mode==='handoff'||mode==='queue'||mode==='dispatch'||mode==='transfer'||mode==='balance'||mode==='shelf'||mode==='reconcile'){
      $('#bcase').value=mode;draft.reset(true);if(['shelf','balance','reconcile'].includes(mode))$('#gdboards').value='4';setProject(BoardBomCases.sample('located').files);compareNow();return;
    }
    if(mode==='xlsx'){$('#bcase').value=mode;return workbookDemo()}
    const s=BoardBomCases.sample(mode==='revision'?'located':mode);$('#bcase').value=mode;
    setProject(s.files,s.variant);setTable(s.table);compareNow();
    if(mode==='revision'){
      revision.pin(audit,true);setTable(BoardBomCases.files.revised);compareNow();
    }
  }
  const startUser=()=>{if($('#bcase').value!=='blank')reset()};
  async function readFiles(list){
    if(list.length>259||list.some(f=>f.size>33554432)||list.reduce((s,f)=>s+f.size,0)>67108864)throw Error('工程文件过大，每份最多 32 MiB，总计 64 MiB。');
    return Promise.all(list.map(async f=>({name:f.name,raw:await f.text()})));
  }
  async function folderFiles(list){
    const files=list.map(f=>[f.webkitRelativePath.split('/').slice(1),f]);
    const idx=files.filter(([p])=>p.length===1&&/\.eprj3$/i.test(p[0])).map(x=>x[1]);
    const pcb=files.filter(([p])=>p.length===2&&p[0]==='pcb'&&/\.epcb2$/i.test(p[1])).map(x=>x[1]);
    if(idx.length!==1||pcb.length!==1||idx[0].size>33554432)throw Error('目录需要一份索引和一份 PCB，也可以逐项选择文件。');
    const p=JSON.parse(await idx[0].text()).profile;
    const sch=Object.values(p?.schematics||{});
    if(sch.length!==1||!sch[0]?.name)throw Error('目录需包含一份明确的原理图。');
    const src=files.filter(([a])=>a.length===3&&a[0]==='sch'&&a[1]===sch[0].name&&/\.(esch2|evar)$/i.test(a[2])).map(t=>t[1]);
    return readFiles([...idx,...pcb,...src]);
  }
  let folder=null,upload=null,borrowed=null;
  async function refresh(retainPlan=false){
    const keepProject=retainPlan&&revision.pinned()&&project;
    if(!keepProject)revision.reset();
    const plan=retainPlan&&project?($('#bplan').value===''?null:project.plans[Number($('#bplan').value)]?.uuid):borrowed?.variant;
    const n=++generation,selected=upload&&bomFile===upload?$('#bxsheet').value:null;
    const line=selected?Number($('#bxline').value):null,restored=selected&&line===parsed?.header?columns:null;
    hideBook();
    clear('正在读取本地文件…');if(!keepProject)project=null;
    bomFile=editMap=columns=parsed=null;
    $('#bmap').hidden=true;$('#bplan').disabled=true;
    $('#bfileName').textContent=upload?upload.name:'选择单板物料表';
    if(!keepProject)$('#bprojectName').textContent=folder?'正在读取目录':manual.flat().length?'已选 '+manual.flat().length+' 个文件':'选择 .eprj3 工程目录';
    if(!keepProject)$('#bsourceFiles').textContent=manual.flat().map(f=>f.name).join('、');
    try{
      if(upload&&upload.size>8388608)throw Error('BOM 最多 8 MiB');
      const ready=manual[0].length&&manual[1].length;
      const excel=upload&&/\.xlsx$/i.test(upload.name);
      const chosen=upload;
      const reading=excel?chosen.arrayBuffer().then(b=>BoardWorkbook.open(chosen.name,b)):chosen?.text();
      const [raw,table]=await Promise.all([keepProject?null:folder?folderFiles(folder):borrowed?borrowed.files:ready?readFiles(manual.flat()):null,reading]);
      if(n!==generation)return;
      if(raw)setProject(raw,plan);
      if(excel)return showBook(upload,table,selected,line,restored);
      if(table!==undefined)setTable({name:upload.name,raw:table});
      compareNow();
    }catch(e){if(n===generation)clear('无法核对　'+e.message,true)}
  }
  $('#bfolder').onchange=e=>{
    const items=Array.from(e.target.files);if(!items.length)return;
    startUser();folder=items;borrowed=null;manual=[[],[],[],[]];
    inputs.forEach(k=>$('#'+k).value='');$('#bmanual').open=false;return refresh();
  };
  $('#btable').onchange=e=>{
    const file=e.target.files[0];if(!file)return;
    if(!revision.pinned()||revision.example())startUser();
    upload=file;return refresh(true);
  };
  inputs.forEach((id,i)=>$('#'+id).onchange=e=>{
    const items=Array.from(e.target.files);if(!items.length)return;
    startUser();$('#bmanual').open=true;folder=borrowed=null;$('#bfolder').value='';manual[i]=items;return refresh();
  });
  $('#bmapBody').onchange=e=>{
    const k=e.target.dataset.bcol;
    if(editMap&&Object.hasOwn(names,k)){editMap[k]=Number(e.target.value);clear('列映射已变更，请点“应用列映射”。');$('#bplan').disabled=true}
  };
  $('#bapply').onclick=()=>{
    if(!editMap)return;
    columns={...editMap};$('#bplan').disabled=!project?.plans.length;compareNow();if(report)$('#bmap').open=false;
  };
  $('#bplan').onchange=()=>compareNow();
  $('#bcase').onchange=e=>init(e.target.value);
  $('#bclear').onclick=reset;
  $('#bsummary').onclick=e=>{
    const t=e.target.closest('[data-bstat]');if(t&&report){$('#bscope').value=t.dataset.bstat;$('#bfind').value='';filter()}
  };
  $('#bscope').onchange=$('#bfind').oninput=filter;
  $('#bitems').onclick=e=>{const b=e.target.closest('[data-bi]');if(b&&report)pick(report.items[Number(b.dataset.bi)])};
  $('#bprev').onclick=()=>{if(offset){offset-=limit;pick(view[offset])}};
  $('#bnext').onclick=()=>{if(offset+limit<view.length){offset+=limit;pick(view[offset])}};
  $('#bdesk').onclick=e=>{
    if(!active)return;
    const btn=e.target.closest('[data-bline]'),step=e.target.closest('[data-bstep]');
    if(step&&active.records[rowIndex+Number(step.dataset.bstep)]){
      rowIndex+=Number(step.dataset.bstep);close();detail();return;
    }
    if(!btn)return;
    const k=btn.dataset.bline;
    let src;
    if(k==='table'){
      const r=active.records[rowIndex];
      if(parsed.sheet){
        const row=parsed.rows[r.index];
        const body=parsed.headers.map((h,i)=>row.cells[i]||h?BoardWorkbook.column(i)+r.line+'   '+(h||'未命名列')+'   '+(row.cells[i]||'—'):'').filter(Boolean).join('\n');
        src={file:bomFile.name+' / '+parsed.sheet,line:r.line,body};
      }else src={file:bomFile.name,line:r.line,body:bomFile.raw.replace(/\r\n?/g,'\n').split('\n').slice(r.line-1,r.end).join('\n')};
    }else src=audit.lineAt(active.item.index,k);
    $('#borigin').textContent=src.file+' · L'+src.line;$('#bsrc').textContent=short(src.body,20000);
    $('#braw').hidden=false;$('#braw').scrollIntoView({block:'nearest'});
  };
  $('#bclose').onclick=close;
  $('#bone').onclick=()=>{if(active&&report)download('boarddelta-bom-item.json',{board:report.board,source:report.source,variant:report.variant,...active})};
  $('#bjson').onclick=()=>{if(report)download('boarddelta-bom.json',report)};
  $('#bprint').onclick=()=>{
    if(!report)return;
    const r=report,s=r.summary;
    const brief=s=>s==null?'—':out(short(s,220));
    const cards=r.items.filter(pending).map(t=>{
      const ev=audit.evidence(t.index,false),e=ev.project.length===1?ev.project[0]:null;
      const f=e?.source,loc=ev.location;
      const origin='<p>PCB 原点　'+(loc.side==='unplaced'?'未定位　'+esc(loc.message):
        (loc.side==='top'?'顶层':'底层')+'　X '+BoardBomMap.measure(loc.xMm)+' mm　Y '+BoardBomMap.measure(loc.yMm)+' mm　'+
        (loc.angle==null?'角度未知':loc.angle+'°')+'　'+esc(loc.source.file)+' L'+loc.source.line)+'</p>';
      const rowRecords=ev.records.map(line=>'<p><b>'+rowNo(line)+'</b>　'+esc(short(line.values.ref,110))+'　用量 '+brief(line.values.qty)+' · '+line.unique+' 个位号　'+
        r.source.selectedFields.map(k=>names[k]+(line.addresses?' ('+line.addresses[k]+')':'')+' '+brief(line.values[k])).join('　')+' '+esc(short(line.warnings.join('、'),320))+'</p>').join('');
      const source=e?'<p>工程　'+(f?esc(f.file)+' L'+f.line:'无原理图元件')+'　'+r.source.selectedFields.map(k=>{
        const d=e.fields[k];return names[k]+' '+brief(k==='pkg'&&e.footprint?e.footprint.title:d?.value)+(d?' (L'+d.line+')':'');
      }).join('　')+'</p>':'<p>没有唯一的工程匹配项</p>';
      return '<article><h2>'+out(t.ref||'无有效位号')+'　'+labels[t.kind]+'</h2><b>'+esc(t.diff.map(k=>names[k]).concat(t.alerts).join('、'))+'</b>'+origin+source+rowRecords+'</article>';
    }).join('');
    const css='body{max-width:940px;margin:25px auto;padding:0 15px;font:14px/1.6 system-ui;overflow-wrap:anywhere;color:#153447}article{break-inside:avoid;border-top:1px solid #bfd2d7;padding:12px 0}h1,h2{color:#006659}h2{margin:0;font-size:18px}p{margin:5px 0}article>b{color:#943609}';
    const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\'"><title>物料表复核单</title><style>'+css+'</style><body><h1>单板物料表复核单</h1>'+
      '<b>'+esc(r.board.title)+' · '+esc(r.variant?.title||'基础设计')+' · '+esc(r.source.file)+(r.source.sheet?' / '+esc(r.source.sheet)+' · 表头第 '+r.source.header+' 行':'')+'　'+(r.status==='match'?'所查字段一致':'需要复核')+'</b>'+
      '<p>'+s.rows+' 行 · '+s.unique+' 个表内位号 · '+s.review+' 条待查 · '+s.quantityRows+' 行数量异常</p>'+
      '<p>核对字段　'+r.source.selectedFields.map(k=>names[k]).join('、')+'。仅核对单板用量和已映射字段，未判定实际贴装或采购数量。长字段仅预览，完整内容见 JSON。</p>'+
      r.notes.map(n=>'<p>'+esc(n)+'</p>').join('')+cards+'</body></html>';
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));a.download='boarddelta-bom.html';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  };
  init('reconcile');
  return (files,variant)=>{
    reset();borrowed={files,variant};$('#goBom').onclick();return refresh();
  };
}
