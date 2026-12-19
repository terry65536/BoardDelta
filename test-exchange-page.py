"""Offline workflow including independently edited spreadsheets and movement of a single progress page."""
from pathlib import Path
import subprocess,sys,tempfile,json,shutil
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright,expect

base=Path(__file__).resolve().parent
prior=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
if out:out.mkdir(exist_ok=False)
def run(code,*args):
    p=subprocess.run(['node',*args],cwd=base,capture_output=True,encoding='utf-8',timeout=60)
    assert p.returncode==code,(args,p.returncode,p.stderr,p.stdout[:160])
    return p.stdout
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    root=Path(tmp)
    def keep(name):
        if out:shutil.copyfile(root/name,out/name)
    if prior:
        source=prior/'04-调剂加补料.html'
        other=prior/'03-核实一件.json'
        short=prior/'05-限制调出.json'
    else:
        source,other,short=[root/s for s in ['source.html','other.json','short.json']]
        for f,case in [(source,'mixed'),(other,'wrong'),(short,'mixed')]:
            run(0,'export-replay.js',f,'--rescue','--case='+case,'--reserve=L7:'+str(int(f!=short)))
    originals={f:f.read_bytes() for f in [source,other,short]}
    args=[source,'--ticket=YJ-032']
    run(2,'cli.js','--exchange',short)
    for side in ['sent','received']:
        f=root/(side+'.xlsx')
        run(0,'export-exchange.js',f,side,*args)
        wb=load_workbook(f);ws=wb.active
        assert ws.max_column==11 and ws.max_row==6 and ws['I5'].value in ('',None)
        assert ws['J5'].value=='单号/YJ-032' and len(ws['K6'].value)==64
        assert ws['F5'].value=='A 批' and ws['F6'].value=='仓余' and ws['G5'].value==ws['G6'].value=='B 批'
        assert all(c.data_type!='f' for row in ws for c in row)
        keep(f.name)
    def edit(name,side,values,transform=None):
        book=load_workbook(root/(side+'.xlsx'));s=book.active
        s['I5'],s['I6']=values
        if transform:transform(s)
        file=root/(name+'.xlsx');book.save(file);return file
    sent=edit('issued','sent',(1,1))
    bad=edit('offset-in','received',(0,2))
    fixed=edit('correct-in','received',(1,1))
    partial=edit('partial-in','received',(0,None))
    lower=edit('lower-out','sent',(0,1))
    for f in [sent,bad,fixed,partial,lower]:keep(f.name)
    def swap(s):
        x,y=[c.value for c in s[5]],[c.value for c in s[6]]
        for j in range(11):s.cell(5,j+1).value=y[j];s.cell(6,j+1).value=x[j]
    reordered=edit('sorted','received',(0,2),swap)
    actual=edit('lower-in','received',(0,1));keep(actual.name)
    cases=[('offset',[sent,bad],'review',[-1,1]),('partial',[sent,partial],'review',[-1,None]),
           ('agreed',[lower,actual],'review',[0,0]),('match',[sent,fixed],'match',[0,0]),
           ('blank',[],'pending',[None,None])]
    reports={}
    for name,files,state,deltas in cases:
        opts=[*args,*files];code=int(state!='match')
        result=json.loads(run(code,'cli.js','--exchange',*opts))
        assert state==result['status'] and deltas==[t['delta'] for t in result['rows']]
        reports[name]=result
        for ext in ['json','html','xlsx']:
            f=root/(name+'.'+ext)
            export=['export-exchange.js',f,*(['report'] if ext=='xlsx' else []),*opts]
            run(0,*export);keep(f.name)
            original=f.read_bytes()
            run(2,*export)
            assert original==f.read_bytes()
            if ext=='xlsx':
                wb=load_workbook(f)
                assert wb.sheetnames==['收发汇总','逐步核对','发出回填','接收回填']
                assert all(c.data_type!='f' for sheet in wb for row in sheet for c in row)
                assert [c.value for c in wb.worksheets[0][6]][1:]==[result['summary'][k] if result['summary'][k]!=None else '' for k in ['total','planned','sent','received','net','less','more','pending','unequal','deviation','match']]
                for i,t in enumerate(result['rows'],5):
                    for key,letter in [('qty','H'),('sent','I'),('received','J'),('delta','K'),('sentDelta','L'),('receivedDelta','M')]:
                        assert wb.worksheets[1][letter+str(i)].value==('' if t[key] is None else t[key])
            else:assert json.loads(run(code,'cli.js','--exchange',f))==result
    assert reports['partial']['summary']['received'] is None
    assert reports['agreed']['summary']['deviation']==1
    assert reports['offset']['summary']['offset']
    assert json.loads(run(1,'cli.js','--exchange',*args,reordered,sent))==reports['offset']
    assert json.loads(run(0,'config.js','--exchange',*args,bad,sent))['mcpServers']['boarddelta']['args'][1:]==['--exchange',*map(str,[*args,bad,sent])]
    for mistake in [[source,bad],[other,args[1],bad],[*args,bad,bad],[root/'match.html',sent],[source,'--ticket=YJ-032','--ticket=x']]:
        run(2,'cli.js','--exchange',*mistake)
    wrong=[]
    for cell,val in [('I5',-1),('I5',0.5),('I6','=1+1'),('I5','01'),('F6','D 批'),('A6',1),('C6','Q'),('H5',2),('K6','wrong'),('J5','单号/other'),('I4','发出件数')]:
        wrong.append(edit('err'+str(len(wrong)),'received',(1,1),lambda s:s.__setitem__(cell,val)))
    wrong.append(edit('hidden','received',(1,1),lambda s:setattr(s.row_dimensions[5],'hidden',True)))
    wrong.append(edit('missing','received',(1,1),lambda s:s.delete_rows(6)))
    wrong.append(edit('merged','received',(1,1),lambda s:s.merge_cells('I5:I6')))
    for f in wrong:run(2,'cli.js','--exchange',*args,f)
    print('ok exchange sheets: 5 progress cases, 20 report sheets, sorted rows and reversed file order, 14 malformed workbooks rejected, no overwrites',flush=True)
    b=pw.chromium.launch(headless=True,args=['--disable-background-networking','--no-first-run'])
    p=b.new_page(offline=True,accept_downloads=True,viewport={'width':1360,'height':920})
    p.set_default_timeout(8000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('request',lambda req:errors.append(req.url) if req.url.startswith(('http:','https:')) else None)
    loc=p.locator
    def hit(sel):loc('#'+sel).click()
    def load(f):loc('#file').set_input_files(f)
    def fill(n,col,v):loc(f'input[data-step="{n}"][data-col="{col}"]').fill(v)
    def check(name,text):expect(loc('#'+name)).to_contain_text(text)
    def used(side):
        loc('#sheet').set_input_files(side)
        expect(loc('#preview')).to_be_visible()
    def download(btn,expected):
        with p.expect_download() as event:hit(btn)
        assert event.value.path().read_bytes()==(root/expected).read_bytes(),expected
    p.goto((base/'build/exchange.html').as_uri())
    check('empty','每一步')
    load(short);check('error','没有可行')
    load(source);check('headline','2 步待填报')
    loc('#ticket').fill('bad id');expect(loc('#save')).to_be_disabled()
    loc('#ticket').fill('YJ-032');expect(loc('#save')).to_be_enabled()
    for k in ['sent','received']:download(k,k+'.xlsx')
    download('save','blank.html')
    used(sent);check('pTitle','发出回填');hit('cancel')
    expect(loc('input[data-step="1"][data-col="1"]')).to_have_value('')
    used(sent);hit('accept');check('totals','已填 2 / 2')
    expect(loc('#ticket')).not_to_be_editable()
    used(bad);hit('accept');check('headline','收发合计相等')
    for btn,ext in [('save','html'),('json','json'),('excel','xlsx')]:download(btn,'offset.'+ext)
    for width in [1360,320,350,360,390,410,480,600,601,700,805,806,910,970,971,1200]:
        p.set_viewport_size({'width':width,'height':920})
        over=p.evaluate("Array.from(document.querySelectorAll('html,.wrap,#balance,#gaps,#totals,nav,.intro,.tools,.bar,.row,footer,#forms,#ledger')).filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.id||n.tagName)")
        assert not over,(width,over)
        if out and width in (1360,390):p.screenshot(path=out/('offset-'+str(width)+'.png'),full_page=True)
    for k in ['unequal','match','pending','all']:
        loc('#scope').select_option(k)
        assert loc('#list .row').count()==(2 if k in ('unequal','all') else 0)
    loc('#find').fill('仓余');assert loc('#list .row').count()==1
    hit('clear')
    used(partial);check('pSummary','清空 1 个');hit('cancel');download('json','offset.json')
    for badfile in [wrong[2],wrong[-1],wrong[9]]:
        loc('#sheet').set_input_files(badfile);check('error','原记录已保留')
        download('json','offset.json')
    used(fixed);check('pSummary','替换 2 个')
    if out:p.screenshot(path=out/'preview.png',full_page=True)
    hit('accept');check('headline','全部 2 步收发与计划相符');download('excel','match.xlsx')
    fill(1,1,'-1');expect(loc('#excel')).to_be_disabled();expect(loc('#upload')).to_be_disabled()
    fill(1,1,'0');fill(1,2,'0');check('list','偏离计划');download('save','agreed.html')
    fill(1,1,'1');fill(2,2,'');check('headline','另有 1 步待填报');download('json','partial.json')
    damage=json.loads((root/'offset.json').read_text(encoding='utf-8'));damage['entries'][0][2]=2
    tamper=root/'err.json';tamper.write_text(json.dumps(damage),encoding='utf-8')
    load(tamper);check('error','校验失败');download('json','partial.json')
    isolated=root/'separate';isolated.mkdir();moved=isolated/'单独进度.html'
    shutil.copyfile(root/'offset.html',moved)
    p.goto(moved.as_uri());check('headline','收发合计相等');download('save','offset.html')
    used(fixed);hit('accept');download('json','match.json')
    mixed=root/'unsafe.html'
    mixed.write_bytes(b'<script>throw Error("must not run")</script>'+(root/'partial.html').read_bytes())
    load(mixed);check('headline','另有 1 步待填报');download('excel','partial.xlsx')
    load(root/'match.json');check('headline','全部 2 步收发与计划相符')
    load(other);check('headline','1 步待填报')
    assert all(p.read_bytes()==v for p,v in originals.items())
    b.close()
    assert not errors,errors
print('ok exchange page: 16 widths, separate sides, preview cancel and apply, missing vs zero, retained data, offline HTML/JSON/XLSX byte parity and no network')
