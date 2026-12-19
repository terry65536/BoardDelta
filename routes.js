'use strict';
// Compare covered intervals, not the IDs that happened to generate a drawing.
// All provenance is attached after classification and excluded from approval keys.
const BoardRoutes=(()=>{
  const names={narrowed:'变窄',removed:'减少',added:'新增',widened:'加宽',same:'相同',uncertain:'重叠待核'};
  const kinds=Object.keys(names);
  const cmp=(a,b)=>a[0]-b[0]||a[1]-b[1];
  const positive=x=>Number.isFinite(x)&&x>0&&x<=1e9;
  function extract(latest){
    const lines=[],excluded={unnamed:0,arc:0,via:0,pour:0};
    const types={ARC:'arc',VIA:'via',POUR:'pour'};
    for(const r of latest){
      if(Object.hasOwn(types,r.type)){excluded[types[r.type]]++;continue}
      if(r.type!=='LINE')continue;
      const {netName:net,layerId:layer,startX:x,startY:y,endX:u,endY:v,width}=r.v;
      if(net===''||net==null){excluded.unnamed++;continue}
      const fail=msg=>{throw Error('第 '+r.line+' 行 · '+msg)};
      if(typeof net!=='string'||!net.trim()||!Number.isSafeInteger(layer)||layer<1||
        !positive(width)||![x,y,u,v].every(z=>Number.isFinite(z)&&Math.abs(z)<=1e9))
        fail('有网名的 LINE 缺少有效坐标、层号或正线宽');
      if(x===u&&y===v)fail('有网名的 LINE 起点和终点重合');
      let a=[x,y],b=[u,v];
      if(cmp(a,b)>0)[a,b]=[b,a];
      lines.push({net,layer,width,a,b,line:r.line});
    }
    return {lines,excluded};
  }
  function gcd(a,b){
    if(a<0n)a=-a;if(b<0n)b=-b;
    while(b)[a,b]=[b,a%b];return a;
  }
  // Use the exact decimal representation of the parsed numbers; no grid snap.
  function decimal(x){
    const [s,e='0']=String(x).split('e'),f=(s.split('.')[1]||'').length;
    return [BigInt(s.replace('.','')),Number(e)-f];
  }
  function axis({a,b}){
    if(a[0]===b[0])return 'V'+a[0];
    if(a[1]===b[1])return 'H'+a[1];
    const d=[...a,...b].map(decimal),q=-Math.min(0,...d.map(t=>t[1]));
    const [x,y,u,v]=d.map(([z,k])=>z*10n**BigInt(q+k));
    const scale=10n**BigInt(q);
    const A=(v-y)*scale,B=(x-u)*scale,C=u*y-x*v;
    const g=gcd(gcd(A,B),C);
    return [A/g,B/g,C/g].join('/');
  }
  const empty=()=>({before:0,after:0,added:0,removed:0,narrowed:0,widened:0});
  const label=(net,layer,kind)=>net+' · L'+layer+' · '+names[kind];
  function compare(a,b,add){
    const groups=new Map(),items=[],byNet=new Map();
    const excluded={base:a.excluded,head:b.excluded};
    for(const [side,data] of [a,b].entries())for(const rec of data.lines){
      const k=JSON.stringify([rec.net,rec.layer,axis(rec)]);
      if(!groups.has(k))groups.set(k,[]);
      const q=groups.get(k);
      q.push({point:rec.a,side,start:true,rec},{point:rec.b,side,start:false,rec});
    }
    const stats={units:'mil',baseLines:a.lines.length,headLines:b.lines.length,
      changed:0,narrowed:0,widened:0,removed:0,added:0,uncertain:0,lengths:empty(),excluded};
    for(const key of [...groups.keys()].sort()){
      const events=groups.get(key).sort((x,y)=>cmp(x.point,y.point));
      const {net,layer}=events[0].rec;
      const active=[new Set(),new Set()];
      let last=null;
      for(let i=0;i<events.length;){
        const from=events[i].point;
        do{
          const e=events[i++];
          if(e.start)active[e.side].add(e.rec);else active[e.side].delete(e.rec);
        }while(i<events.length&&cmp(events[i].point,from)===0);
        if(i===events.length)break;
        const to=events[i].point;
        if(!active[0].size&&!active[1].size){last=null;continue}
        const uncertain=active.some(set=>set.size>1);
        // Ambiguity is never silently approved. Retain one witness per side.
        const [old,now]=active.map(s=>s.values().next().value);
        const before=old?.width??null,after=now?.width??null;
        const kind=uncertain?'uncertain':!old?'added':!now?'removed':
          before===after?'same':before>after?'narrowed':'widened';
        if(!last||last.kind!==kind||last.before!==before||last.after!==after||uncertain){
          last={net,layer,from,to,kind,before,after,baseLines:[],headLines:[]};
          if(uncertain){
            last.overlap=active.map(s=>s.size);last.before=last.after=null;
          }
          items.push(last);
        }else last.to=to;
        for(const [e,lines] of [[old,last.baseLines],[now,last.headLines]]){
          if(e&&lines[lines.length-1]!==e.line)lines.push(e.line);
        }
      }
    }
    items.sort((p,q)=>kinds.indexOf(p.kind)-kinds.indexOf(q.kind));
    for(const p of items){
      const {net,layer,kind,from,to,before,after}=p;
      const len=Math.hypot(to[0]-from[0],to[1]-from[1]);
      p.length=len;
      const k=JSON.stringify([net,layer]);
      if(!byNet.has(k))byNet.set(k,{net,layer,changed:0,uncertain:0,lengths:empty()});
      const group=byNet.get(k);
      if(kind==='uncertain'){stats.uncertain++;group.uncertain++;continue}
      for(const counts of [stats.lengths,group.lengths]){
        if(before!=null)counts.before+=len;
        if(after!=null)counts.after+=len;
        if(kind!=='same')counts[kind]+=len;
      }
      if(kind==='same')continue;
      stats.changed++;stats[kind]++;group.changed++;
      p.id=[net,layer,...from,...to];
      add('route',p.id,label(net,layer,kind),before,after,p.baseLines[0],p.headLines[0]);
    }
    const nets=[...byNet.values()];
    const routes={...stats,nets,items};
    function query({net,layer,scope='changed',offset=0,limit=12}={}){
      if(!['all','changed','narrowed','widened','removed','added','uncertain'].includes(scope)||
        (layer!==undefined&&(!Number.isSafeInteger(layer)||layer<=0))||
        (net!==undefined&&(typeof net!=='string'||!net.trim()))||
        !Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>50)
        throw Error('网络、层号、范围或分页参数无效');
      const matches=p=>(net===undefined||net===p.net)&&(layer===undefined||p.layer===layer);
      const selected=items.filter(p=>matches(p)&&(scope==='all'||(scope==='changed'?p.kind!=='same':scope===p.kind)));
      const short=selected.slice(offset,offset+limit).map(p=>({...p,
        baseLines:p.baseLines.slice(0,20),headLines:p.headLines.slice(0,20),
        baseLineCount:p.baseLines.length,headLineCount:p.headLines.length}));
      return {stats,offset,total:selected.length,items:short,
        nextOffset:offset+short.length<selected.length?offset+short.length:null,
        note:'stats 为整板统计，total 为筛选后区间数。单位 mil，before 和 after 表示线宽。每侧最多列出前 20 条证据行。仅比较有网名的 LINE。不能据此判断开路、短路或载流能力。'};
    }
    return {routes,query};
  }
  return {extract,compare,names};
})();
if(typeof module!=='undefined')module.exports=BoardRoutes;
