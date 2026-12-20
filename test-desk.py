"""End-to-end tests for a single portable workbench, including real file handoffs."""
import json, sys, tempfile, shutil, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
base=Path(__file__).resolve().parent
source=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else base/'build/desk.html'
images=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
if images:images.mkdir()
with tempfile.TemporaryDirectory() as d,sync_playwright() as pw:
    tmp=Path(d);single=tmp/'独立工作台.html';shutil.copyfile(source,single)
    b=pw.chromium.launch(headless=True,args=['--disable-background-networking','--no-first-run'])
    p=b.new_page(offline=True,accept_downloads=True,viewport={'width':1360,'height':930})
    p.set_default_timeout(5500);errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('request',lambda q:errors.append(q.url) if q.url.startswith(('http:','https:')) else None)
    p.goto(single.as_uri())
    fr=p.frame_locator('iframe:visible')
    loc=fr.locator
    def hit(q):p.locator(q).first.click()
    def go(k):p.locator('#jump').select_option(k)
    def moved(k):
        expect(p.locator('#jump')).to_have_value(k)
        expect(p.locator('#notice')).to_be_hidden()
        expect(p.locator('#jump')).to_be_enabled()
    def check(q,t):expect(loc(q)).to_contain_text(t)
    def widths(slot):
        for w in [320,350,360,375,390,425,480,535,580,640,740,741,768,810,850,945,946,1024,1180,1280,1360]:
            p.set_viewport_size({'width':w,'height':930})
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(slot,w)
            if slot!='home':assert loc('body').evaluate('b=>b.ownerDocument.documentElement.scrollWidth<=b.ownerDocument.defaultView.innerWidth+1'),(slot,w)
            if images and w in (390,1360):p.screenshot(path=images/f'{slot}-{w}.png',full_page=True)
    widths('home')
    assert p.locator('#tools button').count()==8
    hit('[data-open="pcb"]');moved('pcb');check('#verdict','需要复核');check('#impact','J1.3');check('#impact','SDA');check('#impact','GND')
    loc('#case').select_option('planned');expect(loc('#verdict')).not_to_contain_text('需要复核')
    hit('#home');hit('[data-open="demo"]');moved('demo')
    check('#score','2 / 4');check('#note','2 种补法');widths('joint')
    loc('#target').fill('4');hit('#pass');expect(p.locator('#notice')).to_contain_text('编辑')
    loc('#reset').click();hit('#pass');moved('demoQuote');check('#cost','1.80');widths('quote')
    loc('#days').fill('2');loc('#budget').fill('2.50');loc('#run').click()
    check('#detail','0.80');hit('#pass');expect(p.locator('#notice')).to_contain_text('没有满足条件')
    loc('#budget').fill('3.30');loc('#run').click();check('#cost','3.30')
    with p.expect_download() as event:loc('#plan').click()
    export=tmp/'到货.json';event.value.save_as(export)
    returned=json.loads(subprocess.check_output(['node','cli.js','--joint',export],cwd=base))
    assert returned['summary']['next']==3
    hit('#pass');moved('demoPlan');check('#score','3 / 4');check('#flag','当前已满足')
    go('demo');moved('demo');check('#score','2 / 4')
    p.once('dialog',lambda dialog:dialog.dismiss())
    hit('#pass');expect(p.locator('#pass')).to_be_enabled()
    go('demoQuote');moved('demoQuote');check('#cost','3.30')
    go('joint');moved('joint');loc('#file').set_input_files(base/'samples/JointDemo37.json')
    check('#score','2 / 4')
    hit('#pass');moved('quote');check('#cover','缺少报价')
    loc('#upload').set_input_files(base/'samples/Quote37.csv')
    expect(loc('#edit')).to_be_visible();loc('#run').click();check('#cost','1.80')
    with p.expect_download() as saved:loc('#save').click()
    custom=tmp/'报价.html';saved.value.save_as(custom)
    hit('#pass');moved('arrived');check('#score','3 / 4')
    for k in ['index','reader','exchange','final','cutover','pool']:
        go(k);moved(k);expect(loc('body')).to_contain_text('板差')
    p.goto(custom.as_uri());expect(p.locator('#cost')).to_contain_text('1.80')
    b.close()
    assert not errors,errors
print('ok standalone desk: 8 modules, 21 widths, PCB exception, synthetic and user paths isolated, invalid edit and budget blocked, cancelled replacement retained, arrival JSON/CLI, saved quote reload, offline')
