'use strict';
// Strict quoted, delimited text. Never evaluate formulas, silently retype a
// part number, or treat a multiline cell as several independent BOM rows.
const BoardBomTable=(()=>{
  const names={ref:'位号',qty:'数量',sku:'供应商料号',mpn:'制造商料号',value:'标称值',pkg:'封装',dnp:'不贴装标记'};
  const aliases={
    ref:['位号','元件位号','元器件位号','Designator','Designators','Ref','Refs','Ref Des','Reference','References','Reference Designator','Reference Designators'],
    qty:['数量','用量','单板数量','单板用量','Qty','Quantity','QTY/PCB','Amount'],
    sku:['供应商料号','供应商编号','立创编号','立创料号','立创商城编号','物料编码(LCSC)','LCSC','LCSC Part','LCSC Part #','LCSC Part Number','LCSC Part No.','LCSC#','Supplier Part','Supplier Part No.','Supplier Part Number'],
    mpn:['制造商料号','制造商编号','厂家型号','制造商型号','元件型号','MPN','Manufacturer Part','Manufacturer Part Number','Manufacturer Part No.','Mfr Part #','Mfr Part Number'],
    value:['标称值','参数值','元件值','Value','Component Value'],
    pkg:['封装','封装名称','Footprint','Package'],
    dnp:['DNP','DNI','不贴装','不装','Do not populate']
  };
  const norm=x=>x.trim().toLowerCase().replace(/[\s._-]+/g,'');
  const warn=(v,m)=>{if(!v)throw Error(m)};
  const options=[',','\t',';'];
  function decode(raw,sep,headerOnly){
    const out=[];
    let start=1,line=1,i=0,row=[],val='',quoted=false,closed=false,used=0;
    const endField=()=>{warn(row.length<128,'BOM 列数超过 128');row.push(val.trim());val='';closed=false};
    function endRow(){
      endField();
      if(row.some(Boolean)){
        used+=row.length;
        warn(out.length<=50000&&used<=1200000,'BOM 过大，请拆分核对');
        out.push({line:start,end:line,cells:row});
      }
      row=[];start=line+1;
    }
    while(i<raw.length){
      const c=raw[i++];
      if(c==='\n'){
        if(quoted)val+='\n';
        else{
          endRow();
          if(headerOnly&&out.length)return out;
        }
        line++;continue;
      }
      if(quoted){
        if(c!=='"')val+=c;
        else if(raw[i]==='"'){val+='"';i++}
        else{quoted=false;closed=true}
      }else if(c===sep)endField();
      else if(closed){warn(c===' '||c==='\t','BOM L'+line+' 引号后有多余内容')}
      else if(c==='"'){
        warn(!val.trim(),'BOM L'+line+' 字段内引号格式有误');
        val='';quoted=true;
      }else val+=c;
      if(val.length>262144)throw Error('BOM L'+start+' 单元格过长');
    }
    warn(!quoted,'BOM L'+start+' 引号未闭合');
    if(row.length||val||closed)endRow();
    return out;
  }
  function mapping(headers){
    const auto={},ambiguous=[];
    for(const [k,words] of Object.entries(aliases)){
      const keys=new Set(words.map(norm));
      const hit=headers.map((s,i)=>keys.has(norm(s))?i:-1).filter(i=>i>=0);
      auto[k]=hit.length===1?hit[0]:-1;
      if(hit.length>1)ambiguous.push(k);
    }
    return {auto,ambiguous};
  }
  function parse(file){
    warn(file&&/\.(csv|tsv)$/i.test(file.name)&&typeof file.raw==='string'&&file.raw.length<=8388608,'请选择不超过 8 MiB 的 CSV 或 TSV');
    const raw=file.raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
    warn(!/[\uFFFD\0]/.test(raw),'请将物料表另存为 UTF-8 文本');
    const sep=/\.tsv$/i.test(file.name)?'\t':options.map(s=>{
      let n=0;
      try{
        const first=decode(raw,s,true)[0]?.cells||[];
        n=first.length+200*Object.values(mapping(first).auto).filter(i=>i>=0).length;
      }catch{}
      return {s,n};
    }).sort((a,b)=>b.n-a.n)[0].s;
    const [head,...rows]=decode(raw,sep,false);
    warn(head&&head.cells.length>1,'未识别到表头，请使用逗号、制表符或分号分列');
    warn(rows.length>0,'物料表只有表头，没有数据行');
    for(const r of rows)warn(r.cells.length===head.cells.length,'BOM L'+r.line+' 列数为 '+r.cells.length+'，表头有 '+head.cells.length+' 列。包含逗号的位号组需用双引号包围。');
    return {file:file.name,separator:sep,header:head.line,headers:head.cells,rows,...mapping(head.cells)};
  }
  function columns(table,custom){
    const map={...table.auto};
    if(custom!==undefined){
      warn(custom&&typeof custom==='object'&&!Array.isArray(custom),'列映射无效');
      for(const [k,i] of Object.entries(custom)){
        warn(Object.hasOwn(names,k)&&Number.isSafeInteger(i)&&i>=-1&&i<table.headers.length,'列索引无效');
        map[k]=i;
      }
    }
    for(const k of table.ambiguous)warn(custom&&Object.hasOwn(custom,k),'存在多个“'+names[k]+'”列，请手动选择');
    const chosen=Object.values(map).filter(v=>v>=0);
    warn(new Set(chosen).size===chosen.length,'同一列不能用于两个字段');
    warn(map.ref>=0&&map.qty>=0,'请指定“位号”和“数量”列');
    warn(map.sku>=0||map.mpn>=0,'请至少指定供应商料号或制造商料号');
    return map;
  }
  function expand(s){
    const refs=[],errors=[];
    const words=s.trim().split(/[,，、;；\s]+/u).filter(Boolean);
    if(!words.length)errors.push('位号为空');
    for(const t of words){
      const m=/^([A-Za-z_]+)(\d+)([-~～–:])([A-Za-z_]*)(\d+)$/.exec(t);
      if(m){
        const [,p,l,,q,r]=m,a=Number(l),b=Number(r);
        const pad=l.length>1&&l[0]==='0'||r.length>1&&r[0]==='0';
        if((q&&q!==p)||!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||b<a||pad&&l.length!==r.length||b-a>=10000){
          errors.push('位号范围不明确或过长 '+t);continue;
        }
        for(let i=0;i<=b-a;i++)refs.push(p+String(a+i).padStart(pad?l.length:0,'0'));
      }else if(/^[A-Za-z_\u3400-\u9fff][\w.\u3400-\u9fff]*$/u.test(t))refs.push(t);
      else errors.push('未解析位号 '+t);
      warn(refs.length<=10000&&errors.length<=100,'单行位号过多或无法解析');
    }
    return {refs,errors};
  }
  return {parse,names,columns,expand,mapping};
})();
if(typeof module!=='undefined')module.exports=BoardBomTable;
