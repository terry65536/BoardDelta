'use strict';
const BoardBom=(()=>{
  const table=typeof module==='undefined'?BoardBomTable:require('./bom-table');
  const locate=typeof module==='undefined'?BoardBomLocations:require('./bom-locations');
  const cross=typeof module==='undefined'?BoardCheck:require('./cross');
  const variants=typeof module==='undefined'?BoardVariants:require('./variants');
  const need=(ok,m)=>{if(!ok)throw Error(m)};
  const compare={sku:'Supplier Part',mpn:'Manufacturer Part',value:'Value',pkg:'Footprint'};
  const labels={part:'字段不符',missing:'表中缺失',extra:'仅物料表',duplicate:'位号重复',quantity:'数量异常',
    blocked:'需核实',excluded:'已排除',ok:'一致'};
  const order=Object.keys(labels);
  const enabled=f=>['yes','true','1'].includes(f?.trim().toLowerCase());
  const disabled=f=>['no','false','0'].includes(f?.trim().toLowerCase());
  const compact=t=>t?{file:t.file,line:t.line,id:t.id,uid:t.uid,ref:t.ref}:null;
  function prepare(files){
    const vf=files.filter(f=>/\.evar$/i.test(f.name));
    const va=vf.length?variants.analyze(files):null;
    const base=va?va.base:cross.analyze(files);
    const plans=va?.report.variants||[],snapshot=Symbol('project');
    function inventory(variant=null){
      const project=base.report,orphans=[];
      const selected=variant===null?null:plans.find(t=>t.uuid===variant);
      need(variant===null||selected,'未找到所选变体，请使用准确的 UUID');
      const notes=[],overrides=new Map(),expected=new Map();
      if(!project.coverage.complete)notes.push('原理图页范围不完整，无法判定仅在物料表中出现的位号。');
      if(project.status==='review')notes.push('基础图板有未核实记录，请复核图板联查结果。');
      if(selected){
        if(va.report.summary.issues||va.report.summary.unassigned)notes.push('装配文件存在未解释的文档或未归属记录。');
        for(const t of va.report.rows){
          if(t.variant!==variant)continue;
          if(t.baseIndex==null){notes.push('变体文件 L'+t.line+' 无法定位基础元件。');continue}
          if(!overrides.has(t.baseIndex))overrides.set(t.baseIndex,[]);
          overrides.get(t.baseIndex).push(t);
        }
      }
      function addExpected(ref,e){
        if(!expected.has(ref))expected.set(ref,[]);
        expected.get(ref).push(e);
      }
      for(const r of project.rows){
        const left=r.left,right=r.right;
        const ref=left?.ref||right?.ref;
        if(!ref){notes.push('基础图板存在没有位号的元件。');orphans.push({ref:'',baseIndex:r.index,source:compact(left),pcb:compact(right),fields:{},override:[],warnings:['缺少位号']});continue}
        const edits=overrides.get(r.index)||[],edit=edits[0],warnings=[];
        const swap=edits.length===1&&edit.countable;
        const ambiguous=edits.length>1||edit&&!swap&&edit.kind!=='same';
        if(ambiguous)warnings.push('装配覆盖未核实，不使用基础料号代替目标料号');
        if(!['ok','excluded'].includes(r.kind))warnings.push('基础图板未能唯一配对或字段不一致');
        const mark=left?.fields['Add into BOM']?.value;
        const rule=swap?edit.after.fields['Add into BOM']??mark:mark;
        if(rule&&!enabled(rule)&&!disabled(rule))warnings.push('加入 BOM 标记无法识别');
        if(swap&&left?.fields['Add into BOM']?.source!=='DEVICE'&&mark&&rule!==mark)warnings.push('实例和目标器件的加入 BOM 标记不同');
        const omit=disabled(rule)||r.kind==='excluded'&&!enabled(rule);
        if(r.kind==='excluded'&&enabled(rule))warnings.push('标记不转 PCB 但明确要求加入 BOM');
        const fields={};
        for(const [k,name] of Object.entries(compare)){
          const f=left?.fields[name];
          if(ambiguous)fields[k]=null;
          else if(swap){
            const v=edit.after.fields[name];
            if(f&&f.source!=='DEVICE'&&v!==undefined&&v!==f.value)warnings.push('实例覆盖与变体定义不同 '+table.names[k]);
            fields[k]=v!=null?{value:v,source:'VARIANT DEVICE',line:edit.after.line}:null;
          }else fields[k]=f?{...f}:null;
        }
        const footprint=left&&fields.pkg?base.footprintAt(left.uuid,fields.pkg.value):null;
        const override=edits.map(t=>({file:va.report.file,line:t.line,index:t.index,kind:t.kind,requested:t.requested}));
        addExpected(ref,{ref,baseIndex:r.index,source:compact(left),pcb:compact(right),device:ambiguous?null:swap?edit.requested:left?.fields.Device?.value??null,
          mark:rule??null,omit,fields,footprint,override,warnings});
      }
      return {project,notes,expected,orphans,selected,variant:selected?{uuid:variant,title:selected.title,file:va.report.file}:null};
    }
    function draft(options={}){
      const generator=typeof module==='undefined'?BoardBomDraft:require('./bom-draft');
      return generator.build(inventory(options.variant),options);
    }
    function reconcile(input,{variant=null,columns}={}){
      const data=typeof input?.raw==='string'?table.parse(input):input;
      const map=table.columns(data,columns);
      if(data.sheet)data.validate(map);
      const {project,notes,expected,selected}=inventory(variant),dest=new Map(),lines=[],items=[];
      if(data.headers.includes('板差工程草稿'))notes.push('检测到板差生成的工程草稿。与原工程一致不能替代独立物料表核对。');
      let references=0;
      for(const src of data.rows){
        const values=Object.fromEntries(Object.entries(map).map(([k,i])=>[k,i>=0?(src.cells[i]??''):null]));
        const {refs,errors}=table.expand(values.ref),unique=new Set(refs);
        references+=refs.length;need(references<=100000,'展开后的位号超过 100,000 个');
        const quantity=/^\d+$/.test(values.qty)&&Number.isSafeInteger(Number(values.qty))?Number(values.qty):null;
        const qtyIssue=quantity===null||quantity<1||quantity!==unique.size;
        const warnings=[...errors];
        if(src.hidden)warnings.push('工作表中此行已隐藏，仍计入核对');
        if(values.dnp&&!disabled(values.dnp)&&!['n','否','装','装配'].includes(values.dnp.toLowerCase()))warnings.push('有不贴装标记或状态不明，请人工确认');
        if(!values.sku&&!values.mpn)warnings.push('该行没有可比较的料号');
        const line={index:lines.length,line:src.line,end:src.end,values,quantity,unique:unique.size,mentions:refs.length,qtyIssue,warnings};
        if(errors.length)line.invalidRef=true;
        if(data.sheet){
          const book=typeof module==='undefined'?BoardWorkbook:require('./xlsx');
          line.addresses=Object.fromEntries(Object.entries(map).filter(([,i])=>i>=0).map(([k,i])=>[k,book.column(i)+src.line]));
        }
        lines.push(line);
        for(const ref of refs){
          if(!dest.has(ref))dest.set(ref,[]);
          dest.get(ref).push(line.index);
        }
      }
      function check(ref,candidates,indices,rowOnly=false){
        const alerts=[],diff=[],discrepancies=[],single=candidates.length===1?candidates[0]:null;
        const all=[...new Set(indices)];
        const duplicate=indices.length>1;
        const badQuantity=all.some(i=>lines[i].qtyIssue);
        if(rowOnly)alerts.push('没有可使用的位号');
        if(duplicate)alerts.push('同一位号在物料表出现 '+indices.length+' 次');
        if(candidates.length>1)alerts.push('工程位号重复，未自动选取元件');
        if(single?.warnings.length)alerts.push(...single.warnings);
        if(single?.omit&&all.length)alerts.push('工程中排除的位号出现在表内');
        if(!rowOnly&&!candidates.length&&!project.coverage.complete)alerts.push('原理图不完整，不能判定多料');
        if(all.some(i=>lines[i].warnings.length))alerts.push('物料表行存在待查标记');
        if(badQuantity)alerts.push('表内数量与该行去重后的位号数不符或数量无效');
        if(single&&!single.omit&&!single.warnings.length)for(const index of all){
          const bad=[];
          for(const field of Object.keys(compare)){
            const got=lines[index].values[field];if(got===null)continue;
            const exp=single.fields[field]?.value;
            if(!got&&!exp)continue;
            if(field==='pkg'&&got&&got===single.footprint?.title)continue;
            if(!exp||!got){
              const msg=table.names[field]+' 缺值，无法核实';
              if(!alerts.includes(msg))alerts.push(msg);
            }
            if(exp!==got){bad.push(field);if(!diff.includes(field))diff.push(field)}
          }
          if(bad.length)discrepancies.push({index,fields:bad});
        }
        const kind=rowOnly?'blocked':duplicate?'duplicate':
          !candidates.length?project.coverage.complete?'extra':'blocked':
          !single||single.warnings.length?'blocked':single.omit?all.length?'blocked':'excluded':
          !all.length?'missing':diff.length?'part':badQuantity?'quantity':alerts.length?'blocked':'ok';
        items.push({index:-1,ref,kind,lines:all,mentions:indices.length,candidates:candidates.map(t=>t.baseIndex),
          diff,discrepancies,alerts,badQuantity});
      }
      for(const ref of new Set([...expected.keys(),...dest.keys()]))check(ref,expected.get(ref)||[],dest.get(ref)||[]);
      for(const line of lines)if(!line.unique)check(null,[],[line.index],true);
      const collator=new Intl.Collator('en',{numeric:true});
      items.sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind)||collator.compare(a.ref||'',b.ref||''));
      const counts=Object.fromEntries(order.map(k=>[k,0]));
      items.forEach((r,i)=>{r.index=i;counts[r.kind]++});
      const definitions=[...expected.values()].flat().sort((a,b)=>a.baseIndex-b.baseIndex);
      const byId=new Map(definitions.map(t=>[t.baseIndex,t]));
      const summary={counts,rows:lines.length,unique:dest.size,references,projectRefs:expected.size,quantityRows:lines.filter(t=>t.qtyIssue).length,
        review:items.length-counts.ok-counts.excluded,excluded:counts.excluded,matched:counts.ok};
      const selectedFields=Object.keys(compare).filter(k=>map[k]>=0);
      const status=summary.review||notes.length||!summary.matched?'review':'match';
      const points=locate.prepare(base,items),positions=points.report;
      const report={schema:'boarddelta.bom/1',status,board:project.board,coverage:project.coverage,baseStatus:project.status,
        variant:selected?{uuid:variant,title:selected.title,file:va.report.file}:null,
        source:{file:data.file,...(data.sheet?{format:'xlsx',sheet:data.sheet}:{}),separator:data.separator,header:data.header,headers:data.headers,columns:map,selectedFields},
        summary,notes,lines,definitions,items,positions};
      function find(index){need(Number.isSafeInteger(index)&&index>=0&&index<items.length,'位号序号无效');return items[index]}
      const evidence=(index,withNeighbors=true)=>{
        const item=find(index);
        return {item,location:positions.items[index],nearby:withNeighbors?points.neighbors(index):[],project:item.candidates.map(i=>byId.get(i)),records:item.lines.map(i=>lines[i])};
      };
      function lineAt(index,field){
        const item=find(index),e=byId.get(item.candidates[0]);
        if(field==='origin')return points.sourceLine(index);
        if(field==='pkgTitle'&&item.candidates.length===1&&e.footprint)return base.footprintLine(project.rows[e.baseIndex].left.uuid,e.fields.pkg.value);
        need(item.candidates.length===1&&Object.hasOwn(compare,field)&&e.fields[field],'缺少唯一可查字段');
        if(e.fields[field].source==='VARIANT DEVICE')return va.lineAt(e.override[0].index,'after');
        return base.lineAt(e.baseIndex,'left',compare[field]);
      }
      function query({scope='review',ref,index,offset=0,limit=12}={}){
        need([...order,'review','all','rows','top','bottom','unplaced'].includes(scope),'不支持此分类');
        need(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>0&&limit<=50,'分页无效');
        need(ref===undefined||typeof ref==='string'&&ref.trim()&&scope!=='rows','位号筛选无效');
        if(index!==undefined){
          need(ref===undefined&&scope==='review','请单独使用序号');
          const ev=evidence(index);
          return {status,...ev,records:ev.records.slice(offset,offset+limit),project:ev.project.slice(offset,offset+limit),
            nextOffset:offset+limit<Math.max(ev.records.length,ev.project.length)?offset+limit:null};
        }
        const bySide=['top','bottom','unplaced'].includes(scope);
        const list=bySide?positions.items.filter(t=>t.side===scope&&(ref===undefined||ref===t.ref)):scope==='rows'?lines:items.filter(t=>(ref===undefined||ref===t.ref)&&
          (scope==='all'||scope==='review'&&!['ok','excluded'].includes(t.kind)||scope===t.kind));
        const page=list.slice(offset,offset+limit).map(t=>{
          if(scope==='rows'||bySide)return t;
          return {index:t.index,ref:t.ref,kind:t.kind,diff:t.diff,alerts:t.alerts,lines:t.lines.slice(0,16).map(i=>lines[i].line),lineCount:t.lines.length};
        });
        return {status,scope,total:list.length,offset,items:page,nextOffset:offset+page.length<list.length?offset+page.length:null};
      }
      return {report,evidence,lineAt,query,snapshot};
    }
    return {plans,reconcile,draft,board:base.report.board,coverage:base.report.coverage};
  }
  return {prepare,labels,compare};
})();
if(typeof module!=='undefined')module.exports=BoardBom;
