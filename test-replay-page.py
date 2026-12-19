"""Verify exported cases independently from the main UI. Use an isolated offline browser."""
from pathlib import Path
import json, sys, tempfile, subprocess, shutil
from playwright.sync_api import sync_playwright, expect

base=Path(__file__).resolve().parent
captures=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
if out:out.mkdir(exist_ok=False)
def run(code,*args):
    r=subprocess.run(['node',*args],cwd=base,encoding='utf-8',capture_output=True,timeout=65)
    assert r.returncode==code,(args,r.returncode,r.stderr,r.stdout[:120])
    return r.stdout

def verify(page):
    page.set_default_timeout(9000)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda req:errors.append(req.url) if req.url.startswith(('https:','http:')) else None)

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    root=Path(tmp)
    errors=[]
    docs={}
    for tag,n,outcome in [('pending',None,'check'),('zero',0,'short'),('checked',1,'ready'),('mixed',1,'ready'),('limited',1,'short')]:
        args=['--rescue','--case='+('mixed' if tag in ['mixed','limited'] else 'wrong')]
        if n is not None:args.append('--reserve=L7:'+str(n))
        if tag=='limited':args.append('--cap=A:L7:0')
        file=root/(tag+'.html')
        run(0,'export-replay.js',file,*args)
        raw=file.read_bytes()
        assert len(raw)<500000 and b'Located.epcb2' not in raw
        run(2,'export-replay.js',file,*args)
        assert raw==file.read_bytes()
        if captures:assert raw==(captures/('replay-'+tag+'.html')).read_bytes()
        data=root/(tag+'.json')
        run(0,'export-replay.js',data,'--replay',file)
        docs[tag]=json.loads(data.read_text(encoding='utf-8'))
        code=int(outcome!='ready')
        snap=json.loads(run(code,'cli.js','--replay',file))
        assert snap==json.loads(run(code,'cli.js','--replay',data))
        assert snap['status']==outcome and len(snap['stages'])==5
        assert json.loads(run(0,'config.js','--replay',data))['mcpServers']['boarddelta']['args'][1:]==['--replay',str(data)]
        book=root/(tag+'.xlsx')
        run(0,'export-bom.js',book,'--replay',data)
        if captures:assert book.read_bytes()==(captures/('rescue-'+tag+'.xlsx')).read_bytes()
        if out:(out/('replay-'+tag+'.json')).write_bytes(data.read_bytes())
    # Move just the case page into a separate otherwise empty directory.
    isolated=root/'独立复盘'
    isolated.mkdir()
    file=isolated/'单文件.html'
    shutil.copyfile(root/'checked.html',file)
    b=pw.chromium.launch(headless=True,args=['--disable-background-networking','--no-first-run'])
    page=b.new_page(offline=True,accept_downloads=True,viewport={'width':1360,'height':1180})
    verify(page)
    loc=page.locator
    def click(sel):loc(sel).click()
    def download(sel,name):
        with page.expect_download() as d:click(sel)
        assert d.value.suggested_filename==name
        return d.value.path().read_bytes()
    def loadfile(f):loc('#file').set_input_files(f)
    page.goto(file.as_uri())
    expect(loc('#headline')).to_contain_text('补领 1 件')
    assert loc('#reference strong').all_text_contents()==['1 块','3 块','3 块']
    assert loc('#options strong').all_text_contents()==['3 块','4 块']
    assert 'P-8812' in loc('#detail').inner_text() and 'B 批' in loc('#who').inner_text()
    assert loc('#list .ledger:not(.labels)').count()==2
    assert download('#json','boarddelta-replay.json')==(root/'checked.json').read_bytes()
    assert download('#excel','boarddelta-rescue.xlsx')==(root/'checked.xlsx').read_bytes()
    for w in [1360,320,360,390,420,540,640,720,730,731,800,920,921,1040,1180]:
        page.set_viewport_size({'width':w,'height':1180})
        for s in ['html','header .wrap','.tools','.intro','.story','#reference','#options','#lots','.focus','#filters','#list','#case footer']:
            assert loc(s).evaluate('(e)=>e.scrollWidth<=e.clientWidth+1'),(w,s)
        if out and w in [1360,390]:page.screenshot(path=out/('replay-'+str(w)+'.png'),full_page=True)
    click('[data-id="D"]')
    expect(loc('#detail')).to_contain_text('少配 1 块')
    click('#drill')
    assert loc('#lot').input_value()=='D' and loc('#scope').input_value()=='rows'
    loc('#find').fill('P-8812')
    assert loc('#list .ledger:not(.labels)').count()==1
    click('#clear')
    loc('#scope').select_option('remaining')
    assert 'D 批' in loc('#list').inner_text()
    loc('#scope').select_option('steps')
    assert '仓余' in loc('#list').inner_text()
    loc('#scope').select_option('stock')
    assert loc('#lot').is_disabled() and 'B02' in loc('#list').inner_text()
    loc('#scope').select_option('sources')
    assert 'D 批' in loc('#list').inner_text()
    loc('#scope').select_option('rows')
    click('#next')
    assert '8–14' in loc('#range').inner_text()
    click('#prev')
    assert '1–7' in loc('#range').inner_text()
    for tag,key in [('pending','尚待复点'),('zero','当前限制下'),('mixed','补领 1 件'),('limited','当前限制下')]:
        loadfile(root/(tag+'.html'))
        expect(loc('#headline')).to_contain_text(key)
        assert download('#excel','boarddelta-rescue.xlsx')==(root/(tag+'.xlsx')).read_bytes()
    loc('#scope').select_option('remaining')
    expect(loc('#list')).to_contain_text('不能判断')
    assert list(isolated.iterdir())==[file]
    bad=docs['mixed']
    bad['input']['reserves']['reserves'][0][1]=0
    broken=root/'存档损坏.json'
    broken.write_text(json.dumps(bad),encoding='utf-8')
    loadfile(broken)
    expect(loc('#alert')).to_contain_text('上一份')
    assert download('#json','boarddelta-replay.json')==(root/'limited.json').read_bytes()
    run(2,'cli.js','--replay',broken)
    run(2,'export-bom.js',root/'invalid.xlsx','--replay',broken)
    assert not (root/'invalid.xlsx').exists()
    loadfile(root/'checked.json')
    expect(loc('#headline')).to_contain_text('补领 1 件')
    # The generic reader must ignore scripts and HTML outside the serialized data.
    page.goto((base/'build/reader.html').as_uri())
    expect(loc('#empty')).to_contain_text('打开保产复盘')
    assert loc('#excel').is_disabled()
    injected=root/'外部标记.html'
    injected.write_text('<script>document.title="unexpected"</script>'+file.read_text(encoding='utf-8'),encoding='utf-8')
    loadfile(injected)
    expect(loc('#headline')).to_contain_text('补领 1 件')
    assert page.title()=='板差 · 保产复盘'
    assert download('#json','boarddelta-replay.json')==(root/'checked.json').read_bytes()
    # Content is escaped even in the embedded data block.
    special=root/'标签.html'
    script="""const fs=require('node:fs'),a=require('./replay'),x=require('./rescue-open')(['--case=wrong','--reserve=L7:1']);
const title='样板</script><img src=x onerror=bad()>&$&';
x.plan.q.board.title=x.report.board.title=title;
fs.writeFileSync(process.argv[1],a.page(require('./replay-build')(),a.save(x.plan,x)),{flag:'wx'})"""
    run(0,'-e',script,special)
    page.goto(special.as_uri())
    expect(loc('#source')).to_contain_text('样板</script><img')
    assert loc('img').count()==0 and loc('script').count()==2
    assert not errors,errors
    b.close()
    print('ok portable replay: 5 independent cases, 15 widths, moved single file, HTML and JSON data-only loading, lot/line filters, paging, tamper refusal, retained state, literal labels, byte-identical Excel and no network requests')
