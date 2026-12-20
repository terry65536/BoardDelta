"""Capture actual offline UI in isolated Chromium with a caption rail and click marker."""
from pathlib import Path
import sys,subprocess,json
from playwright.sync_api import sync_playwright,expect
base=Path(__file__).resolve().parent
dest=Path(sys.argv[1]).resolve();dest.mkdir()
with sync_playwright() as pw:
    b=pw.chromium.launch(headless=True,args=['--disable-background-networking','--no-first-run'])
    wh={'width':1600,'height':900}
    p=b.new_page(offline=True,viewport=wh,accept_downloads=True,record_video_dir=dest,record_video_size=wh)
    p.set_default_timeout(8000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('request',lambda q:errors.append(q.url) if q.url.startswith(('https:','http:')) else None)
    p.goto((base/'build/desk.html').as_uri())
    p.evaluate("""()=>{
      const rail=document.createElement('div');rail.id='recordRail';
      rail.style.cssText='position:fixed;left:0;right:0;bottom:0;z-index:999999;height:91px;background:#0a2836;color:#f3ffff;display:flex;align-items:center;gap:30px;padding:0px 63px;font:600 26px Microsoft YaHei,sans-serif;box-shadow:0 -3px 14px #1e353923;pointer-events:none';
      rail.innerHTML='<span style="border:1px solid #488b8e;color:#91f0d6;white-space:nowrap;font:600 19px Microsoft YaHei,sans-serif;padding:10px 18px;border-radius:8px"></span><b style="font-weight:500"></b>';
      const marker=document.createElement('div');marker.id='recordMark';marker.style.cssText='pointer-events:none;position:fixed;z-index:999998;opacity:0;box-shadow:0 0 0 4px #f6b742,0 0 0 8px #fff9,0 2px 15px #093d4680;border-radius:7px';
      document.body.append(rail,marker);
    }""")
    fr=p.frame_locator('iframe:visible')
    loc=fr.locator
    wait=p.wait_for_timeout
    def title(section,text):
        p.evaluate("""([k,t])=>{const el=document.querySelector('#recordRail');el.firstChild.textContent=k;el.lastChild.textContent=t}""",[section,text])
        print(section,text,flush=True)
    def mark(el,duration=750):
        box=el.bounding_box()
        assert box and box['y']+box['height']<811,box
        p.evaluate("""({x,y,width,height})=>{
          const e=document.querySelector('#recordMark');
          Object.assign(e.style,{top:y+'px',left:x+'px',width:width+'px',height:height+'px',opacity:'1'});
        }""",box)
        wait(duration)
        p.evaluate("document.querySelector('#recordMark').style.opacity='0'")
    def click(el):
        el.hover()
        box=el.bounding_box()
        if box['y']+box['height']>=806:
            el.evaluate("e=>e.scrollIntoView({block:'center',behavior:'smooth'})")
            wait(900)
        mark(el);el.click();wait(400)
    def top(q):click(p.locator(q).first)
    def check(q,t):expect(loc(q)).to_contain_text(t)
    title('板差  /  0.37','为硬件工程师查出意外改线，为试制人员算清缺料。');wait(4000)
    top('[data-open="pcb"]')
    check('#verdict','需要复核')
    title('01  /  改版核对','清单只允许换阻值。新板却多改了一根线，工具要求复核。')
    mark(loc('#verdict'),2400);wait(1800)
    title('01  /  证据定位','J1.3 从 SDA 改接 GND，可查旧表第 6 行和新表第 23 行。')
    wait(4400)
    title('01  /  对照案例','切换到只改阻值的样例，核对结果随输入变化。')
    mark(loc('#case'));loc('#case').select_option('planned')
    expect(loc('#verdict')).not_to_contain_text('需要复核');wait(3200)
    top('#back')
    title('02  /  物料分配','另一个模拟工程有四批板，现有材料只能换两块新版。')
    top('[data-open="demo"]');check('#score','2 / 4');wait(2700)
    title('02  /  两种选择','要做第三块新版，可补一件电容，也可补一件电阻。对应的批次不同。')
    mark(loc('#choices'),2300);wait(1100)
    click(loc('[data-try="1"]'));check('#score','3 / 4')
    title('02  /  逐料复算','试补电容后可以做三块。撤回这次试补，再比较两种方案的报价。')
    wait(2800);click(loc('#undo'));check('#score','2 / 4')
    top('#pass');check('#cost','1.80')
    title('03  /  模拟报价','三天到齐的含运费总价为 1.80 元。20 件触发阶梯价。')
    mark(loc('#items'),1900);wait(1800)
    title('03  /  包装限制','只买最小包装，数量从 20 件降到 5 件，反而多花 0.10 元。')
    click(loc('#minimum'));click(loc('#run'));check('#cost','1.90');wait(2600)
    click(loc('#undo'));check('#cost','1.80')
    title('04  /  预算冲突','如果限定两天到齐，预算只有 2.50 元，能完成吗？')
    click(loc('[data-days="2"]'));check('#cost','3.30')
    mark(loc('#budget'));loc('#budget').press_sequentially('2.50',delay=220)
    click(loc('#run'));check('#detail','0.80')
    title('04  /  预算冲突','工具暂停导出。保留交期需加 0.80 元，保留预算则要多等一天。')
    mark(loc('#detail'),2300);wait(2400)
    title('05  /  到货复算','保留 2.50 元预算，选择三天到齐，再按整包数量重新分配。')
    click(loc('[data-days="3"]'));check('#cost','1.80');wait(1600)
    top('#pass');check('#score','3 / 4');check('#flag','当前已满足')
    title('05  /  到货复算','最终 A、B、D 批用新版，C 批保留旧版。原试补和实点不变。')
    wait(4400)
    top('#back')
    title('使用边界','本地离线试算，未核实实际库存、电气兼容性和交期，不会下单。')
    wait(4100)
    title('板差  /  BoardDelta','打开“开始使用.html”复现以上操作。  #嘉立创EDA AI生态热身赛')
    wait(4000)
    video=p.video;p.close();f=video.path();b.close();assert not errors,errors
subprocess.run(['ffmpeg','-v','error','-nostdin','-n','-i',str(f),'-an','-c:v','libx264','-threads','3','-preset','veryfast','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',str(dest/'demo.mp4')],check=True)
print('PASS',dest.name,flush=True)
