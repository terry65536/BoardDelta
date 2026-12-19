'use strict';
// An archive stores observations and choices only. Always rebuild from the current kit.
const BoardHandoffSession=(()=>{
  const browser=typeof module==='undefined';
  const hand=browser?BoardHandoff:require('./handoff');
  const dig=browser?BoardDigest:require('./digest');
  const receipt=browser?BoardReceipt:require('./receipt');
  const schema='boarddelta.handoff-session/1';
  function check(ok,message){if(!ok)throw Error(message)}
  const shape=(o,keys)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&
    Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
  function checkSize(size){check(size>0&&size<=16777216,'交接存档须为非空且不超过 16 MiB 的 JSON')}
  function sourceName(n){
    check(typeof n==='string'&&n.trim()&&n.length<=512&&!/[\u0000-\u001f\u007f/\\]/.test(n),'来源名称无效');
    return n;
  }
  function data(k,key,parts,prefs){
    const lines=k.picks.map(p=>p.line).sort((a,b)=>a-b);
    const sources=parts.map(p=>({name:sourceName(p.name),values:lines.map(line=>receipt.qty(p.counts.get(line)))}));
    const decisions=[...prefs].sort((a,b)=>a[0]-b[0]);
    return {schema,planId:key,lot:k.lot||null,lines,sources,decisions};
  }
  function save(k,key,parts,prefs=new Map()){
    hand.build(k,key,parts,prefs);
    const rec={value:data(k,key,parts,prefs)};
    dig.sign([rec]);return {...rec.value,checksum:rec.hash};
  }
  async function webSave(k,key,parts,prefs=new Map()){
    hand.build(k,key,parts,prefs);
    const rec={value:data(k,key,parts,prefs)};
    await dig.webSign([rec]);return {...rec.value,checksum:rec.hash};
  }
  function parse(k,key,text){
    checkSize(new TextEncoder().encode(text).length);
    let obj;
    try{obj=JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw Error('无法解析交接存档 JSON')}
    check(shape(obj,['schema','lot','planId','lines','sources','decisions','checksum'])&&obj.schema===schema,'请选择“保存交接进度”导出的 JSON');
    check(obj.lot===(k.lot||null),'交接存档批次号不一致');
    check(obj.planId===key,'交接存档与当前计划不一致');
    const {sources,lines,decisions,checksum,...head}=obj;
    const expected=k.picks.map(p=>p.line).sort((a,b)=>a-b);
    check(Array.isArray(lines)&&lines.length===expected.length&&lines.every((l,i)=>l===expected[i]),'存档库存行缺失、顺序错误或重复');
    check(Array.isArray(sources)&&sources.length>=2&&sources.length<=12,'存档须有 2 至 12 份来源');
    for(const s of sources){
      check(shape(s,['name','values'])&&Array.isArray(s.values)&&s.values.length===lines.length,'存档来源缺少完整数量列');
      sourceName(s.name);
      check(s.values.every(v=>v===null||Number.isSafeInteger(v)&&v>=0&&v<=999999999),'存档数量须为非负整数或空值');
    }
    check(Array.isArray(decisions)&&decisions.length<=lines.length,'存档选择无效');
    const prefs=new Map();
    for(const d of decisions){
      check(Array.isArray(d)&&d.length===2&&Number.isSafeInteger(d[0])&&!prefs.has(d[0])&&
        Number.isInteger(d[1])&&d[1]>=1&&d[1]<=sources.length,'选择重复或来源编号无效');
      prefs.set(d[0],d[1]);
    }
    check(typeof checksum==='string'&&/^[a-f0-9]{64}$/.test(checksum),'交接存档缺少校验码');
    return {rec:{value:{...head,lines,sources,decisions}},checksum,prefs};
  }
  function unpack(k,key,{rec,checksum,prefs}){
    check(rec.hash===checksum,'存档校验失败，文件可能被改动');
    const {lines,sources}=rec.value;
    const parts=sources.map(s=>({name:s.name,counts:new Map(lines.map((l,i)=>[l,s.values[i]]))}));
    return {parts,prefs,audit:hand.build(k,key,parts,prefs)};
  }
  function open(k,key,text){
    const parsed=parse(k,key,text);
    dig.sign([parsed.rec]);return unpack(k,key,parsed);
  }
  async function webOpen(k,key,text){
    const parsed=parse(k,key,text);
    await dig.webSign([parsed.rec]);return unpack(k,key,parsed);
  }
  // An edit to any contributing source reopens that row even if it was not selected.
  function revise(k,key,parts,prefs,source,patch){
    check(Number.isInteger(source)&&source>=1&&source<=parts.length,'待替换的来源编号无效');
    const old=parts[source-1],next=parts.slice(),keep=new Map(prefs);
    const before=hand.build(k,key,parts,prefs).report;
    next[source-1]={name:sourceName(patch.name),counts:patch.counts};
    const changes=[];
    for(const row of before.rows){
      const {line,location,sku,selected,kind}=row;
      const from=receipt.qty(old.counts.get(line)),to=receipt.qty(patch.counts.get(line));
      if(from===to)continue;
      keep.delete(line);
      changes.push({line,location,sku,from,to,previousSource:selected,before:kind});
    }
    const audit=hand.build(k,key,next,keep),byLine=new Map(audit.report.rows.map(x=>[x.line,x]));
    const summary={changed:changes.length,retained:keep.size,cleared:prefs.size-keep.size,newConflicts:0,
      resolved:0,remaining:audit.report.summary.classes.conflict};
    for(const c of changes){
      const row=byLine.get(c.line);
      c.after=row.kind;c.actual=row.actual;
      const disputed=c.before==='conflict'||c.before==='selected';
      if(!disputed&&row.kind==='conflict')summary.newConflicts++;
      if(disputed&&row.kind!=='conflict')summary.resolved++;
    }
    const revision={schema:'boarddelta.handoff-revision/1',planId:key,lot:k.lot||null,source,
      previousName:old.name,name:patch.name,summary,changes};
    return {parts:next,prefs:keep,audit,revision};
  }
  return {save,webSave,open,webOpen,revise,checkSize};
})();
if(typeof module!=='undefined')module.exports=BoardHandoffSession;
