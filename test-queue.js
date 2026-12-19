'use strict';
const a=require('node:assert/strict'),open=require('./queue-open'),q=require('./queue'),s=require('./stock-open')([],true).report;
const first=open([]),r=first.report;
a.deepEqual(r.strategies.map(x=>x.picks),[[4,0,0],[4,2,0],[0,3,3]]);
a.deepEqual(r.summary,{target:10,lots:3,boards:6,complete:2,deferred:4,single:87,required:98,extra:11,
  take:60,later:38,gap:29,buy:66,short:6,lines:12,unlocated:0});
a.deepEqual(first.query({scope:'picks',sku:'C-0421'}).items.map(x=>[x.before,x.take,x.after]),[[8,4,4],[4,4,0]]);
a.equal(first.query({scope:'short',limit:3}).nextOffset,3);
a.equal(first.query({scope:'lots',lot:'YJ-01'}).items[0].gap,29);
a.equal(first.query({scope:'picks',lot:'YJ-03',location:'B03'}).items[0].take,10);
const split=open(['--mode=split']).report;
a.equal(split.summary.required,104);a.equal(split.summary.buy,67);
for(const args of [['--batch=a:2'],['--batch=a:2','--batch=a:8'],['--batch=a:0','--batch=b:10'],['--batch=a:4','--batch=b:5'],
  ['--mode=other'],['--mode=best','--mode=whole'],['--batch=a/b:4','--batch=b:6']])a.throws(()=>open(args));
for(const bad of [{limit:0},{offset:-1},{lot:'missing'},{scope:'lots',sku:'a'},{scope:'picks',location:''},{scope:'short',lot:'YJ-01'}])a.throws(()=>first.query(bad));
a.throws(()=>q.plan({...s,status:'review'}));
a.throws(()=>q.plan(s,Array(13).fill({lot:'a',boards:1})));
const fixture=JSON.stringify(s);
let cases=0;
const total=a=>a.reduce((n,x)=>n+x,0);
function verify(stock,boards){
  const {draft:d,items:gs}=stock,bps=d.batch.basisPoints;
  const orders=boards.map((n,i)=>({lot:'T'+i,boards:n}));
  const amt=(g,n)=>{const net=d.groups[g].perBoard*n;return net+Math.ceil(net*bps/10000)};
  const feasible=arr=>gs.every((x,i)=>total(arr.map(n=>amt(i,n)))<=x.available);
  let solution=boards.map(()=>0),score=-1;
  for(let mask=0;mask<2**boards.length;mask++){
    const picks=boards.map((n,i)=>mask&(1<<(boards.length-i-1))?n:0);
    const value=(total(picks)*16+picks.filter(Boolean).length)*4096+mask;
    if(feasible(picks)&&value>score){solution=picks;score=value}
  }
  for(const m of ['whole','split','best']){
    const plan=q.plan(stock,orders,m).report;
    const want=[];
    if(m!=='best')for(const n of boards){
      let j=n;while(j>0&&!feasible([...want,j]))j=m==='whole'?0:j-1;want.push(j);
    }
    a.deepEqual(plan.lots.map(j=>j.pick),m==='best'?solution:want);
    const left=new Map(gs.flatMap(x=>x.sources.map(t=>[t.line,t.available])));
    for(const p of plan.picks){
      a.equal(left.get(p.line),p.before);a.ok(p.take>0&&p.after>=0);a.equal(p.after,p.before-p.take);left.set(p.line,p.after);
    }
    a.equal(total(plan.picks.map(p=>p.take)),plan.summary.take);
    a.equal(plan.summary.take+plan.summary.later,plan.summary.required);
    a.equal(plan.summary.required-plan.summary.single,plan.summary.extra);
    for(const [i,x] of plan.items.entries()){
      const later=total(plan.lots.map(j=>amt(i,j.deferred)));
      const used=total(plan.lots.map(j=>amt(i,j.pick)));
      a.equal(x.after,total(gs[i].sources.map(t=>left.get(t.line))));
      a.equal(x.after,x.available-used);a.equal(x.later,later);
      const missing=Math.max(0,later-x.after);
      a.equal(x.gap,missing);a.equal(x.buy,missing?Math.ceil(Math.max(missing,x.moq)/x.pack)*x.pack:0);
    }
    cases++;
  }
}
for(const bps of [0,1,500,1250,3333,10000]){
  for(const n of [0,3,4,5,6,7,8,9,10,11,12,15,18,22,40]){
    const stock=JSON.parse(fixture);
    stock.draft.batch.basisPoints=bps;
    for(const x of stock.items){
      x.need=Math.ceil(stock.draft.groups[x.index].perBoard*10*(10000+bps)/10000);
      x.available=x.sku==='R-2100'?n*2+3:n+x.index;
      x.sources[0].available=x.available;
      if(x.sources.length>1){x.sources[1].available=Math.floor(x.available/2);x.sources[0].available-=x.sources[1].available}
    }
    stock.draft.summary.total=total(stock.items.map(t=>t.need));
    for(let x=1;x<9;x++)for(let y=1;y<10-x;y++)verify(stock,[x,y,10-x-y]);
  }
}
a.equal(JSON.stringify(s),fixture);
const t=require('./stock-open')(['samples/Orbit-kit.csv','--boards=12','--spare=0','samples/Orbit.eprj3','samples/Aligned.epcb2','samples/V-Power.esch2','samples/V-Logic.esch2'],true).report;
verify(t,Array(12).fill(1));
const all=q.plan(t,Array.from({length:12},(_,i)=>({lot:'编号'+i,boards:1}))).report;
a.deepEqual(all.lots.map(j=>j.pick),[1,1,1,1,1,1,0,0,0,0,0,0]);
const named=open(['--mode=whole','--batch=A:3','--batch=B:3','--batch=C:4']).report;
a.deepEqual(named.lots.map(j=>j.pick),[3,3,0]);
if(process.argv[2]){
  const ref=open(['samples/Reference-stock.csv','--boards=10','--spare=5',process.argv[2]]).report;
  a.equal(ref.summary.target,10);a.ok(ref.summary.boards>0&&ref.summary.boards<=6);
  console.log('ok queue reference: '+ref.summary.boards+' boards, '+ref.summary.take+' simulated parts');
}
console.log('ok queue: '+cases+' plans vs independent subset enumeration and sequential allocation, up to 12 batches, rounding, MOQ, bin conservation, ties, rejected inputs');
