"""Round-trip real Excel files independently of the application writer."""
from pathlib import Path
import sys, subprocess, json, tempfile
from openpyxl import load_workbook

here=Path(__file__).resolve().parent
captures=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
def run(code,*args):
    result=subprocess.run(['node',*args],cwd=here,capture_output=True,encoding='utf-8',timeout=45)
    assert result.returncode==code,(args,result.returncode,result.stderr,result.stdout[:130])
    return result.stderr if code==2 else result.stdout

def report(code,*args):
    return json.loads(run(code,'cli.js','--reconcile',*args))

def entries(ws):
    return list(ws.values)[4:]

with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    reports={}
    for tag,status in [('wrong','review'),('pending','pending'),('over','over'),('match','match'),('blank','pending')]:
        out=root/(tag+'.xlsx')
        code=int(tag!='match')
        opt='--case='+tag
        r=reports[tag]=report(code,opt)
        assert r['status']==status
        run(0,'export-bom.js',out,'--reconcile',opt)
        raw=out.read_bytes()
        if captures:
            prefix='template' if tag=='blank' else tag
            assert raw==(captures/('reconcile-'+prefix+'.xlsx')).read_bytes()
            if tag!='blank':
                assert report(code,'--after='+str(captures/('reconcile-'+tag+'.json')))==r
        assert '已存在' in run(2,'export-bom.js',out,'--reconcile','--case=over')
        assert raw==out.read_bytes()
        book=load_workbook(out)
        assert book.sheetnames==(['复核回填'] if tag=='blank' else ['复核回填','批次保底','逐行对照','原行合计','试算步骤'])
        assert all(cell.data_type!='f' for ws in book for row in ws for cell in row)
        rows=entries(book.active)
        assert len(rows)==25
        for row,t in zip(rows,r['rows']):
            assert row[:5]==(t['lot'],t['sku'],t['mpn'],t['location'],'L'+str(t['line']))
            assert (row[5] if row[5]!='' else None)==t['count']
            assert row[6:]==(t['take'],t['available'],r['planId'],r['proposalId'])
        if tag!='blank':
            assert len(entries(book['试算步骤']))==3
            for row,t in zip(entries(book['逐行对照']),r['rows']):
                assert row[4:8]==tuple('' if n is None else n for n in [t['before'],t['target'],t['count'],t['diff']])
        if tag=='wrong':
            assert entries(book['批次保底'])[1]==('B',1,0,1,0,1,'未达保底','P-8812')
            assert entries(book['批次保底'])[-1][2:5]==(1,3,3)
            assert entries(book['逐行对照'])[-1][4:8]==(54,55,55,0)
            hidden=next(x for x in entries(book['原行合计']) if x[0]=='L7')
            assert hidden[5:11]==(7,7,0,1,1,1)
            diffs=[(row[0],row[1],row[5:8]) for row in entries(book['逐行对照'])[:-1] if row[7]]
            assert diffs==[('B','L7',(2,1,-1)),('D','L7',(1,2,1))]
            assert entries(book['试算步骤'])[1]==(2,'调剂','L7','P-8812','A','B',1)
        book.close()
        assert report(code,'--after='+str(out))==r
    assert report(1)==reports['blank']
    template=root/'blank.xlsx'
    filled=load_workbook(template)
    ws=filled.active
    for i,t in enumerate(reports['wrong']['rows'],5):ws.cell(i,6).value=t['count']
    values=list(reversed(entries(ws)))
    for i,row in enumerate(values,5):
        for j,x in enumerate(row,1):ws.cell(i,j).value=x
    user=root/'手工回填.xlsx'
    filled.save(user)
    assert report(1,'--after='+str(user))==reports['wrong']
    filled.close()
    for i,(cell,value) in enumerate([('J5','a'*64),('I5','b'*64),('B5','other'),('D5','XX'),('G5',900),
                                  ('H5',900),('F5','=1+1'),('F5',-1),('F5',1.25),('F5',1000000000),
                                  ('F4','实领'),('row',None),('missing',None),('repeat',None)]):
        wb=load_workbook(user)
        ws=wb.active
        if cell=='row':ws.row_dimensions[5].hidden=True
        elif cell=='missing':ws.delete_rows(11)
        elif cell=='repeat':ws.append(entries(ws)[-1])
        else:ws[cell]=value
        bad=root/('invalid-'+str(i)+'.xlsx')
        wb.save(bad)
        wb.close()
        assert run(2,'cli.js','--reconcile','--after='+str(bad)).strip()
    print('ok reconcile Excel: 5 states, 25 re-ordered rows, B/D offset and floor, 14 invalid edits, no overwrites'+(', browser exports identical' if captures else ''))
