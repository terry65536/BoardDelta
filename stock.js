'use strict';
const BoardStock=(()=>{
  const ok=(v,m)=>{if(!v)throw Error(m)};
  const labels={blocked:'待核实',rounded:'需凑整',exact:'按缺口',covered:'库存足'};
  const fields={
    sku:['供应商料号','立创料号','嘉立创料号','SKU','LCSC Part #','LCSC Part'],
    mpn:['制造商料号','制造商型号','MPN','Manufacturer Part','Manufacturer Part Number'],
    location:['库位','仓位','仓库','Location','Warehouse'],
    onHand:['账面库存','库存','现存量','On hand'],reserved:['已占用','占用量','Reserved'],
    safety:['安全库存','Safety stock'],available:['可用库存','可用量','Available'],
    moq:['起订量','最小起订量','MOQ'],pack:['包装倍数','采购倍数','MPQ','Order multiple']
  };
  const norm=s=>s.toLowerCase().replace(/[\s_-]/g,'');
  const aliases=new Map(Object.entries(fields).flatMap(([k,vs])=>vs.map(v=>[norm(v),k])));
  function select(sheet,line){
    if(line===undefined)line=sheet.suggest(cells=>{
      const keys=cells.map(c=>aliases.get(norm(c)));
      return keys.includes('sku')&&(keys.includes('available')||keys.includes('onHand'));
    });
    ok(Number.isSafeInteger(line)&&line>0,'请指定唯一的库存表头行号（--stock-header=行号）');
    return sheet.select(line);
  }
  function plan(draft,table){
    ok(draft?.schema==='boarddelta.draft/1','请先计算工程用量');
    ok(!table.headerHidden,'库存表头不可隐藏');
    const map={},defaults=[];
    table.headers.forEach((h,i)=>{
      const key=aliases.get(norm(h));
      if(key){
        ok(!Object.hasOwn(map,key),'库存表有多列“'+fields[key][0]+'”，请只保留一列');
        map[key]=i;
      }
    });
    const has=k=>Object.hasOwn(map,k);
    ok(has('sku'),'库存表缺少“供应商料号”或 SKU');
    const direct=has('available');
    ok(direct||has('onHand'),'库存表需提供账面库存或可用库存');
    ok(!direct||!['onHand','reserved','safety'].some(has),'可用库存不能与账面库存、已占用或安全库存共用，避免重复扣减');
    table.validate?.(map);
    for(const key of [...(direct?[]:['reserved','safety']),'moq','pack'])
      if(!has(key))defaults.push(fields[key][0]+'按 '+(key==='pack'?1:0));
    if(!has('mpn'))defaults.push('未提供制造商料号，仅按 SKU 匹配');
    else if(draft.groups.some(g=>!g.values.mpn))defaults.push('工程缺少制造商料号的组仅核对 SKU');
    const source={file:table.file,sheet:table.sheet??null,header:table.header,mode:direct?'available':'onHand',
      columns:Object.fromEntries(Object.entries(map).map(([k,i])=>[k,table.headers[i]])),defaults};
    const read=(row,k)=>(row.cells[map[k]]??'').trim();
    const buckets=new Map(draft.groups.map(g=>[g.values.sku,[]]));
    const summary={required:draft.summary.total,evaluated:0,used:0,gap:0,buy:0,extra:0,unknown:0,unusedRows:0,
      counts:{blocked:0,rounded:0,exact:0,covered:0}};
    for(const row of table.rows){
      if(!row.cells.some(s=>s?.trim()))continue;
      const sku=read(row,'sku');
      ok(sku,'库存表 L'+row.line+' 缺少供应商料号，无法判断归属');
      if(buckets.has(sku))buckets.get(sku).push(row);
      else summary.unusedRows++;
    }
    const items=draft.groups.map(g=>{
      const {sku,mpn}=g.values,issues=[],need=g.total,rows=buckets.get(sku),locations=new Set();
      if(!sku)issues.push('工程缺少供应商料号，无法匹配库存');
      else if(!rows.length)issues.push('没有匹配记录，库存为零时请显式填写 0');
      const sources=rows.map(row=>{
        const fail=s=>issues.push('L'+row.line+' '+s);
        const qty=k=>{
          if(!has(k))return k==='pack'?1:0;
          const s=read(row,k);
          if(!/^\d{1,9}$/.test(s)||(k==='pack'&&!Number(s))){
            fail(fields[k][0]+'须为 1–9 位'+(k==='pack'?'正':'非负')+'整数');
            return null;
          }
          return Number(s);
        };
        const location=read(row,'location'),part=read(row,'mpn');
        if(row.hidden)fail('库存记录已隐藏，请核实后取消隐藏或移除该行');
        if(has('mpn')&&part!==mpn)fail('制造商料号缺失或与工程不一致');
        if(rows.length>1&&(!location||locations.has(location)))fail('同一料号多行，库位缺失或重复');
        locations.add(location);
        const rec={line:row.line,location,mpn:part,moq:qty('moq'),pack:qty('pack')};
        if(direct)rec.available=qty('available');
        else{
          const onHand=qty('onHand'),reserved=qty('reserved'),safety=qty('safety');
          const valid=onHand!==null&&reserved!==null&&safety!==null;
          if(valid&&reserved>onHand)fail('已占用超过账面库存');
          Object.assign(rec,{onHand,reserved,safety,available:valid&&reserved<=onHand?Math.max(0,onHand-reserved-safety):null});
        }
        return rec;
      });
      if(sources.some(s=>s.moq!==sources[0].moq||s.pack!==sources[0].pack))issues.push('同一料号各库位的起订量或包装倍数不一致');
      const item={index:g.index,sku,mpn,need,sources,issues};
      if(issues.length){
        Object.assign(item,{kind:'blocked',available:null,used:null,gap:null,moq:null,pack:null,buy:null,extra:null});
        summary.unknown+=need;
      }else{
        const available=sources.reduce((n,s)=>n+s.available,0);
        const {moq,pack}=sources[0],used=Math.min(need,available),gap=need-used;
        const buy=gap?Math.ceil(Math.max(gap,moq)/pack)*pack:0,extra=buy-gap;
        Object.assign(item,{kind:!gap?'covered':extra?'rounded':'exact',available,used,gap,moq,pack,buy,extra});
        summary.evaluated+=need;
        for(const k of ['used','gap','buy','extra'])summary[k]+=item[k];
      }
      summary.counts[item.kind]++;
      return item;
    });
    const status=draft.status==='ready'&&!summary.counts.blocked?'ready':'review';
    const report={schema:'boarddelta.stock/1',status,draft,source,summary,items};
    function query({scope='all',sku,index,offset=0,limit=12}={}){
      ok(['all','buy',...Object.keys(labels)].includes(scope),'库存分类无效');
      ok(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'分页无效');
      ok(sku===undefined||typeof sku==='string'&&sku.trim(),'料号无效');
      const compact=({sources,issues,...x})=>({...x,sourceCount:sources.length,issues:issues.slice(0,6),issueCount:issues.length,
        refs:draft.groups[x.index].indices.slice(0,8).map(i=>draft.records[i].ref),refCount:draft.groups[x.index].indices.length});
      let rows,detail;
      if(index!==undefined){
        ok(Number.isSafeInteger(index)&&items[index]&&scope==='all'&&sku===undefined,'请单独指定有效分组序号');
        rows=items[index].sources;detail=compact(items[index]);
      }else rows=items.filter(x=>(sku===undefined||x.sku===sku)&&(scope==='all'||scope===x.kind||scope==='buy'&&x.buy>0));
      const page=rows.slice(offset,offset+limit);
      return {status,scope,total:rows.length,offset,items:detail?page:page.map(compact),nextOffset:offset+limit<rows.length?offset+limit:null,
        ...(detail?{group:detail}:{})};
    }
    return {report,query};
  }
  return {plan,select,labels};
})();
if(typeof module!=='undefined')module.exports=BoardStock;
