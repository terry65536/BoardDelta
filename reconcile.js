'use strict';
// Compare two independent full snapshots. Agreement on final quantities
// cannot attest to how stock moved, who handled it or when.
const BoardReconcile=(()=>{
  const browser=typeof module==='undefined',dp=browser?BoardDispatch:require('./dispatch');
  const dig=browser?BoardDigest:require('./digest');
  const ok=(v,msg)=>{if(!v)throw Error(msg)};
  const labels={pending:'待实点',over:'超可用',review:'需核对',match:'与试算相符'};
  const kinds={pending:'未实点',short:'少于试算',extra:'多于试算',equal:'相符'};
  function ready(r){
    return !!(r&&!r.summary.blocked&&(r.shelf?r.shelf.summary.feasible&&r.shelf.steps.length:
      r.summary.verified!==null&&r.verifiedMoves.length));
  }
  function prepare(q,audit,r){
    ok(ready(r),'请先得到包含调剂或补领步骤的可行复点方案');
    const orig=audit.report;
    ok(r.planId===orig.planId&&!orig.summary.pending&&!orig.summary.over,'原实领与试算方案不一致');
    const planned=r.shelf?r.shelf.steps:r.verifiedMoves;
    const counts=new Map(orig.rows.map(t=>[dp.key(t),t.actual]));
    const shelf=new Map((r.shelf?.rows||[]).map(t=>[t.line,t.verified]));
    const links=new Map();
    function apply(k,pre,post,step){
      ok(counts.has(k)&&counts.get(k)===pre&&Number.isSafeInteger(post)&&post>=0,'试算前后件数无法接续');
      counts.set(k,post);
      if(!links.has(k))links.set(k,[]);
      links.get(k).push(step);
    }
    let issued=0;
    const steps=planned.map((t,i)=>{
      const {line,sku,from,to,qty,fromBefore,fromAfter,toBefore,toAfter}=t,step=i+1;
      ok(qty>0&&fromAfter===fromBefore-qty&&toAfter===toBefore+qty,'试算步骤件数不守恒');
      if(t.kind==='shelf'){
        ok(shelf.get(line)===fromBefore&&fromAfter>=0,'仓余与补领步骤不符');
        shelf.set(line,fromAfter);issued+=qty;
      }else apply(dp.key({lot:from,line}),fromBefore,fromAfter,step);
      apply(dp.key({lot:to,line}),toBefore,toAfter,step);
      return {step,kind:t.kind||'transfer',line,sku,from,to,qty};
    });
    const expected=dp.check(q,r.planId,counts).report;
    ok(expected.summary.capacity===(r.shelf?r.shelf.summary.projected:r.summary.verified)&&
      expected.summary.counted===orig.summary.counted+issued,'重算的可配数或件数不符');
    const minimum=new Map((r.protection?.targets||[]).map(t=>[t.lot,t.minimum]));
    ok(expected.lots.every(t=>!minimum.has(t.lot)||t.capacity>=minimum.get(t.lot)),'重算未达到保底要求');
    const signature={value:{schema:'boarddelta.after-plan/1',original:dp.archive(orig),steps,
      strategy:r.strategy||'sequence',targets:[...minimum],donors:r.sources.map(t=>[t.lot,t.line,t.verified]),
      shelf:(r.shelf?.rows||[]).map(t=>[t.line,t.verified])}};
    return {q,orig,expected,counts,links,steps,minimum,signature};
  }
  function plan(...args){const p=prepare(...args);dig.sign([p.signature]);return p}
  async function webPlan(...args){const p=prepare(...args);await dig.webSign([p.signature]);return p}
  function example(p,name){
    ok(['wrong','spare','mixed','match','pending','over','blank'].includes(name),'复核演练无效');
    ok(p.counts.get('B:7')===2&&p.counts.get('D:7')===1&&p.minimum.get('B')===1,'仅限内置四批演练');
    if(name==='blank')return new Map();
    const map=new Map(p.counts);
    if(name==='wrong')map.set('B:7',1).set('D:7',2);
    if(name==='spare')map.set('A:7',3).set('B:7',1);
    if(name==='mixed')map.set('A:7',3).set('B:7',0).set('D:7',2);
    if(name==='pending')map.set('B:7',null);
    if(name==='over')map.set('D:7',3);
    return map;
  }
  function check(p,observed=new Map()){
    const {q,orig,expected,links,steps,minimum}=p;
    const after=dp.check(q,orig.planId,observed).report;
    const s=after.summary,all=!s.pending,valid=all&&!s.over;
    const perLine=new Map();
    let short=0,extra=0,differences=0;
    const rows=after.rows.map((t,i)=>{
      const target=expected.rows[i].actual,before=orig.rows[i].actual,count=t.actual;
      const diff=count===null?null:count-target;
      const kind=diff===null?'pending':diff<0?'short':diff>0?'extra':'equal';
      if(!perLine.has(t.line))perLine.set(t.line,{short:0,extra:0});
      if(diff){
        differences++;perLine.get(t.line)[kind]+=Math.abs(diff);
        if(diff<0)short-=diff;else extra+=diff;
      }
      const {lot,line,location,sku,mpn,take,available}=t;
      return {lot,line,location,sku,mpn,take,available,before,target,count,diff,kind,over:t.state==='over',steps:links.get(dp.key(t))||[]};
    });
    const bins=after.bins.map((t,i)=>{
      const {line,location,sku,available,pending}=t,{short,extra}=perLine.get(line);
      const target=expected.bins[i].counted,count=pending?null:t.counted;
      const diff=pending?null:count-target,over=t.state==='over';
      // Only flag a hidden offset when every observation on this line is present.
      const offsetQty=pending||over?null:Math.min(short,extra);
      return {line,location,sku,available,before:orig.bins[i].counted,target,count,diff,pending,over,short,extra,
        offsetQty,hidden:diff===0&&offsetQty>0};
    });
    const lots=after.lots.filter(j=>j.pick).map(j=>{
      const i=j.priority-1;
      ok(orig.lots[i].lot===j.lot,'批次顺序异常');
      const min=minimum.get(j.lot)??null;
      const floor=min===null?'none':j.capacity===null?'unknown':j.capacity<min?'miss':'met';
      return {lot:j.lot,pick:j.pick,before:orig.lots[i].capacity,target:expected.lots[i].capacity,
        count:j.capacity,minimum:min,floor,limiter:j.limiter?.sku??null};
    });
    const summary={before:orig.summary.counted,target:expected.summary.counted,count:all?s.counted:null,entered:s.entered,lines:s.lines,
      boardsBefore:orig.summary.capacity,boardsTarget:expected.summary.capacity,boardsCount:s.capacity,
      pending:s.pending,over:s.over,differences,short,extra,hidden:bins.filter(b=>b.hidden).length,
      floorCount:minimum.size,floorMiss:lots.filter(t=>t.floor==='miss').length,floorUnknown:lots.filter(t=>t.floor==='unknown').length,
      sameTotal:all?s.counted===expected.summary.counted:null,sameCapacity:valid?s.capacity===expected.summary.capacity:null};
    const status=s.over?'over':!all?'pending':differences?'review':'match';
    const report={schema:'boarddelta.reconcile/1',planId:orig.planId,proposalId:p.signature.hash,board:orig.board,
      batch:orig.batch,status,summary,lots,bins,rows,steps};
    function query({scope='attention',lot,sku,line,offset=0,limit=12}={}){
      ok(['attention','rows','bins','hidden','lots','steps'].includes(scope),'复核分类无效');
      ok(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>0&&limit<=50,'分页无效');
      ok(lot===undefined||!['bins','hidden'].includes(scope)&&lots.some(j=>j.lot===lot),'请在明细、步骤或批次中指定有效批次');
      ok(sku===undefined||scope!=='lots'&&typeof sku==='string'&&sku.trim(),'无效料号筛选');
      ok(line===undefined||scope!=='lots'&&Number.isSafeInteger(line)&&line>0,'无效原行筛选');
      const list=({attention:rows,rows,bins,hidden:bins,lots,steps})[scope].filter(t=>
        (scope!=='attention'||t.kind!=='equal'||t.over)&&(scope!=='hidden'||t.hidden)&&
        (lot===undefined||t.lot===lot||t.from===lot||t.to===lot)&&(line===undefined||t.line===line)&&(sku===undefined||t.sku===sku));
      return {scope,status,total:list.length,offset,items:list.slice(offset,offset+limit),nextOffset:offset+limit<list.length?offset+limit:null};
    }
    return {report,query};
  }
  function archive(r){
    return {schema:'boarddelta.after-input/1',planId:r.planId,proposalId:r.proposalId,entries:r.rows.map(t=>[t.lot,t.line,t.count])};
  }
  function fromJSON(p,text){
    let obj;
    try{obj=JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw Error('复核回填 JSON 无法解析')}
    ok(obj?.schema==='boarddelta.after-input/1','请导入调剂后复核回填 JSON');
    ok(obj.proposalId===p.signature.hash,'复核校验码不符，请核对原实领、复点和试算步骤');
    return dp.fromJSON(p.q,p.orig.planId,JSON.stringify({...obj,schema:'boarddelta.dispatch-input/1'}));
  }
  function fromSheet(p,sheet){return dp.fromSheet(p.q,p.orig.planId,sheet,p.signature.hash)}
  return {ready,labels,kinds,plan,webPlan,example,check,archive,fromJSON,fromSheet};
})();
if(typeof module!=='undefined')module.exports=BoardReconcile;
