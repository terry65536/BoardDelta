'use strict';
// Both audits must come from the exact same in-memory project and assembly plan.
// Join by designator, never by row order, worksheet name, or part number.
const BoardBomRecheck=(()=>{
  const table=typeof module==='undefined'?BoardBomTable:require('./bom-table');
  const labels={introduced:'新增问题',changed:'问题有变',persisting:'问题未变',unpaired:'无法配对',
    corrected:'已修正',removed:'多余已移除',stable:'持续通过'};
  const order=Object.keys(labels);
  const need=(v,m)=>{if(!v)throw Error(m)};
  const pending=t=>!!t&&!['ok','excluded'].includes(t.kind);
  const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
  const ascii=(a,b)=>a-b;
  function compare(oldAudit,newAudit){
    need(oldAudit?.snapshot&&oldAudit.snapshot===newAudit?.snapshot,'两次核对须使用同一份工程快照');
    const before=oldAudit.report,after=newAudit.report;
    need(before.variant?.uuid===after.variant?.uuid,'装配方案不同，请切回修订前的方案');
    const keys=Object.keys(table.names);
    const used=(r,k)=>r.source.columns[k]>=0;
    const diffKeys=keys.filter(k=>used(before,k)!==used(after,k));
    need(!diffKeys.length,'两版核对字段不同，请调整列映射。需核实 '+diffKeys.map(k=>table.names[k]).join('、'));
    const fields=keys.filter(k=>k!=='ref'&&used(before,k));
    // Intern each input row once so a 10,000-designator group does not
    // duplicate its text for each expanded reference. Physical lines do not
    // affect comparisons. Keep duplicate rows as an order-independent bag.
    const dictionary=new Map();
    function code(value){
      const id=JSON.stringify(value);
      if(!dictionary.has(id))dictionary.set(id,dictionary.size);
      return dictionary.get(id);
    }
    function signatures(report){
      return report.lines.map(r=>{
        const values=fields.map(k=>code(k==='qty'?[r.quantity??r.values.qty,r.unique,r.mentions,r.qtyIssue]:r.values[k]));
        return {values,tuple:code([values,[...r.warnings].sort()])};
      });
    }
    const left=signatures(before),right=signatures(after);
    const byRef=new Map(after.items.filter(t=>t.ref).map(t=>[t.ref,t]));
    const items=[],counts=Object.fromEntries(order.map(k=>[k,0]));
    const collect=(t,side,i)=>t.lines.map(n=>i===undefined?side[n].tuple:side[n].values[i]).sort(ascii);
    function add(a,b){
      const ref=a?.ref||b?.ref||null;
      let kind,changedFields=[];
      const prior=pending(a),now=pending(b);
      if(!ref)kind='unpaired';
      else if(!b)kind=a.kind==='extra'&&before.coverage.complete?'removed':'unpaired';
      else if(!a)kind=now?'introduced':'unpaired';
      else{
        const rowChange=!same(collect(a,left),collect(b,right));
        if(rowChange&&a.lines.length&&b.lines.length){
          changedFields=fields.filter((k,i)=>!same(collect(a,left,i),collect(b,right,i)));
        }
        if(a.mentions!==b.mentions||a.lines.length!==b.lines.length)changedFields.unshift('ref');
        if(!prior&&!now)kind='stable';
        else if(!prior)kind='introduced';
        else if(!now)kind='corrected';
        else kind=rowChange||changedFields.length||a.kind!==b.kind||!same(a.alerts,b.alerts)||!same(a.diff,b.diff)?'changed':'persisting';
      }
      counts[kind]++;
      items.push({index:-1,ref,kind,before:a?.index??null,after:b?.index??null,changedFields});
    }
    for(const a of before.items){
      const b=a.ref?byRef.get(a.ref):undefined;
      add(a,b);if(b)byRef.delete(a.ref);
    }
    for(const b of after.items)if(!b.ref||byRef.has(b.ref))add(undefined,b);
    const collator=new Intl.Collator('en',{numeric:true});
    items.sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind)||collator.compare(a.ref||'',b.ref||''));
    items.forEach((t,i)=>{t.index=i});
    const notes=[...new Set([...before.notes,...after.notes])];
    for(const [label,r] of [['修订前',before],['修订后',after]]){
      const uncertain=r.lines.filter(l=>l.invalidRef);
      if(uncertain.length)notes.push(label+'有 '+uncertain.length+' 行位号解析不完整，须人工核对。见 '+uncertain.slice(0,6).map(l=>'L'+l.line).join('、'));
    }
    if(counts.unpaired)notes.push('无法配对的记录按来源分别保留，不能确认问题已解决。');
    const summary={before:before.summary.review,after:after.summary.review,counts,
      resolved:counts.corrected+counts.removed,attention:items.length-counts.stable};
    const status=after.status==='match'&&!notes.length&&!counts.unpaired?'match':'review';
    const report={schema:'boarddelta.bom-recheck/1',status,summary,notes,before,after,items};
    function query({index,scope='attention',ref,offset=0,limit=12}={}){
      need([...order,'attention','all'].includes(scope),'复验分类无效');
      need(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'分页无效');
      need(ref===undefined||typeof ref==='string'&&ref.trim(),'位号筛选无效');
      if(index!==undefined){
        const item=items[index];
        need(Number.isSafeInteger(index)&&item&&ref===undefined&&scope==='attention','请单独使用有效复验序号');
        const side=(run,n)=>{
          if(n===null)return null;
          const e=run.evidence(n,false);
          const {kind,alerts,diff,mentions,badQuantity}=e.item;
          return {index:n,kind,alerts,diff,mentions,badQuantity,location:e.location,source:run.report.source,
            records:e.records.slice(offset,offset+limit),total:e.records.length,nextOffset:offset+limit<e.records.length?offset+limit:null};
        };
        return {status,item,before:side(oldAudit,item.before),after:side(newAudit,item.after)};
      }
      const list=items.filter(t=>(ref===undefined||ref===t.ref)&&(scope==='all'||scope===t.kind||scope==='attention'&&t.kind!=='stable'));
      return {status,scope,offset,total:list.length,items:list.slice(offset,offset+limit),nextOffset:offset+limit<list.length?offset+limit:null};
    }
    return {report,query};
  }
  return {compare,labels};
})();
if(typeof module!=='undefined')module.exports=BoardBomRecheck;
