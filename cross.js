'use strict';
// Read board and schematic logs independently. No value crosses a document boundary
// unless a component explicitly names its DEVICE in the very same file.
const BoardCheck=(()=>{
  const digest=typeof module==='undefined'?BoardDigest:require('./digest');
  const fields=['Designator','Device','Footprint','Value','Manufacturer Part','Supplier Part'];
  const attrs=new Set([...fields,'Unique ID','Convert to PCB','Add into BOM']);
  const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
  const text=x=>typeof x==='string'&&x.trim().length>0;
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  const need=(x,m)=>{if(!x)throw Error(m)};
  function parse(file,kind){
    const {name,raw}=file;
    let doc=null,uuid=null;
    const entries=new Map(),documents=new Map(),devices=new Map(),footprints=new Map(),items=[],notes=[],ignored=[];
    const bad=(i,m)=>name+' · L'+i+'　'+m;
    const lines=raw.replace(/^\uFEFF/,'').split(/\r?\n/);
    for(let n=0;n<lines.length;n++){
      let s=lines[n].trim();
      if(!s)continue;
      const line=n+1;
      let sep=-1,q=false;
      for(let j=0;j<s.length-1;j++){
        if(q&&s[j]==='\\'){j++;continue}
        if(s[j]==='"')q=!q;
        if(!q&&s[j]==='|'&&s[j+1]==='|'){sep=j;break}
      }
      const term=s.endsWith('|')&&s.length>sep+2,last=!term&&lines.slice(n+1).every(x=>!x.trim());
      need(sep>0&&(term||last),bad(line,'分隔符或结尾不完整'));
      let h,v;
      try{
        h=JSON.parse(s.slice(0,sep));
        const body=s.slice(sep+2,term?-1:undefined);
        v=body===''?'':JSON.parse(body);
        if(body!==''&&v==='')throw Error();
      }catch{throw Error(bad(line,'记录不是有效 JSON'))}
      need(obj(h)&&text(h.type),bad(line,'记录头无效'));
      if(h.type==='DOCHEAD'||h.type==='DOCTYPE'){
        need(obj(v)&&text(v.docType)&&text(v.uuid),bad(line,'文档类型或标识缺失'));
        doc=v;
        if(kind==='VARIANT'){
          const id=JSON.stringify([doc.docType,doc.uuid]);
          if(!documents.has(id))documents.set(id,{type:doc.docType,uuid:doc.uuid,line});
          continue;
        }
        if(doc.docType===kind){
          need(!uuid||uuid===doc.uuid,bad(line,'请每个文件只提供一个目标文档'));
          uuid=doc.uuid;
        }
        continue;
      }
      need(doc,bad(line,'文档头缺失'));
      if(h.type==='DELETE_DOC')throw Error(bad(line,'存在整文档删除标记，请提供整理后的日志'));
      if(kind!=='VARIANT'&&!(doc.docType===kind&&['COMPONENT','ATTR','META'].includes(h.type)||['DEVICE','FOOTPRINT'].includes(doc.docType)&&h.type==='META'))continue;
      need(text(h.id)&&Number.isSafeInteger(h.ticket)&&h.ticket>=0&&(v===''||obj(v)),bad(line,'记录 ID、版本或正文无效'));
      const key=JSON.stringify([doc.docType,doc.uuid,h.type,h.id]),old=entries.get(key),client=String(doc.client??'');
      if(old&&h.ticket===old.ticket&&client===old.client){
        need(digest.canonical(v)===digest.canonical(old.v),bad(line,'同一记录的同版本存在冲突'));
      }else if(!old||h.ticket>old.ticket||h.ticket===old.ticket&&client<old.client){
        entries.set(key,{...h,v,line,client,doc:doc.docType,uuid:doc.uuid});
      }
    }
    if(kind==='VARIANT'){
      need(documents.size,name+' 没有可读文档');
      return {name,lines,documents:[...documents.values()],live:[...entries.values()].filter(r=>r.v!=='')};
    }
    need(uuid,name+' 未找到 '+kind+' 文档');
    const components=new Map(),metadata=[],origins=new Map();
    const live=[...entries.values()].filter(r=>r.v!=='');
    for(const r of live){
      if(r.doc==='FOOTPRINT'){
        // Repeated META records with different identities have no unique label.
        footprints.set(r.uuid,footprints.has(r.uuid)?null:r);
      }else if(r.doc==='DEVICE'){
        need(!devices.has(r.uuid)&&obj(r.v.attributes??{}),bad(r.line,'器件属性重复或格式无效'));
        devices.set(r.uuid,r);
      }else if(r.type==='META')metadata.push(r);
      else if(r.type==='COMPONENT'){
        need(obj(r.v.attrs??{}),bad(r.line,'元件属性格式无效'));
        components.set(r.id,{...r,custom:new Map()});
        if(kind==='PCB'){
          const {x,y,angle,layerId}=r.v;
          origins.set(r.id,{x:x??null,y:y??null,angle:angle??null,layerId:layerId??null});
        }
      }
    }
    need(metadata.length<=1,name+' 含多个有效 META');
    const meta=metadata[0]?.v||{},sheet=kind==='SCH_PAGE';
    const title=text(meta.title)?meta.title:name;
    for(const r of live){
      if(r.type!=='ATTR'||!attrs.has(r.v.key))continue;
      const p=components.get(r.v.parentId);
      if(!p)continue; // ATTR also belongs to nets, pins and other objects.
      need(!p.custom.has(r.v.key),bad(r.line,'元件有重复的 '+r.v.key+' 属性'));
      p.custom.set(r.v.key,r);
    }
    for(const c of components.values()){
      const local=c.v.attrs??{};
      const value=(key,dev)=>{
        const a=c.custom.get(key),d=dev?.v.attributes;
        let v=null,line=null,source=null;
        if(a&&a.v.value!=null){v=a.v.value;line=a.line;source='ATTR'}
        else if(Object.hasOwn(local,key)&&local[key]!=null){v=local[key];line=c.line;source='COMPONENT'}
        else if(d&&Object.hasOwn(d,key)&&d[key]!=null){v=d[key];line=dev.line;source='DEVICE'}
        if(v===null)return null;
        need(['string','number','boolean'].includes(typeof v),bad(line,'无效属性 '+key));
        return {value:String(v),line,source,...(a&&a.line!==line?{nullLine:a.line}:{})};
      };
      const lookup=value('Device'),dev=devices.get(lookup?.value);
      const info=Object.fromEntries([...attrs].map(k=>[k,value(k,['Device','Designator','Unique ID'].includes(k)?null:dev)]));
      const get=k=>info[k]?.value??'';
      const uid=get('Unique ID'),ref=get('Designator'),flag=get('Convert to PCB').trim().toLowerCase();
      const common={file:name,title,uuid,id:c.id,line:c.line,ref,uid};
      if(sheet&&!text(uid)&&!text(ref)&&!text(get('Footprint'))&&!flag){
        if(text(get('Device'))&&!dev)notes.push({file:name,line:c.line,message:'无位号对象所引器件定义缺失，无法确认范围'});
        ignored.push({...common,reason:'未标注器件身份、封装或转换标记'});continue;
      }
      const skip=sheet&&['no','false','0'].includes(flag);
      const item={...common,fields:info,skip,alerts:[]};
      if(flag&&!['yes','true','1','no','false','0'].includes(flag))item.alerts.push('转换标记未识别');
      if(text(get('Device'))&&!dev)item.alerts.push('未找到本文件中的 DEVICE 定义');
      if(!skip&&!text(ref))item.alerts.push('缺少位号');
      if(!skip&&text(ref)&&ref.includes('?'))item.alerts.push('待分配位号');
      items.push(item);
    }
    return {name,uuid,title,items,ignored,notes,lines,devices,footprints,origins,board:meta.board||null,schematic:meta.schematic||null};
  }
  function scope(pcb,sheets,idx){
    const found=new Set(sheets.map(s=>s.uuid)),schemes=new Set(sheets.map(s=>s.schematic).filter(Boolean));
    need(found.size===sheets.length,'原理图页 UUID 重复，请移除重复文件');
    need(schemes.size<=1,'选择了不同原理图的页面，请分开核对');
    const info={index:idx?.name??null,complete:false,expected:null,missing:[],schematic:[...schemes][0]||null};
    if(!idx)return info;
    let p;
    try{p=JSON.parse(idx.raw.replace(/^\uFEFF/,'')).profile}catch{throw Error('无法解析工程索引')}
    need(obj(p?.pcbs)&&obj(p?.schematics)&&obj(p?.sheets),'工程索引缺少板或原理图目录');
    const rec=Object.hasOwn(p.pcbs,pcb.uuid)&&p.pcbs[pcb.uuid];
    need(rec?.uuid===pcb.uuid&&text(rec.board)&&(!pcb.board||pcb.board===rec.board),'PCB 与工程索引中的板不一致');
    const sch=Object.entries(p.schematics).filter(([,s])=>s?.board===rec.board);
    need(sch.length===1&&text(sch[0][0])&&sch[0][1].uuid===sch[0][0],'当前板必须对应一份明确的原理图');
    const id=sch[0][0];
    const expected=new Map();
    for(const [k,s] of Object.entries(p.sheets)){
      need(text(k)&&s?.uuid===k&&text(s.schematic_uuid),'索引中的原理图页身份无效');
      if(s.schematic_uuid===id)expected.set(k,text(s.title)?s.title:k);
    }
    need(expected.size>0,'索引没有列出目标板的原理图页');
    for(const s of sheets)need(expected.has(s.uuid)&&(!s.schematic||s.schematic===id),s.name+' 不属于索引中指定的原理图');
    const missing=[...expected].filter(([k])=>!found.has(k)).map(([uuid,title])=>({uuid,title}));
    return {...info,expected:expected.size,missing,complete:!missing.length,schematic:id};
  }
  function analyze(files){
    need(Array.isArray(files)&&files.length>1&&files.length<=258,'需要一张 PCB、1 至 256 页原理图，可附工程索引');
    const boards=[],pages=[],projects=[];
    let size=0;
    for(const f of files){
      need(text(f?.name)&&text(f.raw)&&!f.raw.includes('\uFFFD'),'文件为空或编码无效，请使用 UTF-8');
      size+=f.raw.length;
      need(f.raw.length<=33554432&&size<=67108864,'单份文件上限 32 MiB，合计 64 MiB');
      if(/\.epcb2$/i.test(f.name))boards.push(f);
      else if(/\.esch2$/i.test(f.name))pages.push(f);
      else if(/\.eprj3$/i.test(f.name))projects.push(f);
      else throw Error('请选择 .epcb2、.esch2 或 .eprj3 文件');
    }
    need(boards.length===1&&pages.length>=1&&pages.length<=256&&projects.length<=1,'需要一张 PCB、1 至 256 页原理图和至多一份索引');
    const pcb=parse(boards[0],'PCB'),sheets=pages.map(f=>parse(f,'SCH_PAGE')).sort((a,b)=>cmp(a.title,b.title)||cmp(a.uuid,b.uuid));
    const coverage=scope(pcb,sheets,projects[0]),rows=[],notes=[...pcb.notes,...sheets.flatMap(s=>s.notes)];
    const ignored=sheets.flatMap(s=>s.ignored);
    const sch=sheets.flatMap(s=>s.items);
    const group=(list,key)=>{
      const m=new Map();
      for(const t of list){
        if(!text(t[key]))continue;
        if(!m.has(t[key]))m.set(t[key],[]);
        m.get(t[key]).push(t);
      }
      return m;
    };
    const su=group(sch,'uid'),bu=group(pcb.items,'uid'),sr=group(sch,'ref'),br=group(pcb.items,'ref');
    const used=new Set();
    function annotate(t,own,other){
      if(!text(t.uid))t.alerts.push('缺少 Unique ID');
      else if((su.get(t.uid)?.length||0)>1||(bu.get(t.uid)?.length||0)>1)t.alerts.push('Unique ID 重复，未配对');
      if(own.get(t.ref)?.length>1)t.alerts.push('同侧位号重复');
      if(text(t.ref)&&other.has(t.ref)&&!other.get(t.ref).some(x=>x.uid===t.uid&&text(t.uid)))t.alerts.push('另一侧有同名位号，身份不同');
    }
    for(const a of sch)annotate(a,sr,br);
    for(const b of pcb.items)annotate(b,br,sr);
    function add(left,right){
      const alerts=[...new Set([...(left?.alerts||[]),...(right?.alerts||[])])];
      const diff=[];
      let kind;
      if(left&&right){
        if(left.skip)alerts.push('标记不转 PCB 的元件仍出现在板上');
        for(const k of fields){
          const a=left.fields[k]?.value??null,b=right.fields[k]?.value??null;
          if(a!==b)diff.push(k);
          if(['Designator','Device','Footprint'].includes(k)&&(!text(a)||!text(b)))alerts.push('关键字段缺失 '+k);
        }
        kind=alerts.length?'uncertain':diff.length?'changed':'ok';
      }else if(left?.skip&&!right&&!alerts.some(x=>x!=='缺少 Unique ID')){
        kind='excluded';alerts.length=0;
      }else if(alerts.length)kind='uncertain';
      else kind=left?'schOnly':coverage.complete?'pcbOnly':'uncovered';
      rows.push({index:-1,kind,uid:(left||right).uid,ref:(left||right).ref,diff,alerts,left,right});
    }
    for(const a of sch){
      const bs=bu.get(a.uid);
      const b=su.get(a.uid)?.length===1&&bs?.length===1?bs[0]:null;
      if(b)used.add(b);
      add(a,b);
    }
    for(const b of pcb.items)if(!used.has(b))add(null,b);
    const order=['changed','uncertain','schOnly','pcbOnly','uncovered','ok','excluded'];
    const collator=new Intl.Collator('en',{numeric:true});
    rows.sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind)||collator.compare(a.ref,b.ref)||cmp(a.uid,b.uid));
    const counts=Object.fromEntries(order.map(k=>[k,0]));
    let paired=0,changes=0,review=0;
    rows.forEach((r,i)=>{
      r.index=i;counts[r.kind]++;if(r.left&&r.right)paired++;
      changes+=r.diff.length;
      if(!['ok','excluded','uncovered'].includes(r.kind))review++;
    });
    if(!sch.some(t=>!t.skip))notes.push({file:null,line:null,message:'未识别到可转 PCB 的原理图元件'});
    const summary={schematic:sch.length,pcb:pcb.items.length,paired,changes,review,ignored:ignored.length,counts};
    const brief=x=>({file:x.name,uuid:x.uuid,title:x.title,count:x.items.length});
    const report={schema:'boarddelta.cross/1',status:review||notes.length?'review':!coverage.complete?'partial':'match',
      board:brief(pcb),sheets:sheets.map(brief),coverage,summary,notes,ignored,rows};
    function query({index,scope='review',ref,uid,offset=0,limit=12}={}){
      const valid=['all','review',...order];
      need(valid.includes(scope)&&Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'筛选或分页无效');
      need((ref===undefined||text(ref))&&(uid===undefined||text(uid)),'查询标识无效');
      if(index!==undefined){
        need(Number.isSafeInteger(index)&&index>=0&&index<rows.length&&ref===undefined&&uid===undefined,'请单独使用有效序号');
        return {status:report.status,complete:coverage.complete,item:rows[index]};
      }
      const list=rows.filter(r=>(scope==='all'||scope==='review'&&!['ok','excluded'].includes(r.kind)||r.kind===scope)
        &&(ref===undefined||ref===r.left?.ref||ref===r.right?.ref)&&(uid===undefined||uid===r.uid));
      const items=list.slice(offset,offset+limit).map(({index,ref,uid,kind,diff,alerts,left,right})=>({
        index,ref,uid,kind,diff,alerts,sheet:left?.title??null,schematicRef:left?.ref??null,pcbRef:right?.ref??null}));
      return {status:report.status,complete:coverage.complete,total:list.length,items,offset,nextOffset:offset+items.length<list.length?offset+items.length:null};
    }
    // Source rows stay out of the exported report and are never exposed to MCP.
    function lineAt(index,side,key,origin=false){
      const row=rows[index],part=side==='left'?row?.left:side==='right'?row?.right:null;
      need(part&&attrs.has(key),'不存在的元件或字段');
      const field=part.fields[key],line=origin?field?.nullLine:field?.line;
      const file=side==='left'?sheets.find(s=>s.uuid===part.uuid):pcb;
      need(file&&line,'没有对应源行');
      return {file:file.name,line,body:file.lines[line-1]};
    }
    const byPage=new Map(sheets.map(s=>[s.uuid,s]));
    // Do not resolve replacement parts by name or by borrowing another sheet's DEVICE.
    function deviceAt(page,id){
      const sheet=byPage.get(page),r=sheet?.devices.get(id);
      if(!r)return null;
      const fields={};
      for(const k of ['Footprint','Value','Manufacturer Part','Supplier Part','Convert to PCB','Add into BOM']){
        const value=r.v.attributes?.[k];
        if(value==null)continue;
        need(['string','boolean','number'].includes(typeof value),sheet.name+' · L'+r.line+' 器件字段无效 '+k);
        fields[k]=String(value);
      }
      return {id,title:text(r.v.title)?r.v.title:id,file:sheet.name,line:r.line,fields};
    }
    function deviceLine(page,id){
      const t=deviceAt(page,id);
      need(t,'未找到页面内器件定义');
      return {file:t.file,line:t.line,body:byPage.get(page).lines[t.line-1]};
    }
    function footprintAt(page,id){
      const sheet=byPage.get(page),r=sheet?.footprints.get(id);
      return text(r?.v?.title)?{title:r.v.title,file:sheet.name,line:r.line}:null;
    }
    function footprintLine(page,id){
      const t=footprintAt(page,id);
      need(t,'当前页找不到唯一的封装名称');
      return {file:t.file,line:t.line,body:byPage.get(page).lines[t.line-1]};
    }
    function originAt(index){
      const p=rows[index]?.right;
      need(p&&pcb.origins.has(p.id),'未找到 PCB 元件原点记录');
      return {file:pcb.name,line:p.line,value:pcb.origins.get(p.id),body:pcb.lines[p.line-1]};
    }
    return {report,query,lineAt,deviceAt,deviceLine,footprintAt,footprintLine,originAt};
  }
  return {analyze,fields,variantRecords:file=>parse(file,'VARIANT')};
})();
if(typeof module!=='undefined')module.exports=BoardCheck;
