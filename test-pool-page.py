"""One extra material, round trips to cutover plans and standalone offline UI."""
import sys, subprocess, tempfile, json, shutil
from pathlib import Path
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright,expect
base=Path(__file__).resolve().parent
prior=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else base.parent/'改版演示'
out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
if out:out.mkdir(exist_ok=False)
def run(code,*args):
    p=subprocess.run(['node',*args],cwd=base,capture_output=True,encoding='utf-8',timeout=90)
    assert p.returncode==code,(args,p.returncode,p.stderr[-300:],p.stdout[:160])
    return p.stdout
def archive(i,ext='json'):
    found=list(prior.glob(f'{i:02}-*.{ext}'))
    assert len(found)==1,(i,found)
    return found[0]
def parse(f):return json.loads(f.read_text(encoding='utf-8'))
def write(f,data):f.write_text(json.dumps(data,ensure_ascii=False),encoding='utf-8')
cases=[
 ('01-五件换两块',4,'R-4700',5,None,2,4,1),
 ('02-优先D批',4,'R-4700',5,'D',2,4,1),
 ('03-再补一件换三块',4,'R-4700',6,None,3,6,2),
 ('04-保留原试补',1,'R-4700',1,None,3,1,2),
 ('05-补错料也有上限',1,'R-2100',99,None,2,0,None),
 ('06-他料不足',8,'R-4700',20,None,None,None,None),
 ('07-待分为零',8,'P-8812',0,None,None,None,1),
 ('08-补齐仍待核',8,'P-8812',1,None,2,1,None),
 ('09-新版少用料',7,'P-8812',0,None,4,0,None)]
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    root=Path(tmp)
    def name(i,ext='html'):return cases[i-1][0]+'.'+ext
    def keep(f):
        if out:shutil.copyfile(f,out/f.name)
    original={f:f.read_bytes() for f in prior.iterdir() if f.is_file()}
    reports=[]
    for tag,i,sku,q,priority,num,cost,gap in cases:
        opts=root/(tag+'.条件.json')
        write(opts,dict(sku=sku,quantity=q,priority=priority));keep(opts)
        args=[archive(i),opts];code=int(i>=7)
        r=json.loads(run(code,'cli.js','--pool',*args));s=r['summary'];reports.append(r)
        assert (s['next'],s['spent'],(s['upgrade'] or {}).get('gap'))==(num,cost,gap)
        assert (r['status']=='review')==bool(code)
        assert s['feasible']==(num is not None)
        for ext in ('html','json','xlsx'):
            dest=root/(tag+'.'+ext)
            cmd=['export-pool.js',dest,*args]
            run(0,*cmd);keep(dest)
            before=dest.read_bytes();run(2,*cmd);assert dest.read_bytes()==before
            if ext!='xlsx':
                assert json.loads(run(code,'cli.js','--pool',dest))==r
            else:
                w=load_workbook(dest)
                assert w.sheetnames==['分配概览','逐批分配','用量阶梯','批次约束']
                assert all(c.data_type!='f' for sheet in w for row in sheet for c in row)
                assert w.worksheets[0]['B5'].value==q and w.worksheets[0]['E5'].value==('' if num is None else num)
                assert [v[9] for v in list(w.worksheets[1].values)[4:]]==[v.get('give','') for v in r['lots']]
                assert [tuple(v[:5]) for v in list(w.worksheets[2].values)[4:] if v[0] is not None]==[
                    tuple(t[k] for k in ['next','old','cost','gap','ways']) for t in r['curve']]
                w.close()
        dest=root/(tag+'.改版.json')
        run(0 if s['feasible'] else 2,'export-pool.js',dest,'--plan',root/(tag+'.html'))
        assert dest.exists()==s['feasible']
        if dest.exists():
            keep(dest);res=json.loads(run(code,'cli.js','--cutover',dest))
            assert res['summary']['missing']==0 and res['summary']['next']==num
            assert res['finalId']==r['finalId']
            a=parse(archive(i));b=parse(dest)
            for k in ('oldBom','newBom','final'):assert a[k]==b[k]
            expected={(lot,part):v for lot,part,v in a['options']['extra']}
            for lot in r['lots']:
                key=(lot['lot'],sku)
                if lot['give']:expected[key]=expected.get(key,0)+lot['give']
            assert expected=={(lot,part):v for lot,part,v in b['options']['extra']}
    assert [t['give'] for t in reports[0]['lots']]==[2,2,0,0]
    assert [t['give'] for t in reports[1]['lots']]==[2,0,0,2]
    assert [t['give'] for t in reports[3]['lots']]==[0,1,0,0]
    assert reports[0]['summary']['ways']=='6' and reports[5]['lots'][1]['upper']=='P-8812'
    args=[archive(4,'html'),root/name(1,'条件.json')]
    assert json.loads(run(0,'cli.js','--pool',*args))==reports[0]
    assert json.loads(run(0,'config.js','--pool',*args))['mcpServers']['boarddelta']['args'][1:]==['--pool',*map(str,args)]
    bad=root/'bad.json'
    for q in [-1,None,3.1,1000000000000,'5']:
        write(bad,dict(sku='R-4700',quantity=q));run(2,'cli.js','--pool',archive(4),bad)
    for opts in [dict(priority='X'),dict(sku='bad'),dict(extra=[])]:
        write(bad,dict({'sku':'R-4700','quantity':1},**opts));run(2,'cli.js','--pool',archive(4),bad)
    run(2,'cli.js','--pool',root/name(1),args[1])
    for nested in (True,False):
        broken=parse(root/name(1,'json'))
        if nested:broken['source']['options']['split'][0]=0
        else:broken['options']['quantity']=0
        write(bad,broken);run(2,'cli.js','--pool',bad)
    print('ok pool archives: 9 scenarios, 36 worksheets, 7 cutover plans, nested checks, no overwrites, 11 invalid inputs',flush=True)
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
    p.on('dialog',lambda d:d.accept())
    def widths(mode):
        for w in [1360,320,350,360,380,390,420,480,520,521,600,675,768,810,811,850,900,960,961,1020,1100]:
            p.set_viewport_size({'width':w,'height':930})
            over=p.evaluate("Array.from(document.querySelectorAll('html,.bar,.row,.hero,.stock,.pt,.panels,.goal,.intro,nav,footer,#controls')).filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className||e.id)")
            assert not over,(mode,w,over)
            if out and w in (1360,390):p.screenshot(path=out/(mode+'-'+str(w)+'.png'),full_page=True)
    p.goto((base/'build/pool.html').as_uri())
    check('empty','0.34');widths('setup')
    select('file',archive(4,'html'));check('title','R-4700')
    assert loc('#quantity').input_value()=='0'
    loc('#quantity').fill('5');expect(loc('#excel')).to_be_disabled();hit('run')
    check('story','6 种');check('rise','还差 1 件');check('remain','未分 1 件');widths('limit')
    for i,ext in [('save','html'),('json','json'),('excel','xlsx'),('plan','改版.json')]:download(i,name(1,ext))
    loc('#priority').select_option('D');hit('run');download('json',name(2,'json'));download('plan',name(2,'改版.json'))
    loc('#priority').select_option('');hit('run');hit('boost');check('score','3 / 4');download('save',name(3))
    hit('undo');download('json',name(1,'json'));hit('boost')
    loc('#points [data-cost="8"]').click();check('score','4 / 4');expect(loc('#boost')).to_be_hidden()
    loc('#quantity').fill('1.5');hit('run');check('error','整数');expect(loc('#plan')).to_be_disabled();hit('reset')
    assert loc('#quantity').input_value()=='8'
    select('file',archive(1));check('score','2 / 4');hit('boost');download('json',name(4,'json'))
    loc('#sku').select_option('R-2100');loc('#quantity').fill('99');loc('#quantity').press('Enter')
    check('rise','上限');download('save',name(5))
    select('file',root/name(6,'json'));check('rise','无法保产');check('limits','P-8812')
    expect(loc('#plan')).to_be_disabled();widths('blocked');download('excel',name(6,'xlsx'))
    check('explain','B 批受 P-8812');hit('redirect');assert loc('#quantity').input_value()=='0'
    download('json',name(7,'json'));hit('undo');download('json',name(6,'json'))
    select('file',root/name(7));check('rise','还差 1 件');hit('boost');check('warn','待核')
    download('plan',name(8,'改版.json'));download('save',name(8))
    select('file',bad);check('error','校验不符');download('json',name(8,'json'))
    separate=root/'isolated';separate.mkdir();single=separate/'单页.html';shutil.copyfile(root/name(1),single)
    p.goto(single.as_uri());check('score','2 / 4');download('save',name(1))
    p.goto((base/'build/cutover.html').as_uri())
    select('file',root/name(2,'改版.json'));check('headline','可配新版 2 块')
    assert loc('[data-split]').evaluate_all('(els)=>els.map(e=>e.value)')==['1','0','0','1']
    assert all(k.read_bytes()==v for k,v in original.items())
    browser.close();assert not errors,errors
print('ok pool page: 21 widths, priority, next step, undo, switch SKU, blocked, review retained, bad archive, isolated HTML, CLI byte parity, cutover import, no network')
