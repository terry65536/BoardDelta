'use strict';
function layoutPanel($,esc) {
  const {label,fmt,marks,layer,plot}=BoardMap;
  const small=typeof matchMedia==='function'?matchMedia('(max-width:680px)'):null;
  let audit=null,items=[],focus=0,zoom=1,mode='both',anchor=null,aligned=false,page=0;
  let byId=new Map(),approved=new Set(),offsets=[];
  const rel=()=>BoardPlacement.relative(items[focus],items[anchor]);
  const title=i=>label(items[i]);
  const err=t=>$('#mapError').textContent=t;
  const tag=(s,yes)=>'<span class="tag'+(yes?' pass':'')+'">'+esc(s)+'</span>';
  function paint(exported=false){
    if(!audit||!items.length)return;
    const alignedItems=aligned?items.map(p=>{
      const d=items[anchor].move;
      const after=BoardPlacement.located(p.after)?{...p.after,x:p.after.x-d.dx,y:p.after.y-d.dy}:p.after;
      const move=BoardPlacement.relative(p,items[anchor]);
      return {...p,after,move,changed:p.changed&&(!move||move.distance>1e-9||p.layerChanged||!!p.turn||
        ['angle','layerId'].some(k=>p.before?.[k]==null||p.after?.[k]==null))};
    }):items;
    const result=plot({items:alignedItems,focus,mode,zoom,anchor,small:!exported&&small?.matches,
      exported,board:audit.report.board,residual:rel(),original:items[focus],aligned});
    if(exported)return result.svg;
    $('#plot').innerHTML=result.svg||'<p>没有可绘制的完整坐标。可按位号查阅现有字段。</p>';
    $('#mapInfo').textContent=(aligned?'已对齐 · ':'')+'视口 '+result.count+' 个'+(result.omitted?' · 另 '+result.omitted+' 个未绘':'')+'  /  '+zoom+'×';
    $('#mapExport').disabled=!result.svg;
    $('#fit').textContent=zoom===1?'全图':zoom+'×';
    $('#less').disabled=zoom===1;$('#more').disabled=zoom===64;
    $('#modes').innerHTML=[['before','改版前'],['both','叠加'],['after','改版后']].map(([id,t])=>
      '<button data-mode="'+id+'" aria-pressed="'+(mode===id)+'">'+t+'</button>').join('');
  }
  function render(){
    if(!audit||!items.length)return;
    const p=items[focus],x=p.before,y=p.after,m=p.move;
    err('');
    const stat=p.changed?approved.has(p.id)?tag('已匹配',true):tag('未匹配',false):'';
    const at=t=>t?'L'+t.line:'缺失';
    const show=(t,k)=>t?.[k]==null?'—':k==='layerId'?layer(t[k]):fmt(t[k],7)+(k==='angle'?'°':'');
    const specs=[['X','x'],['Y','y'],['角度','angle'],['层','layerId']].map(([k,v])=>{
      const diff=(v==='angle'&&p.turn!==null?p.turn!==0:x?.[v]!==y?.[v]);
      return '<span>'+k+'</span><b>'+show(x,v)+'</b><b class="'+(diff?'diff':'')+'">'+show(y,v)+'</b>';
    }).join('');
    $('#inspect').innerHTML='<div class="line"><h3>'+esc(title(focus))+'</h3>'+stat+'</div>'+
      '<div class="distance"><b>'+(m?fmt(m.distanceMm,6)+' mm':'不可比')+'</b><span class="status">'+marks(p)+'</span></div>'+
      '<small>'+(m?'ΔX '+fmt(m.dx,5,true)+'　ΔY '+fmt(m.dy,5,true)+' mil':'坐标不全')+
      (p.turn!=null?'　Δθ '+fmt(p.turn,5,true)+'°':'')+'</small>'+
      '<div class="specs"><span>原始</span><span>旧版 · '+at(x)+'</span><span>新版 · '+at(y)+'</span>'+specs+'</div>';
    const q=rel();
    $('#aligned').hidden=anchor===null;$('#align').checked=aligned;
    $('#relativeInfo').innerHTML=anchor===null?'可按所选版本指定参考元件，查看相对位移。':
      '相对 '+esc(title(anchor))+'　<strong>'+(q?fmt(q.distanceMm,6)+' mm':'不可比')+'</strong>'+
        (q?'　('+fmt(q.dx,5,true)+', '+fmt(q.dy,5,true)+') mil':'');
    $('#residual').hidden=!offsets.length;
    $('#residual').textContent='仍有偏移 '+offsets.length+' 个 · '+(offsets.length===1?'定位':'下一项')+' →';
    const total=audit.report.layout.changed;
    $('#mapFoot').hidden=!total;
    const start=page*6;
    $('#quick').innerHTML=items.slice(start,Math.min(total,start+6)).map((p,i)=>
      '<button data-idx="'+(start+i)+'" aria-pressed="'+(start+i===focus)+'">'+esc(label(p))+'　'+marks(p)+'</button>').join('');
    $('#pageGeo').textContent=(focus<total?focus+1:'—')+' / '+total;
    $('#prevComp').disabled=$('#nextComp').disabled=total<2&&focus<total;
    paint();
  }
  function go(i){
    if(!Number.isInteger(i)||!items[i])return;
    focus=i;
    if(i<audit.report.layout.changed)page=Math.floor(i/6);
    if((mode==='before'&&!items[i].before)||(mode==='after'&&!items[i].after))mode='both';
    render();
  }
  function cycle(delta){
    const n=audit.report.layout.changed;
    if(n)go(focus>=n?(delta===1?0:n-1):(focus+n+delta)%n);
  }
  $('#prevComp').onclick=()=>cycle(-1);$('#nextComp').onclick=()=>cycle(1);
  $('#more').onclick=()=>{zoom=Math.min(64,zoom*2);paint()};
  $('#less').onclick=()=>{zoom=Math.max(1,zoom/2);paint()};
  $('#fit').onclick=()=>{zoom=1;paint()};
  $('#modes').onclick=e=>{
    const t=e.target.closest('[data-mode]');if(!t)return;mode=t.dataset.mode;paint();
  };
  $('#plot').onclick=$('#quick').onclick=e=>{
    const t=e.target.closest('[data-idx]');if(t)go(Number(t.dataset.idx));
  };
  function find(input){
    const result=audit.layout({side:$('#which').value,ref:$(input).value.trim()});
    return byId.get(result.items[0].id);
  }
  $('#jump').onsubmit=e=>{
    e.preventDefault();try{go(find('#seek'))}catch(t){err(t.message)}
  };
  $('#anchorPick').onsubmit=e=>{
    e.preventDefault();
    try{
      const i=find('#anchorName');
      if(!items[i].move)throw Error('参考元件在两版中都需要完整坐标');
      anchor=i;aligned=true;
      offsets=[];
      for(let j=0;j<items.length;j++)if(BoardPlacement.relative(items[j],items[i])?.distance>1e-9)offsets.push(j);
      render();
    }catch(t){err(t.message)}
  };
  $('#residual').onclick=()=>{
    if(offsets.length)go(offsets.find(j=>j>focus)??offsets[0]);
  };
  $('#unpin').onclick=()=>{anchor=null;aligned=false;offsets=[];$('#anchorName').value='';render()};
  $('#align').onchange=()=>{aligned=anchor!==null&&$('#align').checked;render()};
  $('#mapExport').onclick=()=>{
    const svg=paint(true);
    if(!svg)return;
    const a=document.createElement('a');a.download='boarddelta-layout.svg';
    a.href=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  };
  if(small)small.addEventListener('change',()=>paint());
  function options(){
    const key=$('#which').value==='base'?'before':'after';
    $('#refs').innerHTML=items.slice(0,450).filter(t=>t[key]).map(t=>'<option value="'+esc(t[key].ref)+'"></option>').join('');
  }
  $('#which').onchange=options;
  return {
    update(a){
      audit=a;focus=0;anchor=null;zoom=1;mode='both';page=0;aligned=false;
      items=[];offsets=[];byId.clear();approved.clear();
      $('#layout').hidden=true;$('#residual').hidden=true;$('#mapExport').disabled=true;
      for(const key of ['#geoNums','#quick','#inspect','#plot','#refs','#relativeInfo'])$(key).innerHTML='';
      $('#seek').value=$('#anchorName').value='';$('#which').value='head';err('');
      if(!audit||audit.report.layout.coverage==='none')return;
      $('#layout').hidden=false;
      const l=audit.report.layout;
      items=l.items;items.forEach((t,i)=>byId.set(t.id,i));
      for(const r of audit.report.rows)if(r.kind==='placement'&&r.approved)approved.add(r.id);
      $('#geoNums').innerHTML=[['坐标可比',l.comparable],['移动',l.moved],['旋转',l.rotated],['换层',l.layerChanges]]
        .map(([s,n])=>'<span>'+s+' <b>'+n+'</b></span>').join('');
      options();render();
    },
    focusRow(row){
      if(audit&&row.kind==='placement'&&byId.has(row.id)){
        go(byId.get(row.id));$('#layout').scrollIntoView({block:'start'});
      }
    }
  };
}
