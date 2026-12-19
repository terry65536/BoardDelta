"""Independent read, fill, reorder and corruption checks on the return worksheet."""
import sys, json, subprocess
from pathlib import Path
from io import BytesIO
from openpyxl import load_workbook
base=Path(__file__).resolve().parent
capture=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
def js(script,data=None):
    r=subprocess.run(['node','-e',script],cwd=base,input=data,capture_output=True,timeout=30)
    if r.returncode:raise RuntimeError(r.stderr.decode())
    return r.stdout
def load(name):
    if capture:return load_workbook(capture/name)
    opt="['--blank']" if 'template' in name else '[]'
    data=js("process.stdout.write(require('./draft-xlsx').receipt(require('./receipt-open')("+opt+").report));")
    return load_workbook(BytesIO(data))
def evaluate(book):
    buf=BytesIO()
    book.save(buf)
    return json.loads(js("""
const k=require('./kit-open')([]).report,api=require('./receipt'),key=api.id(k);
try{
 const sheet=require('./xlsx').openSync('counts.xlsx',require('fs').readFileSync(0)).sheet('实领回填');
 const values=api.fromSheet(k,key,sheet);
 console.log(JSON.stringify(api.check(k,key,values).report));
}catch(e){console.log(JSON.stringify({error:e.message}))}
""",buf.getvalue()))
book=load('receipt.xlsx')
assert book.sheetnames==['实领回填','逐行复核','按料复核']
for ws in book:
    assert ws.freeze_panes=='B5' and ws.auto_filter.ref.startswith('A4:')
    assert all(c.data_type!='f' for row in ws for c in row)
sheet=book.active
assert sheet['F4'].value=='实领' and sheet.max_row==11
detail=list(book.worksheets[1].values)[4:]
group=list(book.worksheets[2].values)[4:]
assert sum(t[3] for t in detail)==54 and sum(t[4] for t in detail)==52
assert sum(max(-t[5],0) for t in detail)==3 and sum(max(t[5],0) for t in detail)==1
assert min(t[9] for t in group)==4
for t in group:
    subset=[d for d in detail if d[1]==t[0]]
    assert sum(d[3] for d in subset)==t[3] and sum(d[4] for d in subset)==t[4]
    assert max(i for i in range(7) if 105*t[2]*i<=100*t[4])==t[9]
assert len({c.value for c in sheet['H'][4:]})==1
blank=load('receipt-template.xlsx')
ws=blank.active
assert all(c.value in (None,'') for c in ws['F'][4:])
assert evaluate(blank)['summary']['counts']['pending']==7
for row in range(5,12):ws.cell(row,6).value=ws.cell(row,5).value
assert evaluate(blank)['status']=='match'
for col in range(1,9):
    a,b=ws.cell(5,col),ws.cell(9,col)
    a.value,b.value=b.value,a.value
assert evaluate(blank)['status']=='match'
ws['F5']=0
assert evaluate(blank)['summary']['capacity']==0
ws['F5']='=2+5'
assert '公式' in evaluate(blank)['error']
ws['F5']=7
ws.row_dimensions[5].hidden=True
assert '隐藏' in evaluate(blank)['error']
ws.row_dimensions[5].hidden=False
ws['D5']=ws['D6'].value
assert 'error' in evaluate(blank)
ws.merge_cells('C5:C6')
assert '合并' in evaluate(blank)['error']
if capture:
    r=load_workbook(capture/'receipt-real.xlsx')
    values=list(r.active.values)[4:]
    assert len(values)==4 and sum(t[5] for t in values)==76 and all(t[4]==t[5] for t in values)
print('ok receipt Excel: independent row totals, groups and capacity, empty/filled/reordered, zero, formulas, duplicate, hidden and merged rejection')
