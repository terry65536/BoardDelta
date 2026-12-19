"""Optional offline acceptance tests. Launches an isolated headless Chromium only."""
import json, sys
from pathlib import Path
from xml.etree import ElementTree
from playwright.sync_api import sync_playwright, expect
base=Path(__file__).resolve().parent
samples=base/'samples'
file=base/'build/index.html'
dest=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
if dest: dest.mkdir(exist_ok=False)
with sync_playwright() as pw:
    b=pw.chromium.launch(headless=True,args=['--disable-background-networking','--no-first-run'])
    print('Chromium',b.version,'headless, offline')
    page=b.new_page(viewport={'width':1400,'height':1010},offline=True,accept_downloads=True)
    page.set_default_timeout(8500)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:errors.append(r.url) if r.url.startswith(('https:','http:')) else None)
    page.goto(file.as_uri())
    el=page.locator
    def content(s): return el(s).inner_text()
    def hit(s): el(s).click()
    def lookup(value):
        el('#seek').fill(value)
        hit('#jump button')
    def choose(s): el('#case').select_option(s)
    def svg_width(container):
        # The media query listener replaces the SVG on a breakpoint change.
        # Measure the current child from its persistent parent after two frames.
        return el(container).evaluate("""e=>new Promise(resolve=>requestAnimationFrame(()=>
            requestAnimationFrame(()=>resolve(e.querySelector('svg').getBoundingClientRect().width))))""")
    def check_width():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert svg_width('#plot')>250
        assert el('#layout').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
    def capture(name):
        if dest:page.screenshot(path=dest/(name+'.png'))
    def download(sel,name):
        with page.expect_download() as d:hit(sel)
        assert d.value.suggested_filename==name
        return d.value.path().read_bytes()
    def input_file(i,name,data=None):
        target=el('#picks input').nth(i)
        target.set_input_files(samples/name if data is None else dict(name=name,mimeType='text/plain',buffer=data))
        expect(el('#picks .drop b').nth(i)).to_have_text(name)
    def ready():
        el('#layout').wait_for()
        assert '2.54 mm' in content('#inspect') and '未匹配 2' in content('#verdict')
        assert '移动 1' in ' '.join(content('#geoNums').split())
    def pour_ready(fragment):
        expect(el('#pours')).to_be_visible()
        expect(el('#zbody')).to_contain_text(fragment)
        expect(el('#sheet')).to_be_visible()
    pour_ready('仅定义变化')
    assert '未匹配 3' in content('#verdict')
    assert '宽度 -180 mil' in content('#zbody')
    assert 'L10 → L16' in content('#zbody')
    capture('pour-desktop')
    for width in [320,390,680,768,941,1200]:
        page.set_viewport_size(dict(width=width,height=900))
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert svg_width('#zbody')>235
        assert el('#pours').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
        if width==390 and dest: el('#pours').screenshot(path=dest/'pour-mobile.png')
    page.set_viewport_size(dict(width=1400,height=1010))
    hit('#znext');assert '/pourFill/0/path/0/3' in content('#zbody')
    hit('#zlist [data-zi="2"]');assert '两者均变' in content('#zbody')
    el('#zfilter').select_option('orphan')
    assert '没有符合' in content('#zbody')
    el('#zfilter').select_option('fill')
    assert '仅填充变化' in content('#zbody')
    assert '1 / 1' in content('#zindex')
    sheet=download('#zsave','boarddelta-pours.html')
    assert sheet.count(b'<article>')==3 and b'<script' not in sheet.lower()
    if dest:(dest/'pours.html').write_bytes(sheet)
    review=b.new_page(offline=True,java_script_enabled=False)
    review.on('pageerror',lambda e:errors.append(str(e)))
    # Open the actual downloaded document as HTML in a separate isolated page.
    review.set_content(sheet.decode('utf-8'))
    assert review.locator('article svg').count()==3
    review.emulate_media(media='print')
    assert review.locator('article').first.is_visible()
    assert '仅填充变化' in review.locator('article').nth(1).inner_text()
    review.close()
    hit('tr[data-row="2"] button')
    assert '两者均变' in content('#zbody')
    hit('input[data-index="2"]')
    approval=download('#allow','intent.json')
    assert json.loads(approval)==json.loads((samples/'zonePlan.json').read_text(encoding='utf-8'))
    input_file(0,'zones.epcb2');input_file(1,'repour.epcb2')
    pour_ready('仅定义变化')
    input_file(2,'approved.json',approval);pour_ready('仅定义变化')
    assert '未匹配 2' in content('#verdict')
    copper=json.loads(download('#out','boarddelta-report.json'))
    assert copper['pours']['changed']==3 and copper['rows'][2]['approved']
    if dest:(dest/'pours.json').write_text(json.dumps(copper,ensure_ascii=False),encoding='utf-8')
    malicious=(samples/'repour.epcb2').read_bytes().replace('地平面'.encode(),b'<img src=x onerror=bad()>&')
    input_file(1,'special.epcb2',malicious)
    pour_ready('<img src=x onerror=bad()>&')
    assert not el('#zbody img').count()
    html=download('#zsave','boarddelta-pours.html')
    assert b'<img' not in html and b'&lt;img' in html
    input_file(1,'malformed.epcb2',b'invalid')
    assert not el('#pours').is_visible() and not el('#zbody svg').count()
    choose('orphan');pour_ready('填充缺少定义')
    assert '无对应定义' in content('#verdict')
    choose('reordered');pour_ready('记录一致')
    assert '未发现变化' in content('#verdict')
    # Change the case synchronously while an earlier digest is still outstanding.
    el('#case').evaluate("""s=>{for(const v of ['repour','rework']){s.value=v;s.dispatchEvent(new Event('change'))}}""")
    expect(el('#routes')).to_be_visible()
    assert not el('#pours').is_visible()
    print('ok pours: 7 widths, field changes, linked filters, static print sheet, JS/CLI approval parity, invalidation and rapid switch')
    assert 'VCC' in content('#rinfo') and '240 mil' in content('#rinfo')
    assert '未匹配 2' in content('#verdict')
    assert el('#rplot svg [data-span]').count()==24
    capture('route-desktop')
    for width in [320,390,680,768,941,1200]:
        page.set_viewport_size(dict(width=width,height=900))
        assert page.viewport_size['width']==width
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert svg_width('#rplot')>250
        assert el('#routes').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
        if width==390 and dest: el('#routes').screenshot(path=dest/'route-mobile.png')
    page.set_viewport_size(dict(width=1400,height=1010))
    hit('#rplot g[data-span="1"]')
    assert 'SDA' in content('#rinfo') and '24 mil' in content('#rinfo')
    hit('#rzoom');hit('[data-show="head"]')
    assert '该版本无此区间' in content('#rplot')
    hit('[data-show="base"]');assert '9 mil' in content('#rplot')
    hit('#rzoom');hit('[data-show="both"]')
    hit('#rnext')
    assert 'SCL' in content('#rinfo') and '已匹配' in content('#rinfo')
    el('#rnet').select_option(label='GND')
    el('#rlayer').select_option(label='顶层')
    assert el('#rplot svg [data-span]').count()==5 and '无变化' in content('#rindex')
    hit('tr[data-row="0"] button')
    assert 'VCC' in content('#rinfo') and 'L14' in content('#rinfo')
    exported=download('#rsave','boarddelta-routes.svg')
    ElementTree.fromstring(exported)
    assert '16 → 6 mil' in exported.decode()
    if dest:(dest/'routes.svg').write_bytes(exported)
    hit('input[data-index="2"]')
    rule=download('#allow','intent.json')
    assert json.loads(rule)['changes']==[['route',['SCL',1,214,138,639,138],9,12]]
    input_file(0,'traces.epcb2');input_file(1,'rework.epcb2')
    assert '未匹配 3' in content('#verdict')
    input_file(2,'approval.json',rule)
    assert '未匹配 2' in content('#verdict')
    raw=json.loads(download('#out','boarddelta-report.json'))
    assert raw['routes']['lengths']['removed']==24
    malicious=(samples/'rework.epcb2').read_bytes().replace(b'"VCC"',b'"<image onload=bad()>&"')
    input_file(1,'special.epcb2',malicious)
    el('#rnet').select_option(label='<image onload=bad()>&')
    assert '<image' in content('#rinfo') and not el('#routes image').count()
    svg=ElementTree.fromstring(download('#rsave','boarddelta-routes.svg'))
    assert not any(e.tag.endswith('image') for e in svg.iter())
    input_file(1,'invalid.epcb2',b'bad')
    assert not el('#routes').is_visible() and not el('#rplot svg').count()
    choose('split')
    assert '未发现变化' in content('#verdict') and '无变化' in content('#rindex')
    print('ok routes: seven widths, SVG selection, filtering, absence, export, approval re-import, escaping and resets')
    choose('shift')
    ready()
    check_width()
    capture('desktop')
    for width in [320,390,680,768,941,1200]:
        page.set_viewport_size(dict(width=width,height=844))
        assert page.viewport_size['width']==width
        check_width()
        if width==390:capture('mobile')
    page.set_viewport_size(dict(width=1400,height=1010))
    print('ok desktop + six widths, map visible and no horizontal page overflow')
    hit('#quick button[data-idx="1"]')
    assert 'U1' in content('#inspect') and '90°' in content('#inspect')
    hit('#plot g[data-idx="2"] > circle:last-child')
    assert 'R2' in content('#inspect') and '底层' in content('#inspect')
    hit('#prevComp');assert 'U1' in content('#inspect')
    hit('#nextComp');assert 'R2' in content('#inspect')
    hit('[data-mode="before"]')
    assert '改版前' in el('#plot svg').get_attribute('aria-label')
    hit('[data-mode="after"]')
    assert '改版后' in el('#plot svg').get_attribute('aria-label')
    hit('[data-mode="both"]')
    hit('#more');assert content('#fit')=='2×'
    hit('#fit');assert content('#fit')=='全图'
    lookup('C3');assert '布局未改' in content('#inspect')
    lookup('ZZ');assert '未找到' in content('#mapError')
    hit('tr[data-row="0"] button')
    assert 'J1' in content('#inspect') and not content('#mapError')
    print('ok selecting points, linked rows, modes, zoom, lookup and error recovery')
    choose('drift');lookup('C3')
    el('#anchorName').fill('C1')
    hit('#anchorPick button')
    assert '仍有偏移 1 个' in content('#residual')
    assert '已对齐' in content('#mapInfo')
    assert el('#plot path[marker-end]').count()==1
    hit('#residual')
    assert 'J1' in content('#inspect') and '0.762 mm' in content('#relativeInfo')
    svg=download('#mapExport','boarddelta-layout.svg')
    parsed=ElementTree.fromstring(svg)
    assert parsed.tag.endswith('svg') and '已扣除平移' in svg.decode() and '0.762 mm' in svg.decode()
    assert '20' in content('#verdict')
    if dest:(dest/'relative.svg').write_bytes(svg)
    hit('#align');assert el('#plot path[marker-end]').count()==20
    hit('#unpin');assert not el('#residual').is_visible()
    print('ok C1 alignment, isolated 30 mil offset, valid exported SVG, unchanged absolute review')
    choose('shift')
    assert el('#mapExport').is_enabled()
    preview=download('#mapExport','boarddelta-layout.svg')
    ElementTree.fromstring(preview)
    if dest:(dest/'layout.svg').write_bytes(preview)
    hit('input[data-index="0"]')
    hit('input[data-index="1"]')
    intent=download('#allow','intent.json')
    assert len(json.loads(intent)['changes'])==2
    input_file(0,'origin.epcb2')
    assert not el('#layout').is_visible()
    input_file(1,'shift.epcb2')
    assert '未匹配 3' in content('#verdict')
    input_file(2,'check.json',intent)
    assert '未匹配 1' in content('#verdict')
    report=json.loads(download('#out','boarddelta-report.json'))
    assert [r['label'] for r in report['rows'] if not r['approved']]==['R2 · 布局']
    assert report['impact']['affectedPins']==0
    input_file(2,'plan.json')
    ready()
    print('ok file import, export two approved placements and reload: only R2 remains for review')
    dangerous=(samples/'shift.epcb2').read_bytes().replace(b'"J1"',b'"<image onload=fail()>&"')
    input_file(1,'special.epcb2',dangerous)
    assert '<image' in content('#inspect')
    assert not el('#plot image').count() and not el('#inspect image').count()
    ref=ElementTree.fromstring(download('#mapExport','boarddelta-layout.svg'))
    assert not any(e.tag.endswith('image') for e in ref.iter())
    input_file(1,'bad.epcb2',b'bad')
    assert not el('#layout').is_visible() and not el('#plot svg').count()
    assert not el('#sheet').is_visible()
    choose('extra')
    assert not el('#layout').is_visible() and '无布局字段' in content('#metrics')
    assert 'U1.3' in content('#trace')
    assert not errors,errors
    print('ok escaped names, invalidation, 0.2 compatibility, no script errors or HTTP(S) requests')
    b.close()
