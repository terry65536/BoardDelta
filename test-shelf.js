'use strict';
const a=require('node:assert/strict'),dp=require('./dispatch'),api=require('./transfer'),load=require('./transfer-open');
const demo=['--demo-shelf'],checked=load([...demo,'--shelf=L2:1']);
const params=['--demo-balance','--protect=B:1','--protect=C:1','--verified=A:L2:1','--verified=A:L7:1'];
const {shelf:s,...old}=checked.report;
a.deepEqual(old,load(params).report);
a.equal(old.summary.verified,null);a.deepEqual(old.verifiedMoves,[]);
a.deepEqual(s.summary,{feasible:true,current:1,targets:2,candidates:1,checked:1,gap:1,missing:0,bestMissing:0,transferred:2,withdrawn:1,projected:3});
a.deepEqual(s.steps.map(x=>[x.kind,x.line,x.from,x.to]),[['transfer',2,'A','B'],['transfer',7,'A','B'],['shelf',2,null,'C']]);
a.equal(checked.query({scope:'shelfSteps',lot:'B'}).total,2);
a.equal(checked.query({scope:'shelfRows',line:2}).items[0].balance,1);
a.equal(checked.query({scope:'shelfLots',lot:'C'}).items[0].projected,1);
a.equal(checked.query({scope:'shelfMaterials',sku:'C-0421'}).items[0].gap,1);
a.equal(checked.query({scope:'shelfSteps',limit:2}).nextOffset,2);
a.throws(()=>checked.query({scope:'shelfRows',lot:'B'}));
a.throws(()=>checked.query({scope:'shelfLots',sku:'not-applicable'}));
a.throws(()=>checked.query({scope:'shelfMaterials',line:2}));
a.throws(()=>load([]).query({scope:'shelfRows'}));
for(const v of [null,0]){
  const res=load(v===null?demo:[...demo,'--shelf=L2:0']).report.shelf;
  a.equal(res.summary.checked,Number(v!==null));a.equal(res.rows[0].verified,v);
  a.equal(res.summary.feasible,false);a.equal(res.summary.projected,null);a.deepEqual(res.steps,[]);
  a.equal(res.summary.missing,1);a.equal(res.summary.bestMissing,v===null?0:1);
}
for(const flags of [['--shelf=L2:2'],['--shelf=L7:1'],['--shelf=L2:0','--shelf=L2:1'],['--shelf=L2:0.5'],
  ['--shelf=L2:-1'],['--verified=A:L2:0'],['--demo-balance'],['--protect=A:1'],['--strategy=sequence']])a.throws(()=>load([...demo,...flags]));
a.throws(()=>load(['--shelf']));a.throws(()=>load([...params.slice(0,2),'--verified=A:L2:1','--verified=A:L7:1','--shelf']));
// A single shelf pool cannot be spent twice across B and C.
const held=load(['--demo-balance','--protect=B:1','--protect=C:1','--verified=A:L7:1','--shelf=L2:1']).report.shelf;
a.equal(held.summary.missing,1);a.equal(held.summary.bestMissing,1);a.equal(held.steps.length,0);
// Real queue with a donor straddling two shared source lines and one private
// bin. A shelf unit may require rerouting a previous allocation to the other side.
function plan(named=true){
  const draft={status:'ready',groups:[{perBoard:1}],batch:{basisPoints:0,boards:9},summary:{total:9}};
  const items=[{index:0,sku:'W',mpn:'M',need:9,moq:1,pack:1,available:9,
    sources:[4,1,4].map((available,i)=>({line:i+2,available,location:named?'S'+i:''}))}];
  return require('./queue').plan({schema:'boarddelta.stock/1',status:'ready',draft,items},['X','Y','Z'].map(lot=>({lot,boards:3})),'whole').report;
}
const q=plan();
const audit=(q,x,y,z,u,v)=>dp.check(q,'b'.repeat(64),new Map([['X:2',x],['Y:2',1+u],['Y:3',y],['Y:4',1+v],['Z:4',z]]));
const limits=new Map([['X',2],['Z',3]]),both=new Map([['Y:2',1],['Y:4',1]]),counted=new Map([[2,1]]);
const raw=audit(q,1,0,2,1,1),frozen=JSON.stringify(raw.report);
const run=api.build(q,raw,both,'capacity',limits,counted).report.shelf;
a.deepEqual(run.steps.map(t=>[t.kind,t.line,t.to]),[['transfer',4,'Z'],['shelf',2,'X']]);
a.equal(JSON.stringify(raw.report),frozen);
const no=plan(false),blind=audit(no,1,0,2,1,1);
a.equal(api.build(no,blind,both,'capacity',limits,new Map()).report.shelf.rows.length,0);
a.throws(()=>api.build(no,blind,both,'capacity',limits,counted));
const snap=api.archive(raw,both,limits,counted);
a.deepEqual(api.session(q,raw,JSON.stringify(snap)),{checks:both,minima:limits,shelfChecks:counted});
a.throws(()=>api.restore(q,raw,JSON.stringify(snap)));
for(const edit of [x=>x.shelf.push([2,0]),x=>x.shelf[0][1]=2,x=>x.shelf[0][1]=null,x=>x.shelf[0][1]='1',x=>x.shelf[0][0]='2',
  x=>x.input.planId='x',x=>x.input.entries[0][2]=0,x=>x.schema='boarddelta.transfer-checks/2',x=>delete x.shelf]){
  const copy=structuredClone(snap);edit(copy);a.throws(()=>api.session(q,raw,JSON.stringify(copy)));
}
let cases=0,paths=0,success=0;
const options=[];
for(let x=0;x<3;x++)for(let target=x+1;target<=3;target++)for(let u=0;u<=3-x;u++)
  for(let confirmed=0;confirmed<=u;confirmed++)for(let shelf=0;shelf<=3-x-u;shelf++)options.push({x,target,u,confirmed,shelf});
for(const L of options)for(const R of options)for(const middle of [0,1]){
  const net=Math.max(0,L.u+R.u+middle-1);
  if(net<Math.max(L.confirmed,R.confirmed))continue;
  let missing=Infinity,needed=Infinity,gap=Infinity;
  for(let x=0;x<=L.confirmed;x++)for(let z=0;z<=R.confirmed;z++){
    if(x+z>net||L.x+x>L.target||R.x+z>R.target)continue;
    const dx=L.target-L.x-x,dz=R.target-R.x-z;
    gap=Math.min(gap,dx+dz);
    for(let b=0;b<=Math.min(L.shelf,dx);b++)for(let d=0;d<=Math.min(R.shelf,dz);d++){
      paths++;
      missing=Math.min(missing,dx+dz-b-d);
      if(dx===b&&dz===d)needed=Math.min(needed,b+d);
    }
  }
  if(!gap)continue;
  const inputs=audit(q,L.x,middle,R.x,L.u,R.u),checks=new Map(),shelf=new Map();
  for(const [t,line] of [[L,2],[R,4]]){
    if(t.u&&net)checks.set('Y:'+line,t.confirmed);
    if(t.x+t.u<3)shelf.set(line,t.shelf);
  }
  const goals=new Map([['X',L.target],['Z',R.target]]);
  const result=api.build(q,inputs,checks,'capacity',goals,shelf).report.shelf;
  a.equal(result.summary.missing,missing);a.equal(result.summary.gap,gap);
  a.equal(result.summary.feasible,!missing);
  if(missing){a.equal(result.steps.length,0);a.equal(result.summary.projected,null)}
  else{
    success++;
    a.equal(result.summary.withdrawn,needed);
    a.deepEqual(result.lots.map(t=>t.projected),[L.target,Math.min(3,2+middle+L.u+R.u),R.target]);
    const obs=new Map(inputs.report.rows.map(t=>[dp.key(t),t.actual]));
    for(const t of result.steps){
      if(t.kind==='transfer')obs.set(t.from+':'+t.line,t.fromAfter);
      obs.set(t.to+':'+t.line,t.toAfter);
    }
    const replay=dp.check(q,inputs.report.planId,obs).report;
    a.equal(replay.summary.capacity,result.summary.projected);a.equal(replay.summary.over,0);
  }
  cases++;
}
console.log('ok shelf: '+cases+' constrained cases, '+success+' feasible, '+paths+' independently enumerated allocations, rerouting, shared stock, blocked steps, stale sessions and replay');
