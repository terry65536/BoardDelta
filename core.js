'use strict';
// BoardDelta: pure parser and change classifier. Runs unchanged in Node and the browser.
const BoardDelta = (() => {
  const fp=typeof module!=='undefined'?require('./footprints'):BoardFootprints;
  const placement=typeof module!=='undefined'?require('./placement'):BoardPlacement;
  const routing=typeof module!=='undefined'?require('./routes'):BoardRoutes;
  const copper=typeof module!=='undefined'?require('./pours'):BoardPours;
  const other=typeof module!=='undefined'?require('./records'):BoardRecords;
  const digest=typeof module!=='undefined'?require('./digest'):BoardDigest;
  function check(ok, msg) { if (!ok) throw new Error(msg); }
  const obj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const word = x => typeof x === 'string' && x.trim().length > 0;
  function read(raw) {
    check(typeof raw === 'string' && raw.length <= 32 * 1024 * 1024, '需要不超过 32 MiB 的 PCB 日志');
    check(!raw.includes('\uFFFD'),'输入包含无法解码的字符，请检查 UTF-8 编码');
    const latest = new Map(), boards = new Set();
    const libraryHeads=new Map(),libraryEntries=new Map(),links=[];
    let doc = null, total = 0;
    for (let [n, s] of raw.replace(/^\uFEFF/,'').split(/\r?\n/).entries()) {
      const line = n+1; s = s.trim(); if (!s) continue;
      const fail = msg => '第 '+line+' 行 · '+msg;
      // A record ID can itself contain the delimiter inside a JSON string.
      let j=-1,quoted=false;
      for(let k=0;k<s.length-1;k++){
        if(quoted&&s[k]==='\\'){k++;continue}
        if(s[k]==='"')quoted=!quoted;
        if(!quoted&&s[k]==='|'&&s[k+1]==='|'){j=k;break}
      }
      check(j>0 && s.endsWith('|'), fail('日志分隔符或结尾缺失'));
      const inner = s.slice(j+2,-1);
      let h,v;
      try { h = JSON.parse(s.slice(0,j)); v = inner === '' ? '' : JSON.parse(inner); }
      catch { throw new Error(fail('日志 JSON 无法解析')); }
      check(obj(h) && word(h.type),fail('记录缺少类型'));
      if (['DOCHEAD','DOCTYPE'].includes(h.type)) {
        check(obj(v) && word(v.docType),fail('文档头不完整'));
        doc = v;
        if(v.docType==='FOOTPRINT'){
          check(word(v.uuid),fail('缺少封装 UUID'));
          if(!libraryHeads.has(v.uuid))libraryHeads.set(v.uuid,line);
        }
        if (v.docType === 'PCB') {
          check(word(v.uuid),fail('缺失 PCB UUID')); boards.add(v.uuid);
        }
        continue;
      }
      check(doc,fail('未找到文档头'));
      if (h.type === 'DELETE_DOC' && (doc.docType==='PCB'||boards.has(h.id))) throw new Error(fail('含整板删除标记，请重新导出'));
      if(h.type==='DELETE_DOC'&&(doc.docType==='FOOTPRINT'||libraryHeads.has(h.id)))
        throw Error(fail('含整份封装删除标记，请重新导出'));
      const embedded=doc.docType==='FOOTPRINT'&&['PAD','META'].includes(h.type);
      if(doc.docType!=='PCB'&&!embedded)continue;
      if(!embedded)total++;
      check(word(h.id) && Number.isSafeInteger(h.ticket) && h.ticket>=0,fail('记录身份或 ticket 无效'));
      check(inner===''||obj(v),fail('记录内容异常'));
      const store=embedded?libraryEntries:latest;
      const id=JSON.stringify(embedded?[doc.uuid,h.type,h.id]:[h.type,h.id]),prev=store.get(id),client=String(doc.client??'');
      if (prev && h.ticket===prev.ticket && client===prev.client) {
        check(digest.canonical(v)===digest.canonical(prev.v),fail('同一版本存在相互冲突的值')); continue;
      }
      if (!prev || h.ticket>prev.ticket || (h.ticket===prev.ticket && client<prev.client)) {
        store.set(id,{...h,v,line,client,fp:embedded?doc.uuid:null});
      }
    }
    check(boards.size===1,'每份输入需要且只能含一张 PCB，找到 '+boards.size+' 张');
    const components=new Map(), pads=new Map(), all=[...latest.values()].filter(r=>r.v!=='');
    for (const {type,id,line,v} of all) if(type==='COMPONENT'){
      const attrs=v.attrs??{};
      check(obj(attrs),'第 '+line+' 行 · 元件属性格式异常');
      const fields=new Map();
      for (const k of ['Designator','Footprint','Device','Value','Supplier Part','Manufacturer Part']){
        if(Object.hasOwn(attrs,k)) fields.set(k,{value:String(attrs[k]??''),line});
      }
      components.set(id,{id,fields,line,loc:placement.parse(v,line),attrsSeen:new Set()});
    }
    const hints=[];
    for (const {type,id,line,v} of all) {
      if(type==='ATTR' && components.has(v.parentId)) {
        if(!['Designator','Footprint','Device','Value','Supplier Part','Manufacturer Part'].includes(v.key)) continue;
        const c=components.get(v.parentId);
        check(!c.attrsSeen.has(v.key),'第 '+line+' 行 · 元件有多个 '+v.key+' 属性');
        c.attrsSeen.add(v.key);
        c.fields.set(v.key,{value:String(v.value??''),line});
      }
      if(type!=='PAD_NET') continue;
      let parts; try { parts=JSON.parse(id); } catch { throw new Error('第 '+line+' 行 · 焊盘标识异常'); }
      check(Array.isArray(parts) && parts[0]==='PAD_NET' && word(parts[1]) &&
            ['string','number'].includes(typeof parts[2]) && word(String(parts[2])) &&
            typeof v.padNet==='string','第 '+line+' 行 · PAD_NET 不完整');
      const parent=parts[1],pad=String(parts[2]),k=JSON.stringify([parent,pad]);
      check(components.has(parent),'第 '+line+' 行 · 焊盘指向不存在的元件');
      check(!pads.has(k)||pads.get(k).net===v.padNet,'第 '+line+' 行 · 同一逻辑脚存在冲突网络，需人工处理');
      if(word(parts[3]))links.push({parent,pid:parts[3],number:pad,net:v.padNet,line});
      pads.set(k,{parent,pad,net:v.padNet,line});
    }
    check(components.size>0 && pads.size>0,'缺少元件或焊盘网络，不能认定通过');
    const names=new Set();
    for(const c of components.values()){
      const name=c.fields.get('Designator')?.value;
      check(word(name)&&!names.has(name),'缺失或重复位号 '+(name||c.id));
      names.add(name); c.name=name;
    }
    const groups=new Map(),wired=new Set();
    for (const [key,p] of pads) {
      wired.add(p.parent);
      if(!p.net)continue;
      if(!groups.has(p.net))groups.set(p.net,[]);
      groups.get(p.net).push(key);
    }
    for(const c of components.values())if(!wired.has(c.id))hints.push(c.name+' 没有 PAD_NET 记录');
    return {uuid:[...boards][0],components,pads,groups,total,hints,tracks:routing.extract(all),pours:copper.extract(all),other:other.extract(all),footprints:fp.build(libraryHeads,libraryEntries,components,links)};
  }
  function summary(board){
    return {uuid:board.uuid,components:board.components.size,pads:board.pads.size,nets:board.groups.size,
            records:board.total,hints:board.hints};
  }
  // An undirected relationship exists for two distinct, recorded logical pins
  // sharing a nonempty net. Count intersections, never expand whole net cliques.
  function connectivity(a,b) {
    const keys=[...new Set([...a.pads.keys(),...b.pads.keys()])].sort();
    const lookup={base:new Map(),head:new Map()};
    const overlap=new Map(), incoming=new Map();
    function index(board,side,key) {
      const p=board.pads.get(key);
      if(p)lookup[side].set(JSON.stringify([board.components.get(p.parent).name,p.pad]),key);
    }
    for(const key of keys) {
      index(a,'base',key); index(b,'head',key);
      const x=a.pads.get(key)?.net,y=b.pads.get(key)?.net;
      if(!x||!y)continue;
      if(!overlap.has(x))overlap.set(x,new Map());
      const dest=overlap.get(x);
      if(!dest.has(y))incoming.set(y,(incoming.get(y)||0)+1);
      dest.set(y,(dest.get(y)||0)+1);
    }
    function point(board,key) {
      const p=board.pads.get(key);
      if(!p)return null;
      return {ref:board.components.get(p.parent).name,pad:p.pad,net:p.net,line:p.line};
    }
    function counts(key) {
      const before=point(a,key),after=point(b,key);
      const x=before?.net,y=after?.net;
      const kept=x&&y?overlap.get(x).get(y)-1:0;
      const lost=(x?a.groups.get(x).length-1:0)-kept;
      const gained=(y?b.groups.get(y).length-1:0)-kept;
      return {before,after,lost,gained,kept};
    }
    const components=new Set(),pins=[];
    let lost=0,gained=0,missingPads=0,newPads=0;
    for(const key of keys) {
      const p=counts(key);
      if(!p.before)newPads++;
      if(!p.after)missingPads++;
      if(!p.lost&&!p.gained)continue;
      components.add((a.pads.get(key)||b.pads.get(key)).parent);
      pins.push(p);lost+=p.lost;gained+=p.gained;
    }
    // Directly changed pin first, then high-degree neighbours. Tie order = stable ID.
    const direct=p=>Number(p.before?.net!==p.after?.net);
    pins.sort((u,v)=>direct(v)-direct(u)||v.lost+v.gained-u.lost-u.gained);
    const impact={lostPairs:lost/2,gainedPairs:gained/2,affectedPins:pins.length,
      affectedComponents:components.size,missingPads,newPads,
      splitNets:[...overlap.values()].filter(m=>m.size>1).length,
      mergedNets:[...incoming.values()].filter(n=>n>1).length,pins};
    // A real name can move to a different component. Resolve within one explicit version.
    function collect({ref,pad,side='base',relation='lost',offset=0,limit=12},all=false) {
      check(side==='base'||side==='head','side 需要 base 或 head');
      check(['lost','gained','kept'].includes(relation),'关系需要 lost、gained 或 kept');
      check(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50,'分页范围无效');
      check(word(ref)&&word(pad),'位号及焊盘号应为非空文本');
      const key=lookup[side].get(JSON.stringify([ref,pad]));
      check(key!==undefined,'该版本内未找到指定逻辑焊盘，请核对位号和版本');
      const pin=counts(key),peers=[],source=relation==='gained'?b:a,opposite=source===a?b:a;
      const n=source.pads.get(key)?.net,other=opposite.pads.get(key)?.net;
      let skipped=0;
      if(offset<pin[relation])for(const k of source.groups.get(n)||[]) {
        if(k===key)continue;
        const same=!!other&&opposite.pads.get(k)?.net===other;
        if((relation==='kept')!==same)continue;
        if(skipped++<offset)continue;
        peers.push({before:point(a,k),after:point(b,k)});
        if(!all&&peers.length===limit)break;
      }
      return {pin,relation,total:pin[relation],offset,peers,
        nextOffset:offset+peers.length<pin[relation]?offset+peers.length:null};
    }
    const trace=query=>collect(query);
    const evidence=(query,relation)=>collect({...query,relation,offset:0},true).peers;
    function byId(id){
      const key=JSON.stringify(id),before=point(a,key),p=before||point(b,key);
      check(p,'未找到稳定引脚标识');
      return {ref:p.ref,pad:p.pad,side:before?'base':'head'};
    }
    return {impact,trace,evidence,byId};
  }
  function prepare(a,b){
    check(a.uuid===b.uuid,'PCB UUID 不同，不能把两张板当成同一工程改版');
    const plan=other.plan(a.other,b.other);
    plan.fp=fp.plan(a.footprints,b.footprints);
    plan.hashes=plan.hashes.concat(plan.fp.hashes);
    return plan;
  }
  function analyze(oldText,newText,permit=null) {
    const a=read(oldText),b=read(newText);
    const plan=prepare(a,b);
    copper.sign(a.pours);copper.sign(b.pours);digest.sign(plan.hashes);
    return comparePrepared(a,b,permit,plan);
  }
  function browser(oldText,newText,permit=null) {
    const a=read(oldText),b=read(newText);
    const plan=prepare(a,b);
    if(!a.pours.size&&!b.pours.size&&!plan.hashes.length)return comparePrepared(a,b,permit,plan);
    return Promise.all([copper.webSign(a.pours),copper.webSign(b.pours),digest.webSign(plan.hashes)]).then(()=>comparePrepared(a,b,permit,plan));
  }
  function comparePrepared(a,b,permit,plan){
    const rows=[],labels=new Map();
    const signatures=new Map();
    for (const [name,ids] of b.groups)signatures.set(JSON.stringify([...ids].sort()),name);
    const add=(kind,id,label,before,after,src,dst,count=1)=>{
      const entry=[kind,id,before,after];
      rows.push({kind,id,label,before,after,src:src??null,dst:dst??null,count,entry});return rows[rows.length-1];
    };
    for (const [net,ids] of a.groups){
      const next=signatures.get(JSON.stringify([...ids].sort()));
      if(next && next!==net) {
        labels.set(net,next);
        const conflict=a.groups.has(next)||b.groups.has(net);

        add(conflict?'net_reuse':'net_name',[...ids].sort(),'网络 '+net,net,next,a.pads.get(ids[0]).line,b.pads.get(ids[0]).line,ids.length);
      }
    }
    const union=(x,y)=>[...new Set([...x.keys(),...y.keys()])].sort();
    for(const id of union(a.components,b.components)){
      const x=a.components.get(id),y=b.components.get(id);
      if(!x||!y) {
        const record=c=>c?Object.fromEntries([...c.fields].sort(([p],[q])=>p<q?-1:1).map(([k,v])=>[k,v.value])):null;
        add('component',id,(x||y).name,record(x),record(y),x?.line,y?.line);
        continue;
      }
      for(const key of union(x.fields,y.fields)){
        const old=x.fields.get(key),next=y.fields.get(key);
        if(old?.value===next?.value)continue;
        add(key==='Designator'?'ref':'part',[id,key],x.name+' · '+key,old?.value??null,next?.value??null,old?.line,next?.line);
      }
    }
    for(const key of union(a.pads,b.pads)){
      const x=a.pads.get(key),y=b.pads.get(key),p=x||y;
      if(x&&y&&(x.net===y.net||labels.get(x.net)===y.net))continue;
      const c=(a.components.get(p.parent)||b.components.get(p.parent));
      add(!x||!y?'pad':!x.net||!y.net?'open':'pin',[p.parent,p.pad],c.name+'.'+p.pad,x?.net??null,y?.net??null,x?.line,y?.line);
    }
    const {layout,query}=placement.compare(a,b,add);
    const routingResult=routing.compare(a.tracks,b.tracks,add);
    const routes=routingResult.routes;
    const pourResult=copper.compare(a.pours,b.pours,add),pours=pourResult.pours;
    const inspected=other.compare(plan,add),records=inspected.records;
    const fpResult=fp.compare(plan.fp,add),footprints=fpResult.footprints;
    const expect=new Set();
    if(permit!==null){
      check(obj(permit)&&permit.board===a.uuid&&permit.schema===1&&Array.isArray(permit.changes),'许可文件的版本、格式或 PCB UUID 不符');
      for(const item of permit.changes){
        check(Array.isArray(item)&&item.length===4,'许可需要明确的变更类型、对象、原值和目标值');
        const k=JSON.stringify(item);check(!expect.has(k),'许可清单有重复项');expect.add(k);
      }
    }
    for(const row of rows)row.approved=expect.delete(JSON.stringify(row.entry));
    inspected.bind();fpResult.bind();
    const missing=[...expect].map(k=>JSON.parse(k));
    const pending=rows.filter(r=>!r.approved).length;
    const problems=[...new Set([...a.hints,...b.hints])];
    if(footprints.summary.issues)problems.push('封装引用有 '+footprints.summary.issues+' 处无法核实，见封装焊盘核对。');
    if(pours.orphans)problems.push('有 '+pours.orphans+' 个铜区存在无对应定义的填充记录，请检查原始工程。');
    if(routes.uncertain)problems.push('检测到 '+routes.uncertain+' 处同网同层直线重叠，无法唯一判定线宽，已从长度和许可中排除。请单独复核。');
    if(layout.coverage==='partial')problems.push('布局字段不全，涉及 '+layout.partial+' 个元件，请检查原始记录');
    const {impact,trace,evidence,byId}=connectivity(a,b);
    const report={schema:1,board:a.uuid,base:summary(a),head:summary(b),rows,missing,pending,problems,
      layout,routes,pours,records,footprints,status:pending||missing.length||problems.length?'review':'match',impact};
    return {report,trace,evidence,byId,layout:query,routes:routingResult.query,pours:pourResult.query,records:inspected.query,recordEvidence:inspected.evidence,
      footprints:fpResult.query,footprintEvidence:fpResult.evidence,footprintDrawing:fpResult.drawing};
  }
  function compare(...args){return analyze(...args).report;}
  const contract=(report,rows=report.rows)=>({schema:1,board:report.board,changes:rows.map(r=>r.entry)});
  const kinds={footpad:'封装焊盘',record:'工程记录',pour:'铺铜记录',route:'走线区间',placement:'布局变化',net_reuse:'网名复用',net_name:'同组改名',component:'器件增删',ref:'位号变化',part:'选型变化',pad:'焊盘记录增删',open:'空网切换',pin:'焊盘换网'};
  return {read,summary,analyze,browser,compare,contract,kinds};
})();
if (typeof module!=='undefined') module.exports=BoardDelta;

