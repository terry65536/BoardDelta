'use strict';
// Pure simulation on a known kit + freshly validated receipt. Never writes inventory.
const BoardRecovery=(()=>{
  const receipt=typeof module==='undefined'?BoardReceipt:require('./receipt');
  const math=typeof module==='undefined'?BoardKit:require('./kit');
  const ok=(v,m)=>{if(!v)throw Error(m)};
  const reasons={uncounted:'少领待复点',verified:'已复点',other:'未领库位',normal:'按量领用',extra:'多领库位',unnamed:'未标库位'};
  function example(k){return receipt.example(k).set(2,8)}
  function plan(k,r,recounts=new Map()){
    ok(k?.status==='ready'&&r?.schema==='boarddelta.receipt/1'&&r.summary.boards===k.summary.pick,'请先核实本次领料计划');
    const s=r.summary,blocked=!!(s.counts.pending||s.counts.conflict),groups=[],lines=[],verified=[];
    const summary={state:blocked?'blocked':'balanced',boards:s.boards,current:s.capacity,projected:null,
      planned:s.planned,actual:s.counted,pending:s.counts.pending,conflicts:s.counts.conflict,
      paired:null,topUp:null,returnQty:null,hold:null,unresolved:null,checked:0};
    if(!blocked){
      const byLine=new Map(r.items.map(x=>[x.line,x]));
      ok(byLine.size===k.picks.length&&k.picks.every(p=>{
        const x=byLine.get(p.line);
        return x&&x.take===p.take&&x.available===p.available&&x.sku===p.sku&&x.location===p.location;
      }),'实领与领料明细不匹配');
      Object.assign(summary,{paired:0,topUp:0,returnQty:0,hold:0,unresolved:0,projected:s.boards});
      for(const g of r.groups){
        const {index,sku,mpn,planned,counted:actual,short,extra}=g;
        const paired=Math.min(short,extra);
        let pairShort=paired,pairExtra=paired,need=short-paired,returnQty=0,hold=0;
        const bins=k.stock.items[index].sources.map(src=>{
          const x=byLine.get(src.line),kind=x?.kind||'unused',take=x?.take??0,got=x?.actual??0;
          const book=src.available-got;
          ok(book>=0&&Number.isSafeInteger(book),'库存余量无效');
          let matched=0,back=0,manual=0;
          if(kind==='short'){matched=Math.min(take-got,pairShort);pairShort-=matched}
          if(kind==='extra'){
            matched=Math.min(got-take,pairExtra);pairExtra-=matched;
            if(src.location)back=got-take-matched;
            else manual=got-take-matched;
            returnQty+=back;hold+=manual;
          }
          const recounted=recounts.has(src.line);
          const canCheck=kind==='short'&&!!src.location&&book>0;
          let verifiedQty=null;
          if(recounted){
            ok(canCheck,'L'+src.line+' 不是可复点的少领库位');
            const q=recounts.get(src.line);
            ok(Number.isSafeInteger(q)&&q>=0&&q<=book,'L'+src.line+' 复点可用余量须为 0 至 '+book+' 件的整数');
            verifiedQty=q;verified.push({line:src.line,actualAtCheck:got,remaining:q});
          }
          const reason=!src.location?'unnamed':kind==='short'?(recounted?'verified':'uncounted'):
            kind==='extra'?'extra':kind==='unused'?'other':'normal';
          const usable=reason==='other'||reason==='normal'?book:(verifiedQty??0);
          return {index,sku,mpn,line:src.line,location:src.location,kind,take,actual:got,available:src.available,
            book,canCheck,verifiedQty,reason,usable,paired:matched,topUp:0,returnQty:back,hold:manual};
        });
        // Do not use incoming returns. Prioritize untouched locations, then exact and recounted ones.
        for(const reason of ['other','normal','verified']){
          for(const t of bins)if(t.reason===reason&&need>0){
            t.topUp=Math.min(need,t.usable);need-=t.topUp;
          }
        }
        const topUp=short-paired-need,projected=actual+topUp-returnQty;
        ok(pairShort===0&&pairExtra===0&&projected+need-hold===planned,'补退数量未平衡');
        const capacity=math.limit(g.perBoard,projected,s.boards,k.stock.draft.batch.basisPoints);
        groups.push({index,sku,mpn,planned,actual,short,extra,paired,topUp,returnQty,hold,unresolved:need,
          projected,capacity,changed:!!(short||extra)});
        for(const t of bins)lines.push(t);
        summary.projected=Math.min(summary.projected,capacity);
        summary.unresolved+=need;summary.paired+=paired;summary.topUp+=topUp;summary.returnQty+=returnQty;summary.hold+=hold;
      }
      summary.checked=verified.length;
      if(s.short||s.extra)summary.state=summary.unresolved||summary.hold?'partial':'proposed';
    }
    ok(verified.length===recounts.size,'复点行不属于可复点的当前计划');
    const status=summary.state==='balanced'?'match':'review';
    const report={schema:'boarddelta.recovery/1',status,summary,receipt:r,verified,groups,lines};
    function query({scope='attention',sku,location,offset=0,limit=12}={}){
      const tests={groups:()=>true,attention:x=>x.changed,lines:()=>true,topup:x=>x.topUp>0,returns:x=>x.returnQty>0,
        paired:x=>x.paired>0,recount:x=>x.canCheck,hold:x=>x.hold>0};
      ok(typeof scope==='string'&&Object.hasOwn(tests,scope),'补退分类无效');
      ok(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'分页无效');
      const grouped=scope==='groups'||scope==='attention';
      ok(sku===undefined||typeof sku==='string'&&sku.trim(),'料号筛选无效');
      ok(location===undefined||!grouped&&typeof location==='string'&&location.trim(),'库位筛选无效');
      const rows=(grouped?groups:lines).filter(x=>tests[scope](x)&&(sku===undefined||x.sku===sku)&&(location===undefined||x.location===location));
      return {status,state:summary.state,scope,total:rows.length,offset,items:rows.slice(offset,offset+limit),
        nextOffset:offset+limit<rows.length?offset+limit:null};
    }
    return {report,query};
  }
  function restore(k,key,raw){
    let doc;
    try{doc=JSON.parse(raw.replace(/^\uFEFF/,''))}catch{throw Error('实领或补退 JSON 无法解析')}
    const saved=doc?.schema==='boarddelta.recovery/1';
    const counts=receipt.fromJSON(k,key,saved?JSON.stringify(doc.receipt??null):raw);
    const checks=new Map();
    if(saved){
      ok(Array.isArray(doc.verified)&&doc.verified.length<=k.picks.length,'复点列表无效');
      for(const v of doc.verified){
        ok(Number.isSafeInteger(v?.line)&&!checks.has(v.line),'复点行无效或重复');
        ok(counts.has(v.line)&&counts.get(v.line)===v.actualAtCheck,'L'+v.line+' 实领数量与复点时不一致，请先核实再复点');
        checks.set(v.line,v.remaining);
      }
      plan(k,receipt.check(k,key,counts).report,checks);
    }
    return {counts,checks,saved};
  }
  return {plan,restore,example,reasons};
})();
if(typeof module!=='undefined')module.exports=BoardRecovery;
