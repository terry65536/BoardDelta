'use strict';
const jointSheet=(()=>{
  const excel=typeof module==='undefined'?BoardDraftExcel:require('./draft-xlsx');
  return r=>{
    const {summary:s,lots,rows,choices,materials}=r;
    const tag=[r.board,r.ticket,'终盘 '+r.finalId.slice(0,12),'备用 '+r.basisPoints/100+'%',s.sourceStatus==='match'?'终盘相符':'终盘待核'].filter(Boolean).join('   /   ');
    const head=s.feasible?'当前最多 '+s.next+' 块新版，保留 '+s.old+' 块旧版':'当前无法保住各批总目标';
    const note=s.met?'当前数量已满足目标':choices.length?'下列各方案任选其一。只对选中的料号追加，原实点与试补均锁定。':'仅补选中的料号无法达到目标';
    const addRows=[];
    for(const t of choices)for(const [sku,q] of t.add){
      const have=materials.find(m=>m.sku===sku).quantity;
      addRows.push([t.id,t.next,t.old,t.units,sku,have,q,have+q]);
    }
    return excel.workbook([
      ['方案概览',head,tag,'目标按至少达到计算。备用在同批同料的两版净量合计后向上取整。只评估件数，未调拨。',
        ['总目标','当前新版','当前旧版','本次分出','最优分法数','希望新版','已达目标','至少再补','补料选项','当前不补可换','可换上限','优先批次','受阻批数'],
        [14,14,14,14,25,14,14,14,14,18,14,17,14],
        [[s.goal,s.next,s.old,s.spent,s.ways,s.target,s.met?'是':'否',s.minimum,s.choiceCount,s.free,s.ceiling,s.priority??'原顺序',s.blocked]]],
      ['待分物料','按料号核对待分与未分',tag,'待分件数不含原试补和实点，未分件保留。没有可行方案时分出和未分留空。',
        ['料号','单板旧','单板新','待分件数','本次分出','未分件数','制造商料号','标称值','封装','变更位号数','位号示例','旧表原行','新表原行'],[22,13,13,14,14,14,22,17,16,16,16,14,14],
        materials.map(t=>[t.sku,t.before,t.after,t.quantity,t.spent,t.left,t.mpn,t.value,t.pkg,t.changedRefs,t.examples[0]?.ref??'',t.examples[0]?.oldLine??'',t.examples[0]?.newLine??''])],
      ['各批板数','建议分配与批次限制',tag,'新版区间按选中料号可继续追加估算，仍受同批试补上限和其他料限制。区间空白表示受阻。',
        ['批次','总目标','原选新版','当前新版','当前旧版','本次分出','新版下限','新版上限','下限约束','上限约束','试补限额影响'],
        [18,14,14,14,14,14,14,14,24,24,17],
        lots.map(t=>[t.lot,t.goal,t.prior,t.next,t.old,t.give,t.min,t.max,t.lower,t.upper,t.capped?'是':'否'])],
      ['分料明细','批次与料号逐行复核',tag,'原试补保留，本次分出为新增。未列入原终盘的料按 0 件实点计。',
        ['批次','料号','原终盘','实点','原试补','原可用','本次分出','净需求','备用','总需求','批内余量'],
        [18,24,16,14,14,14,15,14,14,14,14],
        rows.map(t=>[t.lot,t.sku,t.unlisted?'未列入':'已盘',t.actual,t.extra,t.available,t.give,t.net,t.spare,t.need,s.feasible?t.available+t.give-t.need:''])],
      ['补料选项','至少 '+s.target+' 块新版',tag,note,
        ['选项编号','补后新版','补后旧版','该选项总件数','需补料号','当前待分','该料再补','补后待分'],
        [15,15,15,20,26,15,15,15],addRows],
      ['补后批次','各补料选项对应的新版板数',tag,note,
        ['选项编号','达成新版','总补件数',...lots.map(t=>t.lot+' 批新版')],
        [16,16,16,...lots.map(()=>17)],choices.map(t=>[t.id,t.next,t.units,...t.split])]
    ]);
  };
})();
if(typeof module!=='undefined')module.exports=jointSheet;
