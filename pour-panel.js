'use strict';
function pourPanel($,esc){
  const fmt=n=>BoardMap.fmt(n,5),layer=BoardMap.layer;
  const names=BoardPours.title;
  let report=null,items=[],order=[],current=0;
  const approved=new Map(),lookup=new Map();
  const status=p=>p.kind==='orphan'?'需核对来源':p.changed?(approved.get(p.id)?'已匹配':'未匹配'):'无变化';
  const point=t=>t?.definitionLine?(t.net||'空网')+' · '+layer(t.layer):'无定义';
  const line=n=>n?'L'+n:'未记录';
  const concise=(a,b)=>a===b?a:a+' → '+b;
  const dim=p=>p?.rect?fmt(p.rect.width)+' × '+fmt(p.rect.height):'—';
  function graphic(p,i){
    const a=p.before?.rect,b=p.after?.rect;
    if((p.before?.definitionLine&&!a)||(p.after?.definitionLine&&!b)||(!a&&!b))
      return '<div class="zfallback">此记录没有可直接绘制的单一矩形。请查阅定义和填充记录的差异路径。</div>';
    const pair=[a,b].filter(Boolean);
    const x0=Math.min(...pair.map(r=>r.x)),x1=Math.max(...pair.map(r=>r.x+r.width));
    const y0=Math.min(...pair.map(r=>r.y-r.height)),y1=Math.max(...pair.map(r=>r.y));
    const scale=Math.min(554/Math.max(x1-x0,0.001),218/Math.max(y1-y0,0.001));
    const cx=(x1+x0)/2,cy=(y1+y0)/2;
    const X=x=>+(338+(x-cx)*scale).toFixed(3),Y=y=>+(151-(y-cy)*scale).toFixed(3);
    const w=676,h=302;
    const tx=(x,y,s,c='#b8d2d8',n=16)=>'<text x="'+x+'" y="'+y+'" font-size="'+n+'" text-anchor="middle" fill="'+c+'">'+esc(s)+'</text>';
    const mark=(x,y)=>'<path d="M'+(x-6)+' '+y+'h12 M'+x+' '+(y-6)+'v12" stroke="#c2f9e9" stroke-width="1.6"/>';
    const box=(r,old)=>{
      if(!r)return '';
      return '<rect x="'+X(r.x)+'" y="'+Y(r.y)+'" width="'+r.width*scale+'" height="'+r.height*scale+'" stroke="'+(old?'#ffbb76':'#6af0c7')+'" stroke-width="2.3" '+
        (old?'stroke-dasharray="8 5" fill="url(#zstripe'+i+')"':'fill="#155357"')+'/>';
    };
    const ref=b||a,x=X(ref.x),y=Y(ref.y),u=X(ref.x+ref.width),v=Y(ref.y-ref.height);
    const lineY=Y(y1)-15;
    const baseline=Y(y0)+18;
    const show=r=>r&&r.width*scale>115&&r.height*scale>58;
    const delta=a&&b?b.width-a.width:0;
    const amount=a&&b?b.height-a.height:0;
    const caption=(delta||amount)?[delta?'宽度 '+(delta>0?'+':'')+fmt(delta):'',amount?'高度 '+(amount>0?'+':'')+fmt(amount):''].filter(Boolean).join('   ')+' mil':(a&&b?'矩形范围一致':a?'仅旧版有定义':'仅新版有定义');
    return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(p.name+' 定义矩形示意')+'" font-family="Consolas,Microsoft YaHei,monospace">'+
      '<defs><pattern id="zstripe'+i+'" width="9" height="9" patternUnits="userSpaceOnUse"><rect width="9" height="9" fill="#523e32"/><path d="M-1 1 L1 -1 M0 9 L9 0 M8 10 L10 8" stroke="#a3724e" stroke-width="1.6"/></pattern>'+
      '<pattern id="zgrid'+i+'" width="17" height="17" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#376373"/></pattern></defs>'+
      '<rect width="100%" height="100%" fill="url(#zgrid'+i+')"/>'+box(a,true)+box(b,false)+
      (a&&b&&(a.width!==b.width||a.height!==b.height||a.x!==b.x||a.y!==b.y)?'<rect x="'+X(a.x)+'" y="'+Y(a.y)+'" width="'+a.width*scale+'" height="'+a.height*scale+'" fill="none" stroke="#ffbb76" stroke-width="1.8" stroke-dasharray="8 5"/>':'')+
      '<path d="M'+x+' '+lineY+'H'+u+'m0 -5v10M'+x+' '+(lineY-5)+'v10M'+x+' '+baseline+'H'+u+'" stroke="#749aa5"/>'+
      tx((x+u)/2,lineY-7,fmt(ref.width)+' mil')+
      '<g transform="translate('+(u+25)+' '+((y+v)/2)+') rotate(-90)">'+tx(0,0,fmt(ref.height)+' mil')+'</g>'+
      mark(x,y)+mark(u,v)+mark(x,v)+mark(u,y)+
      (show(ref)?tx((x+u)/2,(y+v)/2+6,b?'新版范围':'旧版范围','#ccf8eb',18):'')+
      tx(w/2,baseline+19,caption,'#c2e9e5',16)+'</svg>';
  }
  function part(p,key){
    const def=key==='definition',a=p.before,b=p.after,diff=p[key+'Diff'],k=key+'Line';
    const count=t=>t?.objects==null?'无记录':t.objects+' 项 / '+t.paths+' 条路径';
    const value=def?(a?.rect||b?.rect?'尺寸　'+concise(dim(a),dim(b))+' mil':'见定义记录'):
      '填充　'+concise(count(a),count(b));
    return '<div class="zpart"><div class="zhead"><strong>'+(def?'铺铜定义':'存储的填充')+
      '<em class="'+(diff?'':'zquiet')+'">'+(diff?'变化':!a?.[k]&&!b?.[k]?'两版均无':'相同')+'</em></strong>'+
      '<small>'+line(a?.[k])+' → '+line(b?.[k])+'</small></div><p>'+esc(value)+'</p>'+
      (diff?'<div class="zdiff"><code>'+esc(diff.path||'整条记录')+'</code><b>'+esc(diff.before)+' → '+esc(diff.after)+'</b></div>':'')+'</div>';
  }
  function card(p,i){
    const changed=p.changed;
    return '<div class="zcard"><div class="zcanvas"><div class="zheading"><b>'+esc(p.name)+'</b><span>'+esc(concise(point(p.before),point(p.after)))+'</span></div>'+
      graphic(p,i)+'<div class="zlegend"><span><i></i>旧版范围　<i></i>新版范围</span><span class="zlegendNums">定义矩形示意　/　mil</span></div></div>'+
      '<div class="zside"><div class="zname"><strong>'+names[p.kind]+'</strong><span class="'+(p.kind!=='orphan'&&(!changed||approved.get(p.id))?'zpass':'')+'">'+status(p)+'</span></div>'+
      '<div class="zid">ID　'+esc(p.id)+'</div>'+part(p,'definition')+part(p,'fill')+
      '<div class="zmemo '+(['definition','orphan'].includes(p.kind)?'attn':'')+'">'+esc(p.note)+'</div></div></div>';
  }
  function render(){
    const n=order.length,idx=order[current];
    $('#zindex').textContent=(n?current+1:0)+' / '+n;
    $('#zprev').disabled=$('#znext').disabled=n<2;
    const start=Math.floor(current/4)*4;
    $('#zlist').innerHTML=order.slice(start,start+4).map((id,j)=>{
      const item=items[id],t=item.after?.net??item.before?.net??'';
      return '<button data-zi="'+(start+j)+'" aria-pressed="'+(idx===id)+'"><span>'+esc(item.name)+'</span><small>'+esc(t)+'</small></button>';
    }).join('');
    $('#zbody').innerHTML=n?card(items[idx],idx):'<div class="zempty">没有符合筛选条件的铜区</div>';
  }
  function filter(){
    const key=$('#zfilter').value;current=0;order=[];
    items.forEach((p,i)=>{if(key==='all'||key===p.kind||key==='changed'&&p.changed)order.push(i)});
    render();
  }
  $('#zfilter').onchange=filter;
  $('#zlist').onclick=e=>{
    const t=e.target.closest('[data-zi]');if(t){current=Number(t.dataset.zi);render()}
  };
  function step(k){if(order.length){current=(current+k+order.length)%order.length;render()}}
  $('#zprev').onclick=()=>step(-1);$('#znext').onclick=()=>step(1);
  function summary(p){
    return '铜区 '+p.zones+' 个　变化 '+p.changed+' 个　缺少定义 '+p.orphans+' 个';
  }
  function save(){
    if(!report||!items.length)return;
    const content='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\';base-uri \'none\';form-action \'none\'">'+
      '<title>板差 · 铺铜核对单</title><style>'+$('#zstyles').textContent+
      '*{box-sizing:border-box}body{margin:26px auto;padding:0 16px;max-width:1120px;font:15px/1.6 "Microsoft YaHei",sans-serif;color:#102d3a;overflow-wrap:anywhere}h1{font-size:25px}article{border:1px solid #cbd8d9;break-inside:avoid;margin:16px 0;border-radius:9px;overflow:hidden}.sum{font-size:14px;color:#506872}footer{font-size:12px;color:#506872;padding:12px}@media print{body{margin:0;padding:0}}</style></head><body>'+
      '<h1>板差 · 铺铜核对单</h1><p class="sum">PCB　'+esc(report.board)+'　/　'+summary(report.pours)+'</p>'+
      '<p>本单仅列出铺铜记录。图形表示定义矩形，不能据此判定实际铺铜面积、执行顺序或电气连通性。两侧行号对应旧版与新版。差异路径仅列每条记录的第一处不同。</p>'+
      items.map((p,i)=>'<article>'+card(p,i)+'<footer>记录摘要前 16 位　定义 '+[p.before,p.after].map(t=>t?.definitionHash?.slice(0,16)||'—').join(' → ')+
        '　填充 '+[p.before,p.after].map(t=>t?.fillHash?.slice(0,16)||'—').join(' → ')+'</footer></article>').join('')+
      '<p class="sum">完整记录摘要可从 JSON 核对报告查看。人工复核人 ____________　日期 ____________</p></body></html>';
    const a=document.createElement('a');a.download='boarddelta-pours.html';
    a.href=URL.createObjectURL(new Blob([content],{type:'text/html;charset=utf-8'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  }
  $('#zsave').onclick=save;
  return {
    update(a){
      report=a?.report;items=report?.pours.items||[];order=[];current=0;
      lookup.clear();approved.clear();
      $('#pours').hidden=!items.length;$('#zsave').disabled=!items.length;
      $('#zbody').innerHTML=$('#zlist').innerHTML='';$('#zstats').textContent='';$('#zfilter').value='all';
      if(!items.length)return;
      items.forEach((p,i)=>lookup.set(p.id,i));
      report.rows.filter(row=>row.kind==='pour').forEach(row=>approved.set(row.id,row.approved));
      $('#zstats').textContent=summary(report.pours);filter();
    },
    focusRow(row){
      if(row.kind!=='pour'||!lookup.has(row.id))return;
      $('#zfilter').value='all';filter();current=lookup.get(row.id);render();
      $('#pours').scrollIntoView({block:'start'});
    },
    field(row,key){
      const p=items[lookup.get(row.id)],v=p?.[key];
      if(!v)return '未记录';
      return [point(v),v.rect?dim(v)+' mil':'',v.objects==null?'无填充记录':'填充 '+v.objects+' 项',
        p.definitionDiff?'定义 '+p.definitionDiff[key]:'',p.fillDiff?'填充字段 '+p.fillDiff[key]:''].filter(Boolean).join(' · ');
    }
  };
}
