'use strict';
// A conservative reading of direct GROUP_DATA Device references. Do not infer
// group inheritance, installation status, substitutions or order quantities.
const BoardVariants=(()=>{
  const cross=typeof module==='undefined'?BoardCheck:require('./cross');
  const text=s=>typeof s==='string'&&s.trim().length>0;
  const need=(ok,m)=>{if(!ok)throw Error(m)};
  const key=(...parts)=>JSON.stringify(parts);
  const labels={missing:'缺少器件定义',conflict:'封装标识不同',blocked:'关联待核实',unknown:'其他覆盖字段',swap:'器件替换',same:'器件未变'};
  const order=Object.keys(labels);
  const natural=new Intl.Collator('en',{numeric:true});
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  const copySide=c=>c?{file:c.file,title:c.title,line:c.line,id:c.id,ref:c.ref,uid:c.uid,fields:c.fields}:null;
  const summary=rows=>{
    const counts=Object.fromEntries(order.map(k=>[k,0]));
    let omitted=0;
    for(const r of rows){counts[r.kind]++;if(!r.countable&&r.kind!=='same')omitted++}
    return {total:rows.length,counts,review:rows.length-counts.same,omitted};
  };
  function analyze(files){
    need(Array.isArray(files)&&files.length<=259,'一次仅核对一份装配变体文件和对应工程');
    const ev=files.filter(f=>/\.evar$/i.test(f?.name));
    need(ev.length===1&&text(ev[0].raw)&&!ev[0].raw.includes('\uFFFD'),'请提供一份 UTF-8 编码的 .evar 文件');
    need(ev[0].raw.length<=33554432&&files.reduce((n,f)=>n+(f.raw?.length||0),0)<=67108864,'文件过大');
    const base=cross.analyze(files.filter(f=>f!==ev[0]));
    const {coverage,sheets,board}=base.report,parsed=cross.variantRecords(ev[0]);
    const {name,documents,live}=parsed;
    const variantMap=new Map(),groups=new Map(),pages=new Map(sheets.map(t=>[t.uuid,t]));
    const rows=[],issues=[],parts=new Map();
    for(const r of base.report.rows)if(r.left)parts.set(key(r.left.uuid,r.left.id),r);
    const issue=(r,message)=>issues.push({line:r.line,doc:r.doc||r.type,uuid:r.uuid,message});
    const types=['VARIANT','COMPONENT_GROUP','COMPONENT_GROUP_DATA'];
    for(const d of documents)if(!types.includes(d.type))issue(d,'此文档类型未解析');
    for(const r of live){
      if(!types.includes(r.doc))continue;
      if(r.doc==='COMPONENT_GROUP_DATA'&&r.type==='GROUP_DATA')continue;
      if(r.doc!=='COMPONENT_GROUP_DATA'&&r.type==='META'){
        const target=r.doc==='VARIANT'?variantMap:groups;
        need(!target.has(r.uuid),name+' · L'+r.line+' 同一文档存在多份有效 META');
        const info={uuid:r.uuid,line:r.line,title:text(r.v.title)?r.v.title:r.uuid,schematic:r.v.schematicId||null};
        if(coverage.schematic&&info.schematic)need(info.schematic===coverage.schematic,name+' · L'+r.line+' 与当前原理图标识不一致');
        if(!text(info.schematic)||!coverage.schematic)issue(r,'无法核实原理图归属');
        if(target===groups){info.variant=r.v.belong??null;info.parent=r.v.parent??null}
        target.set(r.uuid,info);
      }else if(!(r.doc==='VARIANT'&&['VARIANT_GROUPED','META_Z_INDEX'].includes(r.type)||
        r.doc==='COMPONENT_GROUP'&&['GROUP_INDEX','META_Z_INDEX'].includes(r.type)))issue(r,'未解释记录 '+r.type);
    }
    for(const d of documents){
      if(d.type==='VARIANT'&&!variantMap.has(d.uuid)||d.type==='COMPONENT_GROUP'&&!groups.has(d.uuid))issue(d,'缺少有效 META');
    }
    if(!variantMap.size)issues.push({line:null,doc:'VARIANT',uuid:null,message:'缺少有效装配变体定义'});
    for(const g of groups.values())if(g.variant&&!variantMap.has(g.variant))issue({...g,doc:'COMPONENT_GROUP'},'分组所指的变体不存在');
    const sameTargets=new Map();
    for(const rec of live){
      if(rec.doc!=='COMPONENT_GROUP_DATA'||rec.type!=='GROUP_DATA')continue;
      const link=rec.uuid.split('@');
      const [pid,gid]=link.length===2?link:['',''];
      const page=pages.get(pid),group=groups.get(gid),variant=variantMap.get(group?.variant);
      const entry=parts.get(key(pid,rec.id)),left=entry?.left,right=entry?.right,flags=[];
      if(!pid||!gid)flags.push('无法识别 页面@分组 标识');
      if(!page)flags.push('缺少原理图页');
      else if(!entry)flags.push('页内没有可核对的元件 ID');
      if(!group||!variant)flags.push('缺少直接关联的分组或变体');
      if(group?.parent)flags.push('嵌套分组未展开');
      if(!coverage.schematic||!group?.schematic||!variant?.schematic)flags.push('无法确认归属');
      if(left&&entry.kind!=='ok')flags.push('基础图板元件需核实');
      const requested=typeof rec.v.Device==='string'?rec.v.Device:null;
      const extra=Object.keys(rec.v).filter(k=>k!=='Device').sort();
      if(!text(requested))flags.push('未记录明确的替换器件 ID');
      if(extra.length)flags.push('其他字段未解释');
      const prev=left?.fields.Device?.value||null;
      const before=prev?base.deviceAt(pid,prev):null;
      const after=text(requested)?base.deviceAt(pid,requested):null;
      const pcbFootprint=right?.fields.Footprint?.value||null;
      const candidate=after?.fields.Footprint||null;
      const different=!!(text(candidate)&&text(pcbFootprint)&&candidate!==pcbFootprint);
      if(!after&&text(requested)&&page)flags.push('当前页缺少替换器件定义');
      if(after&&!text(candidate))flags.push('替换器件缺少封装信息');
      if(different)flags.push('替换器件与 PCB 的封装标识不同');
      if(!before&&left)flags.push('当前页缺少基础器件定义');
      if(after&&['no','false','0'].includes((after.fields['Convert to PCB']||'').trim().toLowerCase()))flags.push('目标器件标记为不转 PCB');
      const row={index:-1,line:rec.line,doc:rec.uuid,component:rec.id,ref:left?.ref??null,
        uid:left?.uid??null,page:pid,pageTitle:page?.title||null,group:gid,groupLine:group?.line??null,
        variant:variant?.uuid??null,variantTitle:variant?.title??null,variantLine:variant?.line??null,
        baseIndex:entry?.index??null,schematic:copySide(left),pcb:copySide(right),previous:prev,requested,
        before,after,pcbFootprint,candidate,different,extra,flags,kind:'blocked',countable:false};
      if(row.variant){
        const t=key(row.variant,pid,rec.id);
        if(!sameTargets.has(t))sameTargets.set(t,[]);
        sameTargets.get(t).push(row);
      }
      rows.push(row);
    }
    for(const list of sameTargets.values())if(list.length>1)for(const r of list)r.flags.push('同一变体多次覆盖同一元件，未推断优先级');
    // An ID alone is insufficient for grouping when two page-local definitions disagree.
    const fingerprints=new Map(),inconsistent=new Set();
    for(const t of rows)if(t.variant){
      for(const d of [t.before,t.after])if(d){
        const k=key(t.variant,d.id),version=key(d.fields);
        if(fingerprints.has(k)&&fingerprints.get(k)!==version)inconsistent.add(k);
        else fingerprints.set(k,version);
      }
    }
    for(const t of rows){
      if([t.before,t.after].some(d=>d&&inconsistent.has(key(t.variant,d.id))))
        t.flags.push('同一器件 ID 在所涉页面的定义不一致，未合并统计');
      const valid=t.variant&&t.schematic&&t.groupLine;
      t.kind=!valid||t.flags.some(f=>f.startsWith('同一变体'))?'blocked':
        t.different?'conflict':text(t.requested)&&!t.after?'missing':t.extra.length||!text(t.requested)?'unknown':
        t.flags.length?'blocked':t.previous===t.requested?'same':'swap';
      t.countable=t.kind==='swap'&&coverage.complete;
    }
    rows.sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind)||natural.compare(a.ref||'',b.ref||'')||a.line-b.line);
    const assigned=new Map([...variantMap.keys()].map(id=>[id,[]]));
    rows.forEach((r,i)=>{r.index=i;if(r.variant)assigned.get(r.variant).push(r)});
    const deltas=[],variants=[];
    for(const [id,list] of assigned){
      const counts=new Map();
      for(const t of list){
        if(!t.countable)continue;
        for(const [device,sign] of [[t.before,-1],[t.after,1]]){
          if(!counts.has(device.id))counts.set(device.id,{variant:id,id:device.id,added:0,removed:0,net:0,indices:[]});
          const stat=counts.get(device.id);
          stat.net+=sign;stat[sign===1?'added':'removed']++;stat.indices.push(t.index);
        }
      }
      const changes=[...counts.values()].sort((a,b)=>a.net-b.net||cmp(a.id,b.id));
      deltas.push(...changes);
      variants.push({...variantMap.get(id),...summary(list),deviceGroups:changes.length});
    }
    const stats=summary(rows);
    const report={schema:'boarddelta.variants/1',
      status:issues.length||stats.review||base.report.status==='review'?'review':base.report.status,
      file:name,board,sheets,coverage,baseline:{status:base.report.status,summary:base.report.summary,notes:base.report.notes},
      summary:{...stats,variants:variants.length,issues:issues.length,unassigned:rows.filter(r=>!r.variant).length},
      variants,issues,rows,deltas};
    function query({scope='changes',index,variant,ref,offset=0,limit=12}={}){
      need(['changes','all','inventory','issues','delta',...order].includes(scope),'无效范围');
      need(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'分页无效');
      need(variant===undefined||variantMap.has(variant),'变体 UUID 不存在');
      need(ref===undefined||text(ref),'位号无效');
      if(index!==undefined){
        need(Number.isSafeInteger(index)&&index>=0&&index<rows.length&&variant===undefined&&ref===undefined&&scope==='changes','请单独使用有效序号');
        return {status:report.status,item:rows[index]};
      }
      let list;
      if(['inventory','issues','delta'].includes(scope)){
        need(ref===undefined&&!(scope==='issues'&&variant!==undefined),'此范围不支持所选过滤');
        if(scope==='issues')list=issues;
        if(scope==='inventory')list=variants.filter(v=>!variant||v.uuid===variant);
        if(scope==='delta')list=deltas.filter(g=>!variant||g.variant===variant);
      }else{
        list=rows.filter(t=>(scope==='all'||scope==='changes'&&t.kind!=='same'||t.kind===scope)
          &&(!variant||t.variant===variant)&&(!ref||t.ref===ref||t.pcb?.ref===ref));
      }
      const items=list.slice(offset,offset+limit).map(t=>{
        if(scope==='delta'){const {indices,...rest}=t;return {...rest,count:indices.length,indices:indices.slice(0,20)}}
        if(scope==='issues'||scope==='inventory')return t;
        const {index,variant,ref,uid,pageTitle,line,previous,requested,kind,different,flags}=t;
        return {index,variant,ref,uid,pageTitle,line,previous,requested,kind,different,flags};
      });
      return {status:report.status,scope,offset,total:list.length,items,nextOffset:offset+items.length<list.length?offset+items.length:null};
    }
    function lineAt(index,source){
      const t=rows[index];need(t,'无效记录');
      if(source==='pcb')return base.lineAt(t.baseIndex,'right','Footprint');
      if(source==='schematic')return base.lineAt(t.baseIndex,'left','Device');
      if(source==='after'||source==='before')return base.deviceLine(t.page,source==='before'?t.previous:t.requested);
      const line=source==='change'?t.line:source==='group'?t.groupLine:source==='variant'?t.variantLine:null;
      need(line,'无效来源');
      return {file:name,line,body:parsed.lines[line-1]};
    }
    return {report,query,lineAt,base};
  }
  return {analyze,labels};
})();
if(typeof module!=='undefined')module.exports=BoardVariants;
