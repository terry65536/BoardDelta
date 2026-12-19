'use strict';
function routePanel($,esc){
  const names=BoardRoutes.names,fmt=x=>BoardMap.fmt(x,5),layer=BoardMap.layer;
  const mobile=typeof matchMedia==='function'?matchMedia('(max-width:680px)'):null;
  let report=null,items=[],visible=[],hot=[],netList=[],layerList=[],mode='both',focused=0,zoom=false;
  const approvals=new Map(),ids=new Map();
  const ok=p=>approvals.get(JSON.stringify(p.id));
  const xy=a=>'('+a.map(fmt).join(', ')+')';
  const unit=v=>v==null?'—':fmt(v)+' mil';
  const short=(s,n)=>Array.from(s).length>n?Array.from(s).slice(0,n-1).join('')+'…':s;
  const describe=p=>p.kind==='uncertain'?'重叠待核':p.kind==='same'?unit(p.before):
    (p.before===null?'无':fmt(p.before))+' → '+(p.after===null?'无':fmt(p.after))+' mil';
  const label=p=>p.net+' · '+layer(p.layer)+' · '+names[p.kind];
  const colors={narrowed:'#ffad69',removed:'#ffad69',added:'#57e5be',widened:'#57e5be',same:'#709bac',uncertain:'#e4a6ff'};
  const clean=s=>esc(String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'�'));
  function graph(save){
    const p=items[focused],small=!save&&mobile?.matches;
    const w=small?460:850,h=small?312:367,pad=small?38:68;
    const source=zoom?[focused]:visible;
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
    for(const i of source)for(const [x,y] of [items[i].from,items[i].to]){
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
    }
    const scale=Math.min((w-2*pad)/Math.max(1,x1-x0),(h-98)/Math.max(1,y1-y0));
    const f=v=>Number(v.toFixed(3));
    const X=x=>f(w/2+(x-(x0+x1)/2)*scale),Y=y=>f(h/2+9-(y-(y0+y1)/2)*scale);
    const text=(x,y,s,fill='#d6e9ec',size=14,align='start',weight=400)=>
      '<text x="'+f(x)+'" y="'+f(y)+'" text-anchor="'+align+'" font-size="'+size+'" font-weight="'+weight+'" fill="'+fill+'">'+clean(s)+'</text>';
    const light='#c5e2e3',cold='#88aeba',bg='#0c2531';
    const modeName={both:'前后叠加',base:'改版前',head:'改版后'}[mode];
    let art='',markers='',notes='',drawn=0,skip=0;
    const inFrame=t=>!(X(t.from[0])>w||X(t.to[0])<0||Math.min(Y(t.from[1]),Y(t.to[1]))>h||Math.max(Y(t.from[1]),Y(t.to[1]))<0);
    const order=[focused,...visible.filter(i=>i!==focused)];
    const plotted=[],tags=new Map();
    for(const i of order){
      const t=items[i];
      if(!inFrame(t))continue;
      if(mode==='base'&&!t.baseLines.length||mode==='head'&&!t.headLines.length)continue;
      if(drawn>=2400){skip++;continue}
      drawn++;plotted.push(i);
      if(!tags.has(t.net)||tags.get(t.net).from[0]>t.from[0])tags.set(t.net,t);
    }
    const joints=new Set();
    for(const i of plotted.reverse()){
      const t=items[i],active=i===focused,c=colors[t.kind];
      const x=X(t.from[0]),y=Y(t.from[1]),u=X(t.to[0]),v=Y(t.to[1]);
      const size=width=>Math.max(1.8,Math.min(27,(width||4)*scale));
      const line=(color,width,opacity=1,dash='')=>'<path d="M'+x+' '+y+'L'+u+' '+v+'" fill="none" stroke="'+color+
        '" stroke-width="'+f(width)+'" opacity="'+opacity+'"'+(dash?' stroke-dasharray="'+dash+'"':'')+'/>';
      const base=size(t.before),head=size(t.after);
      let g='<g data-span="'+i+'"><title>'+clean(label(t)+'  '+describe(t))+'</title>';
      if(active)g+=line(c,Math.max(base,head)+13,0.18);
      if(t.kind==='uncertain')g+=line(c,5,1,'5 3');
      else if(mode==='base')g+=line(t.kind==='same'?colors.same:'#ffad69',base);
      else if(mode==='head')g+=line(t.kind==='same'?colors.same:'#57e5be',head);
      else if(t.kind==='narrowed'||t.kind==='widened'){
        g+=line(c,Math.max(base,head,Math.min(base,head)+4));
        g+=line(t.kind==='narrowed'?'#704a35':'#235d5c',Math.min(base,head));
      }else g+=line(c,Math.max(base,head),1,t.kind==='removed'?'5 4':'');
      // Fill a joint only if the exact endpoint is shared by unchanged spans.
      if(t.kind==='same')for(const [x0,y0] of [t.from,t.to]){
        const key=JSON.stringify([t.net,t.layer,x0,y0,t.before]);
        if(joints.has(key))g+='<circle cx="'+X(x0)+'" cy="'+Y(y0)+'" r="'+f(base/2)+'" fill="'+c+'"/>';
        joints.add(key);
      }
      if(t.kind!=='same'||active)for(const [a,b] of [[x,y],[u,v]])g+='<circle cx="'+a+'" cy="'+b+'" r="'+(active?5:3.4)+'" fill="'+bg+'" stroke="'+(active?light:c)+'" stroke-width="2"/>';
      g+=line('transparent',Math.max(15,base,head))+'</g>';
      art+=g;
    }
    const used=[];
    for(const [name,t] of tags){
      const x=X(t.from[0]),y=Y(t.from[1]);
      if(x<0||x>w||y<16||y>h-15||used.some(z=>Math.abs(y-z)<22)||used.length>=10)continue;
      used.push(y);
      markers+='<circle cx="'+x+'" cy="'+y+'" r="3.6" stroke="#81a7b6" fill="'+bg+'" stroke-width="1.5"/>';
      const tx=x<62?x+3:x-9;
      notes+=text(tx,x<62?y-12:y+5,short(name,small?5:7),cold,small?14:13,x<62?'start':'end',700);
    }
    const mid=(X(p.from[0])+X(p.to[0]))/2,top=(Y(p.from[1])+Y(p.to[1]))/2;
    const here=plotted.includes(focused);
    const display=here?(mode==='both'||p.kind==='uncertain'?describe(p):unit(mode==='base'?p.before:p.after)):'该版本无此区间';
    const labelWidth=Math.min(w-26,Math.max(112,Array.from(display).length*9+22));
    const labelX=Math.max(12,Math.min(w-labelWidth-12,mid-labelWidth/2));
    const labelY=top>46?top-42:top+16;
    notes+='<path stroke="#d3edeb" d="M'+mid+' '+top+' V'+(labelY+13)+'" stroke-dasharray="2 3"/>'+
      '<rect rx="6" x="'+labelX+'" y="'+labelY+'" width="'+labelWidth+'" height="26" fill="#e0f3f0"/>'+
      text(labelX+labelWidth/2,labelY+18,display,bg,14,'middle',700);
    const ruler=10**Math.floor(Math.log10(90/scale)),len=f(ruler*scale);
    const total=h+(save?160:0),offset=save?58:0;
    const info='绘出 '+drawn+' 段'+(skip?' · 另 '+skip+' 段未绘':'');
    const title=label(p)+' · '+modeName;
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+total+'" viewBox="0 0 '+w+' '+total+'" role="img" aria-label="'+clean(title)+'" font-family="Consolas,Microsoft YaHei,monospace">'+
      '<title>'+clean(title)+'</title><defs><pattern id="rtGrid" width="17" height="17" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#224552"/></pattern><clipPath id="rtClip"><rect width="'+w+'" height="'+h+'"/></clipPath></defs>'+
      '<rect width="100%" height="100%" fill="'+bg+'"/>'+
      (save?text(24,33,'板差  /  '+short(label(p),39),light,19,'start',700)+text(w-26,33,modeName+'   '+info,cold,14,'end'):'')+
      '<g transform="translate(0 '+offset+')" clip-path="url(#rtClip)"><rect width="100%" height="'+h+'" fill="url(#rtGrid)"/>'+
      art+'<g pointer-events="none">'+markers+notes+'<path d="M17 '+(h-14)+'v6m0 -3h'+len+'v3m0 -3v-3" stroke="'+cold+'" fill="none"/>'+
      text(26+len,h-7,fmt(ruler)+' mil',cold,12)+text(w-16,h-7,'+Y ↑',cold,12,'end')+'</g></g>'+
      (save?text(24,h+82,'原始区间  '+xy(p.from)+' → '+xy(p.to)+' mil    长度 '+fmt(p.length)+' mil',light,15)+
        text(24,h+109,'线宽  '+describe(p)+'    旧版 '+witness(p.baseLines)+'    新版 '+witness(p.headLines),light,14)+
        text(24,h+137,'仅展示有网名的 LINE，颜色和线宽为示意。实际电气连通性需另行复核。',cold,13):'')+'</svg>';
    return {svg,info};
  }
  function witness(arr){return arr.length?arr.slice(0,3).map(l=>'L'+l).join('、')+(arr.length>3?' 等 '+arr.length+' 行':''):'无对应段'}
  function paint(){
    if(!items.length)return;
    const result=graph(false);
    $('#rplot').innerHTML=result.svg;
    $('#rvisible').textContent=result.info;
    $('#rzoom').textContent=zoom?'恢复全图':'放大选段';
    $('#rmode').innerHTML=[['base','改版前'],['both','叠加'],['head','改版后']].map(([k,n])=>
      '<button data-show="'+k+'" aria-pressed="'+(k===mode)+'">'+n+'</button>').join('');
  }
  function render(){
    if(!items.length)return;
    const p=items[focused],n=hot.indexOf(focused);
    const status=p.kind==='uncertain'?'重叠待核':p.kind==='same'?'记录一致':ok(p)?'已匹配':'未匹配';
    const face=(side,width)=>'<div><small>'+side+'线宽</small><b>'+(width==null?'—':fmt(width))+'</b></div>';
    const evidence=[['起点',xy(p.from)],['终点',xy(p.to)],['旧版',witness(p.baseLines)],['新版',witness(p.headLines)]];
    const extra=p.kind==='uncertain'?'<p>多条同网同层直线重叠，旧版和新版分别有 '+p.overlap.join(' 和 ')+' 段。每侧仅示一条证据行，需单独复核。</p>':'';
    $('#rinfo').innerHTML='<div class="line"><h3>'+esc(p.net)+'</h3><span class="tag '+(ok(p)||p.kind==='same'?'pass':'')+'">'+status+'</span></div>'+
      '<div class="rpair">'+face('旧版',p.before)+'<span>→</span>'+face('新版',p.after)+'</div>'+
      '<div class="line"><span class="rchange '+(['added','widened'].includes(p.kind)?'plus':'')+'">'+layer(p.layer)+' · '+names[p.kind]+'</span><small>单位 mil</small></div>'+
      '<dl>'+evidence.map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl>'+
      '<p>区间长度　<strong>'+fmt(p.length)+' mil</strong>　'+fmt(p.length*0.0254)+' mm</p>'+extra;
    $('#rprev').disabled=$('#rnext').disabled=!hot.length||(hot.length===1&&n===0);
    $('#rindex').textContent=hot.length?'变化或待核　'+(n===-1?'—':n+1)+' / '+hot.length:'筛选范围内无变化';
    const start=n<0?0:Math.floor(n/5)*5;
    $('#rbuttons').hidden=!hot.length;
    $('#rbuttons').innerHTML=hot.slice(start,start+5).map(i=>'<button data-span="'+i+'" aria-pressed="'+(i===focused)+'">'+esc(label(items[i]))+'</button>').join('');
    paint();
  }
  function filter(force){
    const net=netList[+$('#rnet').value-1],layerId=layerList[+$('#rlayer').value-1];
    visible=[];
    for(let i=0;i<items.length;i++){
      const p=items[i];
      if((net===undefined||net===p.net)&&(layerId===undefined||layerId===p.layer))visible.push(i);
    }
    hot=visible.filter(i=>items[i].kind!=='same');
    focused=force??visible[0];zoom=false;
    render();
  }
  function options(keys,title,format){
    return '<option value="0">'+title+'</option>'+keys.map((k,i)=>'<option value="'+(i+1)+'">'+esc(format(k))+'</option>').join('');
  }
  function layers(){
    const net=netList[+$('#rnet').value-1];
    layerList=[...new Set(items.filter(t=>net===undefined||net===t.net).map(t=>t.layer))].sort((x,y)=>x-y);
    $('#rlayer').innerHTML=options(layerList,'全部层',layer);$('#rlayer').value='0';
  }
  $('#rnet').onchange=()=>{layers();filter()};
  $('#rlayer').onchange=()=>filter();
  $('#rplot').onclick=$('#rbuttons').onclick=e=>{
    const t=e.target.closest('[data-span]');if(!t)return;
    focused=Number(t.dataset.span);render();
  };
  $('#rmode').onclick=e=>{const t=e.target.closest('[data-show]');if(t){mode=t.dataset.show;paint()}};
  function step(delta){
    if(!hot.length)return;
    const n=hot.indexOf(focused);
    focused=hot[n<0?(delta===1?0:hot.length-1):(n+delta+hot.length)%hot.length];
    render();
  }
  $('#rprev').onclick=()=>step(-1);$('#rnext').onclick=()=>step(1);
  $('#rzoom').onclick=()=>{zoom=!zoom;paint()};
  $('#rsave').onclick=()=>{
    if(!items.length)return;
    const doc=graph(true).svg,a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([doc],{type:'image/svg+xml'}));
    a.download='boarddelta-routes.svg';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  };
  if(mobile)mobile.addEventListener('change',paint);
  return {
    update(audit){
      report=audit?.report;items=report?.routes.items||[];netList=[];layerList=[];visible=[];hot=[];mode='both';zoom=false;
      approvals.clear();ids.clear();
      $('#routes').hidden=!items.length;
      for(const k of ['#rinfo','#rplot','#rbuttons','#rnet','#rlayer','#rcount','#rscope'])$(k).innerHTML='';
      if(!items.length)return;
      const r=report.routes;
      for(const row of report.rows)if(row.kind==='route')approvals.set(JSON.stringify(row.id),row.approved);
      items.forEach((p,i)=>{if(p.id)ids.set(JSON.stringify(p.id),i)});
      netList=[...new Set(items.map(t=>t.net))].sort();
      $('#rnet').innerHTML=options(netList,'全部网络',x=>x);$('#rnet').value='0';layers();
      $('#rcount').textContent='原始线段 '+r.baseLines+' → '+r.headLines+'　变化 '+r.changed+' 处';
      const omitted=Object.entries({unnamed:'无名直线',arc:'圆弧',via:'过孔',pour:'铺铜'}).filter(([k])=>r.excluded.base[k]||r.excluded.head[k])
        .map(([k,t])=>t+' '+r.excluded.base[k]+' → '+r.excluded.head[k]);
      $('#rscope').textContent='仅比较有网名的 LINE 直线。同网同层的共线区间会合并。线宽为示意，以记录值为准。'
        +(omitted.length?'未纳入的记录包括 '+omitted.join('、')+'。':'');
      filter();
    },
    focusRow(row){
      if(row.kind!=='route')return;
      $('#rnet').value='0';layers();mode='both';filter(ids.get(JSON.stringify(row.id)));
      $('#routes').scrollIntoView({block:'start'});
    }
  };
}
