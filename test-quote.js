'use strict';
const calc=require('./quote-solver'),assert=require('node:assert/strict');
let seed=78331;
function rand(n){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return Math.floor(n*seed/4294967296);
}
// Enumerate every sellable quantity and supplier combination in a tiny market.
// Neither quote rounding nor the DP cache is shared with the production solver.
function reference(src,offers,days,budget,mini){
  const plans=[];
  for(const {add,id} of src.choices){
    function step(i,chosen){
      if(i===add.length){
        const vendors=new Map(chosen.map(t=>[t.vendor,t.fee]));
        plans.push({choice:id,days:Math.max(...chosen.map(t=>t.days)),
          total:chosen.reduce((s,t)=>s+t.money,0)+[...vendors.values()].reduce((a,b)=>a+b,0),
          buy:chosen.reduce((s,t)=>s+t.buy,0),vendors:vendors.size});
        return;
      }
      const [sku,n]=add[i];
      for(const o of offers.filter(t=>t.sku===sku)){
        for(let q=1;q<=o.stock;q++){
          if(q<o.min||q<n||q%o.pack)continue;
          const price=o.tiers.filter(t=>t.start<=q).at(-1).price;
          const money=Math.floor((price*q+50)/100);
          step(i+1,[...chosen,{vendor:o.vendor,fee:o.fee,money,buy:q,days:o.days}]);
          if(mini)break;
        }
      }
    }
    step(0,[]);
  }
  const ordered=plans.sort((a,b)=>a.total-b.total||a.days-b.days||a.buy-b.buy||a.vendors-b.vendors||a.choice-b.choice);
  const result=ordered.find(t=>t.days<=days&&t.total<=budget);
  const speeds=new Map();
  for(const t of ordered)if(!speeds.has(t.days))speeds.set(t.days,t.total);
  const frontier=[...speeds].filter(([d,c])=>![...speeds].some(([x,y])=>x<d&&y<=c)).sort((a,b)=>a[0]-b[0]);
  return {result,frontier};
}
let success=0,incomplete=0,tiered=0,shared=0;
for(let i=0;i<1500;i++){
  const offers=[],days=rand(7),budget=rand(1800),mini=rand(3)===0;
  const sku=['R','C','P'].slice(0,1+rand(3));
  for(let k=0;k<3;k++){
    const fee=rand(400);
    for(const key of sku){
      const price=rand(18000);
      offers.push({sku:key,vendor:'V'+k,days:rand(6),min:1+rand(4),pack:1+rand(3),stock:rand(10),fee,
        tiers:[{line:1,start:1,price},{line:2,start:4+rand(3),price:rand(price+1)}]});
    }
  }
  const src={summary:{met:false},choices:[1,2].map(id=>({id,add:sku.map(k=>[k,1+rand(6)])}))};
  const expected=reference(src,offers,days,budget,mini);
  const actual=calc.solve(src,offers,{deadline:days,budget:(budget/100).toFixed(2),minimumOnly:mini});
  const t=actual.routes.find(t=>t.id===actual.selected);
  assert.deepEqual(actual.routes.filter(t=>t.frontier).map(t=>[t.days,t.total]),expected.frontier);
  assert.equal(!!t,!!expected.result);
  if(actual.incomplete.length)incomplete++;
  if(t){
    for(const key of Object.keys(expected.result))assert.equal(t[key],expected.result[key]);
    assert.equal(t.total,t.items.reduce((n,v)=>n+v.cost+v.charge,0));
    success++;if(t.items.some(l=>l.start>1))tiered++;if(t.vendors<t.items.length)shared++;
  }
}
assert(success>250&&incomplete>70&&tiered>30&&shared>20);
console.log('ok quote exhaustive: 1500 markets,',success,'selected,',incomplete,'partial availability,',tiered,'tiered,',shared,'shared freight');
const data=require('node:fs').readFileSync('samples/Quote37.csv','utf8'),lines=data.trim().split(/\r?\n/);
const opts=calc.parse(data);
assert.equal(calc.parse(data.replaceAll(',','\t')).length,opts.length);
assert.equal(calc.parse(data.replaceAll('模拟同城仓','"甲,乙"'))[0].vendor,'甲,乙');
const row=lines[1].split(',');
for(const [key,v] of [[0,''],[1,''],[2,0],[3,0],[4,-1],[5,3651],[6,'1.234'],[7,'3'],[8,'0.00123'],[8,'=5']]){
  const t=row.slice();t[key]=v;assert.throws(()=>calc.parse(lines[0]+'\n'+t.join(',')));
}
assert.throws(()=>calc.parse(data+'\n'+lines[1]));
assert.throws(()=>calc.parse(data.replace('0.0150','0.9900')));
assert.throws(()=>calc.parse(data.replace('5.00','5.01')));
const q={...opts[0],stock:999999999,tiers:[{line:2,start:1,price:99999999}]};
assert.equal(calc.lineFor(q,999999999).cost,999999989000000);
assert.equal(calc.lineFor({...q,tiers:[{line:2,start:1,price:50}]},1).cost,1);
console.log('ok decimal half-up rounding, large price, CSV, TSV, comma, repeated tier, shipping mismatch and 10 invalid fields');
