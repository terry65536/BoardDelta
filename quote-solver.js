'use strict';
// Monetary input is decimal text. Round the extended whole-line price to fen,
// then add a single fixed freight charge for each distinct vendor.
const BoardQuoteSolver=(()=>{
  const table=typeof module==='undefined'?BoardBomTable:require('./bom-table');
  const ok=(v,m)=>{if(!v)throw Error(m)};
  const header=['料号','供应商','起订量','包装倍数','可供件数','到货天数','运费元','阶梯起点','单价元'];
  const number=(s,low,high,label)=>{
    ok(/^(0|[1-9]\d*)$/.test(s)&&+s>=low&&+s<=high,label+'须为 '+low+' 到 '+high+' 的整数');return +s;
  };
  function decimal(v,digits,max,label){
    ok(typeof v==='string'&&/^(0|[1-9]\d*)(\.\d+)?$/.test(v),label+'须为非负十进制金额');
    const [whole,dec='']=v.split('.');
    const n=Number(whole+dec.padEnd(digits,'0'));
    ok(dec.length<=digits&&Number.isSafeInteger(n)&&n<=max,label+'超出金额范围或多于 '+digits+' 位小数');
    return n;
  }
  function parse(raw){
    ok(typeof raw==='string'&&new TextEncoder().encode(raw).length<=524288,'报价文本须小于等于 512 KiB');
    if(!raw.trim())return [];
    const tab=table.parse({name:raw.split('\n')[0].includes('\t')?'quote.tsv':'quote.csv',raw});
    ok(tab.headers.length===header.length&&tab.headers.every((v,i)=>v===header[i]),'报价表头不符，请按模板列顺序填写');
    ok(tab.rows.length<=500,'最多支持 500 行阶梯报价');
    const offers=new Map(),vendors=new Map();
    for(const {cells,line} of tab.rows){
      const [sku,vendor,min,pack,stock,days,fee,start,price]=cells,p='报价 L'+line+' ';
      ok([sku,vendor].every(x=>x&&x.length<=160&&!/[\x00-\x1f\x7f]/.test(x)),p+'料号或供应商无效');
      const current={sku,vendor,min:number(min,1,999999999,p+'起订量'),pack:number(pack,1,999999999,p+'包装倍数'),
        stock:number(stock,0,999999999,p+'可供件数'),days:number(days,0,3650,p+'到货天数'),
        fee:decimal(fee,2,99999999,p+'运费')};
      if(!vendors.has(vendor))vendors.set(vendor,current.fee);
      ok(vendors.get(vendor)===current.fee,p+'同一供应商的整单运费须一致');
      ok(vendors.size<=14,'最多支持 14 家供应商');
      const key=JSON.stringify([sku,vendor]);
      if(!offers.has(key))offers.set(key,{...current,tiers:[]});
      const offer=offers.get(key);
      ok(Object.keys(current).every(k=>current[k]===offer[k]),p+'同一供应商同一料号的起订、包装、库存或天数不一致');
      offer.tiers.push({line,start:number(start,1,999999999,p+'阶梯起点'),price:decimal(price,4,99999999,p+'单价')});
    }
    for(const offer of offers.values()){
      offer.tiers.sort((a,b)=>a.start-b.start);
      for(const [i,t] of offer.tiers.entries()){
        const prev=offer.tiers[i-1];
        ok(i?prev.start<t.start&&prev.price>=t.price:t.start===1,'报价 L'+t.line+' 阶梯须从 1 开始，起点不重复，单价不能递增');
      }
    }
    return [...offers.values()];
  }
  const lineCost=(price,q)=>Number((BigInt(price)*BigInt(q)+50n)/100n);
  // Each tier has a constant all-units price. Its first valid multiple is
  // cheapest in that tier, even if a later tier beats the minimum pack.
  function lineFor(offer,need,minimumOnly=false){
    const {sku,vendor,min,pack,stock,days,fee,tiers}=offer;
    let best=null;
    for(const [i,t] of tiers.entries()){
      const buy=Math.ceil(Math.max(min,need,t.start)/pack)*pack;
      if(buy>stock||buy>=(tiers[i+1]?.start??Infinity))continue;
      if(minimumOnly&&buy!==Math.ceil(Math.max(min,need)/pack)*pack)continue;
      const cost=lineCost(t.price,buy);
      if(!best||cost<best.cost)best={sku,vendor,min,pack,stock,days,fee,...t,need,buy,excess:buy-need,cost};
    }
    return best;
  }
  const rank=(a,b)=>a.total-b.total||a.days-b.days||a.buy-b.buy||a.vendors-b.vendors||a.choice-b.choice;
  function solve(source,offers,{deadline=null,budget=null,minimumOnly=false}={}){
    ok(typeof minimumOnly==='boolean','仅最小包装设置须为布尔值');
    ok(deadline===null||Number.isSafeInteger(deadline)&&deadline>=0&&deadline<=3650,'到货期限须为 0 至 3650 的整数或留空');
    const cents=budget===null?null:decimal(budget,2,9000000000000000,'预算');
    const ids=new Map(),catalog=new Map();
    for(const offer of offers){
      if(!ids.has(offer.vendor))ids.set(offer.vendor,1<<ids.size);
      if(!catalog.has(offer.sku))catalog.set(offer.sku,[]);
      catalog.get(offer.sku).push(offer);
    }
    const init={choice:0,days:0,mask:0,buy:0,goods:0,freight:0,total:0,vendors:0,items:[]};
    const routes=[],incomplete=[],requests=[];
    let steps=0;
    const cases=source.summary.met?[{id:0,add:[]}]:source.choices;
    for(const {id,add} of cases){
      const missing=[],sets=[];
      for(const [sku,need] of add){
        const quotes=catalog.get(sku)||[],lines=quotes.map(t=>lineFor(t,need,minimumOnly)).filter(Boolean);
        const issue=lines.length?'':quotes.length?'整包或库存不足':'缺少报价';
        if(issue)missing.push({choice:id,sku,need,issue});
        requests.push({choice:id,sku,need,offers:quotes.length,valid:lines.length,issue});
        sets.push(lines);
      }
      if(missing.length){incomplete.push(...missing);continue}
      // For each prefix retain its best plan for (already charged vendors,
      // latest arrival). Future freight and arrival depend only on this pair.
      let states=[{...init,choice:id}];
      for(const lines of sets){
        const next=new Map();
        steps+=states.length*lines.length;
        ok(steps<=400000,'供应商组合过多，请减少报价。未返回近似解');
        for(const a of states)for(const t of lines){
          const bit=ids.get(t.vendor),first=!(a.mask&bit),charge=first?t.fee:0;
          const days=Math.max(t.days,a.days),mask=a.mask|bit,key=days*16384+mask;
          const b={choice:id,days,mask,buy:a.buy+t.buy,goods:a.goods+t.cost,freight:a.freight+charge,
            total:a.total+t.cost+charge,vendors:a.vendors+Number(first)};
          if(!next.has(key)||rank(b,next.get(key))<0)next.set(key,{...b,items:[...a.items,{...t,charge}]});
        }
        ok(next.size<=30000,'有效组合过多，请缩小报价范围');
        states=Array.from(next.values());
      }
      const perDay=new Map();
      for(const a of states)if(!perDay.has(a.days)||rank(a,perDay.get(a.days))<0)perDay.set(a.days,a);
      let low=Infinity;
      for(const {mask,...a} of [...perDay.values()].sort((a,b)=>a.days-b.days)){
        if(a.total>=low)continue;
        low=a.total;routes.push(a);
        ok(routes.length<=2000,'候选清单过长，请减少供应商或补料选项');
      }
    }
    routes.sort((a,b)=>a.days-b.days||rank(a,b));
    let low=Infinity;
    for(const [i,t] of routes.entries()){
      t.id=i+1;t.frontier=t.total<low;low=Math.min(low,t.total);
      t.late=deadline===null?0:Math.max(0,t.days-deadline);
      t.over=cents===null?0:Math.max(0,t.total-cents);
    }
    const best=routes.filter(t=>!t.late&&!t.over).sort(rank)[0];
    const timely=routes.filter(t=>!t.late).sort(rank)[0],affordable=routes.find(t=>!t.over);
    const reason=best?source.summary.met?'covered':'ok':!cases.length?'blocked':!routes.length?'missing':
      timely&&affordable?'conflict':timely?'budget':affordable?'deadline':'both';
    return {reason,deadline,cents,selected:best?.id??null,byTime:timely?.id??null,byBudget:affordable?.id??null,
      routes,requests,incomplete};
  }
  return {header,parse,lineFor,solve};
})();
if(typeof module!=='undefined')module.exports=BoardQuoteSolver;
