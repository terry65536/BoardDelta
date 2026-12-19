"""Independent verification and a user-like edit, save and import cycle."""
from pathlib import Path
from io import BytesIO
from openpyxl import load_workbook
import csv, json, subprocess, sys

root=Path(__file__).resolve().parent
capture=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
def node(script,data=None):
    res=subprocess.run(['node','-e',script],cwd=root,input=data,capture_output=True,timeout=35)
    if res.returncode:raise RuntimeError(res.stderr.decode('utf-8'))
    return res.stdout

def make(template):
    s="const r=require('./stock-open')([]).report;const x=require('./draft-xlsx');process.stdout.write("
    return node(s+('x.template(r.draft)' if template else 'x.build(r.draft,r)')+');')

def verify(name,expected):
    binary=(capture/name).read_bytes() if capture else make(False)
    book=load_workbook(BytesIO(binary))
    assert book.sheetnames==['单板BOM','批量备料','位号来源','缺口测算','库存来源']
    for ws in book:
        assert ws.freeze_panes=='B5'
        assert all(c.data_type!='f' for row in ws for c in row)
    rows=list(book['缺口测算'].values)
    assert [rows[-1][j] for j in (3,5,6,9,10)]==expected
    loc=list(book['库存来源'].values)[4:]
    for key,sku,mpn,need,avail,used,gap,moq,pack,buy,extra in rows[4:-1]:
        parts=[l for l in loc if l[0]==key]
        assert parts and all(l[1]==sku and l[2]==mpn and l[4].startswith('L') for l in parts)
        assert avail==sum(max(0,l[5]-l[6]-l[7]) for l in parts)
        assert used==min(need,avail) and used+gap==need and buy==gap+extra
        assert buy%pack==0 and ((not gap and not buy) or (gap and buy-pack<max(moq,gap)<=buy))
    assert sum(r[9] for r in rows[4:-1])==expected[3]

verify('stock.xlsx',[87,58,29,44,15])
if capture:verify('stock-real.xlsx',[127,92,35,50,15])
original=(capture/'stock-template.xlsx').read_bytes() if capture else make(True)
book=load_workbook(BytesIO(original))
ws=book.active
assert ws.title=='库存表' and ws.max_row==10 and ws['D4'].value=='账面库存'
assert all(c.value in (None,'') for c in ws['D'][4:])
with (root/'samples/Orbit-stock.csv').open(encoding='utf-8-sig',newline='') as f:
    rows=list(csv.reader(f))[1:-1]
for i,row in enumerate(rows,5):
    for j,v in enumerate(row,1):ws.cell(i,j).value=v if j<4 else int(v)
book.create_sheet('说明')
def check():
    buf=BytesIO()
    book.save(buf)
    script="""
const s=require('./stock'),w=require('./xlsx').openSync('test.xlsx',require('node:fs').readFileSync(0));
const draft=require('./stock-open')([]).report.draft;
try{
 const sheet=w.sheet('库存表');
 const r=s.plan(draft,s.select(sheet)).report;
 console.log(JSON.stringify({summary:r.summary,status:r.status,header:r.source.header}));
}catch(e){console.log(JSON.stringify({error:e.message}))}
"""
    return json.loads(node(script,buf.getvalue()))
r=check()
assert r['status']=='ready' and r['header']==4 and r['summary']['buy']==44,r
ws.row_dimensions[5].hidden=True
assert check()['summary']['unknown']==11
ws.row_dimensions[5].hidden=False
ws['D5']='=10+2'
assert '公式' in check()['error']
ws['D5']=12
ws.merge_cells('C8:C9')
assert '合并' in check()['error']
print('ok independent openpyxl: totals, allocation and pack boundaries, trace, no formulas, filled template and second sheet, hidden/formula/merged guardrails')
