'use strict';
// Portable, deterministic SVG for the on-screen view and exported attachment.
const BoardMap=(()=>{
  const escape=s=>String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'�')
    .replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const cut=(s,n=16)=>{const a=Array.from(s);return a.length<=n?s:a.slice(0,n-1).join('')+'…'};
  function fmt(x,places=4,signed=false){
    if(x==null)return '—';
    const n=Number(x.toFixed(places));
    return (signed&&x>0?'+':'')+(x!==0&&n===0?x.toExponential(2):String(n));
  }
  function layer(id){return id==null?'—':id===1?'顶层':id===2?'底层':'层 '+id}
  const label=p=>p.before&&p.after&&p.before.ref!==p.after.ref?p.before.ref+' → '+p.after.ref:(p.after||p.before).ref;
  const located=p=>p!=null&&p.x!==null&&p.y!==null;
  function marks(p){
    if(!p.before)return '新增';
    if(!p.after)return '移除';
    const names=[];
    if(p.move?.distance)names.push('移动');
    if(p.turn)names.push('旋转');
    if(p.layerChanged)names.push('换层');
    if(['x','y','angle','layerId'].some(k=>(p.before[k]===null)!==(p.after[k]===null)))names.push('字段变化');
    return names.join(' · ')||(p.changed?'字段变化':'布局未改');
  }
  const ink='#dcefee',light='#57edc7',warm='#ffbc71',muted='#86a9b8',bg='#0c2531';
  const f=x=>Number(x.toFixed(2));
  const text=(x,y,s,c=ink,size=13,anchor='start',bold=false)=>
    '<text x="'+f(x)+'" y="'+f(y)+'" font-size="'+size+'" fill="'+c+'" text-anchor="'+anchor+'"'+(bold?' font-weight="700"':'')+'>'+escape(s)+'</text>';
  function plot({items,focus,mode='both',zoom=1,anchor=null,small=false,exported=false,board='',residual=null,original=null,aligned=false}){
    const w=small?456:852,h=small?330:388;
    const L=small?45:64,R=w-(small?32:55),T=32,B=h-48;
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(const item of items)for(const p of [item.before,item.after])if(located(p)){
      x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);y0=Math.min(y0,p.y);y1=Math.max(y1,p.y);
    }
    if(!isFinite(x0))return {svg:'',count:0,omitted:0};
    const scale=Math.min((R-L)/(x1-x0||1),(B-T)/(y1-y0||1),1e10)*zoom;
    const current=items[focus],centre=mode==='before'?current.before:current.after;
    const pin=located(centre)?centre:(located(current.before)?current.before:current.after);
    const xf=zoom>1&&located(pin)?pin.x:(x1+x0)/2,yf=zoom>1&&located(pin)?pin.y:(y1+y0)/2;
    const X=x=>(L+R)/2+(x-xf)*scale,Y=y=>(T+B)/2-(y-yf)*scale;
    function visible(p){return located(p)&&X(p.x)>=34&&X(p.x)<=w-14&&Y(p.y)>=16&&Y(p.y)<=h-34}
    const target=(small?56:76)/scale,unit=10**Math.floor(Math.log10(target));
    const step=([1,2,5,10].find(k=>k*unit>=target)||10)*unit;
    let grid='',links='',points='',labels='',hot='',count=0,omitted=0;
    const tick=(v)=>Math.abs(v)>=100000?Number(v.toPrecision(4)).toExponential():fmt(v,5);
    for(let i=-18;i<=18;i++){
      const tx=(Math.round(xf/step)+i)*step,ty=(Math.round(yf/step)+i)*step;
      const x=f(X(tx)),y=f(Y(ty));
      if(x>36&&x<w-8)grid+='<path d="M'+x+' 0V'+(h-27)+'" stroke="#1c3e4c"/>'+text(x,h-10,tick(tx),muted,11,'middle');
      if(y>10&&y<h-30)grid+='<path d="M33 '+y+'H'+w+'" stroke="#1c3e4c"/>'+text(28,y+4,tick(ty),muted,11,'end');
    }
    const occupied=[];
    function placeLabel(x,y,s,selected,color){
      const width=Math.min(146,Array.from(s).reduce((n,c)=>n+(c.charCodeAt(0)>127?14:8),0)+12);
      for(const [lx,ly] of [[x+16,y+5],[x-width-12,y+5],[x-width/2,y+31],[x-width/2,y-18]]){
        if(lx<31||lx+width>w-2||ly<15||ly>h-31)continue;
        if(occupied.some(b=>lx<b[2]&&lx+width>b[0]&&ly-15<b[3]&&ly+5>b[1]))continue;
        occupied.push([lx,ly-16,lx+width,ly+5]);
        labels+='<rect x="'+f(lx)+'" y="'+f(ly-15)+'" rx="4" width="'+width+'" height="20" fill="'+(selected?color:bg)+'" opacity=".96"/>'+
          text(lx+width/2,ly,cut(s,14),selected?bg:color,small?14:13,'middle',true);
        return;
      }
    }
    function ring(p,color,old,picked,strong){
      const x=f(X(p.x)),y=f(Y(p.y)),r=picked?10:strong?8:5;
      const dash=old?' stroke-dasharray="3 3"':'';
      let s='<g transform="translate('+x+' '+y+')">';
      if(picked&&!old)s+='<circle r="21" fill="'+color+'" opacity=".11"/><circle r="15" fill="none" stroke="'+color+'" opacity=".6"/>';
      s+='<circle r="'+(old?r+3:r)+'" fill="'+(old?'none':bg)+'" stroke="'+color+'" stroke-width="'+(strong?2:1.4)+'"'+dash+'/>';
      if(p.angle!=null)s+='<path d="M0 0 H'+(old?r+6:r+4)+'" transform="rotate('+f(-(p.angle%360))+')" stroke="'+color+'" stroke-width="'+(strong?2.5:1.5)+'" stroke-linecap="round"'+dash+'/>';
      if(!old)s+='<circle r="'+(strong?2.4:1.6)+'" fill="'+color+'"/>';
      return s+'</g>';
    }
    const order=[focus]; if(anchor!==null&&anchor!==focus)order.push(anchor);
    for(let i=0;i<items.length;i++)if(i!==focus&&i!==anchor)order.push(i);
    for(const i of order){
      const p=items[i],picked=i===focus,strong=picked||p.changed||i===anchor;
      const was=mode!=='after'&&visible(p.before),now=mode!=='before'&&visible(p.after);
      if(!was&&!now)continue;
      if(count>=1200){omitted++;continue}
      count++;
      const q=now?p.after:p.before;
      const color=i===anchor?'#c6acff':!now?warm:strong?light:muted;
      if(was&&now&&p.move.distance>0){
        const a=X(p.before.x),b=Y(p.before.y),c=X(p.after.x),d=Y(p.after.y);
        const len=Math.hypot(c-a,d-b);
        if(len>25){
          const t=1-13/len;
          links+='<path d="M'+f(a)+' '+f(b)+'L'+f(a+t*(c-a))+' '+f(b+t*(d-b))+'" stroke="'+warm+'" stroke-width="'+(picked?2.6:1.5)+'" marker-end="url(#tip)" fill="none"/>';
        }
      }
      let mark='<g data-idx="'+i+'" style="cursor:pointer"><title>'+escape(label(p)+' · '+marks(p))+'</title>';
      if(was&&(!now||p.changed))mark+=ring(p.before,warm,now,picked,strong);
      if(now)mark+=ring(p.after,color,false,picked,strong);
      if(p.layerChanged&&mode==='both')mark+='<path d="M-9 13 H5 M-5 17 H9" transform="translate('+f(X(q.x))+' '+f(Y(q.y))+')" stroke="#ebadff" stroke-width="2"/>';
      mark+='<circle cx="'+f(X(q.x))+'" cy="'+f(Y(q.y))+'" r="13" fill="transparent"/></g>';
      if(strong)hot=mark+hot; else points+=mark;
      if(count<=(small?22:80)||picked)placeLabel(f(X(q.x)),f(Y(q.y)),cut(q.ref,11),picked,color);
    }
    const evidence=original||current;
    const legend=mode==='before'?'改版前':mode==='after'?'改版后':'前后叠加';
    const head=exported?64:0,total=h+head+(exported?112:0);
    const title='元件原点 · '+legend+' · '+label(current);
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+total+'" viewBox="0 0 '+w+' '+total+'" role="img" aria-label="'+escape(title)+'" font-family="Consolas,Microsoft YaHei,Arial,sans-serif">'+
      '<title>'+escape(title)+'</title><defs><pattern id="dots" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".76" fill="#214450"/></pattern>'+
      '<marker id="tip" viewBox="0 0 10 10" markerWidth="5" markerHeight="5" refX="9" refY="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="'+warm+'"/></marker></defs>'+
      '<rect width="100%" height="100%" fill="'+bg+'"/>'+
      (exported?text(28,29,'板差   /   布局核对     '+legend,ink,19,'start',true)+text(28,50,'PCB  '+cut(board,44),muted,13)+text(w-28,38,'原点示意  ·  mil  ·  '+zoom+'×',muted,14,'end'):'')+
      '<g transform="translate(0 '+head+')"><rect x="33" width="'+(w-33)+'" height="'+(h-27)+'" fill="url(#dots)"/>'+grid+
      '<path d="M33 0V'+(h-27)+'H'+w+'" fill="none" stroke="#3f5d68"/>'+text(6,h-10,'mil',muted,11)+
      links+points+hot+'<g pointer-events="none">'+labels+'</g></g>'+
      (exported?text(27,h+head+26,cut(label(evidence),22)+'   '+marks(evidence)+'    '+(evidence.move?fmt(evidence.move.distanceMm,6)+' mm':'位移不可比'),light,16,'start',true)+
       text(27,h+head+52,[evidence.before,evidence.after].map((p,i)=>(i?'新版  ':'旧版  ')+(p?'L'+p.line+'   ('+fmt(p.x)+', '+fmt(p.y)+')   '+fmt(p.angle)+'°  '+layer(p.layerId):'无记录')).join('       '),ink,14)+
       text(27,h+head+77,(anchor!==null?(aligned?'已扣除平移 · ':'原图 · ')+'参考 '+cut(label(items[anchor]),16)+'   相对距离 '+fmt(residual?.distanceMm,6)+' mm':'原始坐标系')+'    ·    视口内绘制 '+count+' 个元件'+(omitted?'    未绘 '+omitted+' 个':''),muted,13)+
       text(27,h+head+99,'表中保留原始值。橙色为旧版，绿色为新版重点，紫色为参考或换层。圆点仅表示原点。',muted,13):'')+'</svg>';
    return {svg,count,omitted};
  }
  return {plot,fmt,marks,layer,label};
})();
if(typeof module!=='undefined')module.exports=BoardMap;
