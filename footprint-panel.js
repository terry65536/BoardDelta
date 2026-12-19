'use strict';
function footprintPanel($,esc,download,selected,toggle){
  const fields=new Map(Object.entries({'/centerX':'中心 X','/centerY':'中心 Y','/padAngle':'焊盘角度','/num':'焊盘号','/layerId':'层号',
    '/defaultPad/width':'焊盘宽度','/defaultPad/height':'焊盘高度','/defaultPad/padType':'焊盘形状',
    '/hole/width':'孔宽','/hole/height':'孔高','/hole/holeType':'孔型','/plated':'电镀标记','':'整条记录'}));
  const action={added:'新增',removed:'移除',modified:'修改'};
  const what={missing_def:'缺少封装定义',missing_pad:'找不到物理焊盘',number:'焊盘号不符',ambiguous:'同一物理焊盘有多条绑定'};
  const ids=new Map(),rowIds=new Map();
  const key=(uuid,pid)=>JSON.stringify([uuid,pid]);
  let audit=null,items=[],current=0,mode='both',fieldOffset=0,refOffset=0,shapes=[];
  const active=()=>items[current],line=n=>n?'L'+n:'未记录';
  const number=p=>(p.after||p.before).num??'—';
  const sideText=(a,b)=>a===b?a:a+' → '+b;
  const short=(s,n)=>Array.from(String(s)).length>n?Array.from(String(s)).slice(0,n-1).join('')+'…':String(s);
  const fmt=x=>BoardMap.fmt(x,5);
  function diagram(){
    if(!active())return;
    const p=active(),w=680,h=308;
    const located=t=>t&&Number.isFinite(t.x)&&Number.isFinite(t.y)&&Math.abs(t.x)<=1e9&&Math.abs(t.y)<=1e9;
    const simple=t=>located(t)&&['ELLIPSE','RECT'].includes(t.shape)&&t.width>0&&t.height>0&&t.width<1e8&&t.height<1e8;
    const points=shapes.flatMap(s=>[s.before,s.after]).filter(located);
    const panel=$('#fpPlot');
    $('#fpModes').innerHTML=[['base','改版前'],['both','叠加'],['head','改版后']].map(([k,v])=>
      '<button data-fmode="'+k+'" aria-pressed="'+(k===mode)+'">'+v+'</button>').join('');
    if(!points.length){panel.innerHTML='<p>缺少可绘制的中心坐标，请查看字段。</p>';$('#fpMapNote').textContent='';return}
    let left=Infinity,right=-Infinity,top=-Infinity,bottom=Infinity;
    for(const t of points){
      const rad=(t.angle||0)*Math.PI/180,cs=Math.abs(Math.cos(rad)),sn=Math.abs(Math.sin(rad));
      const dx=simple(t)?(t.width*cs+t.height*sn)/2:1,dy=simple(t)?(t.width*sn+t.height*cs)/2:1;
      left=Math.min(left,t.x-dx);right=Math.max(right,t.x+dx);top=Math.max(top,t.y+dy);bottom=Math.min(bottom,t.y-dy);
    }
    const scale=Math.min((w-152)/Math.max(right-left,1),(h-54)/Math.max(top-bottom,1));
    const f=x=>Number(x.toFixed(3)),X=x=>f(w/2+(x-(left+right)/2)*scale),Y=y=>f(h/2-(y-(top+bottom)/2)*scale);
    const text=(x,y,s,c='#acc9d0',size=15,align='middle')=>'<text x="'+f(x)+'" y="'+f(y)+'" text-anchor="'+align+'" font-weight="600" font-size="'+size+'" fill="'+c+'">'+esc(s)+'</text>';
    const title=p.title+' · 焊盘 '+number(p);
    let drawing='',tags='',count=0;
    function shape(t,style){
      const old=style==='old',now=style==='new',color=old?'#ffb76a':now?'#63f2c8':'#739eaf';
      const x=X(t.x),y=Y(t.y),a=f(-(t.angle||0)%360);
      const stroke='stroke="'+color+'" stroke-width="'+(now||old?2.4:1.6)+'" '+(old?'stroke-dasharray="6 4" ':'')+'fill="'+(old?'url(#wasFill)':now?'#17594f':'#1d4251')+'"';
      if(!simple(t))return '<path d="M'+(x-6)+' '+y+'h12M'+x+' '+(y-6)+'v12" stroke="'+color+'" stroke-width="2"/>';
      const rx=f(t.width*scale/2),ry=f(t.height*scale/2);
      const body=t.shape==='RECT'?'<rect x="'+(-rx)+'" y="'+(-ry)+'" width="'+(rx*2)+'" height="'+(ry*2)+'" '+stroke+'/>':
        '<ellipse rx="'+rx+'" ry="'+ry+'" '+stroke+'/>';
      const hole=t.hole&&t.hole.shape==='ROUND'&&t.hole.width>0&&t.hole.height>0&&t.hole.width<=t.width&&t.hole.height<=t.height?
        '<ellipse fill="#0c2734" stroke="'+color+'" rx="'+f(t.hole.width*scale/2)+'" ry="'+f(t.hole.height*scale/2)+'" stroke-width="1.7"/>':'';
      return '<g transform="translate('+x+' '+y+') rotate('+a+')">'+body+hole+'</g>';
    }
    // Reserve the focus first when capping large packages. Draw it last.
    const chosen=shapes.find(t=>t.id===p.padId);
    const toShow=shapes.filter(t=>t!==chosen).slice(0,599).concat(chosen?[chosen]:[]);
    for(const s of toShow){
      const was=mode!=='head'&&located(s.before),now=mode!=='base'&&located(s.after);
      if(!was&&!now)continue;
      const index=ids.get(key(p.uuid,s.id)),pick=index===current,changed=index!==undefined;
      const t=now?s.after:s.before,x=X(t.x),y=Y(t.y);
      count++;
      let g='<g'+(changed?' data-fp="'+index+'"':'')+'><title>'+esc(s.id+' · '+(t.num??'—'))+'</title>';
      if(!changed)g+=shape(t,'plain');
      else{
        if(was)g+=shape(s.before,'old');
        if(now)g+=shape(s.after,'new');
        // Redraw old outline over the new shape so increases remain distinguishable.
        if(was&&now&&simple(s.before)){
          const outline=shape(s.before,'old').replace('fill="url(#wasFill)"','fill="none"').replace('fill="#0c2734"','fill="none"');
          g+=outline;
        }
      }
      if(pick)g+='<circle cx="'+x+'" cy="'+y+'" r="4" stroke="#dcfdf7" stroke-width="2" fill="#0c2734"/>';
      if(changed)g+='<circle cx="'+x+'" cy="'+y+'" r="13" fill="transparent"/>';
      drawing+=g+'</g>';
      if(toShow.length<=18||pick){
        const side=x<w/2?-1:1,half=simple(t)?scale*(Math.abs(Math.cos((t.angle||0)*Math.PI/180))*t.width+Math.abs(Math.sin((t.angle||0)*Math.PI/180))*t.height)/2:8;
        const labelX=Math.min(w-40,Math.max(40,x+side*(half+34)));
        if(pick)tags+='<rect x="'+(labelX-21)+'" y="'+(y-14)+'" rx="6" width="42" height="28" fill="#78f1d5"/>';
        tags+=text(labelX,y+6,short(t.num??s.id,4),pick?'#0b3441':changed?'#65ebc7':'#b8d5df',17);
      }
    }
    const ruler=10**Math.floor(Math.log10(82/scale)),len=f(ruler*scale);
    const absent=mode==='base'&&!p.before||mode==='head'&&!p.after;
    panel.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+esc(title)+'" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" font-family="Consolas,Microsoft YaHei,monospace">'+
      '<defs><pattern id="fgDots" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="1.25" cy="1.25" r="1" fill="#2b5060"/></pattern>'+
      '<pattern id="wasFill" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#604532"/><path d="M0 8L8 0" stroke="#d18d57"/></pattern></defs>'+
      '<rect width="100%" height="100%" fill="url(#fgDots)"/>'+
      '<path d="M0 154H680 M340 0V308" stroke="#3d6370" stroke-dasharray="3 6"/>'+drawing+
      '<g pointer-events="none">'+tags+'<path d="M12 287v8m0 -4h'+len+'v-4m0 4v4" stroke="#accdd6" fill="none"/>'+text(len+20,296,fmt(ruler)+' mil','#a5c7d1',13,'start')+
      (absent?text(340,298,'此版本没有该焊盘','#ffd193',14):'')+text(664,296,'+Y ↑','#a5c7d1',13,'end')+'</g></svg>';
    $('#fpMapNote').textContent='局部示意　'+count+' / '+shapes.length+' 个焊盘';
  }
  function refresh(){
    const p=active();if(!p)return;
    const picked=selected.has(rowIds.get(key(p.uuid,p.padId)));
    $('#fpPick').textContent=picked?'已选入 · 取消':'选入清单';
    $('#fpPick').setAttribute('aria-pressed',String(picked));
  }
  function fieldPage(){
    const p=active();
    const data=audit.footprints({scope:'fields',index:current,limit:4,offset:fieldOffset});
    $('#fpFields').innerHTML='<div class="fpCompare fpCol"><span>记录字段</span><span>改版前</span><span></span><span>改版后</span></div>'+
      data.items.map(d=>'<div class="fpCompare"><span title="'+esc(d.path)+'">'+esc(fields.get(d.path)??d.path)+'</span><b>'+esc(d.before)+'</b><i>→</i><b>'+esc(d.after)+'</b></div>').join('')+
      '<p>坐标及尺寸单位为 mil。选入清单时匹配这一个物理焊盘的完整记录。</p>';
    $('#fpFieldNav').hidden=data.total<=4;
    $('#fpFieldRange').textContent=(fieldOffset+1)+'–'+(fieldOffset+data.items.length)+' / '+p.count;
    $('#fpFieldsPrev').disabled=!fieldOffset;$('#fpFieldsNext').disabled=data.nextOffset===null;
  }
  function refPage(){
    const q=audit.footprints({scope:'refs',index:current,limit:8,offset:refOffset});
    $('#fpRefTitle').textContent='引用元件　'+q.total;
    $('#fpRefNav').hidden=q.total<=8;
    $('#fpRefsPrev').disabled=!refOffset;$('#fpRefsNext').disabled=q.nextOffset===null;
    $('#fpRefRange').textContent=(refOffset+1)+'–'+(refOffset+q.items.length)+' / '+q.total;
    const ref=t=>t?t.ref:'无引用';
    const signal=t=>!t?'—':!t.signal?'未绑定':!t.signal.verified?'待核实':t.signal.net||'空网';
    const source=t=>!t?'—':line(t.footprintLine)+' / '+line(t.signal?.line);
    $('#fpMembers').innerHTML=q.items.map(t=>'<div><div class="line"><b>'+esc(sideText(ref(t.before),ref(t.after)))+
      '</b><span>'+esc(sideText(signal(t.before),signal(t.after)))+'</span></div><small>封装 / 网络　'+esc(sideText(source(t.before),source(t.after)))+'</small></div>').join('')||
      '<p>两版均未发现通过 Footprint 属性引用该封装的元件。</p>';
  }
  function show(i){
    if(!items[i])return;
    current=i;fieldOffset=0;refOffset=0;mode='both';
    const p=active();
    $('#fpSelect').value=String(i);
    $('#fpTitle').textContent=p.title;
    $('#fpInfo').innerHTML='<div class="line"><h3>焊盘 '+esc(number(p))+' · '+action[p.action]+'</h3><span class="tag '+(p.approved?'pass':'')+'">'+(p.approved?'已匹配':'未匹配')+'</span></div>'+
      '<p>'+esc(p.uuid)+' / '+esc(p.padId)+'　'+line(p.before?.line)+' → '+line(p.after?.line)+'</p>';
    shapes=audit.footprintDrawing(i);
    diagram();fieldPage();refPage();refresh();
  }
  $('#fpPrev').onclick=()=>show((current-1+items.length)%items.length);
  $('#fpNext').onclick=()=>show((current+1)%items.length);
  $('#fpSelect').onchange=e=>show(Number(e.target.value));
  $('#fpPlot').onclick=e=>{const t=e.target.closest('[data-fp]');if(t)show(Number(t.dataset.fp))};
  $('#fpModes').onclick=e=>{const t=e.target.closest('[data-fmode]');if(t){mode=t.dataset.fmode;diagram()}};
  $('#fpRefsPrev').onclick=()=>{refOffset=Math.max(0,refOffset-8);refPage()};
  $('#fpRefsNext').onclick=()=>{if(refOffset+8<active().references){refOffset+=8;refPage()}};
  $('#fpFieldsPrev').onclick=()=>{fieldOffset=Math.max(0,fieldOffset-4);fieldPage()};
  $('#fpFieldsNext').onclick=()=>{if(fieldOffset+4<active().count){fieldOffset+=4;fieldPage()}};
  $('#fpSave').onclick=()=>{if(active())download('boarddelta-footprint.json',{board:audit.report.board,...audit.footprintEvidence(current)})};
  $('#fpPick').onclick=()=>{if(active())toggle(rowIds.get(key(active().uuid,active().padId)))};
  $('#fpAlerts').onclick=e=>{if(audit&&e.target.closest('[data-issues]'))download('boarddelta-footprint-issues.json',{board:audit.report.board,issues:audit.report.footprints.issues})};
  return {refresh,update(a){
    audit=a;items=[];current=0;shapes=[];ids.clear();rowIds.clear();
    $('#footprints').hidden=true;$('#fpSummary').open=false;
    for(const k of ['fpPlot','fpInfo','fpMembers','fpFields','fpLibraries','fpAlerts','fpSelect'])$('#'+k).innerHTML='';
    if(!a?.report.footprints.libraries.length)return;
    const {summary:s,libraries,issues}=a.report.footprints;
    items=a.report.footprints.items;
    items.forEach((p,i)=>ids.set(key(p.uuid,p.padId),i));
    a.report.rows.forEach((r,i)=>{if(r.kind==='footpad')rowIds.set(JSON.stringify(r.id),i)});
    $('#footprints').hidden=false;
    $('#fpGrid').hidden=$('#fpNav').hidden=$('#fpRefs').hidden=!items.length;
    $('#fpCount').textContent='变化 '+s.changedPads+' 个焊盘　涉及 '+s.affectedComponents+' 个元件';
    $('#fpLibraries').innerHTML=libraries.map(l=>'<span>'+esc(l.title)+' · '+esc(l.uuid)+'<br>焊盘 '+l.basePads+' → '+l.headPads+'　变化 '+l.changed+'　引用 '+l.refs.length+'</span>').join('');
    $('#fpAlerts').hidden=!issues.length;
    if(issues.length)$('#fpAlerts').innerHTML='<div class="line"><strong>引用待核实　'+issues.length+' 处</strong><button data-issues="yes">导出全部异常</button></div>'+
      issues.slice(0,4).map(t=>'<p>'+esc((t.side==='base'?'旧版':'新版')+' '+line(t.line)+'　'+t.ref+' · '+(t.padId||t.uuid)+'　'+what[t.code])+'</p>').join('');
    $('#fpSelect').innerHTML=items.map((p,i)=>'<option value="'+i+'">'+esc((i+1)+' / '+items.length+'　'+p.title+' · '+number(p)+' ['+p.padId+']')+'</option>').join('');
    $('#fpNext').disabled=$('#fpPrev').disabled=items.length<=1;
    show(0);
  },focusRow(row){
    if(row.kind!=='footpad')return;
    show(ids.get(JSON.stringify(row.id)));$('#footprints').scrollIntoView({block:'start'});
  },field(row,k){
    const p=items[ids.get(JSON.stringify(row.id))];
    return p?(fields.get(p.preview[0].path)||p.preview[0].path)+' '+p.preview[0][k]+(p.count>1?'　等 '+p.count+' 处':''):'';
  }};
}
