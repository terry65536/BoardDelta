'use strict';
const quoteSheet=(()=>{
  const excel=typeof module==='undefined'?BoardDraftExcel:require('./draft-xlsx');
  return a=>{
    const {board,ticket,summary:s,requests,routes,lines,lots}=a.report;
    const tag=[board,ticket,'目标 '+s.target+' 块新版',s.sourceStatus==='match'?'原终盘相符':'原终盘待核','模拟比选，未下单'].filter(Boolean).join('   /   ');
    const money=n=>n==null?'':(n/100).toFixed(2);
    const note='人民币。单一料号不拆供应商，按整包倍数计。每家供应商运费计一次，归在该商首行。';
    return excel.workbook([
      ['比选概览',s.selected?'已列报价中符合条件的最低金额 '+money(s.total)+' 元':'当前没有符合条件的采购方案',tag,
        '只按载入的报价计算。缺报价或供货不足时结果仅覆盖可报价方案，天数按最晚到齐。无下单或付款功能。',
        ['当前新版','至少新版','到货后新版','预算元','到货上限天','只取最小包','模拟件数','含运费元','到齐天数','未报价足量行','结果代码'],
        [14,14,16,18,16,16,15,18,15,17,16],
        [[s.current,s.target,s.next,money(s.budget),s.deadline,s.minimumOnly?'是':'否',s.buy,money(s.total),s.days,s.unpriced,s.reason]]],
      ['模拟采购明细','当前推荐的模拟清单',tag,note,
        ['料号','供应商','报价行','最少缺口','起订','整包','模拟件数','比缺口多','阶梯起点','单价元','货款元','本行运费元','到齐天数','可供'],
        [22,24,12,14,12,12,14,14,14,14,14,16,14,14],
        lines.map(t=>[t.sku,t.vendor,t.line,t.need,t.min,t.pack,t.buy,t.excess,t.start,(t.price/10000).toFixed(4),money(t.cost),money(t.charge),t.days,t.stock])],
      ['交期与价格','每个补料组合保留不同到齐速度的低价选项',tag,note,
        ['编号','补料选项','天数','供应商数','件数','货款元','运费元','含运费元','晚几天','超预算元','全局优选','已选'],
        [12,14,12,14,14,16,14,16,12,16,14,12],
        routes.map(t=>[t.id,t.choice,t.days,t.vendors,t.buy,money(t.goods),money(t.freight),money(t.total),t.late,money(t.over),t.frontier?'是':'',t.id===s.selected?'是':''])],
      ['缺口与覆盖','联合分配的候选需求',tag,'同一选项的全部料号均须足量。各选项任选其一即可。',
        ['补料选项','料号','需求','报价商数','可足量商数','未覆盖原因'],[15,25,14,15,16,24],
        requests.map(t=>[t.choice,t.sku,t.need,t.offers,t.valid,t.issue])],
      ['到货后批次','使用模拟整包到货数重新分配',tag,'原终盘及原试补不变。新增件数可能结余。需另核实供应商库存和兼容性。',
        ['批次','批次目标','到货前新版','到货后新版','到货后旧版','本次分出'],[16,16,16,16,16,16],
        lots.map((t,i)=>[t.lot,t.goal,a.base.report.lots[i].next,t.next,t.old,t.give])],
      ['阶梯报价','输入报价逐行留档',tag,'单价为达到起点后适用于整行的价格。货款按行四舍五入到分。',
        ['原行','料号','供应商','起订量','包装倍数','可供件数','到货天数','运费元','阶梯起点','单价元'],[12,18,22,14,14,14,14,15,14,14],
        a.offers.flatMap(o=>o.tiers.map(t=>[t.line,o.sku,o.vendor,o.min,o.pack,o.stock,o.days,money(o.fee),t.start,(t.price/10000).toFixed(4)]))]
    ]);
  };
})();
if(typeof module!=='undefined')module.exports=quoteSheet;
