'use strict';
// Minimal, deterministic OOXML with stored ZIP members. All user-controlled
// strings are inline text cells. No formula tags, macros or external links.
const BoardDraftExcel=(()=>{
  const archive=typeof module==='undefined'?BoardArchive:require('./xlsx-archive');
  const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pack='http://schemas.openxmlformats.org/package/2006/relationships';
  const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const max=8388608;
  const ok=(v,m)=>{if(!v)throw Error(m)};
  function escape(value){
    const s=String(value??'');
    ok(s.length<=32767,'工作簿单元格过长，请使用 JSON 查看完整数据');
    ok(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\ud800-\udfff]/u.test(s),'有字段含 Excel 不支持的字符，请先核实源记录');
    return s.replace(/_x[0-9a-f]{4}_/ig,m=>'_x005F_'+m.slice(1))
      .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\r','&#13;');
  }
  function join(chunks){
    const bytes=new Uint8Array(chunks.reduce((n,t)=>n+t.length,0));
    let off=0;
    for(const t of chunks){bytes.set(t,off);off+=t.length}
    return bytes;
  }
  function record(...fields){
    const a=new Uint8Array(fields.reduce((n,[k])=>n+k,0)),v=new DataView(a.buffer);
    let p=0;
    for(const [k,x] of fields){
      if(k===2)v.setUint16(p,x,true);else v.setUint32(p,x,true);
      p+=k;
    }
    return a;
  }
  function zip(parts){
    const encode=s=>new TextEncoder().encode(s),content=[],directory=[];
    let offset=0;
    for(const [path,body] of parts){
      const name=encode(path),raw=encode(xml+body);
      const meta=[[2,20],[2,0],[2,0],[2,0],[2,33],[4,archive.crc32(raw)],
        [4,raw.length],[4,raw.length],[2,name.length],[2,0]];
      const local=record([4,0x04034b50],...meta);
      content.push(local,name,raw);
      directory.push(record([4,0x02014b50],[2,20],...meta,[2,0],[2,0],[2,0],[4,0],[4,offset]),name);
      offset+=local.length+name.length+raw.length;
      ok(offset<max,'工作簿超过 8 MiB，请改用草稿 JSON');
    }
    const tail=join(directory),n=parts.length;
    ok(offset+tail.length+22<=max,'工作簿超过 8 MiB，请改用草稿 JSON');
    return join([...content,tail,record([4,0x06054b50],[2,0],[2,0],[2,n],[2,n],[4,tail.length],[4,offset],[2,0])]);
  }
  function styles(){
    const fonts=[['153848',11,0],['FFFFFF',16,1],['D2EDE8',10,0],['FFFFFF',11,1],['00675B',11,1],['88450A',10,0]];
    const fills=['123846','00685E','EDF7F5','FFFFFF','D6F1EA','FFF1D8'];
    const specs=[[0,0,0],[1,2,0],[2,2,0],[5,7,0],[3,3,0],[0,5,0],[0,4,0],[4,6,0],
      [0,5,1],[0,4,1],[4,6,1],[4,5,1],[4,4,1]];
    return '<styleSheet xmlns="'+ns+'"><fonts count="'+fonts.length+'">'+fonts.map(([color,size,bold])=>
      '<font>'+(bold?'<b/>':'')+'<sz val="'+size+'"/><color rgb="FF'+color+'"/><name val="Microsoft YaHei"/></font>').join('')+
      '</fonts><fills count="'+(fills.length+2)+'"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+
      fills.map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+c+'"/><bgColor indexed="64"/></patternFill></fill>').join('')+
      '</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'+
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
      '<cellXfs count="'+specs.length+'">'+specs.map(([font,fill,r])=>
        '<xf numFmtId="0" fontId="'+font+'" fillId="'+fill+'" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">'+
        '<alignment horizontal="'+(r?'right':'left')+'" vertical="center" indent="1" wrapText="1"/></xf>').join('')+
      '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  }
  function sheet(title,subtitle,note,headers,widths,rows,total,accent){
    const col=j=>String.fromCharCode(65+j),last=col(headers.length-1);
    const parts=[];
    let count=0;
    function row(n,values,height,mode){
      const data=values.map((v,j)=>{
        const num=typeof v==='number';
        const s=mode==='sum'?(num?10:7):mode||(num?(j===accent?11:8):5)+(n%2===0?1:0);
        const attrs=' r="'+col(j)+n+'" s="'+s+'"';
        if(num){
          ok(Number.isSafeInteger(v),'备料数不是安全整数');
          return '<c'+attrs+' t="n"><v>'+v+'</v></c>';
        }
        return '<c'+attrs+' t="inlineStr"><is><t xml:space="preserve">'+escape(v)+'</t></is></c>';
      }).join('');
      const line='<row r="'+n+'" ht="'+height+'" customHeight="1">'+data+'</row>';
      count+=line.length;
      ok(count<=max,'工作簿内容过大，请改用草稿 JSON');
      parts.push(line);
    }
    row(1,[title],38,1);row(2,[subtitle],30,2);row(3,[note],32,3);row(4,headers,31,4);
    for(let i=0;i<rows.length;i++){
      const lines=Math.max(1,...rows[i].map((v,j)=>Math.ceil(String(v??'').length*1.6/(widths[j]-2))));
      row(i+5,rows[i],Math.min(350,Math.max(29,lines*16+8)));
    }
    if(total)row(rows.length+5,total,32,'sum');
    return '<worksheet xmlns="'+ns+'"><sheetPr><tabColor rgb="FF00685E"/><pageSetUpPr fitToPage="1"/></sheetPr>'+
      '<dimension ref="A1:'+last+parts.length+'"/><sheetViews><sheetView showGridLines="0" workbookViewId="0">'+
      '<pane xSplit="1" ySplit="4" topLeftCell="B5" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="B5" sqref="B5"/></sheetView></sheetViews>'+
      '<sheetFormatPr defaultRowHeight="20"/><cols>'+widths.map((v,j)=>'<col min="'+(j+1)+'" max="'+(j+1)+'" width="'+v+'" customWidth="1"/>').join('')+
      '</cols><sheetData>'+parts.join('')+'</sheetData><autoFilter ref="A4:'+last+(rows.length+4)+'"/>'+
      '<mergeCells count="3">'+[1,2,3].map(n=>'<mergeCell ref="A'+n+':'+last+n+'"/>').join('')+'</mergeCells>'+
      '<pageMargins left="0.25" right="0.25" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
  }
  function template(r){
    ok(r?.schema==='boarddelta.draft/1'&&r.status==='ready','请先核实工程草稿');
    ok(r.groups.length<=50000&&r.groups.every(g=>g.values.sku),'库存模板仅支持不超过 50,000 组且均有供应商料号的工程');
    const data=r.groups.map(g=>[g.values.sku,g.values.mpn,'','',0,0,0,1]);
    return assemble([['库存表',sheet('库存录入    /    '+r.board.title,
      '逐项填写账面库存。确认为零请填 0。请按实际情况修改预填的占用、安全库存、起订量和包装倍数。',
      '同一料号分库位时，复制该行并填不同库位。起订量与包装倍数保持一致，使用整数件数，勿填公式。',
      ['供应商料号','制造商料号','库位','账面库存','已占用','安全库存','起订量','包装倍数'],
      [26,31,18,17,15,16,15,17],data,null,3)]]);
  }
  function build(r,stock=null){
    ok(r?.schema==='boarddelta.draft/1'&&r.status==='ready','草稿存在待核实项，暂停 Excel 导出');
    const {groups,records,batch:b,summary:s}=r;
    const sub=r.board.title+'    /    '+(r.variant?.title||'基础设计')+'    ·    '+s.groups+' 组    ·    单板 '+s.parts+' 件';
    const base=[],bulk=[];
    for(const g of groups){
      const {sku,mpn,value,pkg}=g.values;
      const refs=g.indices.map(i=>records[i].ref);
      const id='G'+String(g.index+1).padStart(3,'0');
      let part=[],len=0;
      function flush(){
        base.push([part.join(', '),part.length,sku,mpn,value,pkg,id]);
        part=[];len=0;
      }
      for(const ref of refs){
        if(part.length&&(len+ref.length>30000||part.length>=10000))flush();
        part.push(ref);len+=ref.length+2;
      }
      if(part.length)flush();
      bulk.push([id,sku,mpn,value,pkg,g.perBoard,b.boards,g.net,g.spare,g.total]);
    }
    ok(base.length<=50000,'单板表超过 50,000 行，请使用 JSON');
    const link=p=>p?p.file+' · L'+p.line:'';
    const trace=records.map(t=>{
      const field=t.fields.sku||t.fields.mpn;
      return [t.ref,t.group==null?'排除':'G'+String(t.group+1).padStart(3,'0'),
        t.kind==='excluded'?'工程排除':t.mark?'明确计入':'按配对计入',t.values.sku,t.values.mpn,
        link(t.source),field&&t.source?t.source.file+' · L'+field.line:'',link(t.pcb),t.override.map(link).join('、')];
    });
    const sheets=[
      ['单板BOM',sheet('01    单板 BOM   /   工程草稿',sub,
        '按单块板分组。草稿由工程推导，需独立复核。批量数字见“批量备料”。',
        ['位号','数量','供应商料号','制造商料号','标称值','封装','板差工程草稿'],[32,12,23,30,20,34,21],base)],
      ['批量备料',sheet('02    批量备料   /   '+b.boards+' 块板',sub+'    ·    备用 '+b.spare+'%    ·    共 '+s.total+' 件',
        '每组备用件数按净需求乘比例后向上取整。未抵扣库存，不含采购包装取整。此页不能代替单板 BOM。',
        ['分组','供应商料号','制造商料号','标称值','封装','单板件数','板数','净需求','备用件','合计件数'],
        [13,23,28,18,29,15,12,14,13,16],bulk,['总计','','','','',s.parts,'',s.net,s.spare,s.total],9)],
      ['位号来源',sheet('03    位号来源   /   工程记录',sub+'    ·    排除 '+s.excluded+' 项',
        '料号行优先指向供应商料号，缺失时指向制造商料号。按配对计入表示工程未明确标记是否加入 BOM。',
        ['位号','分组','计入依据','供应商料号','制造商料号','原理图元件','料号来源','PCB 元件','方案记录'],
        [15,14,19,22,24,28,28,27,26],trace)]
    ];
    if(stock){
      ok(stock.schema==='boarddelta.stock/1'&&stock.draft===r&&stock.status==='ready','库存尚需核实，暂停导出');
      const {source,summary:q,items}=stock;
      const id=x=>'G'+String(x.index+1).padStart(3,'0');
      const tag=source.file+(source.sheet?' / '+source.sheet:'')+'    ·    表头 L'+source.header;
      const data=items.map(x=>[id(x),x.sku,x.mpn,x.need,x.available,x.used,x.gap,x.moq,x.pack,x.buy,x.extra]);
      const lines=items.flatMap(x=>x.sources.map(t=>[id(x),x.sku,t.mpn,t.location,'L'+t.line,t.onHand??'',t.reserved??'',t.safety??'',t.available,t.moq,t.pack]));
      sheets.push(['缺口测算',sheet('04    缺口测算   /   建议采购 '+q.buy+' 件',sub+'    ·    '+b.boards+' 块    ·    备用 '+b.spare+'%',
        '仅在有缺口时，按缺口与起订量中较大者向上凑齐包装倍数。下单前请复核库存时点与供应商规则。',
        ['分组','供应商料号','制造商料号','含备用需求','可用库存','抵扣','缺口','起订量','包装倍数','建议采购','多购'],
        [14,23,28,16,15,13,13,13,15,16,13],data,['总计','','',q.required,'',q.used,q.gap,'','',q.buy,q.extra],9)],
        ['库存来源',sheet('05    库存来源    /    '+(source.mode==='available'?'直接采用可用库存':'逐库位扣除占用和安全库存'),tag,
          (source.defaults.join('，')||'按表中各项记录计算')+'。另有 '+q.unusedRows+' 行未参与。',
          ['分组','供应商料号','库存表型号','库位','原表行','账面库存','已占用','安全库存','可用库存','起订量','包装倍数'],
          [14,23,28,16,13,15,14,15,15,13,15],lines,null,8)]);
    }
    return assemble(sheets);
  }
  function kit(r,checked=new Set()){
    ok(r?.schema==='boarddelta.kit/1'&&r.status==='ready'&&r.summary.pick>0&&r.stock.status==='ready','没有可供领料的齐套方案');
    const {summary:s,items,picks,stock}=r,{draft:d,source}=stock;
    const sub=(r.lot?'批次 '+r.lot+'    ·    ':'')+d.board.title+'   /   '+(d.variant?.title||'基础设计')+'    ·    目标 '+s.target+' 块    ·    其中可齐套 '+s.capacity+' 块    ·    备用 '+d.batch.spare+'%';
    const origin=source.file+(source.sheet?' / '+source.sheet:'')+'   ·   表头 L'+source.header;
    const id=x=>'G'+String(x.index+1).padStart(3,'0');
    const rows=picks.map(x=>[x.location||'未标库位',x.sku,x.mpn,id(x),x.available,x.take,x.after,'L'+x.line,checked.has(x.line)?'已核对':'']);
    const data=items.map(x=>[id(x),x.sku,x.perBoard,x.available,x.limit,x.net,x.spare,x.need,x.after,x.nextNeed??'',x.nextGap??'',x.targetGap]);
    const refs=d.records.filter(t=>t.kind==='included').map(t=>[id({index:t.group}),t.ref,t.values.sku,t.values.mpn,t.values.value,t.values.pkg,
      t.source?t.source.file+' · L'+t.source.line:'',t.pcb?t.pcb.file+' · L'+t.pcb.line:'']);
    const detail=stock.items.flatMap(x=>x.sources.map(t=>[id(x),x.sku,t.location||'未标库位','L'+t.line,t.onHand??'',t.reserved??'',t.safety??'',t.available]));
    return assemble([
      ['领料单',sheet('01    领料单    /    本次 '+s.pick+' 块    ·    '+s.total+' 件',sub,
        '按库存表行序分配后按库位显示。核对标记仅供人工复核，未扣账。'+(s.unlocated?'请核实 '+s.unlocated+' 行未标明的库位。':'')+'库存来源见第 3 页。',
        ['库位','供应商料号','制造商料号','分组','可用','本次领用','模拟余量','原表行','人工复核'],
        [20,24,28,13,14,16,15,14,17],rows,['合计','','','','',s.total,'','',rows.filter(row=>row[8]).length+' 行已核对'],5)],
      ['齐套分析',sheet('02    齐套分析    /    本次净用 '+s.net+' 件 + 备用 '+s.spare+' 件',sub,
        s.next?'各组上限以目标板数为限。扩至 '+s.next+' 块还需补齐 '+s.blockers+' 种，共 '+s.nextGap+' 件。缺口按原库存计算。':'各组上限以目标板数为限。现有库存可覆盖全部目标。',
        ['分组','供应商料号','单板','可用','上限板数','本次净用','本次备用','本次领用','模拟余量',s.next?s.next+' 块需求':'下档需求',s.next?s.next+' 块缺口':'下档缺口','整批缺口'],
        [13,25,12,13,14,14,14,14,14,17,17,14],data,['合计','','','','',s.net,s.spare,s.total,'','',s.nextGap??'',stock.summary.gap],7)],
      ['库存来源',sheet('03    库存来源    /    '+(source.mode==='available'?'直接可用':'分库位抵扣'),origin,
        (source.defaults.join('，')||'采用表内数量')+'。数量为库存表快照，未向任何系统写入。',
        ['分组','供应商料号','库位','原表行','账面库存','已占用','安全库存','可用库存'],[14,25,24,15,17,16,17,17],detail,null,7)],
      ['位号来源',sheet('04    位号来源    /    本次计入的元件',sub,
        '同组共用供应商料号。领料前请结合独立 BOM 与工程核实元件和封装。',
        ['分组','位号','供应商料号','制造商料号','标称值','封装','原理图','PCB'],[14,14,23,26,20,25,29,29],refs)]
    ]);
  }
  function receipt(r,extra=[]){
    ok(r?.schema==='boarddelta.receipt/1'&&r.items.length,'缺少实领记录');
    const h=typeof module==='undefined'?BoardReceipt:require('./receipt');
    const s=r.summary,sub=(r.lot?'批次 '+r.lot+'    ·    ':'')+r.board.title+'  /  '+(r.variant?.title||'基础设计')+'    ·    本次 '+s.boards+' 块    ·    备用 '+r.batch.spare+'%    ·    '+r.source.file;
    const values=r.items.map(x=>h.cells(x,r.planId,x.actual).concat(r.lot?[r.lot]:[]));
    const lines=r.items.map(x=>[x.location,x.sku,'L'+x.line,x.take,x.actual??'',x.delta??'',h.labels[x.kind]]);
    const parts=r.groups.map(x=>[x.sku,x.mpn,x.perBoard,x.planned,x.counted,x.pending,x.short,x.extra,x.conflicts,x.capacity??'']);
    const detail='已填 '+s.entered+'/'+s.lines+' 行    ·    应领 '+s.planned+' 件    ·    已填实领 '+s.counted+' 件    ·    '+(s.capacity==null?'暂停齐套测算':'实领可配 '+s.capacity+' 块');
    return assemble([
      ['实领回填',sheet('01    实领回填    /    只填写 F 列',sub,
        '实领填非负整数，未核实请留空。请保留所有行和列。填写后导入板差重新复核，后两页为导出时的静态结果。',
        h.headers(r.lot),[17,24,28,14,12,15,13,25,...(r.lot?[24]:[])],values,null,5)],
      ['逐行复核',sheet('02    逐行复核    /    导出时快照',detail,
        '差额等于实领减应领。已填行中少领 '+s.short+' 件，多领 '+s.extra+' 件。超出可用的记录也计入多领，需核实库存。',
        ['库位','供应商料号','库存行','应领','实领','差额','复核结果'],[24,33,17,16,16,16,22],lines,null,4)],
      ['按料复核',sheet('03    按料复核    /    导出时快照',sub,
        '同一料号合计计算可配板数，最多为本次计划板数。未填或超可用的组暂停测算。逐行差异单独保留。',
        ['供应商料号','制造商料号','单板','应领','已填实领','未填行','少领','多领','超可用行','可配板数'],
        [25,28,13,14,16,13,13,13,14,16],parts,null,9)],...extra
    ]);
  }
  function recovery(r){
    ok(r?.schema==='boarddelta.recovery/1'&&r.summary.state!=='blocked','请先核实全部实领数量');
    const api=typeof module==='undefined'?BoardRecovery:require('./recovery');
    const {summary:s,receipt:d,groups,lines}=r;
    const sub=(d.lot?'批次 '+d.lot+'    ·    ':'')+d.board.title+'    /    '+(d.variant?.title||'基础设计')+'    ·    本次 '+s.boards+' 块    ·    备用 '+d.batch.spare+'%    ·    计划 '+d.planId.slice(0,12);
    const actions=lines.filter(t=>t.topUp||t.returnQty||t.paired||t.hold||t.kind==='short').map(t=>
      [t.location||'未标库位',t.sku,t.mpn,'L'+t.line,t.take,t.actual,t.paired,t.topUp,t.returnQty,t.hold,api.reasons[t.reason]]);
    const detail=groups.map(g=>[g.sku,g.mpn,g.planned,g.actual,g.short,g.extra,g.paired,g.topUp,g.returnQty,g.hold,g.unresolved,g.capacity]);
    const bins=lines.map(t=>[t.location||'未标库位',t.sku,'L'+t.line,t.available,t.actual,t.book,t.verifiedQty??'',t.usable,t.topUp,t.returnQty,api.reasons[t.reason]]);
    return assemble([
      ['补退建议',sheet('01    补退试算    /    实领可配 '+s.current+' 块，模拟后 '+s.projected+' 块',sub,
        '同料异库的短、溢两侧均列出待核数量，不作调拨。仍缺 '+s.unresolved+' 件，待定退库 '+s.hold+' 件。未执行出入库。',
        ['库位','供应商料号','制造商料号','库存行','应领','实领','异库待核','建议补领','建议退回','待定退库','来源说明'],
        [17,23,27,13,12,12,15,15,15,15,20],actions,null,7)],
      ['按料平衡',sheet('02    按料平衡    /    建议补领 '+s.topUp+' 件，退回 '+s.returnQty+' 件',sub,
        '少领与多领按同料核对，每对仅计一次。复点为领后可用余量，不含拟退数量。所有结果均为静态试算。',
        ['供应商料号','制造商料号','应领','实领','逐行少领','逐行多领','异库待核','建议补领','建议退回','待定退库','仍缺','模拟板数'],
        [23,27,13,13,14,14,14,14,14,14,13,14],detail,
        ['合计','',s.planned,s.actual,d.summary.short,d.summary.extra,s.paired,s.topUp,s.returnQty,s.hold,s.unresolved,s.projected],10)],
      ['库位依据',sheet('03    库位依据    /    '+d.source.file+(d.source.sheet?' · '+d.source.sheet:''),sub,
        '账面余量为原可用减实领。复点留空表示未核实。补领依次选未领、按量领用、已复点库位，各类按库存表原行序。',
        ['库位','供应商料号','库存行','原可用','实领','账面余量','复点可用','可供补领','建议补领','建议退回','来源说明'],
        [17,24,14,14,14,15,15,15,15,15,21],bins,null,6)]
    ]);
  }
  function handoff(r){
    ok(r?.schema==='boarddelta.handoff/1','请选择交接记录');
    const labels=typeof module==='undefined'?BoardHandoff.labels:require('./handoff').labels;
    const s=r.summary,ready=s.canApply;
    const sub=(r.lot?'批次 '+r.lot:'未指定批次，请另核对日期及批号')+'   ·   '+r.receipt.board.title+'   ·   实领计划 '+r.planId.slice(0,12);
    const data=r.rows.map(x=>[x.location,x.sku,'L'+x.line,x.take,x.available,x.actual??'',labels[x.kind],x.selected?'#'+x.selected:'',
      x.choices.map(c=>c.ids.map(i=>'#'+i).join('、')+' 报 '+c.value+' 件').join(' / ')]);
    const extras=[
      ['交接复核',sheet('交接复核    /    '+s.files+' 份记录    ·    '+s.classes.conflict+' 行待选择',sub,
        ready?'同一库存行的相同数量只计一次。所有选择均保留来源，空白仍须补录。仅记录本次合并时的快照。':
        '有冲突尚未解决。此文件仅供复核，不能作为实领回填表。请选择相应来源后重新导出。',
        ['库位','供应商料号','库存行','应领','可用','采用量','处理情况','选定来源','各来源原值'],[15,24,13,12,12,14,17,15,48],data,null,5)],
      ['交接来源',sheet('交接来源    /    来源序号按导入顺序排列',sub,
        '文件名仅用于识别，空白表示没有填报。建议将原文件与导出结果一同留存。',
        ['来源序号','文件或记录','已填行数','空白行数'],[16,66,18,18],r.sources.map(t=>['#'+t.id,t.name,t.filled,s.lines-t.filled]))]
    ];
    return ready?receipt(r.receipt,extras):assemble(extras);
  }
  function shelfTrial(r){
    const {summary:s,rows,materials,steps,lots}=r.shelf;
    const status=s.feasible?'可满足保底，最少补领 '+s.withdrawn+' 件，试算可配 '+s.projected+' 块':'仍缺 '+s.missing+' 件，暂停输出步骤';
    const sub=r.board.title+'    ·    排料 '+r.planId.slice(0,12)+'    ·    '+status+'    ·    仅供试算，未扣账';
    const used=new Map();
    for(const x of steps)if(x.kind==='transfer'){
      const k=x.from+':'+x.line;used.set(k,(used.get(k)||0)+x.qty);
    }
    return assemble([
      ['保底复核',sheet('01    急单补领    /    '+status,sub,
        '只补足已设最低板数，保留原实领可配数。仅调剂缺 '+s.gap+' 件。不能满足时试算结果留空，原实领始终不变。',
        ['批次','已分配','当前可配','最低板数','联合试算后','增加板数'],[26,19,19,19,21,18],
        lots.map(t=>[t.lot,t.pick,t.current,t.minimum??'',t.projected??'',s.feasible?t.projected-t.current:'']),
        ['合计',r.summary.boards,s.current,lots.reduce((n,t)=>n+(t.minimum||0),0),s.projected??'',s.feasible?s.projected-s.current:''],4)],
      ['仓余复点',sheet('02    仓余复点    /    已核实 '+s.checked+' 行，共 '+rows.length+' 行',sub,
        '账面仓余为原行初始可用量减全部实领合计。未复点留空，0 是确认不可用。拟补领仅在全部保底可达时给出。',
        ['库存原行','库位','料号','型号','初始可用','各批实领','账面仓余','核实可用','拟补领','核实量余下'],[15,17,25,23,14,14,14,15,14,16],
        rows.map(t=>['L'+t.line,t.location,t.sku,t.mpn,t.available,t.counted,t.balance,t.verified??'',s.feasible?t.used:'',
          s.feasible&&t.verified!==null?t.verified-t.used:'']),null,8)],
      ['联合步骤',sheet('03    联合步骤    /    '+(s.feasible?'调剂 '+s.transferred+' 件，补领 '+s.withdrawn+' 件':'暂无可行方案'),sub,
        '请按步骤序号核对。调剂来源是批次实领，补领来源是该行已复点仓余。仅此表内步骤可合并试算，不能另加原调剂方案。',
        ['步骤','方式','库存原行','库位','料号','来源','接收批次','件数','来源前','来源后','接收前','接收后'],
        [12,14,15,18,24,20,20,12,13,13,13,13],
        steps.map((t,i)=>[i+1,t.kind==='shelf'?'补领':'调剂','L'+t.line,t.location||'未标库位',t.sku,t.from??'仓余',t.to,t.qty,
          t.fromBefore,t.fromAfter,t.toBefore,t.toAfter]),null,7)],
      ['物料缺口',sheet('04    各料号保底需求与原行可达量',sub,
        '可覆盖量按各料号单独测算，不能满足全部保底时不生成步骤。末列假设尚未复点行的账面仓余全可用，已核实为 0 的行仍按 0。',
        ['料号','保底新增需求','批次可调','仅调剂缺件','仓余可覆盖','目前仍缺','未复点全可用时仍缺'],[26,20,18,18,18,16,26],
        materials.map(t=>[t.sku,t.required,t.donor,t.gap,t.covered,t.missing,t.bestMissing]),
        ['合计',materials.reduce((n,t)=>n+t.required,0),materials.reduce((n,t)=>n+t.donor,0),s.gap,s.gap-s.missing,s.missing,s.bestMissing],5)],
      ['批次余料',sheet('05    批次余料复点',sub,'本表是批次多领余料，仓库剩余物料另见“仓余复点”。只有在联合试算可行时才列出拟调出数量。',
        ['批次','库存原行','库位','料号','应领','实领','行上限','核实可调','拟调出'],[22,16,20,23,13,13,15,17,15],
        r.sources.map(t=>[t.lot,'L'+t.line,t.location||'未标库位',t.sku,t.take,t.actual,t.limit,t.verified??'',
          s.feasible?used.get(t.lot+':'+t.line)||0:'']),null,7)]
    ]);
  }
  function protectedTransfer(r){
    const {summary:s,protection:p,comparison:c}=r;
    const title=r.board.title+'    ·    排料 '+r.planId.slice(0,12)+'    ·    保底 '+p.targets.length+' 批    ·    仅供试算，未调拨';
    const result=k=>!p[k].feasible?'未达保底，缺 '+p[k].missing+' 件':
      s[k]+' 块'+(c[k].optimal?'（已证最优）':'（未证最优，上界 '+c[k].upper+' 块）');
    const free=k=>p[k].unrestrictedOptimal?'':'（无保底值为候选）';
    const gaps=(k,name)=>r[k+'Gaps'].map(g=>[name,g.sku,g.required,g.available,g.missing,
      g.shared?'多批争用':'可调量不足',g.targets.map(t=>t.lot+' 批需 '+t.qty+' 件').join('，')]);
    function moves(k,label){
      const list=p[k].feasible?r[k+'Moves']:[];
      return sheet(label+'    /    '+result(k),title,p[k].feasible?
        '仅此情景有效。调剂前后数量按原顺序接续计算。账面假设与复点结果分别列示，不可相加。':
        '本情景不能同时满足所有批次的最低板数，暂停建议。请查看“保底缺口”。',
        ['库存原行','库位','供应商料号','制造商料号','调出批次','调入批次','试调件数','调出前','调出后','调入前','调入后'],
        [15,18,26,26,22,22,14,14,14,14,14],
        list.map(x=>['L'+x.line,x.location||'未标库位',x.sku,x.mpn,x.from,x.to,x.qty,x.fromBefore,x.fromAfter,x.toBefore,x.toAfter]),
        p[k].feasible?['合计','','','','','',s[k+'Qty']]:null,6);
    }
    return assemble([
      ['急单保底',sheet('01    急单保底    /    复点 '+result('verified')+'    ·    账面 '+result('estimate'),title,
        '各批按最低板数共同试算。未达保底的结果留空。无保底列用于比较，复点'+free('verified')+'与账面'+free('estimate')+'不可叠加。',
        ['批次号','已分配','另待配','当前可配','保底板数','无保底复点','保底后复点','复点变化','无保底账面','保底后账面','账面变化'],
        [22,14,14,14,16,17,17,14,17,17,14],
        r.lots.map(j=>[j.lot,j.pick,j.deferred,j.current??'',j.minimum??'',j.freeVerified??'',j.verified??'',j.verified==null?'':j.verified-j.freeVerified,
          j.freeEstimate??'',j.estimate??'',j.estimate==null?'':j.estimate-j.freeEstimate]),
        ['合计',s.boards,s.deferred,s.current,p.targets.reduce((n,x)=>n+x.minimum,0),p.verified.unrestricted,s.verified??'',
          p.verified.feasible?s.verified-p.verified.unrestricted:'',p.estimate.unrestricted,s.estimate??'',p.estimate.feasible?s.estimate-p.estimate.unrestricted:''],6)],
      ['保底缺口',sheet('02    保底缺口    /    复点 '+p.verified.gapCount+' 种    ·    账面 '+p.estimate.gapCount+' 种',title,
        '同料号按原库存行可达范围核算，最多可调量同时受净余料和接收行缺口限制。各行显示达到保底所需的增量，两种情景分别核对。',
        ['情景','供应商料号','需求件数','最多可调','仍缺件数','限制因素','涉及批次与新增需求'],[16,22,16,16,16,20,62],
        [...gaps('verified','复点'),...gaps('estimate','账面')],null,4)],
      ['复点试算',moves('verified','03    按复点试算')],
      ['账面假设',moves('estimate','04    账面假设')],
      ['余料复点',sheet('05    可调来源    /    已复点 '+s.checked+' 行，共 '+s.candidates+' 行',title,
        '复点留空表示未核实，0 表示不可调。试调列留空表示该情景未达保底。多行上限不能直接相加。',
        ['调出批次','库存原行','库位','供应商料号','制造商料号','应领','实领','行上限','复点可调','复点试调','账面试调'],
        [22,14,18,26,26,14,14,15,15,15,15],r.sources.map(x=>[x.lot,'L'+x.line,x.location||'未标库位',x.sku,x.mpn,x.take,x.actual,x.limit,
          x.verified??'',p.verified.feasible?x.verifiedUsed:'',p.estimate.feasible?x.estimateUsed:'']),null,8)]
    ]);
  }
  function transfer(r){
    ok(r?.schema==='boarddelta.transfer/1'&&!r.summary.blocked,'请先处理未填或超可用的实领记录');
    if(r.shelf)return shelfTrial(r);
    if(r.protection)return protectedTransfer(r);
    const {summary:s,lots,sources,estimateMoves,verifiedMoves,comparison:c}=r;
    const proof=t=>t.optimal?'已证最优':'达到搜索上限，未证最优，上界 '+t.upper+' 块';
    const extra=c?[['策略比较',sheet('05    板数优先    /    按复点，原顺序 '+c.verified.sequence+' 块 → 板数优先 '+s.verified+' 块',
      '复点组 '+proof(c.verified)+'    ·    账面组 '+proof(c.estimate)+'    ·    仅供比较，方案不可叠加',
      '差值均相对原顺序。优先总板数，再少调件，再优先前批。复点调件 '+c.verified.sequenceQty+' → '+s.verifiedQty+' 件，账面调件 '+c.estimate.sequenceQty+' → '+s.estimateQty+' 件。',
      ['批次号','本次分配','当前可配','原顺序复点','板数优先复点','复点差值','原顺序账面','板数优先账面','账面差值'],
      [22,15,14,17,18,15,17,18,15],lots.map(j=>[j.lot,j.pick,j.current??'',j.sequenceVerified??'',j.verified??'',j.pick?j.verified-j.sequenceVerified:'',
        j.sequenceEstimate??'',j.estimate??'',j.pick?j.estimate-j.sequenceEstimate:'']),
      ['合计',s.boards,s.current,c.verified.sequence,s.verified,s.verified-c.verified.sequence,c.estimate.sequence,s.estimate,s.estimate-c.estimate.sequence],5)]]:[];
    const sub=r.board.title+' / '+(r.variant?.title||'基础设计')+'    ·    排料 '+r.planId.slice(0,12)+'    ·    待配 '+s.deferred+' 块另计    ·    仅供试算，未执行调拨'+
      (c?'    ·    板数优先，复点'+proof(c.verified)+'，账面'+proof(c.estimate):'');
    const moveHeaders=['库存原行','库位','供应商料号','制造商料号','调出批次','调入批次','试调件数','调出前','调出后','调入前','调入后'];
    const moveWidths=[15,18,26,26,22,22,14,14,14,14,14];
    const moveRows=xs=>xs.map(x=>['L'+x.line,x.location||'未标库位',x.sku,x.mpn,x.from,x.to,x.qty,x.fromBefore,x.fromAfter,x.toBefore,x.toAfter]);
    return assemble([
      ['批次对比',sheet('01    跨批调剂    /    原可配 '+s.current+' 块    ·    按复点试算 '+s.verified+' 块',sub,
        c?'仅使用同一库存行的净多领量。优先总板数，保留各批原可配数。与原顺序的逐批增减见“策略比较”。':'原实领不变。仅使用同一库存行的净多领量，按批次顺序补足能增加的板数。没有分配的批次不纳入试算。',
        ['批次号','本次分配','另待配','原实领可配','账面试算','复点试算','复点后增量','仍限制配板的料号','该料补齐缺件'],
        [22,16,14,17,16,16,17,26,18],lots.map(j=>[j.lot,j.pick,j.deferred,j.current??'',j.estimate??'',j.verified??'',j.pick?j.verified-j.current:'',j.limiter?.sku||'',j.limiter?.missing??'']),
        ['合计',s.boards,s.deferred,s.current,s.estimate,s.verified,s.verified-s.current],5)],
      ['复点试算',sheet('02    仅计已复点余料    /    '+verifiedMoves.length+' 条建议    ·    '+s.verifiedQty+' 件',sub,
        '以下为相同库存行内的建议。每行前后数量按表中原顺序接续计算。请另核对实物、批号与可用状态，不作为出入库凭证。',
        moveHeaders,moveWidths,moveRows(verifiedMoves),['合计','','','','','',s.verifiedQty],6)],
      ['余料复点',sheet('03    可调来源    /    已复点 '+s.checked+' 行，共 '+s.candidates+' 行',sub,
        '复点留空表示尚未确认，0 表示确认无可调量。行上限受本批同料净多领量约束，多行上限不能直接相加。',
        ['调出批次','库存原行','库位','供应商料号','制造商料号','该行应领','该行实领','行上限','复点可调','账面试调','复点试调'],
        [22,14,18,26,26,15,15,15,15,15,15],sources.map(x=>[x.lot,'L'+x.line,x.location||'未标库位',x.sku,x.mpn,x.take,x.actual,x.limit,x.verified??'',x.estimateUsed,x.verifiedUsed]),null,8)],
      ['账面假设',sheet('04    假设候选余料均可用    /    '+s.estimateQty+' 件',sub,
        c?'账面假设采用全部候选上限，按板数优先试算。不能与复点方案相加。':'仅用于比较，未采用复点数量。与“复点试算”是两种独立情景，禁止相加。多批争用时按原优先序处理。',
        moveHeaders,moveWidths,moveRows(estimateMoves),['合计','','','','','',s.estimateQty],6)],...extra
    ]);
  }
  function replayPair(r){
    ok(r?.schema==='boarddelta.replay-compare/1','请使用双档复盘对照结果');
    const api=typeof module==='undefined'?BoardReplayPair:require('./replay-pair');
    const v=n=>n??'',sub=r.board.title+'   ·   基准 A '+r.left.caseId.slice(0,12)+'   ·   对照 B '+r.right.caseId.slice(0,12);
    const stat=t=>[api.statusText[t.status],v(t.boards),v(t.held),v(t.transferred),v(t.withdrawn),t.missing,t.bestMissing];
    const titles=['可行性','预计板数','预计持有件数','调剂件数','补领件数','仍缺','最乐观缺口'];
    const widths=[18,16,20,16,16,14,20];
    return assemble([
      ['对照结论',sheet('01    双档复盘    /    输入变化 '+r.changes.length+' 条',sub,r.summary.explanation,
        ['档案',...titles],[23,...widths],[['基准 A',...stat(r.left)],['对照 B',...stat(r.right)]],null,2)],
      ['输入变化',sheet('02    变动记录',sub,
        '差值为对照 B 减基准 A。不适用表示该档没有对应的输入行。未复点表示尚未核实，0 表示确认无可用量。',
        ['类型','批次','库存原行','库位','料号','基准 A','对照 B','差值'],[20,18,15,18,24,19,19,14],
        r.changes.map(t=>[api.names[t.kind],v(t.lot),'L'+t.line,t.location,t.sku,api.quantity(t,true),api.quantity(t,false),v(t.delta)]),null,7)],
      ['交叉试算',sheet('03    调出上限与仓余复点',sub,
        r.cross.length?'使用同一组独立实点。交叉组合仅供判断模型内影响，不是现场记录。不可行时预计数留空。':r.summary.explanation,
        ['上限来源','复点来源',...titles],[16,16,...widths],
        r.cross.map(t=>[t.caps,t.stock,...stat(t)]),null,3)],
      ['批次对照',sheet('04    各批可配板数',sub,'各档保产目标分别按该批当前和原试算板数的较大值计算。横向对比时仅在两侧均可行时列出差值。',
        ['批次','A 当前','B 当前','A 目标','B 目标','A 预计','B 预计','增减块数'],[21,16,16,16,16,16,16,17],
        r.lots.map(t=>[t.lot,t.currentLeft,t.currentRight,t.goalLeft,t.goalRight,v(t.left),v(t.right),v(t.delta)]),null,7)],
      ['保产步骤',sheet('05    同路径数量对照',sub,'按库存原行、方式、来源与接收批次比较。不可行时数量留空。可行但没有这条路径时记为 0。两档步骤不可相加。',
        ['方式','原行','料号','库位','来源','接收批次','A 件数','B 件数','增减件数'],[14,14,24,16,18,18,15,15,16],
        r.steps.map(t=>[t.kind==='stock'?'补领':'调剂','L'+t.line,t.sku,t.location,t.from??'仓余',t.to,v(t.before),v(t.after),v(t.delta)]),null,8)],
      ['物料缺口',sheet('06    各料号需要补足的件数',sub,'按两个输入档案各自重算，不能直接当作采购数。复盘不能证明实际库存或交接事实。',
        ['料号','A 需求缺口','B 需求缺口','A 纠偏后缺','B 纠偏后缺','A 仍缺','B 仍缺'],[24,18,18,18,18,16,16],
        r.materials.map(t=>[t.sku,t.needLeft,t.needRight,t.gapLeft,t.gapRight,t.missingLeft,t.missingRight]),null,6)]
    ]);
  }
  function rescue(r){
    ok(r?.schema==='boarddelta.rescue/1','请使用保产补料试算报告');
    const s=r.summary,sub=r.board.title+'   ·   方案 '+r.proposalId.slice(0,12)+'   ·   实点 '+s.count+' 件   ·   当前 '+s.current+' 块';
    const title={check:'待复点',short:'仍有缺口',ready:'按本次复点可行'}[r.status];
    const val=n=>n??'';
    return assemble([
      ['保产比较',sheet('01    保产补料    /    '+title,sub,
        '按各批当前与原试算板数的较高值设定目标。恢复试算和补料试算互相独立。预计板数为空表示不可行。未执行调剂或补领。',
        ['批次','原保底','原试算','当前可配','恢复试算','保产目标','补料后预计','较当前增减'],
        [22,16,16,16,19,19,19,19],r.lots.map(t=>[t.lot,val(t.minimum),t.target,t.count,val(t.restore),t.goal,val(t.projected),val(t.change)]),
        ['合计','','',s.current,val(s.restore),s.goal,val(s.projected),s.feasible?s.projected-s.current:''],6)],
      ['本次仓余',sheet('02    本次仓余复点    /    已核实 '+s.checked+' 行，共 '+s.lines+' 行',sub,
        '按本次实点核算账面余量。空白表示未复点。0 表示确认不可用。只有整套可行时才列试算补领量。已排除合计不符 '+s.excluded+' 行。',
        ['原行','库位','料号','初始可用','各批实点','账面仓余','本次核实','试算补领','预计账面余'],
        [18,18,24,17,17,17,17,17,18],r.rows.map(t=>['L'+t.line,t.location,t.sku,t.available,t.count,t.balance,val(t.checked),val(t.used),s.feasible?t.balance-t.used:'']),null,7)],
      ['联合步骤',sheet('03    联合步骤    /    '+(s.feasible?'最少补领 '+s.withdrawn+' 件，调剂 '+s.transferred+' 件':'未全部覆盖，不列步骤'),sub,
        '仓余来源按本次核实可用量逐步扣减，调出批次按实点量扣减。请另行核实实物与交接。此表仅为数量试算。',
        ['序号','方式','原行','库位','料号','来源','接收批次','件数','来源原有','来源剩余','接收原有','接收后'],
        [11,14,13,16,22,19,20,14,16,16,16,16],r.steps.map(t=>[t.step,t.kind==='stock'?'补领':'调剂','L'+t.line,t.location,t.sku,t.from??'仓余',t.to,t.qty,t.fromBefore,t.fromAfter,t.toBefore,t.toAfter]),null,7)],
      ['缺口明细',sheet('04    物料缺口    /    仍缺 '+s.missing+' 件',sub,
        '最乐观缺口只假设未复点行的账面余量全部可用，已确认 0 的行仍不可用。不可行时，已覆盖量只用于分析缺口。',
        ['料号','各批需求缺口','仅纠偏后缺','本次可覆盖','仍缺','最乐观缺口'],[28,21,21,21,18,22],
        r.materials.map(t=>[t.sku,t.required,t.gap,t.covered,t.missing,t.bestMissing]),null,4)],
      ['调出限制',sheet('05    批次来源    /    调低上限 '+s.limited+' 行',sub,
        '上限来自本次纠偏设置。只可调出相同库存原行多出的件数。若原实点或调出上限有变，须重新核实仓余。',
        ['批次','原行','库位','料号','原试算','实点','多出','调出上限'],[24,16,19,22,16,16,16,16],
        r.sources.map(t=>[t.lot,'L'+t.line,t.location,t.sku,t.target,t.count,t.diff,t.limit]),null,7)],
      ['数量复核',sheet('06    数量变化    /    '+title,sub,
        '达到板数目标时，持有量仍可能与原试算不符。请重新逐批实点。下表仅在整套可行时给出预计量。',
        ['原实点件数','新增补领','批间调剂','预计持有件数','与原试算仍有差异的行数'],[24,21,21,24,36],
        [[s.count,val(s.withdrawn),val(s.transferred),val(s.finalCount),val(s.remaining)]],null,4)]
    ]);
  }
  function correct(r){
    ok(r?.schema==='boarddelta.correct/1'&&r.keep&&r.restore,'请先完成实点并核对库存上限');
    const s=r.summary,sub=r.board.title+'   ·   原方案 '+r.proposalId.slice(0,12)+'   ·   实点 '+s.count+' 件 / 可配 '+s.boards+' 块';
    const names=(typeof module==='undefined'?BoardCorrect:require('./correct')).names;
    const modes=[r.keep,r.restore],name=t=>names[t.summary.mode];
    const blank=x=>x??'';
    const states={tradeoff:'恢复时有批次减产',infeasible:'两方案均有缺口',met:'已达到板数目标',possible:'可保住现有板数'};
    return assemble([
      ['方案比较',sheet('01    错批纠偏    /    '+states[r.status],sub,
        '两种假设独立比较。按相同原行的正负差额试算最少移动件数。原行合计不符 '+s.excluded+' 行已排除。未核实可调性，未执行。',
        ['模式','可行性','缺口件数','最少移动件数','步骤数','预计总板数','增配块数','减配块数','仍有差异行数'],
        [24,20,17,19,15,19,16,16,19],modes.map(({summary:t})=>[names[t.mode],t.feasible?'可行':'不可行',t.missing,blank(t.qty),t.steps,blank(t.projected),blank(t.gained),blank(t.lost),blank(t.remaining)]),null,7)],
      ['批次得失',sheet('02    各批次板数及影响',sub,
        '保住现有要求逐批同时达到当前和原试算板数。恢复试算只要求逐批达到原试算板数。不可行时不列预计数。',
        ['模式','批次','原保底','原试算','当前可配','本方案目标','预计可配','增减块数'],[23,22,16,16,16,18,16,16],
        modes.flatMap(t=>t.lots.map(j=>[name(t),j.lot,blank(j.minimum),j.target,j.count,j.goal,blank(j.projected),blank(j.change)])),null,7)],
      ['纠偏步骤',sheet('03    同行纠偏试算    /    不可合并两种方案',sub,
        '两套方案都从同一实点出发。每套须整体评估，逐行核对批号、质量及可调性。仅为数量推演，不是调拨指令。',
        ['模式','序号','库存原行','库位','料号','调出批次','接收批次','件数','调出方原有','调出后','接收方原有','接收后'],
        [20,11,14,17,23,19,19,13,16,13,16,13],modes.flatMap(t=>t.steps.map(x=>[name(t),x.step,'L'+x.line,x.location,x.sku,x.from,x.to,x.qty,x.fromBefore,x.fromAfter,x.toBefore,x.toAfter])),null,7)],
      ['调出上限',sheet('04    多出件数和假设上限',sub,
        '仅列整行合计与试算一致但批间有差异的多出行。默认上限为多出量。调低上限可模拟部分受限，0 表示该行不参与调出。',
        ['调出批次','原行','库位','料号','试算件数','实点件数','多出','假设上限'],[23,15,19,24,16,16,13,17],
        r.sources.map(x=>[x.lot,'L'+x.line,x.location,x.sku,x.target,x.count,x.diff,x.limit]),null,7)],
      ['物料缺口',sheet('05    目标所需件数和未覆盖量',sub,
        '按料号汇总各批达到目标还需要的数量。未覆盖量是可用纠偏路径不足的件数，不能直接当作采购量。',
        ['模式','料号','各批缺口合计','仍未覆盖件数'],[25,32,24,24],
        modes.flatMap(t=>t.materials.map(x=>[name(t),x.sku,x.required,x.missing])),null,3)],
      ['原实点',sheet('06    纠偏前的独立实点',sub,
        '本表是比较时的记录，不随其他页面变动。请另存复核页的实点 JSON 以便恢复。纠偏试算不会修改原始记录。',
        ['批次','原行','库位','料号','原试算','原实点','差值'],[24,15,20,25,17,17,15],
        r.observations.map(x=>[x.lot,'L'+x.line,x.location,x.sku,x.target,x.count,x.diff]),null,6)]
    ]);
  }
  function reconcile(r,blank=false){
    ok(r.schema==='boarddelta.reconcile/1','请使用调剂后复核结果');
    const dp=typeof module==='undefined'?BoardDispatch:require('./dispatch');
    const api=typeof module==='undefined'?BoardReconcile:require('./reconcile');
    const sub=r.board.title+'    ·    排料 '+r.planId.slice(0,12)+'    ·    复核 '+r.proposalId.slice(0,12);
    const cells=t=>[...dp.cells(t,r.planId,blank?'':t.count),r.proposalId];
    const s=r.summary,l='    ·    ',state=api.labels[r.status];
    const sheets=[['复核回填',sheet('01    调剂后实点    /    只填 F 列',sub,
      '逐行填调剂后持有的总件数。未核实留空，确认没有填 0。保留其余字段，回到同一试算的复核页导入。报告各表仅为导出时快照。',
      dp.postHeaders,[18,21,21,16,13,16,14,15,36,36],r.rows.map(cells),null,5)]];
    if(!blank){
      const floor={none:'未设置',miss:'未达保底',met:'已达保底',unknown:'待核实'};
      sheets.push(
        ['批次保底',sheet('02    '+state+l+'未达保底 '+s.floorMiss+' 批'+l+'保底待核 '+s.floorUnknown+' 批',sub,
          '按批次实点数量与原备用比例重算板数。缺行未填或库存超可用时，受影响批次的板数留空。相符仅表示数量一致。',
          ['批次','本次分配','原可配','试算可配','实点可配','保底板数','核对结果','实点限制料号'],[21,17,16,17,17,17,19,24],
          r.lots.map(j=>[j.lot,j.pick,j.before,j.target,j.count??'',j.minimum??'',floor[j.floor],j.limiter??'']),
          ['合计',r.lots.reduce((n,t)=>n+t.pick,0),s.boardsBefore,s.boardsTarget,s.boardsCount??''],4)],
        ['逐行对照',sheet('03    批次实点    /    数量不符 '+s.differences+' 行'+l+'未填 '+s.pending+' 行',sub,
          '差值为实点减试算。正数表示多，负数表示少。未涉及调剂的行仍需实点。请结合共用库存行核对，不凭差异判断责任。',
          ['批次','原行','库位','料号','调剂前','试算后','实点','差值','数量状态','超可用','预计步骤'],[17,13,16,24,15,15,15,14,17,14,20],
          r.rows.map(t=>[t.lot,'L'+t.line,t.location,t.sku,t.before,t.target,t.count??'',t.diff??'',api.kinds[t.kind],t.over?'是':'否',t.steps.join('、')]),
          ['合计','','','',s.before,s.target,s.count??'',s.count===null?'':s.count-s.target],6)],
        ['原行合计',sheet('04    库存原行    /    合计相符但批次抵消 '+s.hidden+' 行'+l+'超可用 '+s.over+' 行',sub,
          '抵消件数取同一库存原行内各批多出和少于试算的较小值。未填或超可用时不计算抵消。请另查逐行对照。',
          ['原行','库位','料号','初始可用','调剂前','试算后','实点合计','未填','多出件数','少于件数','抵消件数','状态'],[14,19,23,15,14,14,15,11,15,15,15,24],
          r.bins.map(t=>['L'+t.line,t.location,t.sku,t.available,t.before,t.target,t.count??'',t.pending,t.extra,t.short,t.offsetQty??'',
            t.over?'超可用':t.pending?'未填':t.hidden?'合计相符，有抵消':t.diff?'合计不符':'相符']),null,10)],
        ['试算步骤',sheet('05    原试算步骤    /    '+r.steps.length+' 条',sub,
          '来自调剂方案，仅供追溯预期数量。调剂后的实点无法证明具体交接步骤、人员或时间。',
          ['步骤','方式','库存原行','料号','来源','接收批次','件数'],[13,16,18,25,24,22,15],
          r.steps.map(t=>[t.step,t.kind==='shelf'?'补领':'调剂','L'+t.line,t.sku,t.from??'仓余',t.to,t.qty]),null,6)]);
    }
    const bytes=assemble(sheets);
    ok(bytes.length<=8388608,'复核表超过 8 MiB，请使用复核 JSON');
    return bytes;
  }
  function dispatch(r){
    ok(r?.schema==='boarddelta.dispatch/1','没有跨批实领记录');
    const api=typeof module==='undefined'?BoardDispatch:require('./dispatch');
    const {summary:s,lots,rows,bins}=r;
    const title=r.board.title+' / '+(r.variant?.title||'基础设计')+'    ·    已分配 '+s.boards+' 块    ·    待配 '+s.deferred+' 块    ·    库存 '+r.source.file;
    const states={over:'已超可用',risk:'预计不足',pending:'有未填',clear:'未超可用'};
    const bytes=assemble([
      ['分批回填',sheet('01    分批回填    /    只填 F 列实领数量',title,
        '未核实留空，核实未领填 0。请保留所有批次行，填写后重新导入跨批实领页。其余表是导出时的快照，不随编辑更新。',
        api.headers,[22,22,24,18,14,14,14,15,40],rows.map(x=>api.cells(x,r.planId,x.actual)),null,5)],
      ['共享库存复核',sheet('02    共享库存复核    /    超可用 '+s.over+' 行    ·    预计不足 '+s.risk+' 行',title,
        '账面余量按初始可用减已填合计估算。预计余量再减未填各批的应领数。负数表示不足，同一库存行只统计一次。未执行扣账。',
        ['原表行','库位','供应商料号','批次数','初始可用','应领合计','已填合计','未填批次','未填应领','按已填余量','预计余量','复核状态'],
        [12,17,22,13,14,14,14,14,14,16,15,17],bins.map(b=>['L'+b.line,b.location||'未标库位',b.sku,b.uses,b.available,b.planned,b.counted,b.pending,b.unfilled,b.balance,b.forecast,states[b.state]]),null,10)],
      ['批次可配',sheet('03    批次可配    /    实领可配 '+(s.capacity===null?'待核实':s.capacity+' 块'),title,
        '同批同料合计后按备用比例核算，批次之间不互抵。未分配、仍有未填或涉及超可用的批次不显示可配板数。',
        ['批次号','目标板数','本次分配','待配板数','应领','实领小计','未填行','少领件数','多领件数','涉及超限行','涉及风险行','首个限制料号','该料补齐缺件','实领可配板数'],
        [22,14,14,14,14,14,13,14,14,16,16,24,17,18],lots.map(j=>[j.lot,j.boards,j.pick,j.deferred,j.planned,j.counted,j.pending,j.short,j.extra,j.over,j.risk,j.limiter?.sku||'',j.limiter?.missing??'',j.capacity??'']),
        ['合计',s.boards+s.deferred,s.boards,s.deferred,s.planned,s.counted,s.pending,s.short,s.extra,'','','','',s.capacity??''],13)],
      ['跨批明细',sheet('04    跨批明细    /    已填 '+s.entered+' 行，共 '+s.lines+' 行',title,
        '单行相符也可能涉及跨批超限。请按原表行核实所有相关批次，不推断责任归属。',
        ['批次号','原表行','库位','供应商料号','应领','实领','偏差','本行状态','库存行状态'],
        [22,14,17,24,14,14,14,17,18],rows.map(x=>[x.lot,'L'+x.line,x.location||'未标库位',x.sku,x.take,x.actual??'',x.delta??'',api.labels[x.kind],states[x.state]]),null,6)]
    ]);
    ok(bytes.length<=8388608,'分批回填工作簿超过 8 MiB，请改用实领 JSON');
    return bytes;
  }
  function queue(r){
    ok(r?.schema==='boarddelta.queue/1','缺少分批排料结果');
    const {summary:s,source,strategies,lots,items,picks}=r;
    const names={whole:'顺序整批',split:'允许拆批',best:'整批优选'};
    const title=r.board.title+' / '+(r.variant?.title||'基础设计')+'    ·    '+names[r.mode]+'    ·    备用 '+r.batch.spare+'%    ·    '+source.file+
      (source.sheet?' / '+source.sheet:'')+'    ·    表头 L'+source.header;
    return assemble([
      ['分批安排',sheet('01    分批安排    /    可配 '+s.boards+' 块    ·    待配 '+s.deferred+' 块',title,
        '按当前分配后的余量单独测算各批缺口，各批缺口不能相加。合并采购请看第 3 页。仅供试算，未占用库存。',
        ['批次号','优先序','计划板数','本次可配','待配','净件数','备用件','本次领用','单独补齐缺料种数','单独补齐缺件数','首个缺料'],
        [22,12,14,14,12,14,12,14,21,20,26],lots.map(j=>[j.lot,j.priority,j.boards,j.pick,j.deferred,j.net,j.spare,j.take,j.blockers,j.gap,j.firstShort?.sku||'']),
        ['合计','',s.target,s.boards,s.deferred,'','',s.take],3)],
      ['库位分配',sheet('02    库位分配    /    本次 '+s.take+' 件',title,
        '相同库存原行在不同批次连续扣减。核对每行的分配前后余量。此表仅为模拟，未执行出入库。',
        ['批次号','供应商料号','制造商料号','库位','原表行','初始可用','分配前','本批领用','分配后'],
        [22,24,26,20,12,14,14,14,14],picks.map(x=>[x.lot,x.sku,x.mpn,x.location||'未标库位','L'+x.line,x.available,x.before,x.take,x.after]),
        ['合计','','','','','','',s.take],7)],
      ['合并缺口',sheet('03    合并缺口    /    分批多备 '+s.extra+' 件    ·    合计建议采购 '+s.buy+' 件',title,
        '每个批次及拆出的余批分别向上取整备用。待配需求先扣除模拟余量，同料号合并缺口后再按起订量和包装倍数凑整。',
        ['供应商料号','制造商料号','单板用量','初始可用','一次备料','分批需求','多备','本次领用','模拟余量','待配需求','缺口','起订量','包装倍数','建议采购'],
        [22,26,13,14,14,14,12,14,14,14,12,12,13,14],items.map(x=>[x.sku,x.mpn,x.perBoard,x.available,x.single,x.total,x.extra,x.take,x.after,x.later,x.gap,x.moq,x.pack,x.buy]),
        ['合计','','','',s.single,s.required,s.extra,s.take,'',s.later,s.gap,'','',s.buy],13)],
      ['策略比较',sheet('04    策略比较    /    目标 '+s.target+' 块',title,
        '整批优选依次比较板数、完整批次数和原顺序。允许拆批按原顺序尽量多配。批次列中的数值均为可配板数。',
        ['策略','已选','可配板数','整批完成',...lots.map(x=>x.lot)],[21,11,14,14,...lots.map(()=>18)],
        strategies.map(x=>[names[x.mode],r.mode===x.mode?'是':'',x.boards,x.complete,...x.picks]),null,2)]
    ]);
  }
  function assemble(sheets){
    const types='application/vnd.openxmlformats-officedocument.spreadsheetml.';
    const links=(rows)=>'<Relationships xmlns="'+pack+'">'+rows.map(([type,target],i)=>
      '<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>';
    const worksheets=sheets.map((_,i)=>'worksheets/sheet'+(i+1)+'.xml');
    return zip([
      ['[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+
        [['workbook.xml','sheet.main'],['styles.xml','styles'],...worksheets.map(p=>[p,'worksheet'])].map(([p,k])=>
          '<Override PartName="/xl/'+p+'" ContentType="'+types+k+'+xml"/>').join('')+'</Types>'],
      ['_rels/.rels',links([['officeDocument','xl/workbook.xml']])],
      ['xl/workbook.xml','<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><bookViews><workbookView activeTab="0"/></bookViews><sheets>'+
        sheets.map(([name],i)=>'<sheet name="'+name+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels',links([...worksheets.map(p=>['worksheet',p]),['styles','styles.xml']])],
      ['xl/styles.xml',styles()],...worksheets.map((p,i)=>['xl/'+p,sheets[i][1]])
    ]);
  }
  const workbook=sheets=>assemble(sheets.map(([name,...spec])=>[name,sheet(...spec)]));
  return {build,template,kit,receipt,recovery,handoff,queue,dispatch,transfer,reconcile,correct,rescue,replayPair,workbook};
})();
if(typeof module!=='undefined')module.exports=BoardDraftExcel;
