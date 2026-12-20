'use strict';
const cutoverSheet=(()=>{
  const excel=typeof module==='undefined'?BoardDraftExcel:require('./draft-xlsx');
  return r=>{
    const s=r.summary,labels={add:'新增贴装',replace:'换料',remove:'移除贴装'};
    const tag=r.board+'   /   '+(r.ticket||'未填写单号')+'   /   终盘 '+r.finalId.slice(0,12)+'   /   备用 '+r.basisPoints/100+'%';
    function detail(name,rows){
      return [name,name+'    /    '+r.board,tag,'同批同料的两版净需求合并后，备用件只向上取整一次。未列入该批终盘的料号按可用 0 试算。试补不计入实点。',
        ['批次','供应商料号','旧版单板','新版单板','终盘记录','实点计入','模拟试补','可用试算','全旧需求','全新需求','本次净量','备用','合计需求','比全旧变化','仍缺'],
        [14,22,14,14,15,14,14,14,14,14,14,12,14,15,12],
        rows.map(t=>[t.lot,t.sku,t.before,t.after,t.unlisted?'无该料行':'已盘',t.actual,t.extra,t.available,t.oldNeed,t.newNeed,t.net,t.spare,t.need,t.delta,t.missing]),null,14];
    }
    return excel.workbook([
      ['改版试算',s.feasible?'按当前假设能满足各批目标':'按当前假设还缺 '+s.missing+' 件',tag,
        '旧版可配与新版可配均含试补，以保产目标为上限。区间空白表示无法保住目标。原终盘状态 '+s.sourceStatus+'。只评估数量。',
        ['批次','目标板数','原终盘可配','全旧可配','全新可配','本次旧版','本次新版','新版下限','新版上限','试补件数','仍缺件数','下限约束','上限约束'],
        [14,14,16,14,14,14,14,14,14,14,14,21,21],
        r.lots.map(t=>[t.lot,t.goal,t.base,t.oldCapacity,t.newCapacity,t.old,t.next,t.min,t.max,t.extra,t.missing,t.lower,t.upper]),
        ['合计',s.goal,'',s.oldCapacity,s.newCapacity,s.old,s.next,s.min,s.max,s.extra,s.missing,'',''],10],
      ['位号变更','位号变更    /    '+r.board,r.oldFile+'   →   '+r.newFile,'按位号和供应商料号比较。原行来源为两份输入 BOM。空料号表示该位号未贴装或不存在。',
        ['位号','变化','旧版料号','新版料号','旧版原行','新版原行'],[21,18,28,28,18,18],
        r.changes.map(t=>[t.ref,labels[t.kind],t.old,t.next,t.oldLine,t.newLine])],
      ['料号汇总','料号汇总    /    '+r.board,tag,'缺口先按批次算，再合计。不同批次之间不借料。需求减少不等于可以退料。',
        ['供应商料号','制造商料号','标称值','封装','旧版单板','新版单板','位号变化数','实点计入','试补','全旧需求','本次需求','需求增加','需求减少','仍缺'],
        [22,24,20,20,14,14,15,14,12,14,14,14,14,12],
        r.materials.map(t=>[t.sku,t.mpn,t.value,t.pkg,t.before,t.after,t.changedRefs,t.held,t.extra,t.oldNeed,t.need,t.increased,t.reduced,t.missing]),null,13],
      detail('缺料清单',r.rows.filter(t=>t.missing)),detail('模拟试补',r.rows.filter(t=>t.extra)),detail('逐批用量',r.rows)
    ]);
  };
})();
if(typeof module!=='undefined')module.exports=cutoverSheet;
