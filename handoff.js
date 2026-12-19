'use strict';
// Compare independent reports of the same measured quantity, never add them.
const BoardHandoff=(()=>{
  const rc=typeof module==='undefined'?BoardReceipt:require('./receipt');
  const labels={conflict:'待选择',pending:'未填',selected:'已选择',same:'多份一致',single:'单份填报'};
  const ok=(v,m)=>{if(!v)throw Error(m)};
  const exampleLot='YJ-042';
  function demo(k){
    const shifts=[{name:'甲班.xlsx',counts:new Map()},{name:'乙班.xlsx',counts:new Map()}];
    for(const p of k.picks){
      shifts[0].counts.set(p.line,[2,3,5,7].includes(p.line)?(p.line===7?5:p.take):null);
      shifts[1].counts.set(p.line,[4,5,6,7,8].includes(p.line)?p.take:null);
    }
    return shifts;
  }
  function limits(files,includeHere=false){
    ok(files.length+(includeHere?1:0)>=2&&files.length+(includeHere?1:0)<=12,'请合并 2 到 12 份记录，含当前已填记录');
    let total=0;
    for(const f of files){
      ok(/\.(xlsx|json)$/i.test(f.name),'只接受实领 XLSX 或 JSON');
      rc.checkSize(f.name,f.size);total+=f.size;
    }
    ok(total<=67108864,'回填文件合计不能超过 64 MiB');
  }
  function build(k,planId,parts,prefs=new Map()){
    ok(k.status==='ready'&&parts.length>=2&&parts.length<=12,'请先准备同一计划的 2 至 12 份实领记录');
    const sources=parts.map((f,i)=>{
      ok(f.counts.size===k.picks.length,'交接记录不完整，请保留全部原始行');
      return {id:i+1,name:f.name,filled:0};
    });
    const counts=new Map(),classes={conflict:0,pending:0,selected:0,same:0,single:0};
    const rows=k.picks.map(p=>{
      const pool=new Map();
      for(const src of sources){
        const v=rc.qty(parts[src.id-1].counts.get(p.line));
        if(v===null)continue;
        src.filled++;
        if(!pool.has(v))pool.set(v,[]);
        pool.get(v).push(src.id);
      }
      const choices=[...pool.entries()].map(([value,ids])=>({value,ids}));
      const selected=prefs.get(p.line)??null;
      const chosen=choices.find(c=>c.ids.includes(selected));
      if(prefs.has(p.line))ok(choices.length>1&&chosen,'L'+p.line+' 并非冲突行或所选来源没有填报');
      const kind=chosen?'selected':choices.length>1?'conflict':!choices.length?'pending':choices[0].ids.length>1?'same':'single';
      const actual=chosen?chosen.value:choices.length===1?choices[0].value:null;
      classes[kind]++;counts.set(p.line,actual);
      return {line:p.line,location:p.location,sku:p.sku,mpn:p.mpn,take:p.take,available:p.available,kind,choices,selected,actual};
    });
    ok(classes.selected===prefs.size,'选择包含计划外库存行');
    const receipt=rc.check(k,planId,counts).report;
    const summary={files:sources.length,lines:rows.length,classes,canApply:!classes.conflict,
      confirmed:receipt.summary.entered,total:receipt.summary.counted,capacity:receipt.summary.capacity,
      overAvailable:receipt.summary.counts.conflict};
    const status=receipt.status;
    const report={schema:'boarddelta.handoff/1',lot:k.lot||null,planId,status,sources,summary,rows,receipt};
    function query({scope='all',sku,location,offset=0,limit=12}={}){
      ok(['all','attention',...Object.keys(labels)].includes(scope),'交接分类无效');
      ok(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'分页无效');
      ok(sku===undefined||typeof sku==='string'&&sku.trim(),'料号无效');
      ok(location===undefined||typeof location==='string'&&location.trim(),'库位无效');
      const view=rows.filter(x=>(sku===undefined||x.sku===sku)&&(location===undefined||x.location===location)&&
        (scope==='all'||x.kind===scope||scope==='attention'&&(x.actual!==x.take||x.kind==='selected')));
      return {status,scope,total:view.length,offset,items:view.slice(offset,offset+limit),nextOffset:offset+limit<view.length?offset+limit:null};
    }
    return {report,counts,query};
  }
  return {exampleLot,demo,build,limits,labels};
})();
if(typeof module!=='undefined')module.exports=BoardHandoff;
