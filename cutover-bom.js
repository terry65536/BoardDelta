'use strict';
const CutoverBom=(()=>{
  const web=typeof module==='undefined',table=web?BoardBomTable:require('./bom-table'),xlsx=web?BoardWorkbook:require('./xlsx');
  const ok=(v,m)=>{if(!v)throw Error(m)};
  const fields=['ref','qty','sku','mpn','value','pkg','dnp'];
  function extract(t){
    const m=table.columns(t);
    ok(m.sku>=0,'请提供供应商料号列');
    ok(!t.headerHidden,'请显示表头再载入');
    t.validate?.(m);
    return {name:t.file,sheet:t.sheet||'',rows:t.rows.map(r=>{
      ok(!r.hidden,'L'+r.line+' 被隐藏，请显示全部行后重试');
      return [r.line,...fields.map(k=>r.cells[m[k]]??'')];
    })};
  }
  function tab(book){
    const name=book.names.includes('单板BOM')?'单板BOM':book.names.length===1?book.names[0]:null;
    ok(name,'多工作表文件请将目标表命名为“单板BOM”');return book.sheet(name);
  }
  function sheet(s){
    const line=s.suggest(h=>{
      const m=table.mapping(h);
      return m.auto.sku>=0&&m.auto.qty>=0&&m.auto.ref>=0;
    });
    ok(line,'请在前 30 行保留唯一的位号、数量与供应商料号表头');
    return extract(s.select(line));
  }
  function csv(name,bytes){
    ok(/\.(csv|tsv)$/i.test(name),'请选择 CSV、TSV 或 XLSX 单板 BOM');
    return extract(table.parse({name,raw:new TextDecoder('utf-8',{fatal:true}).decode(bytes)}));
  }
  function read(name,bytes){return /\.xlsx$/i.test(name)?sheet(tab(xlsx.openSync(name,bytes))):csv(name,bytes)}
  async function webRead(file){
    ok(file&&file.size<=8388608,'请提供不超过 8 MiB 的单板 BOM');
    const data=new Uint8Array(await file.arrayBuffer());
    return /\.xlsx$/i.test(file.name)?sheet(await tab(await xlsx.open(file.name,data))):csv(file.name,data);
  }
  const text=(s,n=2048)=>typeof s==='string'&&s.length<=n&&s.trim()===s&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s);
  // A supplier code is the only inventory key. Never treat an MPN as a substitute.
  function decode(doc,label,specs){
    ok(doc&&Object.keys(doc).length===3&&text(doc.name)&&doc.name&&text(doc.sheet)&&Array.isArray(doc.rows)&&
      doc.rows.length&&doc.rows.length<=50000,label+' BOM 数据不完整或行数超限');
    const refs=new Map(),parts=new Map();
    let last=0;
    for(const row of doc.rows){
      ok(Array.isArray(row)&&row.length===8&&Number.isSafeInteger(row[0])&&row[0]>last&&
        row.slice(1).every((v,i)=>text(v,i===0?262144:2048)),label+' BOM 的行号或内容无效');
      const [line,raw,qty,sku,mpn,value,pkg,dnp]=row;
      last=line;const at=label+' L'+line+' ';
      const off=['1','yes','y','true','dnp','dni','是','不贴装','不装'].includes(dnp.toLowerCase());
      ok(off||['','0','no','n','false','否','装','装配'].includes(dnp.toLowerCase()),at+'不贴装标记不明确');
      const expanded=table.expand(raw);
      ok(!expanded.errors.length&&expanded.refs.length,at+'位号格式不明确');
      ok(/^(0|[1-9]\d*)$/.test(qty)&&(+qty===expanded.refs.length||off&&qty==='0'),at+'数量和位号个数不符');
      ok(off||sku,at+'缺少供应商料号');
      if(!off){
        if(!specs.has(sku))specs.set(sku,{mpn:'',value:'',pkg:''});
        const existing=specs.get(sku);
        for(const [k,v] of Object.entries({mpn,value,pkg})){
          ok(!existing[k]||!v||existing[k]===v,at+'料号 '+sku+' 的'+table.names[k]+'冲突，请先核对工程');
          if(v)existing[k]=v;
        }
        parts.set(sku,(parts.get(sku)||0)+expanded.refs.length);
      }
      for(const ref of expanded.refs){
        ok(!refs.has(ref),at+'位号重复 '+ref);
        ok(refs.size<100000,'每份 BOM 最多支持 100,000 个位号');
        refs.set(ref,{line,sku:off?null:sku});
      }
    }
    ok(parts.size,label+'没有有效贴装物料');return {refs,parts};
  }
  function compare(oldBom,newBom,base){
    const specs=new Map(),a=decode(oldBom,'旧版',specs),b=decode(newBom,'新版',specs);
    const skus=new Set([...a.parts.keys(),...b.parts.keys()]);
    const complete=base.every(([s,n])=>a.parts.get(s)===n)&&a.parts.size===base.length;
    ok(complete,'旧版 BOM 的供应商料号或每板用量与终盘配方不一致，请核对工程和装配方案');
    const changes=[],touched=new Map();
    for(const ref of new Set([...a.refs.keys(),...b.refs.keys()])){
      const u=a.refs.get(ref),v=b.refs.get(ref),old=u?.sku??null,next=v?.sku??null;
      if(old===next)continue;
      const kind=old===null?'add':next===null?'remove':'replace';
      const t={ref,kind,old,next,oldLine:u?.line??null,newLine:v?.line??null};
      changes.push(t);
      for(const sku of [old,next])if(sku!==null){
        if(!touched.has(sku))touched.set(sku,[]);
        touched.get(sku).push(ref);
      }
    }
    const materials=[...skus].map(sku=>{
      const before=a.parts.get(sku)||0,after=b.parts.get(sku)||0,where=touched.get(sku)||[];
      return {sku,before,after,delta:after-before,...specs.get(sku),changedRefs:where.length,refs:where.slice(0,10)};
    });
    materials.sort((m,n)=>Number(!!n.changedRefs)-Number(!!m.changedRefs));
    return {materials,changes};
  }
  return {read,webRead,compare};
})();
if(typeof module!=='undefined')module.exports=CutoverBom;
