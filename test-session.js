'use strict';
const a=require('node:assert/strict'),join=require('./handoff'),rc=require('./receipt'),session=require('./handoff-session');
const kit=require('./kit-open'),k=kit(['--lot=YJ-042']).report,id=rc.id(k);
const parts=join.demo(k),prefs=new Map([[7,2],[5,2]]);
parts[0].name='甲班初填.xlsx';
parts[0].counts.set(4,6).set(5,9);
const patch={name:'甲班修订.xlsx',counts:new Map([...parts[0].counts].reverse()).set(4,7).set(6,0).set(7,6)};
const raw=session.save(k,id,parts,prefs);
if(process.argv[2]==='--sample'){
  const n=process.argv[3];
  if(n==='session')process.stdout.write(JSON.stringify(raw)+'\n');
  else{
    const r=rc.check(k,id,[...parts,patch][Number(n)-1].counts).report;
    process.stdout.write(n==='03'?JSON.stringify(r):require('./draft-xlsx').receipt(r));
  }
  return;
}
const json=JSON.stringify(raw),old=session.open(k,id,json);
a.deepEqual(old.prefs,prefs);a.deepEqual(old.parts,parts);
a.deepEqual(old.audit.report,join.build(k,id,parts,prefs).report);
a.equal(old.audit.report.summary.classes.conflict,1);
a.deepEqual(session.open({...k,picks:[...k.picks].reverse()},id,json).parts,parts);
const rev=session.revise(k,id,old.parts,old.prefs,1,patch);
a.deepEqual(rev.revision.summary,{changed:3,retained:1,cleared:1,newConflicts:1,resolved:1,remaining:2});
a.deepEqual(rev.revision.changes.map(x=>[x.line,x.from,x.to,x.previousSource,x.after]),[
  [4,6,7,null,'same'],[7,5,6,2,'conflict'],[6,null,0,null,'conflict']]);
a.deepEqual(rev.prefs,new Map([[5,2]]));
a.deepEqual(old.prefs,prefs);a.deepEqual(old.parts,parts);
a.equal(JSON.stringify(session.save(k,id,old.parts,old.prefs)),json);
a.equal(rev.audit.report.summary.canApply,false);
const redo=session.open(k,id,JSON.stringify(session.save(k,id,rev.parts,rev.prefs)));
a.deepEqual(redo.audit.report,rev.audit.report);
a.equal(session.revise(k,id,rev.parts,rev.prefs,1,patch).revision.summary.changed,0);
const done=join.build(k,id,rev.parts,new Map(rev.prefs).set(6,2).set(7,2));
a.equal(done.report.summary.capacity,6);a.equal(done.report.summary.total,54);
const query=require('./tools').handoff({report:{...rev.audit.report,revision:rev.revision}});
a.equal(query('boarddelta_summary',{}).revision.summary.retained,1);
a.equal(query('boarddelta_handoff',{scope:'revision',limit:2}).nextOffset,2);
a.equal(query('boarddelta_handoff',{scope:'revision',offset:2}).items[0].to,0);
a.equal(query('boarddelta_handoff',{scope:'revision',location:'B02'}).items[0].previousSource,2);
a.throws(()=>query('boarddelta_handoff',{scope:'revision',limit:51}));
a.throws(()=>session.open(k,id,json.replace('甲班','丙班')),/校验失败/);
a.throws(()=>session.open(k,id,'{}'));
a.throws(()=>session.checkSize(16777217));
a.throws(()=>session.open(k,'0'.repeat(64),json),/计划/);
a.throws(()=>session.open({...k,lot:'other'},id,json),/批次/);
a.throws(()=>session.revise(k,id,parts,prefs,3,patch));
a.throws(()=>session.revise(k,id,parts,prefs,1,{name:'x',counts:new Map([...patch.counts].slice(1))}));
for(const edit of [
  o=>o.lines[0]=3,o=>o.lines.pop(),o=>o.decisions.push([5,1]),o=>o.decisions.push([999,2]),
  o=>o.decisions.push([2,1]),o=>o.decisions[0][1]=9,o=>o.sources[0].values.pop(),
  o=>o.sources.length=1,o=>o.sources[0].values[0]='4',o=>o.sources[0].values[0]=1e9,
  o=>o.sources[0].name='a/b',o=>o.sources[0].values[1]=-1,o=>o.sources[0].values[3]=null,
  o=>o.schema='wrong',o=>o.summary={},o=>o.sources[1].ignored=true]){
  const o=JSON.parse(json);delete o.checksum;edit(o);
  const rec={value:o};require('./digest').sign([rec]);
  a.throws(()=>session.open(k,id,JSON.stringify({...o,checksum:rec.hash})),JSON.stringify(o));
}
const vals=[null,0,5,7];let tries=0;
for(const x of vals)for(const y of vals)for(const z of vals){
  const trio=[x,y,z].map((v,i)=>({name:'班组'+i,counts:new Map(parts[0].counts).set(7,v)}));
  const row=join.build(k,id,trio).report.rows.find(t=>t.line===7);
  const ids=[null,...(row.kind==='conflict'?row.choices.flatMap(c=>c.ids):[])];
  for(const chosen of ids)for(const [i,t] of trio.entries())for(const v of vals){
    const p=chosen?new Map([[7,chosen]]):new Map();
    const update={name:'修订',counts:new Map(t.counts).set(7,v)};
    const result=session.revise(k,id,trio,p,i+1,update);
    const expected=t.counts.get(7)===v?p:new Map();
    a.deepEqual(result.prefs,expected);
    a.deepEqual(result.audit.report,join.build(k,id,trio.map((s,j)=>j===i?update:s),expected).report);
    tries++;
  }
}
console.log('ok session: '+tries+' three-source revisions, partial resume, invalid selections, checksum, wrong lot, MCP paging, explicit zero, preserved originals');
