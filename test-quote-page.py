"""Quote comparison, round trips to cutover plans and standalone offline UI."""
import sys, subprocess, tempfile, json, shutil
from pathlib import Path
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright,expect
base=Path(__file__).resolve().parent
prior=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else base.parent/'联合分配演示'
out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
if out:out.mkdir(exist_ok=False)
def run(code,*args):
    p=subprocess.run(['node',*args],cwd=base,capture_output=True,encoding='utf-8',timeout=90)
    assert p.returncode==code,(args,p.returncode,p.stderr[-300:],p.stdout[:160])
    return p.stdout
def parse(f):return json.loads(f.read_text(encoding='utf-8'))
def write(f,data):f.write_text(json.dumps(data,ensure_ascii=False),encoding='utf-8')
cases=[
 ('01-含运费最低',2,{},180,3,'ok'),
 ('02-两天到齐',2,{'deadline':2},330,2,'ok'),
 ('03-一天到齐',2,{'deadline':1},532,1,'ok'),
 ('04-预算交期冲突',2,{'deadline':2,'budget':'2.50'},None,None,'conflict'),
 ('05-只买最小包装',2,{'minimumOnly':True},190,3,'ok'),
 ('06-三种料合并运费',10,{},510,2,'ok'),
 ('07-无需采购',5,{},0,0,'covered'),
 ('08-原分配受阻',7,{},None,None,'blocked'),
 ('09-只有电容报价',2,{},330,2,'ok'),
 ('10-零库存',2,{},None,None,'missing')]
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    root=Path(tmp)
    def name(i,ext='html'):return cases[i-1][0]+'.'+ext
    def keep(f):
        if out:shutil.copyfile(f,out/f.name)
    def archived(i):
        return next(f for f in prior.glob(f'{i:02}-*.json') if len(f.suffixes)==1)
    market=base/'samples/Quote37.csv'
    original={p:p.read_bytes() for p in [market,*[archived(k) for k in [2,5,7,10]]]}
    rows=market.read_text(encoding='utf-8').splitlines()
    partial=root/'电容报价.tsv';empty=root/'零库存.csv'
    partial.write_text(('\n'.join([rows[0],rows[4]])).replace(',','\t'),encoding='utf-8')
    empty.write_text(rows[0]+'\n'+rows[1].replace(',500,',',0,'),encoding='utf-8')
    keep(partial);keep(empty)
    reports=[]
    for idx,(tag,i,options,total,days,reason) in enumerate(cases,1):
        cond=root/(tag+'.条件.json');write(cond,options);keep(cond)
        args=[archived(i),partial if idx==9 else empty if idx==10 else market,cond]
        code=int(idx in (4,6,8,9,10))
        r=json.loads(run(code,'cli.js','--quote',*args));s=r['summary'];reports.append(r)
        assert (s['total'],s['days'],s['reason'])==(total,days,reason),(tag,s)
        for ext in ('html','json','xlsx'):
            dest=root/(tag+'.'+ext);cmd=['export-quote.js',dest,*args]
            run(0,*cmd);keep(dest);before=dest.read_bytes();run(2,*cmd);assert dest.read_bytes()==before
            if ext!='xlsx':
                assert json.loads(run(code,'cli.js','--quote',dest))==r
            else:
                w=load_workbook(dest)
                assert w.sheetnames==['比选概览','模拟采购明细','交期与价格','缺口与覆盖','到货后批次','阶梯报价']
                assert all(c.data_type!='f' for sheet in w for row in sheet for c in row)
                assert w.worksheets[0]['H5'].value==('' if total is None else f'{total/100:.2f}')
                amounts=[t for t in list(w.worksheets[1].values)[4:] if isinstance(t[2],int)]
                assert [t[6] for t in amounts]==[t['buy'] for t in r['lines']]
                assert sum(round(float(t[10])*100)+round(float(t[11])*100) for t in amounts)==(total or 0)
                w.close()
        plan=root/(tag+'.到货.json')
        run(2 if total is None else 0,'export-quote.js',plan,'--plan',root/(tag+'.html'))
        assert plan.exists()==(total is not None)
        if plan.exists():
            keep(plan)
            b=json.loads(run(int(i==10),'cli.js','--joint',plan))
            assert b['summary']['met'] and b['summary']['next']==s['next']
            a0=parse(archived(i));a1=parse(plan)
            assert a0['source']==a1['source']
            added={t['sku']:t['buy'] for t in r['lines']}
            assert a1['options']['supplies']==[[k,n+added.get(k,0)] for k,n in a0['options']['supplies']]
    assert reports[0]['lines'][0]['buy']==20 and reports[4]['lines'][0]['buy']==5
    assert sum(t['charge'] for t in reports[5]['lines'])==300
    assert reports[5]['summary']['sourceStatus']=='review'
    assert reports[8]['summary']['unpriced']==1
    assert [t['total'] for t in reports[0]['routes'] if t['frontier']]==[532,330,180]
    assert json.loads(run(0,'config.js','--quote',archived(2),market))['mcpServers']['boarddelta']['args'][1:]==['--quote',str(archived(2)),str(market)]
    bad=root/'bad.json'
    for opts in [dict(budget=-1),dict(budget='3.111'),dict(deadline=-1),dict(deadline=3651),dict(minimumOnly='true'),dict(write=True)]:
        write(bad,opts);run(2,'cli.js','--quote',archived(2),market,bad)
    for k in ('inner','outer'):
        broken=parse(root/name(1,'json'))
        if k=='inner':broken['source']['options']['supplies'][0][1]=0
        else:broken['options']['budget']='0.00'
        write(bad,broken);run(2,'cli.js','--quote',bad)
    print('ok quotes: 10 cases, 60 worksheets, 7 arrival plans, byte parity and 8 invalid inputs',flush=True)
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
        for w in [1360,320,350,360,380,390,420,480,520,535,536,675,768,815,816,850,900,920,921,1020,1100]:
            p.set_viewport_size({'width':w,'height':930})
            over=p.evaluate("Array.from(document.querySelectorAll('html,.bar,.hero,.mat,.settings,.route,.line,.panels,.intro,nav,footer,#controls')).filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className||e.id)")
            assert not over,(mode,w,over)
            if out and w in (1360,390):p.screenshot(path=out/(mode+'-'+str(w)+'.png'),full_page=True)
    p.goto((base/'build/quote.html').as_uri())
    check('empty','0.36');widths('setup')
    select('file',archived(2));check('hint','R-4700')
    select('upload',market);expect(loc('#save')).to_be_disabled();hit('run')
    check('cost','1.80');check('items','比缺口多 19 件');widths('comparison')
    for id,ext in [('save','html'),('json','json'),('excel','xlsx'),('plan','到货.json')]:download(id,name(1,ext))
    loc('[data-days="2"]').click();check('cost','3.30');download('save',name(2))
    loc('[data-days="1"]').click();check('cost','5.32');download('plan',name(3,'到货.json'))
    hit('undo');loc('#budget').fill('2.50');hit('run');check('advice','无法同时')
    check('detail','0.80');check('detail','1 天');expect(loc('#plan')).to_be_disabled();widths('conflict')
    download('save',name(4))
    hit('undo');hit('undo');loc('#minimum').check();hit('run');check('items','× 5');download('save',name(5))
    loc('#budget').fill('1.123');hit('run');check('error','小数');expect(loc('#excel')).to_be_disabled()
    hit('reset');download('json',name(5,'json'))
    select('file',root/name(6));check('cost','5.10');check('warn','待核');download('excel',name(6,'xlsx'))
    select('file',root/name(7));check('advice','无需额外')
    select('file',root/name(8));check('advice','没有可用')
    select('file',root/name(9));check('warn','仅比较');check('cover','缺少报价')
    select('file',root/name(10));check('cover','不足')
    select('file',bad);check('error','校验不符');download('json',name(10,'json'))
    p.goto((root/name(1)).as_uri());check('cost','1.80');download('save',name(1))
    p.goto((base/'build/joint.html').as_uri());select('file',root/name(1,'到货.json'))
    check('score','3 / 4');check('flag','当前已满足')
    assert all(f.read_bytes()==data for f,data in original.items())
    browser.close();assert not errors,errors
print('ok quote offline UI: 21 widths, deadline and budget, minimum-only packs, undo, errors, legacy readback and offline byte parity')
