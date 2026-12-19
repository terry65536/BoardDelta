'use strict';
const a=require('node:assert/strict'),fix=require('./correct'),load=require('./correct-open'),api=require('./reconcile');
const {q,audit,report}=require('./transfer-open')(['--demo-shelf','--shelf=L2:1'],true);
const p=api.plan(q,audit,report),freeze=JSON.stringify([q,p.orig,p.expected,[...p.counts]]);
const compare=(values,caps)=>fix.compare(q,api.check(p,values).report,caps).report;
const wrong=load(['--case=wrong']),r=wrong.report;
a.equal(r.status,'tradeoff');a.equal(r.keep.summary.missing,1);
a.deepEqual(r.keep.steps,[]);a.equal(r.keep.lots[1].projected,null);
a.deepEqual(r.restore.steps,[{step:1,line:7,sku:'P-8812',location:'B02',from:'D',to:'B',qty:1,fromBefore:2,fromAfter:1,toBefore:1,toAfter:2}]);
a.equal(r.restore.summary.lost,1);a.equal(r.restore.summary.gained,1);a.equal(r.restore.summary.remaining,0);
a.equal(r.restore.summary.projected,3);a.equal(r.restore.lots[3].change,-1);
a.equal(wrong.query({scope:'materials'}).items[0].missing,1);
a.equal(wrong.query({mode:'restore',lot:'D',scope:'steps'}).total,1);
a.equal(wrong.query({scope:'observations',line:7,limit:2}).nextOffset,2);
for(const bad of [{mode:'x'},{scope:'a'},{scope:'materials',lot:'D'},{limit:51},{line:-1},{offset:-1},{scope:'lots',line:7}])a.throws(()=>wrong.query(bad));
for(const input of ['D:L7:2','D:L7:-1','D:L7:0.2','D:L7:00','D:7:1','B:L7:0','D:L1:0','AA:L7:0'])a.throws(()=>load(['--case=wrong','--cap='+input]));
a.throws(()=>load(['--case=wrong','--cap=D:L7:0','--cap=D:L7:1']));
a.throws(()=>load(['--case=pending','--cap=D:L7:0']));
const zero=load(['--case=wrong','--cap=D:L7:0']).report;
a.equal(zero.status,'infeasible');a.equal(zero.restore.summary.missing,1);a.deepEqual(zero.restore.steps,[]);
a.equal(load(['--case=match']).report.status,'met');
for(const what of ['pending','over','blank']){
  const data=load(['--case='+what]).report;
  a.equal(data.status,'blocked');a.equal(data.keep,null);a.equal(data.restore,null);a.deepEqual(data.sources,[]);
}
const spare=load(['--case=spare']).report;
a.equal(spare.status,'possible');a.equal(spare.keep.steps[0].from,'A');a.equal(spare.keep.summary.lost,0);
a.equal(spare.keep.summary.qty,1);a.equal(spare.keep.summary.projected,3);
// Reject a complete-looking partial correction if an unrelated item is still short.
const multi=api.example(p,'spare').set('C:3',0);
const unbalanced=compare(multi);
a.equal(unbalanced.status,'infeasible');a.equal(unbalanced.summary.excluded,1);a.deepEqual(unbalanced.restore.steps,[]);
a.equal(unbalanced.restore.summary.qty,null);
const unresolved=compare(api.example(p,'spare').set('A:3',3));
a.equal(unresolved.status,'possible');a.equal(unresolved.keep.summary.remaining,1);
const excess=compare(api.example(p,'wrong').set('D:7',3));
a.equal(excess.status,'infeasible');a.equal(excess.sources.length,0);
// Exhaust all 4-lot distributions of seven pieces. For every cap vector,
// enumerate final quantities directly, independently of the flow algorithm.
const target=[2,2,2,1],markers='ABCD';
let combos=0,choices=0,tradeoffs=0;
function product(limits,cb,prefix=[]){
  if(prefix.length===limits.length){cb(prefix);return}
  for(let i=0;i<=limits[prefix.length];i++)product(limits,cb,[...prefix,i]);
}
product([7,7,7,7],initial=>{
  if(initial.reduce((n,x)=>n+x,0)!==7)return;
  const surplus=initial.map((n,i)=>Math.max(0,n-target[i]));
  const base=new Map(p.counts);
  initial.forEach((n,i)=>base.set(markers[i]+':7',n));
  product(surplus,limits=>{
    const caps=new Map();
    initial.forEach((n,i)=>{if(surplus[i])caps.set(markers[i]+':7',limits[i])});
    const data=compare(base,caps);
    const min={keep:Infinity,restore:Infinity};
    product(initial.map((n,i)=>surplus[i]?limits[i]:target[i]-n),delta=>{
      const after=delta.map((x,i)=>initial[i]+(surplus[i]?-x:x));choices++;
      if(after.reduce((n,x)=>n+x,0)!==7||after.slice(0,3).some(n=>n<2))return;
      const qty=delta.reduce((n,x)=>n+x,0)/2;
      min.restore=Math.min(min.restore,qty);
      if(after.every((n,i)=>initial[i]<2||n>=2))min.keep=Math.min(min.keep,qty);
    });
    for(const mode of ['keep','restore']){
      const t=data[mode];
      a.equal(t.summary.feasible,isFinite(min[mode]));
      a.equal(t.summary.qty,isFinite(min[mode])?min[mode]:null);
      if(!t.summary.feasible){a.equal(t.steps.length,0);continue}
      const replay=initial.slice();
      for(const s of t.steps){
        a.equal(s.line,7);
        const u=markers.indexOf(s.from),v=markers.indexOf(s.to);
        a.equal(replay[u],s.fromBefore);a.equal(replay[v],s.toBefore);
        replay[u]-=s.qty;replay[v]+=s.qty;
        a.ok(initial[u]-replay[u]<=limits[u]&&replay[u]>=target[u]&&replay[v]<=target[v]);
      }
      a.deepEqual(replay.map(n=>Number(n>=2)),t.lots.map(j=>j.projected));
      if(mode==='keep')a.equal(t.summary.lost,0);
    }
    combos++;if(data.status==='tradeoff')tradeoffs++;
  });
});
// Separate oracle: six stock lines, cross-line relays, competing donors,
// and backward residual edges that undo an earlier assignment.
const edges=[[0,1],[0,2],[1,2],[2,3],[1,3],[3,1]];
let graphs=0;
product([2,2,2,2],pos=>{
  const net=pos.map(n=>n-1);
  for(let mask=0;mask<64;mask++){
    const lines=edges.filter((x,i)=>mask&(1<<i)).map(([u,v],i)=>[
      {lot:markers[u],line:i,diff:1,limit:1},{lot:markers[v],line:i,diff:-1}]);
    const result=fix.route(net.map((x,i)=>({lot:markers[i],net:x})),lines);
    let best=Infinity,missing=Infinity;
    product(lines.map(()=>1),move=>{
      const final=net.slice();let cost=0;
      move.forEach((x,i)=>{if(x){final[markers.indexOf(lines[i][0].lot)]--;final[markers.indexOf(lines[i][1].lot)]++;cost++}});
      const gap=final.reduce((n,x)=>n+Math.max(0,-x),0);
      missing=Math.min(missing,gap);
      if(!gap)best=Math.min(best,cost);
    });
    a.equal(result.missing,missing);
    a.equal(result.moves.reduce((n,x)=>n+x.qty,0),isFinite(best)?best:0);
    graphs++;
  }
});
a.equal(JSON.stringify([q,p.orig,p.expected,[...p.counts]]),freeze);
a.ok(tradeoffs>0);
console.log('ok correct: '+combos+' four-lot count/cap cases, '+choices+' enumerated allocations, '+tradeoffs+' tradeoffs, '+graphs+' multi-line flow cases, independent minimum quantity, no partial moves, locked rows, unchanged input');
