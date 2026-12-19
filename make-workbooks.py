"""Rebuild the synthetic test fixtures in a NEW directory (requires openpyxl)."""
from pathlib import Path
import csv,sys,io,zipfile
from xml.etree import ElementTree as ET
from openpyxl import Workbook,load_workbook
from openpyxl.styles import Font,Alignment,PatternFill
from openpyxl.utils import get_column_letter as col
root=Path(__file__).resolve().parent/'samples'
out=Path(sys.argv[1])
out.mkdir(exist_ok=False)
def sample(path):
    with (root/path).open(encoding='utf-8-sig',newline='') as f:
        return list(csv.reader(f,delimiter='\t' if path.endswith('.tsv') else ','))
def make(wb,name,rows):
    ws=wb.create_sheet(name)
    ws.sheet_view.showGridLines=False
    ws.merge_cells('B1:H2')
    ws['B1']='云间造物    /    '+name+'     ·     单板物料核对'
    ws['B1'].font=Font(size=16,bold=True,color='FFFFFF')
    ws['B1'].fill=PatternFill('solid',fgColor='143C4B')
    ws['B1'].alignment=Alignment(vertical='center',indent=1)
    ws['B3']='测试用表    /    仅供软件核验，非采购清单'
    ws['B3'].font=Font(color='596F78',italic=True)
    ws.freeze_panes='C6'
    ws.column_dimensions['A'].width=3
    for i,width in enumerate([17,13,23,27,16,34,26],2):
        ws.column_dimensions[col(i)].width=width
    for i,row in enumerate(rows):
        r=5+i+(i>1)
        for j,value in enumerate(row+['备注' if i==0 else ''],2):
            c=ws.cell(r,j,int(value) if j==3 and i else value)
            c.fill=PatternFill('solid',fgColor='00665D' if not i else 'ECF6F4' if i%2 else 'F6FAFD')
            c.font=Font(name='Microsoft YaHei',size=10,color='FFFFFF' if not i else '123C4C',bold=not i)
            c.alignment=Alignment(vertical='center',indent=1)
        ws.row_dimensions[r].height=25
    return ws
def new():
    wb=Workbook()
    wb.remove(wb.active)
    return wb
def save(wb,name,shared=False):
    data=io.BytesIO()
    wb.save(data)
    file=out/name
    if not shared:file.write_bytes(data.getvalue())
    else:
        # Produce a second encoding: standard shared text, a rich-text label,
        # relative sheet targets, and a formula with a plausible cached result.
        ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
        ET.register_namespace('',ns)
        with zipfile.ZipFile(data) as origin,zipfile.ZipFile(file,'x',zipfile.ZIP_DEFLATED) as dest:
            strings=ET.Element('{'+ns+'}sst')
            for path in origin.namelist():
                part=origin.read(path)
                if path.startswith('xl/worksheets/'):
                    sheet=ET.fromstring(part)
                    for c in sheet.iter('{'+ns+'}c'):
                        if c.get('t')=='inlineStr':
                            inline=c.find('{'+ns+'}is')
                            if inline is None:continue
                            c.remove(inline)
                            c.set('t','s')
                            ET.SubElement(c,'{'+ns+'}v').text=str(len(strings))
                            inline.tag='{'+ns+'}si'
                            if inline[0].text=='位号':
                                inline.clear()
                                for ch in '位号':ET.SubElement(ET.SubElement(inline,'{'+ns+'}r'),'{'+ns+'}t').text=ch
                            strings.append(inline)
                        if c.find('{'+ns+'}f') is not None:c.find('{'+ns+'}v').text='1'
                    part=ET.tostring(sheet,encoding='utf-8')
                elif path=='xl/_rels/workbook.xml.rels':
                    part=part.replace(b'Target="/xl/',b'Target="').replace(b'</Relationships>',b'<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml" Id="rId999"/></Relationships>')
                elif path=='[Content_Types].xml':
                    part=part.replace(b'</Types>',b'<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>')
                dest.writestr(path,part)
            dest.writestr('xl/sharedStrings.xml',ET.tostring(strings,encoding='utf-8'))
    book=load_workbook(file,data_only=True)
    print(name,book.sheetnames,book.worksheets[0]['B5'].value)
    book.close()
wb=new()
review=make(wb,'试产复核',sample('Orbit-review.csv'))
review['D6'].font=Font(bold=True,color='B23C11')
review['H6']='供应商料号待核实'
clean=sample('Orbit-clean.tsv')
make(wb,'已校正',clean)
make(wb,'需核实公式',clean)['C6']='=1+0'
make(wb,'自定义列',[['位置','片数','库存编码']]+[r[:3] for r in clean[1:]])
save(wb,'Orbit.xlsx')
wb=new()
make(wb,'参考工程',sample('Reference-test.csv'))
save(wb,'Reference-test.xlsx',True)
wb=new()
codes=make(wb,'编号格式',clean)
codes['D6']=7
codes['D6'].number_format='000000'
codes['D8']='000007'
codes['D9']='A&<B> "4"'
codes['AA6']='跨列'
make(wb,'缓存公式',clean)['C6']='=1'
make(wb,'备注公式',clean)['H6']='=1'
make(wb,'隐藏行',clean).row_dimensions[6].hidden=True
make(wb,'合并行',clean).merge_cells('D6:D8')
make(wb,'重复表头',clean).append(clean[0])
make(wb,'日期',clean)['D6']=__import__('datetime').date(2026,1,2)
make(wb,'长编号',clean)['D6']=1234567890123456
make(wb,'错误值',clean)['D6']='#REF!'
make(wb,'隐藏工作表',clean).sheet_state='hidden'
save(wb,'Workbook-checks.xlsx',True)
# A cached result in C8 belongs to an array anchored in A6, outside the mapping.
wb=new()
ws=make(wb,'跨格公式',clean)
ws['A6']='=1'
data=io.BytesIO()
wb.save(data)
with zipfile.ZipFile(data) as origin,zipfile.ZipFile(out/'Range-check.xlsx','x',zipfile.ZIP_DEFLATED) as dest:
    for path in origin.namelist():
        part=origin.read(path)
        if path=='xl/worksheets/sheet1.xml':
            assert b'<f>1</f>' in part
            part=part.replace(b'<f>1</f>',b'<f t="array" ref="A6:C8">1</f>')
        dest.writestr(path,part)
