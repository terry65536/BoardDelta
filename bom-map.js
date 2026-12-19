'use strict';
// The viewport uses a common metric frame across both faces. Markers indicate
// component origins only. No invented board boundary, pads or part outlines.
const BoardBomMap=(()=>{
  const palette={part:'#ffad78',missing:'#ffd272',duplicate:'#d5b2ff',quantity:'#ffd272',
    ok:'#60e1c6',blocked:'#ffad78',excluded:'#a8bdc5'};
  const cut=(s,n)=>[...String(s??'')].length>n?[...String(s)].slice(0,n-1).join('')+'…':String(s??'');
  const esc=s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'�')
    .replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const fmt=n=>Number(n.toFixed(2));
  const measure=n=>Number(n.toFixed(4));
  const label=(x,y,s,c,size=13,w=500,align='start')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+align+'" fill="'+c+'" font-weight="'+w+'" font-size="'+size+'">'+esc(s)+'</text>';
  const sideName=side=>side==='bottom'?'底层 · 左右镜像':'顶层 · 俯视';
  function draw(report,labels,{side='top',index=-1,zoom=1,narrow=false,exported=false,rowIndex=0}={}){
    const {items,summary}=report.positions;
    if(!['top','bottom'].includes(side)||!summary[side]||![1,2,4,8,16].includes(zoom))throw Error('定位视图参数无效');
    const active=items[index]?.side===side?items[index]:null;
    const bottom=side==='bottom',sign=bottom?-1:1;
    const small=narrow&&!exported,W=small?360:exported?940:768,H=small?285:exported?445:306;
    const dx=small?49:83,dy=small?60:64;
    let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
    for(const p of items)if(p.side!=='unplaced'){
      minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);
      minY=Math.min(minY,p.y);maxY=Math.max(maxY,p.y);
    }
    const base=Math.min((W-2*dx)/(maxX-minX||1),(H-2*dy)/(maxY-minY||1),3);
    const scale=base*zoom;
    const cx=active&&zoom>1?active.x:(minX+maxX)/2,cy=active&&zoom>1?active.y:(minY+maxY)/2;
    const X=x=>fmt(W/2+sign*(x-cx)*scale),Y=y=>fmt(H/2-(y-cy)*scale);
    const step=(small?66:94)*0.0254/scale,ten=10**Math.floor(Math.log10(step));
    const mm=[5,2,1].find(k=>k*ten<=step)*ten;
    const bar=fmt(scale*mm/0.0254),spacing=bar<42?bar*2:bar;
    const gridX=fmt(W/2-spacing*Math.floor(W/2/spacing)),gridY=fmt(H/2-spacing*Math.floor(H/2/spacing));
    const muted='#98bbca',ink='#e5f5fa',cyan='#74e7d2',paper='#0c2b39';
    const head=exported?84:0,foot=exported?130:0;
    let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+(H+head+foot)+'" width="'+W+'" height="'+(H+head+foot)+'" font-family="Consolas,Microsoft YaHei,monospace" role="'+(exported?'img':'group')+'" aria-label="PCB 元件原点 · '+sideName(side)+'">'+
      '<title>'+esc(cut(report.board.title,48))+' · '+sideName(side)+' · 元件原点</title>'+
      '<defs><pattern id="blgrid" width="'+spacing+'" height="'+spacing+'" x="'+gridX+'" y="'+gridY+'" patternUnits="userSpaceOnUse"><path d="M0 '+spacing+'V0H'+spacing+'" stroke="#245060" fill="none"/><circle r="1.6" fill="#49768a"/></pattern></defs>';
    if(exported){
      svg+='<rect width="'+W+'" height="'+(H+head+foot)+'" fill="'+paper+'"/>'+
        label(24,35,'板差   /   '+cut(report.board.title,24)+'    '+sideName(side),ink,21,700)+
        label(W-24,35,cut(report.variant?.title||'基础设计',16),cyan,16,600,'end')+
        label(24,65,cut(report.source.file,32)+(report.source.sheet?'  /  '+cut(report.source.sheet,22):'')+'    ·    当前面 '+summary[side]+' 个原点，待查 '+summary[side+'Review']+' 个',muted,14);
    }
    svg+='<g transform="translate(0 '+head+')"><rect width="'+W+'" height="'+H+'" fill="'+paper+'"/><rect width="'+W+'" height="'+H+'" fill="url(#blgrid)"/>';
    const selected=active?{x:X(active.x),y:Y(active.y)}:null;
    if(selected)svg+='<path stroke="#88d8c5" opacity=".44" fill="none" stroke-width="1" stroke-dasharray="5 6" d="M0 '+selected.y+'H'+W+' M'+selected.x+' 0V'+H+'"/>';
    const candidates=[],taken=new Set();
    let visible=0;
    // Choose the active record first, then reviews, then context. Avoid a
    // quadratic label pass on dense boards. All points remain in the BOM list.
    const add=p=>{
      const x=X(p.x),y=Y(p.y);
      if(x<13||x>W-13||y<36||y>H-37)return;
      visible++;
      const key=Math.floor(x/10)+'/'+Math.floor(y/10);
      if(taken.has(key)||candidates.length>=1400)return;
      taken.add(key);candidates.push({p,x,y});
    };
    if(active)add(active);
    for(const review of [true,false])for(const p of items){
      if(p.side===side&&p!==active&&review===!['ok','excluded'].includes(p.kind))add(p);
    }
    let marks='',captions='';
    const boxes=[];
    const busy=(l,t,r,b)=>boxes.some(q=>l<q.r&&r>q.l&&t<q.b&&b>q.t);
    const maxLabels=small?20:exported?100:60;
    const count=candidates.length;
    for(const {p,x,y} of candidates){
      const focus=p===active,c=palette[p.kind]||palette.blocked,ref=cut(p.ref,small?8:13);
      const radius=focus?10:count>180?3.5:count>52?5:7;
      const tooltip=cut(p.ref,72)+' · '+labels[p.kind]+' · '+measure(p.xMm)+', '+measure(p.yMm)+' mm';
      const attrs=exported?'':' data-bl="'+p.index+'" tabindex="0" role="button" aria-label="'+esc(tooltip)+'" aria-pressed="'+focus+'"';
      let marker='<g transform="translate('+x+' '+y+')"'+attrs+'><title>'+esc(tooltip)+'</title>';
      if(focus)marker+='<circle r="19" fill="'+c+'" fill-opacity=".13" stroke="'+c+'" stroke-width="1.2"/><circle r="14" fill="none" stroke="#fcffff" stroke-width="1.7"/>';
      marker+='<circle r="'+radius+'" fill="'+paper+'" stroke="'+c+'" stroke-width="'+(focus?3:2.3)+'"/>'+
        '<circle r="'+(radius*.46)+'" fill="'+c+'"/>';
      if(!exported)marker+='<circle r="'+(count>120?6:13)+'" fill="transparent" class="blhit"/>';
      marker+='</g>';
      marks=marker+marks;
      if(boxes.length>=maxLabels)continue;
      const size=focus?16:14;
      const w=Math.ceil(Array.from(ref).reduce((a,c)=>a+(c.charCodeAt(0)<128 ? .63 : 1.02)*size,0))+14;
      const gap=focus?23:11;
      for(const [l,t] of [[x+gap,y-12],[x-w-gap,y-12],[x-w/2,y-gap-24],[x-w/2,y+gap]]){
        if(l<4||l+w>W-4||t<27||t+24>H-27||busy(l-4,t-2,l+w+4,t+26))continue;
        if(candidates.some(q=>q.p!==p&&q.x>=l-10&&q.x<=l+w+10&&q.y>=t-10&&q.y<=t+34))continue;
        boxes.push({l,t,r:l+w,b:t+24});
        captions+='<g'+(exported?'':' data-bllabel="'+p.index+'" cursor="pointer"')+'><rect x="'+l+'" y="'+t+'" rx="5" width="'+w+'" height="24" fill="'+(focus?c:paper)+'" fill-opacity="'+(focus?1:.87)+'"/>'+
          label(l+w/2,t+17,ref,focus?paper:c,size,700,'middle')+'</g>';
        break;
      }
    }
    const hidden=visible-count;
    svg+=marks+captions+label(16,22,sideName(side),cyan,13,600)+
      label(W-16,22,(bottom?'← +X':' +X →')+'     ↑ +Y',muted,13,600,'end')+
      '<path d="M17 '+(H-18)+'v5h'+bar+'v-5" stroke="'+muted+'" stroke-width="1.6" fill="none"/>'+
      label(25+bar,H-12,Number(mm.toPrecision(4))+' mm',muted,12)+
      label(W-16,H-12,(hidden?hidden+' 个密集点省略   ':'')+count+' / '+summary[side]+' 原点',muted,12,500,'end')+'</g>';
    if(exported){
      const y=H+head;
      const t=active&&report.items[active.index],r=t&&report.lines[t.lines[rowIndex]];
      const field=r&&t.discrepancies.find(d=>d.index===r.index)?.fields[0];
      const address=r?.addresses? r.addresses.ref+(field&&r.addresses[field]?' · '+r.addresses[field]:''):'L'+r?.line;
      svg+='<path d="M0 '+y+'H'+W+'" stroke="#2a5463"/>';
      if(active){
        const a=active;
        svg+=label(24,y+30,cut(a.ref,19)+'   '+labels[a.kind]+'   X '+measure(a.xMm)+' mm    Y '+measure(a.yMm)+' mm    原始角度 '+(a.angle===null?'未知':a.angle+'°'),ink,16,700)+
          label(24,y+59,cut(a.source.file,30)+'  L'+a.source.line+(r?'   /   表格 '+address+(t.lines.length>1?'（第 '+(rowIndex+1)+' / '+t.lines.length+' 行）':''):'   /   无对应表行'),muted,14);
      }else svg+=label(24,y+37,'未在本面选中元件',muted,15);
      svg+=label(24,y+88,'橙色  字段不符或需核实　　黄  缺失或用量异常　　紫  重复　　绿  一致　　灰  已排除',ink,14)+
        label(24,y+114,'仅示 PCB 元件原点，坐标与角度按原文件记载。密集点和标签可能省略，完整清单见 JSON。',muted,13);
    }
    return svg+'</svg>';
  }
  return {draw,sideName,measure};
})();
if(typeof module!=='undefined')module.exports=BoardBomMap;
