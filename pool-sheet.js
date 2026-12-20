'use strict';
const poolSheet=(()=>{
  const excel=typeof module==='undefined'?BoardDraftExcel:require('./draft-xlsx');
  return r=>{
    const s=r.summary,u=s.upgrade;
    const tag=r.board+'   /   '+s.sku+'   /   终盘 '+r.finalId.slice(0,12)+'   /   备用 '+r.basisPoints/100+'%   /   '+(s.sourceStatus==='match'?'终盘相符':'原终盘待核');
    const head=s.feasible?'新版最多 '+s.next+' 块，保留旧版 '+s.old+' 块':s.blocked?'其他约束导致无法保产':'保住全部目标还需 '+u.gap+' 件';
    return excel.workbook([
      ['分配概览',head,tag,'模拟分配。优先批次仅用于同样多新版、同样省料的方案。可行时逐料复算。未执行调拨。',
        ['供应商料号','待分件数','优先批次','总目标','新版','旧版','已分','未分','等优分法','不加料最多新版','上限','下一档新版','需备总数','仍需新增','终盘状态'],
        [22,14,14,14,14,14,14,14,25,18,13,15,15,14,16],
        [[s.sku,s.quantity,s.priority??'按原顺序',s.goal,s.next,s.old,s.spent,s.left,s.ways,s.free,s.ceiling,u?.next??'',u?.cost??'',u?.gap??'',s.sourceStatus]]],
      ['逐批分配','保留各批实点与原试补量',tag,'未列入终盘按零件可用量为 0 处理。分出是本次追加。需求与备用按本批两版合并计算。',
        ['批次','目标','原选新版','建议新版','建议旧版','旧版单板','新版单板','实点','原试补','本次分出','净量','备用','需求','本批余量','终盘料行'],
        [15,12,14,14,14,14,14,12,12,14,12,12,12,14,16],
        r.lots.map(t=>[t.lot,t.goal,t.prior,t.next??'',t.old??'',t.before,t.after,t.actual,t.extra,t.give??'',t.net??'',t.spare??'',t.need??'',
          s.feasible?t.available+t.give-t.need:'',t.unlisted?'无该料行':'已盘'])],
      ['用量阶梯','指定新版板数所需的最少件数',tag,'精确板数，不计多余未分件的分法。缺口为在输入待分件数之外需要的最少数量。',
        ['新版板数','旧版板数','最少分出','还需补充','最省分法数','推荐'],[18,18,20,18,28,18],
        r.curve.map(t=>[t.next,t.old,t.cost,t.gap,t.ways,t.next===s.next?'本次建议':t.next===u?.next?'下一档':''])],
      ['批次约束','若待分料充足，各批最多可换多少',tag,'仍受其他物料和同批试补上限限制。下限与上限为空表示该批无解。每端各列一个约束。',
        ['批次','目标板数','新版下限','新版上限','下限约束','上限约束','触及试补限制'],[18,18,16,16,24,24,18],
        r.lots.map(t=>[t.lot,t.goal,t.min,t.max,t.lower,t.upper,t.capped?'是':'否'])]
    ]);
  };
})();
if(typeof module!=='undefined')module.exports=poolSheet;
