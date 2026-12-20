"""Verify independent counting from previous receipts, including physical input and local recovery."""
import json,shutil,subprocess,sys,tempfile
from pathlib import Path
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright,expect

base=Path(__file__).resolve().parent
old=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
if out:out.mkdir(exist_ok=False)
def run(code,*args):
    proc=subprocess.run(['node',*args],cwd=base,capture_output=True,encoding='utf-8',timeout=60)
    assert proc.returncode==code,(args,proc.returncode,proc.stderr[-350:],proc.stdout[:120])
    return proc.stdout
def body(ws):return list(ws.values)[4:]
def clean(v):return '' if v is None else v
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    root=Path(tmp)
    def keep(path):
        if out:shutil.copyfile(path,out/path.name)
    ids=['01-合计相等两步不符','02-未填完','03-两端相等但偏离计划','04-逐步相符']
    inputs={}
    if old:
        for i,label in enumerate(ids,1):
            inputs[i]=old/(label+('.json' if i%2 else '.html'))
    else:
        src=root/'复盘.json'
        run(0,'export-replay.js',src,'--rescue','--case=mixed','--reserve=L7:1')
        program="const a=require('./exchange'),f=require('fs'),ctx=a.open(JSON.parse(f.readFileSync(process.argv[1])));console.log(JSON.stringify(a.save(ctx,JSON.parse(process.argv[2]),'YJ-032')))"
        for i,entries in enumerate([[[1,1,0],[2,1,2]],[[1,1,0],[2,1,None]],[[1,0,0],[2,1,1]],[[1,1,1],[2,1,1]]],1):
            inputs[i]=root/('收发'+str(i)+'.json')
            inputs[i].write_text(run(0,'-e',program,src,json.dumps(entries)),encoding='utf-8')
    original={f:f.read_bytes() for f in inputs.values()}
    blanks={}
    for i,source in inputs.items():
        f=root/('blank'+str(i)+'.xlsx');blanks[i]=f
        run(0,'export-final.js',f,'template',source)
        wb=load_workbook(f)
        assert wb.sheetnames==['独立终盘']
        ws=wb.active
        assert ws.max_column==7 and ws.max_row==29
        assert [c.value for c in ws[4]]==['批次','料号','库位','库存原行','终盘实点','核对单号','收发编号']
        assert all(x[4] in ('',None) and x[5]=='单号/YJ-032' and len(x[6])==64 for x in body(ws))
        assert all(c.data_type!='f' and not isinstance(c.value,int) for row in ws for c in row)
        if i==4:keep(f)
    # Independent fixture: one board per lot, two each of five parts, four resistors split across bins.
    def make(tag,i,change,edit=None):
        wb=load_workbook(blanks[i]);ws=wb.active
        for row in list(ws.rows)[4:]:
            lot=row[0].value;line=int(row[3].value[1:])
            v=4 if line in (5,6) and lot!='C' else 2
            row[4].value=change.get((lot,line),v)
        if edit:edit(ws)
        dest=root/(tag+'-count.xlsx');wb.save(dest)
        return dest
    swap={('A',7):3,('B',7):1}
    cases=[('swap',4,swap,'review',3),('offset',1,{},'review',4),('below',3,swap,'review',3),
           ('partial',4,{('B',7):None},'pending',None),('over',4,{('A',7):3},'blocked',None),
           ('match',4,{},'match',4),('multi',4,{('C',6):0,('C',7):0},'review',3),('unknown',2,{},'review',4)]
    results={}
    for tag,i,change,status,boards in cases:
        count=make(tag,i,change);keep(count)
        args=[inputs[i],count]
        code=int(status!='match')
        r=json.loads(run(code,'cli.js','--final-count',*args));results[tag]=r
        assert r['status']==status and r['summary']['boards']==boards,(tag,r['summary'])
        for ext in ['html','xlsx','json']:
            dest=root/(tag+'.'+ext)
            cmd=['export-final.js',dest,*(['report'] if ext=='xlsx' else []),*args]
            run(0,*cmd);keep(dest)
            if tag=='swap':
                prior=dest.read_bytes();run(2,*cmd);assert dest.read_bytes()==prior
            if ext!='xlsx':assert json.loads(run(code,'cli.js','--final-count',dest))==r
            else:
                book=load_workbook(dest)
                assert book.sheetnames==['批次核验','目标缺料','待核明细','全部终盘','库存原行','收发步骤']
                assert all(c.data_type!='f' for ws in book for row in ws for c in row)
                assert body(book['批次核验'])[-1][4:8]==tuple(clean(r['summary'][k]) for k in ['boards','lost','plan','actual'])
                assert body(book['目标缺料'])==[tuple(t[k] for k in ['lot','sku','goal','perBoard','net','spare','need','actual','missing']) for t in r['gaps']]
                assert len(body(book['待核明细']))==sum(t['state']!='match' for t in r['rows'])
                assert [v[4:12] for v in body(book['全部终盘'])]==[tuple(clean(t[k]) for k in ['before','sent','received','plan','reported','actual','planDelta','recordDelta']) for t in r['rows']]
                assert [v[4:10] for v in body(book['库存原行'])]==[tuple(clean(t[k]) for k in ['plan','reported','actual','less','more','cancelled']) for t in r['bins']]
                assert [v[7:11] for v in body(book['收发步骤'])]==[tuple(clean(t[k]) for k in ['qty','sent','received','delta']) for t in r['steps']]
    assert results['offset']['summary']['openSteps']==2 and not results['offset']['summary']['recordDifferences']
    assert results['below']['summary']['recordDifferences']==0 and results['below']['summary']['lost']==1
    assert results['partial']['summary']['actual'] is None
    assert results['multi']['summary']['missing']==4 and results['multi']['summary']['lost']==1
    assert results['unknown']['summary']['unknown']==1
    assert json.loads(run(0,'config.js','--final-count',inputs[4],root/'swap-count.xlsx'))['mcpServers']['boarddelta']['args'][1:]==['--final-count',str(inputs[4]),str(root/'swap-count.xlsx')]
    def reorder(ws):
        rows=[[c.value for c in ws[k]] for k in (5,29)]
        for n,values in zip([29,5],rows):
            for j,v in enumerate(values,1):ws.cell(n,j).value=v
    assert json.loads(run(1,'cli.js','--final-count',inputs[4],make('sort',4,swap,reorder)))==results['swap']
    rejects=[]
    for addr,v in [('A5','X'),('B5','?'),('C6','?'),('D6','L2'),('E5','-1'),('E5',1.5),('E5','=1+1'),('E5','01'),('F6','错误'),('G6','x'),('E4','数量')]:
        rejects.append(make(str(len(rejects)),4,{},lambda s:s.__setitem__(addr,v)))
    for edit in [lambda s:setattr(s.row_dimensions[6],'hidden',True),lambda s:s.delete_rows(6),lambda s:s.merge_cells('E5:E6')]:
        rejects.append(make(str(len(rejects)),4,{},edit))
    for bad in rejects+[root/'offset-count.xlsx',root/'swap.xlsx']:run(2,'cli.js','--final-count',inputs[4],bad)
    run(2,'cli.js','--final-count',root/'swap.html',root/'match-count.xlsx')
    print('ok final workbooks: 8 scenarios, 48 sheets, blank blind template, sorted rows, 16 invalid or stale books rejected, CLI and archive round-trip',flush=True)
    b=pw.chromium.launch(headless=True,args=['--disable-background-networking','--no-first-run'])
    p=b.new_page(offline=True,accept_downloads=True,viewport={'width':1360,'height':1040})
    p.set_default_timeout(6500)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('request',lambda req:errors.append(req.url) if req.url.startswith(('http:','https:')) else None)
    loc=p.locator
    def hit(key):loc('#'+key).click()
    def load(f):loc('#file').set_input_files(f)
    def upload(f):loc('#sheet').set_input_files(f)
    def check(key,s):expect(loc('#'+key)).to_contain_text(s)
    def download(key,f):
        with p.expect_download() as d:hit(key)
        assert d.value.path().read_bytes()==(root/f).read_bytes(),(key,f)
    def widths(mode):
        for w in (1360,320,340,360,390,460,560,600,601,690,760,805,806,850,965,966,1080,1190):
            p.set_viewport_size({'width':w,'height':1040})
            over=p.evaluate("Array.from(document.querySelectorAll('html,header,.wrap,.item,.lot,.bar,nav,.tools,.countrow,#metrics,#instructions,#focus,#detail,footer')).filter(e=>e.scrollWidth>1+e.clientWidth).map(e=>e.id||e.className)")
            assert not over,(mode,w,over)
            if out and w in (1360,390):p.screenshot(path=out/(mode+'-'+str(w)+'.png'),full_page=True)
    p.goto((base/'build/final.html').as_uri())
    check('empty','盲盘')
    load(inputs[4]);check('headline','已盘 0 / 25')
    expect(loc('#result')).to_be_hidden();expect(loc('#excel')).to_be_hidden()
    assert loc('#edit input').count()==8 and not any(loc('#edit input').evaluate_all('(els)=>els.map(e=>e.value)'))
    download('blank','blank4.xlsx');widths('blind')
    hit('more');check('inputRange','9–16');hit('back')
    loc('#batch').select_option('B');loc('#search').fill('L7')
    assert loc('#edit input').count()==1
    loc('#edit input').fill('-1');expect(loc('#review')).to_be_disabled();expect(loc('#save')).to_be_disabled()
    loc('#edit input').fill('0');check('headline','已盘 1 / 25')
    loc('#edit input').fill('');check('headline','已盘 0 / 25')
    for bad in [rejects[6],root/'offset-count.xlsx']:
        upload(bad);check('error','原记录已保留');check('headline','已盘 0 / 25')
    upload(root/'swap-count.xlsx');check('pTitle','25 行变化');hit('cancel');check('headline','已盘 0 / 25')
    upload(root/'swap-count.xlsx');hit('accept');check('headline','已盘 25 / 25')
    expect(loc('#nextBlank')).to_be_disabled()
    hit('review');check('headline','B 批少配 1 块');check('why','P-8812 还缺 1 件')
    assert loc('#list .item:not(.head)').count()==2
    widths('swap')
    for btn,ext in [('excel','xlsx'),('json','json'),('save','html')]:download(btn,'swap.'+ext)
    loc('[data-line="7"]').click()
    assert loc('#list .item:not(.head)').count()==4
    hit('reset');hit('next');check('range','9–16');hit('prev')
    loc('[data-lot="A"]').click();hit('look');assert loc('#lot').input_value()=='A'
    hit('reset')
    for k,count in [('steps',2),('bins',7),('gaps',1),('pending',0)]:
        loc('#scope').select_option(k);assert loc('#list .item:not(.head)').count()==count
    hit('blind');upload(root/'partial-count.xlsx');check('pSummary','清空 1 行');hit('accept')
    hit('nextBlank');assert loc('input[aria-label="B 批 L7 实点"]').evaluate('e=>document.activeElement===e')
    hit('review');check('headline','还剩 1 行未盘');download('json','partial.json')
    hit('blind');upload(root/'match-count.xlsx');hit('accept');hit('review');check('headline','逐行相符');download('excel','match.xlsx')
    broken=json.loads((root/'swap.json').read_text(encoding='utf-8'));broken['counts'][0][2]=0
    invalid=root/'invalid.json';invalid.write_text(json.dumps(broken),encoding='utf-8')
    download('json','match.json')
    load(invalid);check('error','校验不符');download('json','match.json')
    for name,msg in [('over','超出可用量'),('multi','C 批少配'),('offset','收发步骤仍待核对'),('unknown','收发步骤仍待核对')]:
        load(root/(name+'.json'));check('headline',msg);download('excel',name+'.xlsx')
    copy=root/'isolated';copy.mkdir();single=copy/'核验.html'
    shutil.copyfile(root/'swap.html',single)
    p.goto(single.as_uri());check('headline','B 批少配');download('save','swap.html')
    foreign=root/'foreign.html'
    foreign.write_bytes(b'<script>throw Error("foreign")</script>'+(root/'match.html').read_bytes())
    load(foreign);check('headline','逐行相符');download('json','match.json')
    assert all(k.read_bytes()==v for k,v in original.items())
    b.close();assert not errors,errors
print('ok final page: blind entry and review at 18 widths, invalid input lock, zero and blank, batch and bin drilldown, preview cancel, stale progress rejection, offline HTML/JSON/Excel identical, no network')
