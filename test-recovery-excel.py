"""Recalculate the static workbook's per-bin and per-SKU totals independently."""
import json,sys,subprocess
from pathlib import Path
from io import BytesIO
from openpyxl import load_workbook
base=Path(__file__).resolve().parent
capture=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
def verify(tag,checked):
    if capture:
        blob=(capture/(tag+'.xlsx')).read_bytes()
        saved=json.loads((capture/(tag+'.json')).read_bytes())
    else:
        args="['--recount=L7:2']" if checked else "[]"
        script="const r=require('./receipt-open')("+args+",true).report;"
        blob=subprocess.check_output(['node','-e',script+"process.stdout.write(require('./draft-xlsx').recovery(r))"],cwd=base)
        saved=json.loads(subprocess.check_output(['node','-e',script+"console.log(JSON.stringify(r))"],cwd=base))
    b=load_workbook(BytesIO(blob))
    assert b.sheetnames==['补退建议','按料平衡','库位依据']
    for ws in b:
        assert ws.freeze_panes=='B5' and ws.auto_filter.ref.startswith('A4:')
        assert not any(c.data_type=='f' for row in ws for c in row)
    actions=list(b.worksheets[0].values)[4:]
    groups=list(b.worksheets[1].values)[4:]
    bins=list(b.worksheets[2].values)[4:]
    assert len(groups)==7 and len(bins)==7 and len(actions)==4
    totals=groups.pop()
    assert totals[2:]==(54,53,3,2,1,2 if checked else 0,1,0,0 if checked else 2,6 if checked else 4)
    assert sum(t[6] for t in actions)==2
    assert [t[0] for t in actions if t[8]]==['A01']
    assert [t[0] for t in actions if t[7]]==(['B02'] if checked else [])
    for loc,sku,line,avail,actual,book,verified,usable,topup,back,reason in bins:
        assert book==avail-actual and topup<=usable<=book and not (topup and back)
        if loc=='B02':
            assert verified==(2 if checked else '') and usable==(2 if checked else 0)
        if loc in ('A03','B03'):assert not (topup or back)
    for sku,mpn,planned,actual,short,extra,paired,topup,back,hold,gap,capacity in groups:
        src=[t for t in bins if t[1]==sku]
        assert paired==min(short,extra) and not hold
        assert sum(t[4] for t in src)==actual and sum(t[8] for t in src)==topup and sum(t[9] for t in src)==back
        assert actual+topup-back+gap==planned
        per=3 if sku=='R-2100' else 1
        assert capacity==max(n for n in range(7) if n*105*per<=100*(actual+topup-back))
    assert min(t[-1] for t in groups)==saved['summary']['projected']
verify('recovery',False)
verify('recovery-filled',True)
print('ok recovery Excel: before and after totals, no formulas, source allocations, no double returns, independent material capacity')
