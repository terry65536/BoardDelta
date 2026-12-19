'use strict';
// Staging never mutates the active merge or the receipt.
function handoffStage($,esc){
  const fmt=n=>n===null?'未填':n.toLocaleString('en-US')+' 件';
  const size=7;
  let list=[],offset=0;
  function delta(c){
    const desc=c.previousSource?'撤销选择 #'+c.previousSource:
      c.before==='conflict'&&c.after!=='conflict'?'分歧消除':c.before!=='conflict'&&c.after==='conflict'?'新增分歧':'';
    const label=c.after?BoardHandoff.labels[c.after]:c.to===null?'将清空':'将更改';
    const warn=c.after==='conflict'||!c.after;
    return '<div class="jhdiff"><span><b>L'+c.line+' · '+esc(c.sku)+'</b><small>'+esc(c.location||'未标库位')+'</small></span>'+
      '<span>'+fmt(c.from)+'</span><span aria-label="改为">→</span><strong>'+fmt(c.to)+'</strong>'+
      '<span class="jhtag '+(warn?'conflict':'same')+'">'+label+'</span>'+(desc?'<small>'+desc+'</small>':'')+'</div>';
  }
  function page(){
    $('#jhdiffs').innerHTML=list.slice(offset,offset+size).map(delta).join('');
    $('#jhstagePage').hidden=list.length<=size;
    $('#jhstageRange').textContent=(offset+1)+'–'+Math.min(offset+size,list.length)+' / '+list.length;
    $('#jhstagePrev').disabled=offset===0;
    $('#jhstageNext').disabled=offset+size>=list.length;
  }
  $('#jhstagePrev').onclick=()=>{if(offset){offset-=size;page()}};
  $('#jhstageNext').onclick=()=>{if(offset+size<list.length){offset+=size;page()}};
  function clear(){
    list=[];offset=0;
    for(const id of ['jhstageTitle','jhstageLot','jhstageInfo','jhstageCounts','jhdiffs','jhstageHelp'])$('#'+id).textContent='';
  }
  function render(stage,existing){
    clear();
    const {type,revision,audit:{report:r}}=stage,s=r.summary;
    const intro=(title,info,counts,help,cta)=>{
      $('#jhstageLot').textContent='批次 '+(r.lot||'未指定')+'　/　计划 '+r.planId.slice(0,12);
      $('#jhstageTitle').textContent=title;
      $('#jhstageInfo').textContent=info;
      $('#jhstageCounts').innerHTML=counts.map(([label,n,warn])=>'<div><small>'+label+'</small><b class="'+(warn&&n?'caution':'')+'">'+n.toLocaleString('en-US')+'</b></div>').join('');
      $('#jhstageHelp').textContent=help;
      $('#jhcommit').textContent=cta;
      $('#jhevidence').hidden=!revision;
    };
    if(type==='restore'){
      const old=existing?.report.summary.classes.selected;
      intro(stage.sample?'载入模拟交接进度':'恢复交接进度',stage.name+' · 已核对校验码和全部库存行。',
        [['来源份数',s.files],['库存行',s.lines],['已选来源',s.classes.selected],['待选择',s.classes.conflict,true]],
        (existing?'确认后将替换当前交接预览'+(old?'及 '+old+' 行选择':'')+'。':'')+'实领明细保持不变。',stage.sample?'载入示例':'确认恢复');
      $('#jhstagePage').hidden=true;
      $('#jhdiffs').innerHTML=r.sources.map(x=>'<div class="jhresume"><b>#'+x.id+'　'+esc(x.name)+'</b><small>已填 '+x.filled+' 行</small></div>').join('');
    }else if(type==='patch'){
      const n=revision.summary;
      intro('核对来源 #'+revision.source+' 的修订',revision.previousName+'　→　'+revision.name,
        [['数量变化',n.changed],['保留选择',n.retained],['撤销选择',n.cleared,true],['新增分歧',n.newConflicts,true],['分歧消除',n.resolved],['仍待选择',n.remaining,true]],
        (n.changed?'箭头左侧为原值，右侧为新值。数量变化的行会撤销原选择。':'数量完全一致，仅更新来源名称。')+'实领明细保持不变。','确认替换来源');
      list=revision.changes;page();
    }else{
      list=stage.diffs;
      intro('复核当前已填的实领数量','以下库存行在实领明细中已有数字。确认后将采用交接结果，并清除这些行的补退复点。',
        [['已填行将变动',list.length,true],['其中将清空',list.filter(x=>x.to===null).length,true],['合并后已填',s.confirmed],['合计件数',s.total]],
        '仅更新本页实领明细，不改原文件。取消可返回交接预览。','确认更新实领');
      page();
    }
    $('#jhstageTitle').focus();
  }
  return {render,clear};
}
