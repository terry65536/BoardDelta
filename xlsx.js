'use strict';
const BoardWorkbook=(()=>{
  const node=typeof module!=='undefined';
  const archive=node?require('./xlsx-archive'):BoardArchive;
  const xml=node?require('./xlsx-xml'):BoardXml;
  const table=node?require('./bom-table'):BoardBomTable;
  const ok=(v,m)=>{if(!v)throw Error(m||'工作簿数据不完整')};
  const column=i=>(i>=26?column(Math.floor(i/26)-1):'')+String.fromCharCode(65+i%26);
  function coord(ref){
    const m=/^([A-Z]{1,3})([1-9]\d{0,6})$/.exec(ref);
    ok(m&&+m[2]<=1048576,'单元格坐标无效');
    let i=0;
    for(const c of m[1])i=26*i+c.charCodeAt(0)-64;
    return [i-1,+m[2]];
  }
  const text=s=>s.replace(/_x([0-9a-f]{4})_/gi,(_,h)=>String.fromCharCode(parseInt(h,16))).trim();
  function catalog(workbook,rels){
    const links=new Map(),sheets=[],hidden=[],parts={};
    xml(rels,'Relationships',(key,a,parent)=>{
      if(key!=='Relationship'||parent!=='Relationships')return;
      ok(a.Id&&!links.has(a.Id),'工作簿关系标识重复');
      const role=a.Type?.split('/').at(-1);
      links.set(a.Id,null);
      if(!['worksheet','sharedStrings','styles'].includes(role))return;
      const path=a.Target?.startsWith('/')?a.Target.slice(1):'xl/'+a.Target;
      ok((!a.TargetMode||a.TargetMode==='Internal')&&/^xl\/(?:[\w.-]+\/)*[\w.-]+\.xml$/.test(path)&&!path.split('/').some(p=>p==='.'||p==='..'),'工作簿包含外部或不支持的部件路径');
      if(role==='worksheet')links.set(a.Id,path);
      else{ok(!parts[role]);parts[role]=path}
    });
    xml(workbook,'workbook',(key,a,parent)=>{
      if(key!=='sheet'||parent!=='sheets')return;
      const id=Object.keys(a).find(k=>k.endsWith(':id')),path=links.get(a[id]);
      if(!path)return;
      const name=a.name;
      ok(name?.trim()&&name.length<=128&&sheets.length+hidden.length<256&&!sheets.some(s=>s.name===name),'工作表名称重复或数量过多');
      if(a.state&&a.state!=='visible')hidden.push(name);
      else sheets.push({name,path});
    });
    ok(sheets.length,'未找到可见的工作表');
    return {sheets,hidden,parts};
  }
  function sharedStrings(data){
    const result=[];
    if(!data)return result;
    let value=null;
    xml(data,'sst',(k,a,p)=>{
      if(k==='si'&&p==='sst'){ok(result.length<300000,'共享文本条目过多');value=''}
    },(k,p)=>{
      if(k==='si'&&p==='sst'){result.push(text(value));value=null}
    },(s,k,p)=>{if(value!==null&&k==='t'&&(p==='si'||p==='r'))value+=s});
    return result;
  }
  function numberStyles(data){
    const formats=new Map([[0,'General'],[1,'0'],[49,'@']]),styles=[];
    if(data)xml(data,'styleSheet',(k,a,p)=>{
      if(k==='numFmt'&&p==='numFmts')formats.set(+a.numFmtId,a.formatCode);
      if(k==='xf'&&p==='cellXfs')styles.push(+(a.numFmtId||0));
    });
    return styles.length?styles.map(id=>formats.get(id)):['General'];
  }
  function cellValue(c,shared,styles){
    const {t,v,inline,formula,style}=c;
    if(formula)return {error:'含公式，未读取缓存值'};
    if(t==='inlineStr')return {value:text(inline)};
    if(t==='str')return {value:text(v)};
    if(t==='e')return {error:'含错误值'};
    if(!v)return {value:''};
    if(t==='s'){
      ok(/^\d+$/.test(v)&&+v<shared.length,'共享文本索引无效');
      return {value:shared[+v]};
    }
    if(t==='b'&&/^[01]$/.test(v))return {value:v==='1'?'TRUE':'FALSE'};
    if(t!=='n')return {error:'日期或未支持的单元格类型'};
    const fmt=styles[style],raw=v.trim();
    if(!fmt||!(/^(general|@|0{1,64})$/i.test(fmt)))return {error:'日期或复杂数字格式'};
    if(!/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(raw)||raw.replace(/^-?0*\.?0*/,'').replace('.','').length>15)
      return {error:'指数、超长或不明确的数字'};
    const value=raw.includes('.')?raw.replace(/0+$/,'').replace(/\.$/,''):raw;
    if(fmt.startsWith('0')){
      if(value.includes('.'))return {error:'整数格式可能隐藏小数'};
      return {value:(value.startsWith('-')?'-':'')+value.replace(/^-/,'').padStart(fmt.length,'0')};
    }
    return {value};
  }
  function sheetData(file,name,body,shared,styles){
    const rows=[],merges=[],ranges=[];
    let row=null,c=null,last=0,previous=-1,width=0,used=0,chars=0,seen=false;
    xml(body,'worksheet',(k,a,p)=>{
      if(k==='sheetData'){ok(!seen&&p==='worksheet');seen=true}
      if(k==='row'&&p==='sheetData'){
        const line=+(a.r??last+1);
        ok(Number.isSafeInteger(line)&&line>last&&line<=1048576,'工作表行号重复或无效');
        previous=-1;last=line;
        row={line,end:line,cells:[],hidden:['1','true'].includes(a.hidden),issues:[]};
      }else if(k==='c'){
        ok(row&&!c&&p==='row','单元格结构异常');
        const [i,line]=a.r?coord(a.r):[previous+1,last];
        ok(line===last&&i>previous,'单元格重复或顺序异常');
        previous=i;
        c={i,t:a.t||'n',style:+(a.s||0),v:'',inline:'',formula:false};
      }else if(k==='f'&&c){
        c.formula=true;
        if(a.ref&&a.ref.includes(':')){
          const ends=a.ref.split(':');
          ok(ends.length===2&&ranges.length<20000,'公式引用范围异常');
          ranges.push([coord(ends[0]),coord(ends[1]),a.ref]);
        }
      }
      else if(k==='mergeCell'){
        ok(merges.length<20000,'合并区域过多');
        const range=a.ref?.split(':');
        ok(range?.length===2,'合并区域无效');
        merges.push([coord(range[0]),coord(range[1]),a.ref]);
      }
    },(k,p)=>{
      if(k==='c'){
        const {value,error}=cellValue(c,shared,styles);
        if(value||error){
          ok(c.i<128,'工作表有值的列超过 128 列');
          if(error)row.issues.push({i:c.i,error});
          row.cells[c.i]=error?'〔'+error+'〕':value;
          chars+=row.cells[c.i].length;
          ok(chars<=16777216&&row.cells[c.i].length<=262144,'工作表文本过长，请拆分核对');
        }
        c=null;
      }
      if(k==='row'&&p==='sheetData'){
        if(row.cells.length){
          width=Math.max(width,row.cells.length);
          used+=row.cells.length;
          ok(used<=1200000&&rows.length<50032,'工作表过大，请拆分核对');
          rows.push(row);
        }
        row=null;
      }
    },(s,k,p)=>{
      if(!c)return;
      if(k==='v'&&p==='c')c.v+=s;
      if(k==='t'&&(p==='is'||p==='r'))c.inline+=s;
    });
    ok(seen&&rows.length,'“'+name+'”没有可读取的数据');
    const preview=rows.slice(0,30).map(r=>{
      const {auto,ambiguous}=table.mapping(Array.from(r.cells,x=>x??''));
      const candidate=['ref','qty'].every(k=>auto[k]>=0||ambiguous.includes(k));
      return {line:r.line,preview:r.cells.filter(Boolean).slice(0,6).map(s=>s.slice(0,25)).join('  ·  '),candidate};
    });
    const suggested=preview.filter(r=>r.candidate);
    const header=suggested.length===1?suggested[0].line:null;
    function select(line=header){
      ok(line!==null,'表头不唯一或未识别。请指定表头行（--header=行号）');
      const pos=rows.findIndex(r=>r.line===line);
      ok(pos>=0,'所选表头行为空或不存在');
      const head=rows[pos],data=rows.slice(pos+1);
      ok(!head.issues.length,'表头含公式或未支持格式，请改用纯文本表头');
      ok(head.cells.filter(Boolean).length>=2,'表头至少需要两列');
      ok(data.length&&data.length<=50000,'表头下方需要 1 至 50,000 行数据');
      const headers=Array.from({length:width},(_,i)=>head.cells[i]??'');
      function validate(map){
        const indices=Object.values(map).filter(i=>i>=0);
        for(const [[left,top],[right,bottom],addr] of ranges){
          ok(left<=right&&top<=bottom,'公式引用范围无效');
          if(bottom>=line&&indices.some(i=>i>=left&&i<=right))
            throw Error(name+'!'+addr+' 含跨格公式，请核实后改用纯文本值');
        }
        for(const [[left,top],[right,bottom],addr] of merges){
          ok(left<=right&&top<=bottom,'合并区域无效');
          if(bottom>=line&&indices.some(i=>i>=left&&i<=right))
            throw Error(name+'!'+addr+' 参与核对的区域含合并单元格，请先拆分并核实每行取值');
        }
        for(const r of data)for(const issue of r.issues)if(indices.includes(issue.i))
          throw Error(name+'!'+column(issue.i)+r.line+' '+issue.error+'。请核实后用纯文本值或取消该列映射。');
      }
      return {file,sheet:name,separator:null,headerHidden:head.hidden,header:line,headers,rows:data,validate,...table.mapping(headers)};
    }
    function suggest(test){
      const hits=rows.slice(0,30).filter(r=>!r.hidden&&test(Array.from(r.cells,v=>v??'')));
      return hits.length===1?hits[0].line:null;
    }
    return {preview,header,select,suggest};
  }
  function open(file,bytes,asyncMode){
    ok(/\.xlsx$/i.test(file),'仅支持 .xlsx 工作簿');
    const zip=archive(bytes);
    ok(!zip.has('xl/vbaProject.bin'),'不支持带宏的工作簿');
    const part=key=>key?zip.get(key,asyncMode):null;
    const pair=(a,b,fn)=>asyncMode?Promise.all([a,b]).then(v=>fn(...v)):fn(a,b);
    return pair(part('xl/workbook.xml'),part('xl/_rels/workbook.xml.rels'),(wb,links)=>{
      const meta=catalog(wb,links),{sheets,parts}=meta;
      return pair(part(parts.sharedStrings),part(parts.styles),(a,b)=>{
        const shared=sharedStrings(a),styles=numberStyles(b);
        const names=sheets.map(x=>x.name);
        function sheet(name){
          if(name===undefined&&sheets.length===1)name=sheets[0].name;
          const target=sheets.find(t=>t.name===name);
          ok(target,'请指定工作表（--sheet=名称）。可选 '+names.join('、'));
          const parse=body=>sheetData(file,name,body,shared,styles);
          return asyncMode?Promise.resolve(part(target.path)).then(parse):parse(part(target.path));
        }
        return {names,sheet};
      });
    });
  }
  return {column,openSync:(file,bytes)=>open(file,bytes,false),open:async(file,bytes)=>open(file,bytes,true)};
})();
if(typeof module!=='undefined')module.exports=BoardWorkbook;
