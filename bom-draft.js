'use strict';
// Generate from the live engineering definitions only. Never use an imported
// order, previous draft or user-edited quantity as a source for the counts.
const BoardBomDraft=(()=>{
  const need=(ok,m)=>{if(!ok)throw Error(m)};
  const labels={included:'已计入',blocked:'待核实',excluded:'已排除'};
  const natural=new Intl.Collator('en',{numeric:true});
  const compare=(a,b)=>natural.compare(a.ref,b.ref)||a.baseIndex-b.baseIndex;
  function parameters({boards=1,spare=0}={}){
    const scalar=v=>typeof v==='number'||typeof v==='string';
    need(scalar(boards)&&/^[1-9]\d{0,5}$/.test(String(boards))&&+boards<=100000,'板数须为 1 到 100,000 的整数');
    need(scalar(spare)&&/^(0|[1-9]\d{0,2})(\.\d{1,2})?$/.test(String(spare))&&+spare<=100,'备用比例须为 0 到 100，最多两位小数');
    const [i,d='']=String(spare).split('.');
    const basisPoints=Number(i)*100+Number(d.padEnd(2,'0'));
    return {boards:Number(boards),spare:basisPoints/100,basisPoints};
  }
  function quantity(perBoard,boards,basisPoints){
    const net=perBoard*boards;
    // Round the spare allowance once for each material group in this lot.
    const spare=Math.floor((net*basisPoints+9999)/10000);
    return {net,spare,total:net+spare};
  }
  function build(inventory,options={}){
    const {project,expected,orphans,variant}=inventory;
    const batch=parameters(options);
    const notes=[...new Set(inventory.notes)];
    const entries=[...expected.values()].flat().concat(orphans).sort(compare);
    need(entries.length<=100000,'工程元件超过 100,000 条，请按单板拆分');
    const records=[],pool=new Map(),bySku=new Map();
    for(const e of entries){
      const values={},issues=[...e.warnings],ref=e.ref;
      for(const k of ['sku','mpn','value','pkg'])values[k]=e.fields[k]?.value??'';
      const footprintId=values.pkg;
      if(e.footprint?.title)values.pkg=e.footprint.title;
      if(expected.get(ref)?.length>1)issues.push('同一位号存在多份工程记录');
      if(ref&&!e.omit&&!/^[A-Za-z_\u3400-\u9fff][\w.\u3400-\u9fff]*$/u.test(ref))
        issues.push('位号无法按单个元件回读');
      if(!e.omit&&!issues.length){
        if(!values.sku.trim()&&!values.mpn.trim())issues.push('供应商和制造商料号均为空');
        if(!values.pkg.trim())issues.push('缺少封装');
        if(Object.values(values).some(v=>v.trim()!==v))issues.push('物料字段含首尾空白，请核实原值');
      }
      const item={index:records.length,ref,kind:issues.length?'blocked':e.omit?'excluded':'included',
        group:null,values,footprintId,source:e.source,pcb:e.pcb,device:e.device??null,
        mark:e.mark??null,fields:e.fields,footprint:e.footprint??null,override:e.override,issues};
      records.push(item);
      if(item.kind!=='included')continue;
      const {sku,mpn,value,pkg}=values;
      const key=JSON.stringify([sku,mpn,value,pkg,footprintId]);
      if(!pool.has(key))pool.set(key,{values,footprintId,indices:[]});
      pool.get(key).indices.push(item.index);
      if(sku){
        if(!bySku.has(sku))bySku.set(sku,new Set());
        bySku.get(sku).add(key);
      }
    }
    const groups=[];
    let parts=0,base=0,extra=0;
    for(const g of pool.values()){
      if(bySku.get(g.values.sku)?.size>1){
        for(const n of g.indices){
          records[n].kind='blocked';
          records[n].issues.push('同一供应商料号对应多个制造商料号、标称值或封装');
        }
        continue;
      }
      const perBoard=g.indices.length;
      const {net,spare,total}=quantity(perBoard,batch.boards,batch.basisPoints);
      const index=groups.length;
      for(const n of g.indices)records[n].group=index;
      groups.push({index,...g,perBoard,net,spare,total});
      parts+=perBoard;base+=net;extra+=spare;
    }
    const summary={records:records.length,groups:groups.length,parts,net:base,spare:extra,total:base+extra,
      blocked:records.filter(e=>e.kind==='blocked').length,excluded:records.filter(e=>e.kind==='excluded').length,
      implicit:records.filter(e=>e.kind==='included'&&!e.mark).length};
    if(!groups.length)notes.push('没有可汇总的物料');
    const status=notes.length||summary.blocked?'review':'ready';
    const report={schema:'boarddelta.draft/1',status,board:project.board,variant,coverage:project.coverage,batch,summary,notes,groups,records};
    const compact=(g,n=6)=>({index:g.index,values:g.values,perBoard:g.perBoard,net:g.net,spare:g.spare,total:g.total,
      refs:g.indices.slice(0,n).map(i=>records[i].ref),more:g.indices.length>n});
    function query({scope='groups',group,ref,offset=0,limit=12}={}){
      need(['groups','all','included','blocked','excluded'].includes(scope),'草稿分类无效');
      need(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'分页无效');
      need(ref===undefined||typeof ref==='string'&&ref.trim(),'位号筛选无效');
      let rows,items;
      if(group!==undefined){
        need(Number.isSafeInteger(group)&&groups[group]&&scope==='groups'&&ref===undefined,'请单独指定有效分组序号');
        rows=groups[group].indices;
        items=rows.slice(offset,offset+limit).map(i=>records[i]);
      }else if(scope==='groups'&&ref===undefined){
        rows=groups;
        items=groups.slice(offset,offset+limit).map(g=>compact(g));
      }else{
        rows=records.filter(e=>(scope==='all'||scope==='groups'||e.kind===scope)&&(ref===undefined||e.ref===ref));
        items=rows.slice(offset,offset+limit);
      }
      return {status,scope,total:rows.length,offset,items,nextOffset:offset+limit<rows.length?offset+limit:null,
        ...(group===undefined?{}:{group:compact(groups[group])})};
    }
    return {report,query};
  }
  return {build,parameters,labels,quantity};
})();
if(typeof module!=='undefined')module.exports=BoardBomDraft;
