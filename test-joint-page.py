"""Multi-material optimization, round trips to cutover plans and standalone offline UI."""
import sys, subprocess, tempfile, json, shutil
from pathlib import Path
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright,expect
base=Path(__file__).resolve().parent
prior=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else base.parent
out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
if out:out.mkdir(exist_ok=False)
def run(code,*args):
    p=subprocess.run(['node',*args],cwd=base,capture_output=True,encoding='utf-8',timeout=90)
    assert p.returncode==code,(args,p.returncode,p.stderr[-300:],p.stdout[:160])
    return p.stdout
def parse(f):return json.loads(f.read_text(encoding='utf-8'))
def write(f,data):f.write_text(json.dumps(data,ensure_ascii=False),encoding='utf-8')
R,C,P='R-4700','C-0680','P-8812'
def opt(x,y,z=None,t=3,p=None):
    return dict(supplies=[[R,x],[C,y]]+([[P,z]] if z is not None else []),target=t,priority=p)
cases=[
    ('01-两种新料一起分','双换料',opt(5,6),2,1),
    ('02-补电阻或补电容','交错试补',opt(3,3),2,1),
    ('03-补电容后ABC','交错试补',opt(3,4),3,0),
    ('04-补电阻后ABD','交错试补',opt(4,3),3,0),
    ('05-四批全部切换','交错试补',opt(4,4,t=4),4,0),
    ('06-优先D批','交错试补',opt(3,3,p='D'),2,1),
    ('07-另有缺料','原料待核',opt(1,6),None,None),
    ('08-三料补齐仍待核','原料待核',opt(1,6,1),3,0),
    ('09-还需一件原料','原料待核',opt(1,6,0),None,1),
    ('10-三种料同时不足','原料待核',opt(1,5,0,t=4),None,6),
    ('11-沿用旧限量档','限量',None,2,1)]
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    root=Path(tmp)
    def name(i,ext='html'):return cases[i-1][0]+'.'+ext
    def keep(f):
        if out:shutil.copyfile(f,out/f.name)
    f0=prior/'终盘演示/06-三方相符.json'
    f1=prior/'终盘演示/01-总数相符少配一块.json'
    old=prior/'改版演示/旧版-Orbit.tsv'
    single=prior/'改版演示/新版-R3换料.tsv'
    pool=prior/'限量分配演示/01-五件换两块.html'
    original={f:f.read_bytes() for f in [f0,f1,old,single,pool]}
    change=root/'新版-R3与C1换料.tsv'
    raw=single.read_text(encoding='utf-8').replace('C-0421\tCAP-100N\t100nF','C-0680\tCAP-68N\t68nF')
    assert C in raw
    change.write_bytes(raw.encode('utf-8'));keep(change)
    sources={'限量':pool}
    for label,final,extra in [('双换料',f0,[]),('交错试补',f0,[[k,R if k in 'AC' else C,2] for k in 'ABCD']),
                              ('原料待核',f1,[['A',R,2],['B',R,1],['C',R,2]])]:
        opts=root/(label+'.原试补.json');write(opts,dict(extra=extra));keep(opts)
        dest=root/(label+'.原改版.json')
        run(0,'export-cutover.js',dest,final,old,change,opts);keep(dest);sources[label]=dest
    for sku,n in [(R,5),(C,6)]:
        solo=root/'solo.json';write(solo,dict(sku=sku,quantity=n))
        assert json.loads(run(0,'cli.js','--pool',sources['双换料'],solo))['summary']['next']==0
    reports=[]
    for tag,label,v,expected,delta in cases:
        params=[sources[label]]
        if v:
            cond=root/(tag+'.条件.json');write(cond,v);keep(cond);params.append(cond)
        code=int(label=='原料待核' or bool(v and delta))
        r=json.loads(run(code,'cli.js','--joint',*params));s=r['summary'];reports.append(r)
        assert (s['next'],s['minimum'])==(expected,delta),(tag,s)
        assert s['feasible']==(expected is not None)
        for ext in ('html','json','xlsx'):
            dest=root/(tag+'.'+ext);cmd=['export-joint.js',dest,*params]
            run(0,*cmd);keep(dest)
            before=dest.read_bytes();run(2,*cmd);assert dest.read_bytes()==before
            if ext!='xlsx':
                assert json.loads(run(code,'cli.js','--joint',dest))==r
            else:
                w=load_workbook(dest)
                assert w.sheetnames==['方案概览','待分物料','各批板数','分料明细','补料选项','补后批次']
                assert all(c.data_type!='f' for sheet in w for row in sheet for c in row)
                if tag.startswith('02'):
                    assert [tuple(x[10:]) for x in list(w.worksheets[1].values)[4:]]==[('R3',5,6),('C1',2,2)]
                assert w.worksheets[0]['B5'].value==('' if expected is None else expected)
                assert [x[4] for x in list(w.worksheets[1].values)[4:]]==[m['spent'] if s['feasible'] else '' for m in r['materials']]
                assert [(x[0],x[4],x[6]) for x in list(w.worksheets[4].values)[4:] if isinstance(x[0],int)]==[
                    (a['id'],k,q) for a in r['choices'] for k,q in a['add']]
                assert [list(x[3:]) for x in list(w.worksheets[5].values)[4:] if isinstance(x[0],int)]==[a['split'] for a in r['choices']]
                w.close()
        dest=root/(tag+'.改版.json')
        run(0 if s['feasible'] else 2,'export-joint.js',dest,'--plan',root/(tag+'.html'))
        assert dest.exists()==s['feasible']
        if dest.exists():
            keep(dest);res=json.loads(run(int(label=='原料待核'),'cli.js','--cutover',dest))
            assert res['summary']['missing']==0 and res['summary']['next']==expected and res['finalId']==r['finalId']
            before=parse(root/(tag+'.json'))['source'];after=parse(dest)
            for k in ('oldBom','newBom','final'):assert before[k]==after[k]
            locked={(lot,part):q for lot,part,q in before['options']['extra']}
            for item in r['rows']:
                if item['give']:
                    key=(item['lot'],item['sku'])
                    locked[key]=locked.get(key,0)+item['give']
            assert locked=={(lot,part):q for lot,part,q in after['options']['extra']}
    assert [t['add'] for t in reports[1]['choices']]==[[[C,1]],[[R,1]]]
    assert [t['next'] for t in reports[5]['lots']]==[1,0,0,1]
    assert reports[10]['materials'][0]['quantity']==5 and reports[10]['summary']['spent']==4
    cond=root/name(1,'条件.json')
    args=[sources['双换料'],cond]
    assert json.loads(run(0,'config.js','--joint',*args))['mcpServers']['boarddelta']['args'][1:]==['--joint',*map(str,args)]
    bad=root/'bad.json'
    for extra in [dict(supplies=[[R,1],[R,2]]),dict(priority='X'),dict(supplies=[[R,-1]]),dict(target=5),
                  dict(supplies=[['X',1]]),dict(supplies=[]),dict(supplies=[[R,'3']]),dict(execute=True)]:
        write(bad,dict(opt(1,2),**extra));run(2,'cli.js','--joint',args[0],bad)
    for f in [pool,root/name(1)]:run(2,'cli.js','--joint',f,cond)
    for k in ('inner','outer'):
        broken=parse(root/name(1,'json'))
        if k=='inner':broken['source']['options']['split'][0]=0
        else:broken['options']['supplies'][0][1]=9
        write(bad,broken);run(2,'cli.js','--joint',bad)
    print('ok joint archives: 11 scenarios, 66 worksheets, 8 plans, legacy comparison, nested checks, no overwrites, 12 invalid inputs',flush=True)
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
        for w in [1360,320,350,360,380,390,420,480,520,580,581,675,768,840,841,850,900,980,981,1020,1100]:
            p.set_viewport_size({'width':w,'height':930})
            over=p.evaluate("Array.from(document.querySelectorAll('html,.bar,.formrow,.hero,.mat,.workspace,.pick,.lot,.actions,.intro,nav,footer,#controls')).filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className||e.id)")
            assert not over,(mode,w,over)
            if out and w in (1360,390):p.screenshot(path=out/(mode+'-'+str(w)+'.png'),full_page=True)
    p.goto((base/'build/joint.html').as_uri())
    check('empty','0.35');widths('setup')
    select('file',sources['交错试补']);check('score','0 / 4')
    assert loc('.qty').count()==2
    for i,k in enumerate([R,C]):
        loc('.sku').nth(i).fill(k);loc('.qty').nth(i).fill('3')
    loc('#target').fill('3');expect(loc('#excel')).to_be_disabled();hit('run')
    check('score','2 / 4');check('note','2 种补法');check('choices','新表 L6');check('choices','C1');check('choices','68nF');widths('compare')
    for k,ext in [('save','html'),('json','json'),('excel','xlsx'),('plan','改版.json')]:download(k,name(2,ext))
    for i in (1,2):
        loc(f'[data-try="{i}"]').click();check('flag','已满足');check('score','3 / 4')
        download('save',name(i+2));download('plan',name(i+2,'改版.json'))
        hit('undo');download('json',name(2,'json'))
    loc('#priority').select_option('D');hit('run');download('json',name(6,'json'))
    hit('undo');loc('#target').fill('4');loc('#target').press('Enter');check('flag','再补 2 件')
    loc('[data-try="1"]').click();check('score','4 / 4');download('save',name(5))
    loc('.sku').nth(0).fill(C);hit('run');check('error','重复');expect(loc('#plan')).to_be_disabled()
    hit('reset');download('json',name(5,'json'))
    loc('.qty').first.fill('0.5');hit('run');check('error','整数');hit('reset')
    select('file',root/name(7));check('note','P-8812');expect(loc('#plan')).to_be_disabled();widths('blocked')
    hit('add');loc('.sku').nth(2).fill(P);hit('run');download('save',name(9))
    loc('[data-try="1"]').click();check('warn','待核');download('excel',name(8,'xlsx'))
    download('plan',name(8,'改版.json'));loc('.formrow button').last.click();hit('run');download('json',name(7,'json'))
    select('file',pool);check('score','2 / 4');download('save',name(11))
    select('file',bad);check('error','校验不符');download('json',name(11,'json'))
    separate=root/'isolated';separate.mkdir();single=separate/'单页.html';shutil.copyfile(root/name(1),single)
    p.goto(single.as_uri());check('score','2 / 4');download('save',name(1))
    p.goto((base/'build/cutover.html').as_uri())
    select('file',root/name(4,'改版.json'));check('headline','可配新版 3 块')
    assert loc('[data-split]').evaluate_all('(els)=>els.map(e=>e.value)')==['1','1','0','1']
    assert all(f.read_bytes()==data for f,data in original.items())
    browser.close();assert not errors,errors
print('ok joint page: 21 widths, alternate supplements, priority, undo, quantity edits, legacy imports, byte parity, cutover recheck, no network')
