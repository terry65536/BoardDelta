"""Changeover acceptance: exercise both real archived counts and independent offline exports."""
import sys, subprocess, tempfile, json, shutil
from pathlib import Path
from openpyxl import load_workbook,Workbook
from playwright.sync_api import sync_playwright,expect
base=Path(__file__).resolve().parent
prior=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
if out:out.mkdir(exist_ok=False)
def run(code,*args):
    p=subprocess.run(['node',*args],cwd=base,capture_output=True,encoding='utf-8',timeout=90)
    assert p.returncode==code,(args,p.returncode,p.stderr[-300:],p.stdout[:160])
    return p.stdout
def body(sheet):return list(sheet.values)[4:]
def clean(v):return '' if v is None else v
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    root=Path(tmp)
    def keep(f):
        if out:shutil.copyfile(f,out/f.name)
    if prior:
        ok=prior/'终盘演示/06-三方相符.html'
        swap=prior/'终盘演示/01-总数相符少配一块.json'
        pending=prior/'终盘演示/04-尚有一行未盘.json'
        over=prior/'终盘演示/05-超出可用.html'
        workbook=prior/'样例-Orbit工程草稿.xlsx'
    else:
        code="""const ex=require('./exchange'),f=require('./final-count'),rep=require('./replay');
        const src=require('./rescue-open')(['--case=mixed','--reserve=L7:1']),x=ex.open(rep.save(src.plan,src));
        const ctx=f.open(ex.save(x,[[1,1,1],[2,1,1]],'YJ-032')),v=JSON.parse(process.argv[1]);
        console.log(JSON.stringify(f.save(ctx,ctx.report.rows.map(t=>[t.lot,t.line,t.line===7?v['ABCD'.indexOf(t.lot)]:t.plan]))));"""
        ok,swap,pending,over=[root/(x+'.json') for x in ['ok','swap','pending','over']]
        for f,q in zip([ok,swap,pending,over],[[2,2,2,2],[3,1,2,2],[2,None,2,2],[3,2,2,2]]):
            f.write_text(run(0,'-e',code,json.dumps(q)),encoding='utf-8')
        workbook=root/'工程草稿.xlsx'
        run(0,'export-bom.js',workbook)
    old=root/'旧版-Orbit.tsv'
    change=root/'新版-R3换料.tsv'
    add=root/'新版-增装R4.tsv'
    move=root/'新版-位号迁移.tsv'
    remove=root/'新版-U1不贴装.tsv'
    trial=root/'模拟补5件.json'
    split=root/'新版两块.json'
    full=root/'模拟补8件.json'
    for name,dest in [('Orbit-clean.tsv',old),('Orbit-change34.tsv',change),('Orbit-added34.tsv',add),
      ('Orbit-moved34.tsv',move),('Orbit-removed34.tsv',remove),('Trial34.json',trial),('Split34.json',split)]:
        shutil.copyfile(base/'samples'/name,dest);keep(dest)
    full.write_text(json.dumps(dict(extra=[[lot,'R-4700',2] for lot in 'ABCD'])),encoding='utf-8');keep(full)
    original={p:p.read_bytes() for p in [ok,swap,pending,over,workbook,old,change]}
    cases=[('trial',ok,change,trial,1,3,2),('split',ok,change,split,0,0,2),('full',ok,change,full,0,0,4),
      ('raw',ok,change,None,1,8,0),('add',ok,add,None,1,4,0),('move',ok,move,None,0,0,4),
      ('omit',swap,remove,None,1,0,4),('blocked',swap,change,trial,1,4,None)]
    reports={}
    for tag,src,new,opts,code,lack,highest in cases:
        args=[src,old,new,*([opts] if opts else [])]
        r=json.loads(run(code,'cli.js','--cutover',*args));s=r['summary']
        assert (s['missing'],s['max'])==(lack,highest),(tag,s)
        reports[tag]=r
        for ext in ['html','json','xlsx']:
            dest=root/(tag+'.'+ext);cmd=['export-cutover.js',dest,*args]
            run(0,*cmd);keep(dest)
            if tag=='trial':
                saved=dest.read_bytes();run(2,*cmd);assert saved==dest.read_bytes()
            if ext!='xlsx':
                assert json.loads(run(code,'cli.js','--cutover',dest))==r
                continue
            wb=load_workbook(dest)
            assert wb.sheetnames==['改版试算','位号变更','料号汇总','缺料清单','模拟试补','逐批用量']
            assert not any(c.data_type=='f' for w in wb for row in w for c in row)
            assert body(wb['改版试算'])[-1][5:11]==tuple(clean(s[k]) for k in ['old','next','min','max','extra','missing'])
            assert [x[2:] for x in body(wb['位号变更'])]==[tuple(clean(t[k]) for k in ['old','next','oldLine','newLine']) for t in r['changes']]
            assert [x[7:] for x in body(wb['料号汇总'])]==[tuple(t[k] for k in ['held','extra','oldNeed','need','increased','reduced','missing']) for t in r['materials']]
            for i,cond in [(3,'missing'),(4,'extra'),(5,None)]:
                lines=body(wb.worksheets[i])
                assert [x[5:] for x in lines]==[tuple(t[k] for k in ['actual','extra','available','oldNeed','newNeed','net','spare','need','delta','missing']) for t in r['rows'] if not cond or t[cond]]
    assert reports['omit']['summary']['min']==1 and reports['omit']['summary']['sourceStatus']=='review'
    assert reports['move']['summary']['changes']==2 and not reports['move']['summary']['changedSkus']
    assert json.loads(run(0,'config.js','--cutover',ok,old,change,trial))['mcpServers']['boarddelta']['args'][1:]==['--cutover',*map(str,[ok,old,change,trial])]
    newbook=root/'新版.xlsx'
    wb=Workbook();ws=wb.active;ws.title='单板BOM'
    for line in change.read_text(encoding='utf-8-sig').strip().splitlines():ws.append(line.split('\t'))
    wb.save(newbook)
    assert json.loads(run(1,'cli.js','--cutover',ok,workbook,newbook,trial))['summary']==reports['trial']['summary']
    csv=root/'测试.csv';csv.write_text(change.read_text(encoding='utf-8').replace('\t',','),encoding='utf-8')
    assert json.loads(run(1,'cli.js','--cutover',ok,old,csv))['summary']==reports['raw']['summary']
    bads=[]
    for i,edit in enumerate([lambda s:s.__setitem__('B2','=1'),lambda s:setattr(s.row_dimensions[3],'hidden',True),
        lambda s:s.__setitem__('C5',''),lambda s:s.__setitem__('A6','C1'),lambda s:s.merge_cells('C2:C3'),
        lambda s:s.__setitem__('B6',2),lambda s:s.__setitem__('F2','Other')]):
        bad=root/('bad'+str(i)+'.xlsx');b=load_workbook(newbook);edit(b.active);b.save(bad)
        run(2,'cli.js','--cutover',ok,old,bad);bads.append(bad)
    for args in [[pending,old,change],[over,old,change],[ok,change,old],[ok,old,change,ok]]:
        run(2,'cli.js','--cutover',*args)
    print('ok cutover workbooks: 8 scenarios, 48 sheets, saved HTML and JSON match CLI, independent XLSX, TSV, CSV, 11 invalid inputs, no overwrites',flush=True)
    browser=pw.chromium.launch(headless=True,args=['--disable-background-networking','--no-first-run'])
    p=browser.new_page(offline=True,accept_downloads=True,viewport={'width':1360,'height':1070})
    p.set_default_timeout(6000);errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('request',lambda q:errors.append(q.url) if q.url.startswith(('https:','http:')) else None)
    loc=p.locator
    def hit(id):loc('#'+id).click()
    def check(id,t):expect(loc('#'+id)).to_contain_text(t)
    def select(id,f):loc('#'+id).set_input_files(f)
    def download(id,f):
        with p.expect_download() as d:hit(id)
        assert d.value.path().read_bytes()==(root/f).read_bytes(),f
    def widths(mode):
        for w in [1360,320,350,360,380,381,390,420,520,600,675,676,768,850,851,890,960,1020,1100]:
            p.set_viewport_size({'width':w,'height':1070})
            over=p.evaluate("Array.from(document.querySelectorAll('html,.bar,.item,.stock,.lot,.tools,#ledger,#metrics,#setup,.intro,nav,footer')).filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className||e.id)")
            assert not over,(mode,w,over)
            if out and w in (1360,390):p.screenshot(path=out/(mode+'-'+str(w)+'.png'),full_page=True)
    p.goto((base/'build/cutover.html').as_uri())
    check('setup','单板 BOM')
    select('base',ok);select('before',old);select('after',change);widths('setup');hit('run')
    check('headline','缺 8 件');download('json','raw.json')
    for i,v in enumerate([2,1,2]):loc('[data-add="'+str(i)+'"]').fill(str(v))
    expect(loc('#save')).to_be_disabled();expect(loc('#sku')).to_be_disabled()
    hit('apply');check('headline','缺 3 件');check('note','R3')
    widths('trial')
    hit('trace');check('list','R3');assert loc('#scope').input_value()=='changes'
    assert loc('#find').input_value()=='R-4700' and loc('#list .item:not(.head)').count()==1
    hit('reset')
    for id,ext in [('save','html'),('json','json'),('excel','xlsx')]:download(id,'trial.'+ext)
    hit('maximum');check('headline','可配新版 2 块');check('list','R3')
    assert loc('[data-split]').evaluate_all('(els)=>els.map(e=>e.value)')==['1','0','1','0']
    widths('split');download('save','split.html')
    loc('#list [data-sku="R-2100"]').click();assert loc('#sku').input_value()=='R-2100'
    loc('#scope').select_option('rows');hit('next');check('range','9–16');hit('prev')
    loc('#lot').select_option('C');loc('#find').fill('R3')
    assert loc('#list .item:not(.head)').count()==2
    hit('reset');hit('undo');check('headline','缺 3 件')
    hit('fill');check('headline','新版 4 块');download('excel','full.xlsx')
    hit('undo');hit('allOld');check('headline','旧版 4 块')
    hit('allNew');download('save','trial.html')
    loc('[data-split="0"]').fill('2');hit('apply');check('editBar','须填')
    expect(loc('#excel')).to_be_disabled();hit('discard');download('json','trial.json')
    loc('[data-split="1"]').fill('0');loc('[data-split="3"]').fill('0');loc('[data-split="3"]').press('Enter')
    download('json','split.json')
    for bad in [bads[0],bads[1]]:
        hit('new');select('base',ok);select('before',workbook);select('after',bad);hit('run')
        check('error','原方案已保留');hit('cancel');download('json','split.json')
    hit('new');select('base',ok);select('before',workbook);select('after',newbook);hit('run');check('headline','缺 8 件')
    select('file',root/'blocked.json');check('headline','无法保住');expect(loc('#maximum')).to_be_disabled()
    select('file',root/'omit.json');check('note','待核项');check('metrics','1 – 4')
    broken=json.loads((root/'split.json').read_text(encoding='utf-8'));broken['options']['split'][0]=0
    invalid=root/'invalid.json';invalid.write_text(json.dumps(broken),encoding='utf-8')
    select('file',invalid);check('error','校验不符');download('json','omit.json')
    separate=root/'isolated';separate.mkdir();single=separate/'独立试算.html';shutil.copyfile(root/'trial.html',single)
    p.goto(single.as_uri());check('headline','缺 3 件');download('save','trial.html')
    foreign=root/'foreign.html';foreign.write_bytes(b'<script>throw Error("foreign")</script>'+(root/'split.html').read_bytes())
    select('file',foreign);check('headline','可配新版 2 块');download('excel','split.xlsx')
    assert all(k.read_bytes()==v for k,v in original.items())
    browser.close();assert not errors,errors
print('ok cutover page: 19 widths, independent workbooks, bounds, trial fill, manual splits, undo, inactive edits, filters, tamper retained, portable HTML/JSON/XLSX byte parity, no network')
