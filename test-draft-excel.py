"""Independent workbook checks with openpyxl. Inputs and outputs are synthetic."""
from pathlib import Path
import subprocess,io,zipfile,sys
from openpyxl import load_workbook
root=Path(__file__).resolve().parent
def check(data,ref=False):
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        assert z.testzip() is None
        assert not any('externalLink' in x or 'vba' in x for x in z.namelist())
    w=load_workbook(io.BytesIO(data),data_only=False)
    assert w.sheetnames==['单板BOM','批量备料','位号来源']
    one,batch,trace=w.worksheets
    for ws in w:
        assert ws.freeze_panes=='B5' and ws.sheet_view.showGridLines is False
        assert ws.auto_filter.ref.startswith('A4:')
        assert all(c.data_type!='f' and c.hyperlink is None for row in ws for c in row)
    assert one['B5'].data_type=='n' and one['C5'].data_type=='s'
    assert sum(row[1].value for row in one.iter_rows(min_row=5))==(12 if ref else 8)
    assert [batch.cell(batch.max_row,n).value for n in [6,8,9,10]]==([12,120,7,127] if ref else [8,80,7,87])
    assert trace.max_row==(16 if ref else 13)
    if ref:
        assert one['C5'].value=='C2176712'
        assert trace['G5'].value=='P1.esch2 · L296' and trace['H5'].value=='PCB1.epcb2 · L359'
        assert one['B7'].value==6 and batch['J7'].value==63
    else:
        assert [(r[0].value,r[2].value) for r in trace.iter_rows(min_row=5) if r[2].value=='工程排除']==[('TP1','工程排除')]
        assert batch['J8'].value==32
    w.close()
script="""const excel=require('./draft-xlsx'),files=require('./bom-cases').sample('located').files;
for(const f of files)f.raw=f.raw.replaceAll('C-0421','=1+2').replaceAll('L-3060','000007');
const r=require('./bom').prepare(files).draft({boards:10,spare:5}).report;
process.stdout.write(excel.build(r));"""
data=subprocess.run(['node','-e',script],cwd=root,capture_output=True,check=True).stdout
check(data)
w=load_workbook(io.BytesIO(data))
assert w.worksheets[0]['C5'].value=='=1+2' and w.worksheets[0]['C5'].data_type=='s'
assert w.worksheets[0]['C6'].value=='000007'
w.close()
if len(sys.argv)>1:
    capture=Path(sys.argv[1])
    check((capture/'draft.xlsx').read_bytes())
    check((capture/'draft-real.xlsx').read_bytes(),True)
print('ok independent workbook reader: three sheets, numeric counts, labels and item codes as text, source coordinates, totals, frozen headers, no formulas or links')
