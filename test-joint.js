'use strict';
const assert=require('node:assert/strict'),{optimize}=require('./joint-solver');
let seed=8113;
function random(n){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return Math.floor(n*seed/4294967296);
}
function sample(count,goals,skuCount){
  const lots=Array.from({length:count},(_,i)=>({lot:'L'+i,goal:goals[i],next:0})),rows=[];
  const supplies=Array.from({length:skuCount},(_,j)=>['S'+j,random(11)]);
  const specs=[...supplies.map(t=>t[0]),'fixed'].map(sku=>({sku,before:random(3),after:random(4)}));
  for(const {lot,goal} of lots)for(const item of specs){
    const actual=item.sku==='fixed'&&random(5)?goal*8:random(4*goal+1),extra=random(3);
    rows.push({lot,...item,actual,extra,available:actual+extra});
  }
  const goal=goals.reduce((a,b)=>a+b,0);
  const r={lots,rows,summary:{goal,sourceStatus:'match'},basisPoints:[0,1,500,1173,5000,10000][random(6)]};
  return [r,{supplies,priority:random(2)?lots[random(count)].lot:null,target:random(2)?random(goal+1):null}];
}
// Independent oracle: enumerate full assignments and all distinct supplement
// vectors, without using the interval solver, its rounding or its state cache.
function reference(r,{supplies,priority,target}){
  const order=r.lots.map((t,i)=>i);
  if(priority!==null)order.unshift(...order.splice(r.lots.findIndex(t=>t.lot===priority),1));
  const candidates=[],keys=supplies.map(t=>t[0]);
  function enumerate(split){
    if(split.length<r.lots.length){
      for(let x=0;x<=r.lots[split.length].goal;x++)enumerate([...split,x]);
      return;
    }
    const use=keys.map(()=>0);
    for(const t of r.rows){
      const i=r.lots.findIndex(v=>v.lot===t.lot),net=t.before*(r.lots[i].goal-split[i])+t.after*split[i];
      const need=Math.ceil(net*(10000+r.basisPoints)/10000);
      const gap=Math.max(0,need-t.extra-t.actual),k=keys.indexOf(t.sku);
      if(k<0&&gap)return;
      if(k>=0)use[k]+=gap;
    }
    const diff=use.map((v,i)=>Math.max(0,v-supplies[i][1]));
    candidates.push({next:split.reduce((x,y)=>x+y),split,spent:use.reduce((x,y)=>x+y),use,diff});
  }
  enumerate([]);
  candidates.sort((a,b)=>{
    if(a.next!==b.next)return b.next-a.next;
    if(a.spent!==b.spent)return a.spent-b.spent;
    for(const i of order)if(a.split[i]!==b.split[i])return b.split[i]-a.split[i];
    return 0;
  });
  const feasible=candidates.filter(t=>!t.diff.some(Boolean)),best=feasible[0];
  const ways=feasible.filter(t=>t.next===best.next&&t.spent===best.spent).length;
  target??=best?Math.min(best.next+1,r.summary.goal):0;
  const achieve=candidates.filter(t=>t.next>=target);
  const frontier=new Map();
  if(!best||best.next<target)for(const c of achieve){
    const key=c.diff.join(',');
    if(frontier.has(key))continue;
    if(achieve.some(a=>a.diff.every((v,i)=>v<=c.diff[i])&&a.diff.some((v,i)=>v<c.diff[i])))continue;
    frontier.set(key,c.split);
  }
  return {best,ways,target,frontier,ceiling:candidates[0]?.next??null,free:candidates.find(t=>!t.spent)?.next??null};
}
let wins=0,blocked=0,diverse=0,ties=0,branches=0;
for(let i=0;i<1800;i++){
  const count=1+random(4),goals=Array.from({length:count},()=>random(5));goals[0]++;
  const [r,opts]=sample(count,goals,1+random(6)),expected=reference(r,opts);
  const a=optimize(r,opts),s=a.summary;
  assert.equal(s.next,expected.best?.next??null);
  assert.equal(s.ways,String(expected.ways));
  assert.equal(s.free,expected.free);assert.equal(s.ceiling,expected.ceiling);
  assert.equal(s.target,expected.target);
  if(s.feasible){
    wins++;if(expected.ways>1)ties++;
    assert.deepEqual(a.lots.map(t=>t.next),expected.best.split);
    assert.deepEqual(a.materials.map(t=>t.spent),expected.best.use);
  }else if(s.blocked)blocked++;
  assert.equal(s.choiceCount,expected.frontier.size);
  if(s.choiceCount>1)diverse++;
  for(const t of a.choices){
    const add=new Map(t.add),amounts=opts.supplies.map(([k])=>add.get(k)||0);
    assert.deepEqual(t.split,expected.frontier.get(amounts.join(',')));
    const b=optimize(r,{...opts,supplies:opts.supplies.map(([key,v],i)=>[key,v+amounts[i]])});
    assert.equal(b.summary.next,t.next);assert.deepEqual(b.lots.map(t=>t.next),t.split);
    assert(t.next>=s.target);branches++;
  }
}
assert(wins>200&&blocked>10&&diverse>10&&ties>10);
console.log('ok joint exhaustive comparison: 1800 cases,',wins,'feasible,',ties,'ties,',blocked,'blocked,',diverse,'alternative sets,',branches,'supplement replays');
const [r,opt]=sample(4,[1,1,1,1],2);
r.basisPoints=500;
for(const t of r.rows)Object.assign(t,{before:0,after:+(t.sku!=='fixed'),actual:0,extra:0,available:0});
opt.supplies=[['S0',5],['S1',6]];opt.target=4;opt.priority='L3';
const part=optimize(r,opt);
assert.deepEqual(part.lots.map(t=>t.next),[1,0,0,1]);
assert.deepEqual(part.choices[0].add,[['S0',3],['S1',2]]);
assert.equal(part.summary.ways,'6');
assert.throws(()=>optimize(r,{...opt,target:5}),/总目标/);
assert.throws(()=>optimize(r,{...opt,priority:'X'}),/批次/);
for(const supplies of [[],[['X',0]],[['S0',1],['S0',0]],[['S0',-1]],[['S0',1.1]],[['S0','1']],[['S0',1e12]],Array(7).fill(['S0',1])])
  assert.throws(()=>optimize(r,{supplies}));
const [big,params]=sample(2,[1200,1200],2);
for(const t of big.rows)Object.assign(t,{before:0,after:+(t.sku!=='fixed'),actual:0,extra:0,available:0});
assert.throws(()=>optimize(big,params),/未返回近似解/);
console.log('ok joint guards: omitting one resource, dominated vectors, duplicate/invalid SKU, capacity and exact-work limit');
