"""Exercise pair comparison with independent local files, offline Chromium and openpyxl."""
from pathlib import Path
import sys, json, subprocess, tempfile, shutil
from playwright.sync_api import sync_playwright, expect
from openpyxl import load_workbook

base=Path(__file__).resolve().parent
legacy=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
if out:out.mkdir(exist_ok=False)
def run(code,*args):
    cp=subprocess.run(['node',*args],cwd=base,capture_output=True,encoding='utf-8',timeout=90)
    assert cp.returncode==code,(args,cp.returncode,cp.stderr,cp.stdout[:120])
    return cp.stdout
def rows(book,key):return list(book[key].values)[4:]
def val(x):return '' if x is None else x
states={'ready':'可行','short':'仍有缺口','check':'待复点'}
def metrics(t):return (states[t['status']],*(val(t[k]) for k in ['boards','held','transferred','withdrawn','missing','bestMissing']))
def shown(t,side):
    if not t['has'+side]:return '不适用'
    x=t['before' if side=='Left' else 'after']
    return '未复点' if x is None else x
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    root=Path(tmp)
    inputs={}
    labels=['01-待复点','02-确认无余量','03-核实一件','04-调剂加补料','05-限制调出']
    for i,name in enumerate(labels,1):
        ext='.html' if i%2 else '.json'
        if legacy:inputs[i]=legacy/(name+ext)
        else:
            inputs[i]=root/(name+ext)
            args=['--rescue','--case='+('wrong' if i<4 else 'mixed')]
            if i>1:args.append('--reserve=L7:'+str(int(i>2)))
            if i==5:args.append('--cap=A:L7:0')
            run(0,'export-replay.js',inputs[i],*args)
    inputs[6]=root/'both-zero.json'
    run(0,'export-replay.js',inputs[6],'--rescue','--case=mixed','--reserve=L7:0','--cap=A:L7:0')
    if out:shutil.copyfile(inputs[6],out/'both-zero.json')
    examples=[('both',6,4),('observations',3,4),('caps',4,5),('stock',2,3),('evidence',1,2),('same',3,3)]
    for reason,x,y in examples:
        args=['--compare-replay',inputs[x],inputs[y]]
        code=0 if reason=='same' else 1
        r=json.loads(run(code,'cli.js',*args))
        assert r['summary']['reason']==reason
        config=json.loads(run(0,'config.js',*args))['mcpServers']['boarddelta']
        assert config['args'][1:]==list(map(str,args))
        for ext in ['.json','.html']:
            path=root/(reason+ext)
            run(0,'export-replay.js',path,*args)
            original=path.read_bytes()
            run(2,'export-replay.js',path,*args)
            assert original==path.read_bytes()
            assert json.loads(run(code,'cli.js','--compare-replay',path))==r
        book=root/(reason+'.xlsx')
        run(0,'export-bom.js',book,'--compare-replay',root/(reason+'.html'))
        original=book.read_bytes()
        run(2,'export-bom.js',book,*args)
        assert original==book.read_bytes()
        wb=load_workbook(book)
        assert wb.sheetnames==['对照结论','输入变化','交叉试算','批次对照','保产步骤','物料缺口']
        assert all(c.data_type!='f' for ws in wb for row in ws for c in row)
        assert rows(wb,'对照结论')==[('基准 A',*metrics(r['left'])),('对照 B',*metrics(r['right']))]
        assert [row[5:] for row in rows(wb,'输入变化')]==[(shown(t,'Left'),shown(t,'Right'),val(t['delta'])) for t in r['changes']]
        assert rows(wb,'交叉试算')==[(t['caps'],t['stock'],*metrics(t)) for t in r['cross']]
        assert rows(wb,'批次对照')==[(t['lot'],t['currentLeft'],t['currentRight'],t['goalLeft'],t['goalRight'],val(t['left']),val(t['right']),val(t['delta'])) for t in r['lots']]
        assert [row[6:] for row in rows(wb,'保产步骤')]==[(val(t['before']),val(t['after']),val(t['delta'])) for t in r['steps']]
        assert rows(wb,'物料缺口')==[(t['sku'],t['needLeft'],t['needRight'],t['gapLeft'],t['gapRight'],t['missingLeft'],t['missingRight']) for t in r['materials']]
        if reason=='both':
            assert [t[7] for t in rows(wb,'交叉试算')]==[2,1,1,0]
            assert rows(wb,'对照结论')[0][2]==''
        if reason=='observations':
            assert rows(wb,'交叉试算')==[]
            assert rows(wb,'输入变化')[-1][5]=='不适用'
        if reason=='evidence':assert rows(wb,'输入变化')[0][5:]==('未复点',0,'')
        wb.close()
    browser=pw.chromium.launch(headless=True,args=['--disable-background-networking','--no-first-run'])
    page=browser.new_page(offline=True,accept_downloads=True,viewport={'width':1360,'height':970})
    errors=[]
    page.set_default_timeout(10000)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda x:errors.append(x.url) if x.url.startswith(('http:','https:')) else None)
    el=page.locator
    def hit(s):el(s).click()
    def pick(s,f):el(s).set_input_files(f)
    def export(s,name):
        with page.expect_download() as d:hit(s)
        assert d.value.suggested_filename==name
        return d.value.path().read_bytes()
    page.goto((base/'build/reader.html').as_uri())
    expect(el('#other')).to_be_disabled()
    for reason,x,y in examples:
        pick('#file',inputs[x]);expect(el('#other')).to_be_enabled()
        expect(el('#case')).to_be_visible()
        pick('#otherFile',inputs[y])
        expect(el('#pair')).to_be_visible()
        expect(el('#reverse')).to_be_enabled()
        assert el('#matrix .mx').count()==(0 if reason in ['observations','same'] else 4)
        for sel,ext in [('#pairSave','.html'),('#json','.json'),('#excel','.xlsx')]:
            data=export(sel,'boarddelta-pair'+ext)
            assert data==(root/(reason+ext)).read_bytes(),(reason,ext,len(data))
            if out:(out/(reason+ext)).write_bytes(data)
        if reason in ['both','observations']:
            for width in [1360,320,360,390,460,540,680,730,740,741,800,950,951,1100,1210]:
                page.set_viewport_size(dict(width=width,height=1010))
                for s in ['html','header .wrap','.tools','#pairHeader','#pairCards','#leftCard','#rightCard','.pairWork','#matrix','#pairList','#pairFilter','#pair footer']:
                    assert el(s).evaluate('(e)=>e.scrollWidth<=e.clientWidth+1'),(s,width)
                if out and width in [1360,390]:page.screenshot(path=out/(reason+'-'+str(width)+'.png'),full_page=True)
            page.set_viewport_size(dict(width=1360,height=970))
        if reason=='both':
            assert el('#matrix .mx b').all_text_contents()==['缺 2 件','缺 1 件','缺 1 件','可配 4 块']
            for mode,expected in [('stock','可覆盖 1 件'),('caps','可覆盖 0 件'),('both','仍缺 0 件'),('base','仍缺 2 件')]:
                hit('[data-matrix="'+mode+'"]');expect(el('#pairNote')).to_contain_text(expected)
            hit('#reverse');expect(el('#pairReason')).to_contain_text('单独替换')
            hit('#reverse');expect(el('#pairReason')).to_contain_text('两组一起')
            assert export('#json','boarddelta-pair.json')==(root/'both.json').read_bytes()
            hit('[data-inspect="B"]');expect(el('#headline')).to_contain_text('补领 1 件')
            assert el('#singleName').inner_text()=='对照档 B'
            hit('#returnPair');expect(el('#pair')).to_be_visible()
            hit('[data-inspect="A"]');expect(el('#headline')).to_contain_text('仍缺 2 件')
            hit('#returnPair')
        if reason=='observations':
            expect(el('#pairHeadline')).to_contain_text('调剂多 1 件')
            expect(el('#pairList')).to_contain_text('不适用')
            el('#pairScope').select_option('steps')
            el('#pairFind').fill('L7')
            expect(el('#pairList')).to_contain_text('A 批 → B 批')
            el('#pairFind').fill('absent')
            assert el('#pairList p').count()==1
            el('#pairScope').select_option('lots')
            assert el('#pairList .pairRow:not(.labels)').count()==4
            el('#pairScope').select_option('materials')
            expect(el('#pairList')).to_contain_text('P-8812')
        if reason=='evidence':
            expect(el('#pairList')).to_contain_text('未复点')
            expect(el('#pairHeadline')).to_contain_text('核实状态不同')
    single=root/'仅一个文件';single.mkdir()
    moved=single/'双档对照.html'
    shutil.copyfile(root/'both.html',moved)
    page.goto(moved.as_uri())
    expect(el('#pair')).to_be_visible()
    assert export('#pairSave','boarddelta-pair.html')==moved.read_bytes()
    bad=json.loads((root/'both.json').read_text(encoding='utf-8'))
    bad['left'],bad['right']=bad['right'],bad['left']
    corrupt=root/'顺序错误.json'
    corrupt.write_text(json.dumps(bad),encoding='utf-8')
    pick('#file',corrupt);expect(el('#alert')).to_contain_text('顺序不符')
    assert export('#json','boarddelta-pair.json')==(root/'both.json').read_bytes()
    run(2,'cli.js','--compare-replay',corrupt)
    run(2,'export-bom.js',root/'bad.xlsx','--compare-replay',corrupt)
    assert not (root/'bad.xlsx').exists()
    pick('#file',root/'stock.json');expect(el('#pairReason')).to_contain_text('只换成对照档的仓余')
    hit('[data-inspect="A"]')
    pick('#otherFile',corrupt);expect(el('#alert')).to_contain_text('单档')
    assert el('#case').is_visible()
    # Read the data block only. Foreign markup does not enter the new output.
    altered=root/'未选页面标记.html'
    altered.write_text('<script>document.title="unwanted"</script>'+moved.read_text(encoding='utf-8'),encoding='utf-8')
    pick('#file',altered);expect(el('#pairReason')).to_contain_text('两组一起')
    assert page.title()=='板差 · 保产复盘'
    assert export('#pairSave','boarddelta-pair.html')==moved.read_bytes()
    assert not errors,errors
    browser.close()
    print('ok comparison page: 6 cases, 15 widths, 36 sheets, reverse and inspect, matrix, standalone, retained data, HTML / JSON / Excel identical, no network')
