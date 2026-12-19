'use strict';
// Local view state only. Nothing here writes a project, sends data or marks a change approved.
function impactPanel(root, escape, download) {
  const get=id=>root.querySelector('#'+id);
  const pageSize=10, batch=8;
  let audit, pins=[], which=0, target, relation='lost', offset=0, result;
  const label=p=>p.ref+'.'+p.pad;
  const from=p=>({ref:(p.before||p.after).ref,pad:(p.before||p.after).pad,side:p.before?'base':'head'});
  const point=v=>!v?'<em>无记录</em>':'<strong>'+escape(label(v))+'</strong><span>'+
    (v.net?escape(v.net):'空网')+' · L'+v.line+'</span>';
  const summary=(k,v)=>'<div><small>'+k+'</small><b>'+v+'</b></div>';
  const words={lost:'失去同网',gained:'新增同网',kept:'仍在同网'};
  function renderPins(){
    const current=result?.pin;
    get('members').innerHTML=pins.slice(which,which+pageSize).map((p,i)=>{
      const q=p.before||p.after,t=current?.before||current?.after;
      const selected=t&&t.ref===q.ref&&t.pad===q.pad&&!!current.before===!!p.before;
      return '<button type="button" data-pin="'+(i+which)+'" aria-pressed="'+!!selected+'">'+escape(label(q))+
        (p.lost?' <i>−'+p.lost+'</i>':'')+(p.gained?' <u>+'+p.gained+'</u>':'')+'</button>';
    }).join('');
    get('pinNav').hidden=pins.length<=pageSize;
    get('earlier').disabled=!which;
    get('later').disabled=which+pageSize>=pins.length;
    get('range').textContent=(which+1)+'–'+Math.min(which+pageSize,pins.length)+' / '+pins.length;
  }
  function show(){
    const node=get('trace');
    if(!target){
      result=null;node.hidden=true;renderPins();return;
    }
    node.hidden=false;
    try{
      result=audit.trace({...target,relation,offset,limit:batch});
    }catch(e){
      result=null;
      node.innerHTML='<div class="advice" role="status">'+escape(e.message)+'</div>';
      renderPins();return
    }
    const {pin,peers,total,nextOffset}=result;
    const row=(p,cls)=>'<div class="triplet '+cls+'"><div>'+point(p.before)+'</div><span aria-hidden="true">→</span><div>'+point(p.after)+'</div></div>';
    const tabs=Object.entries(words).map(([key,name])=>'<button data-rel="'+key+'" aria-pressed="'+(key===relation)+'">'+name+' '+pin[key]+'</button>').join('');
    const header='<div class="triplet cap"><small>旧版 · 位号与网络</small><span></span><small>新版 · 位号与网络</small></div>';
    let body=peers.map((p,i)=>'<div class="peer">'+row(p,'')+'<button data-go="'+i+'" aria-label="追踪 '+escape(label(p.before||p.after))+'">追踪 ↗</button></div>').join('');
    let footer='';
    if(total>batch)footer='<div class="line move"><button data-nav="prev" '+(offset?'':'disabled')+'>上一页</button><small>'+ (offset+1)+'–'+(offset+peers.length)+' / '+total+'</small><button data-nav="next" '+(nextOffset===null?'disabled':'')+'>下一页</button></div>';
    node.innerHTML=header+row(pin,'anchor')+'<div class="modes">'+tabs+'</div>'+
      (body||'<p class="advice">此引脚没有「'+words[relation]+'」的成员。</p>')+footer+
      '<div class="line note"><small>行号对应各自文件的 PAD_NET 记录。仅反映逻辑分组，未判定铜箔连通性。</small><button data-save="one">导出此引脚证据</button></div>';
    renderPins()
  }
  function inspect(q){
    target=q;offset=0;relation='lost';
    if(target){
      get('side').value=target.side;get('ref').value=target.ref;get('pad').value=target.pad;
      try{
        const {pin}=audit.trace({...q,limit:1});
        relation=pin.lost?'lost':pin.gained?'gained':'kept';
      }catch{} // show() will display an explicit lookup error.
    }
    show();
  }
  get('earlier').onclick=()=>{which=Math.max(0,which-pageSize);renderPins()};
  get('later').onclick=()=>{if(which+pageSize<pins.length)which+=pageSize;renderPins()};
  get('members').onclick=e=>{
    const button=e.target.closest('button[data-pin]');
    if(button)inspect(from(pins[+button.dataset.pin]));
  };
  get('lookup').onsubmit=e=>{
    e.preventDefault();if(!audit)return;
    inspect({side:get('side').value,ref:get('ref').value.trim(),pad:get('pad').value.trim()});
  };
  get('trace').onclick=e=>{
    const el=e.target.closest('button');if(!el||el.disabled||!result)return;
    const data=el.dataset;
    if(data.rel){relation=data.rel;offset=0;show()}
    if(data.nav){offset=data.nav==='next'?result.nextOffset:Math.max(0,offset-batch);show()}
    if(data.go!==undefined)inspect(from(result.peers[+data.go]));
    if(data.save){
      const evidence={board:audit.report.board,pin:result.pin,relations:{}};
      for(const rel of Object.keys(words)){
        // Fetch this pin's peers in linear time, even for a large plane.
        evidence.relations[rel]=audit.evidence(target,rel);
      }
      download('boarddelta-pin.json',evidence)
    }
  };
  return {
    update(next){
      audit=next;result=null;target=null;which=0;offset=0;
      get('trace').innerHTML='';get('members').innerHTML='';
      get('ref').value='';get('pad').value='';get('side').value='base';
      root.hidden=!audit;
      if(!audit){pins=[];return}
      const s=audit.report.impact;pins=s.pins;
      get('numbers').innerHTML=summary('受影响引脚',s.affectedPins)+summary('涉及元件',s.affectedComponents)+
        summary('减少的同网对','−'+s.lostPairs)+summary('增加的同网对','+'+s.gainedPairs);
      get('meaning').textContent=(pins.length?'点引脚查看同网成员，或按位号查询。每对只计一次。':'未发现同网成员变化。仍需核对器件属性、网名与清单。')+
        (s.missingPads||s.newPads?' 旧记录缺失 '+s.missingPads+' 个，新增 '+s.newPads+' 个。记录缺失不能证明物理开路。':'');
      inspect(pins.length?from(pins[0]):null)
    },
    focus(row){
      if(audit&&['pin','pad','open'].includes(row.kind))inspect(audit.byId(row.id));
    }
  };
}

