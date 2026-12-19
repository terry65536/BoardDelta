"""Independently read, edit and verify named return worksheets and merge evidence."""
from pathlib import Path
from io import BytesIO
import json,subprocess,sys,tempfile
from openpyxl import load_workbook
base=Path(__file__).resolve().parent
capture=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
def cmd(args,expected=0):
    r=subprocess.run(['node',*args],cwd=base,capture_output=True,timeout=60)
    assert r.returncode==expected,(r.returncode,r.stderr[:260])
    return r.stdout if not r.stderr else r.stderr
def write(path,data):
    with path.open('xb') as f:f.write(data)
def save(path,workbook):
    buf=BytesIO()
    workbook.save(buf)
    write(path,buf.getvalue())
def check(workbook,resolved):
    assert workbook.sheetnames==(['实领回填','逐行复核','按料复核'] if resolved else [])+['交接复核','交接来源']
    for ws in workbook:
        assert ws.freeze_panes=='B5' and ws.auto_filter.ref.startswith('A4:')
        assert not any(c.data_type=='f' for row in ws for c in row)
    evidence={r[2]:r for r in list(workbook['交接复核'].values)[4:]}
    assert len(evidence)==7 and evidence['L5'][5:7]==(10,'多份一致')
    assert '#1 报 5 件' in evidence['L7'][8] and '#2 报 7 件' in evidence['L7'][8]
    assert [r[2] for r in list(workbook['交接来源'].values)[4:]]==[4,5]
    if resolved:
        assert evidence['L7'][5:8]==(7,'已选择','#2')
        raw=list(workbook['实领回填'].values)[4:]
        assert {r[8] for r in raw}=={'YJ-042'} and sum(r[5] for r in raw)==54
    else:
        assert not evidence['L7'][5] and evidence['L7'][6]=='待选择'

with tempfile.TemporaryDirectory(prefix='boarddelta-lots-') as tmp:
    folder=Path(tmp)
    first,second=folder/'甲班.xlsx',folder/'乙班.xlsx'
    for i,p in enumerate([first,second],1):
        write(p,(capture/p.name).read_bytes() if capture else cmd(['test-handoff.js','--sample',str(i)]))
    def params(left=first,right=second):
        return ['--handoff','--lot=YJ-042','--part='+str(left),'--part='+str(right)]
    for resolved in [False,True]:
        f=folder/('handoff-chosen.xlsx' if resolved else 'handoff.xlsx')
        cmd(['export-bom.js',str(f),*params(),*(['--choose=L7:2'] if resolved else [])])
        if capture:assert f.read_bytes()==(capture/f.name).read_bytes()
        check(load_workbook(f),resolved)
        if resolved:
            record=json.loads(cmd(['cli.js','--receipt',str(f),'--lot=YJ-042']))
            assert record['summary']['counted']==54 and record['summary']['capacity']==6
            if capture:assert record==json.loads((capture/'handoff-result.json').read_text(encoding='utf-8'))
            assert json.loads(cmd(['cli.js','--recover',str(f),'--lot=YJ-042']))['summary']['state']=='balanced'
        else:cmd(['cli.js','--receipt',str(f),'--lot=YJ-042'],2)
    b=load_workbook(first)
    s=b.active
    assert s['I4'].value=='批次号' and s['I5'].value=='YJ-042'
    s['I7']='YJ-043'
    bad=folder/'wrong.xlsx';save(bad,b)
    assert '批次号不一致' in cmd(['cli.js',*params(bad,second)],2).decode()
    s['I7']='YJ-042';s['F5']=0
    ok=folder/'zero.xlsx';save(ok,b)
    m=json.loads(cmd(['cli.js',*params(ok,second)],1))
    row=next(x for x in m['rows'] if x['line']==2)
    assert row['actual']==0 and row['kind']=='single'
    s['F5']='=5+2'
    formula=folder/'formula.xlsx';save(formula,b)
    assert '公式' in cmd(['cli.js',*params(formula,second)],2).decode()
    blank=folder/'blank.xlsx'
    cmd(['export-bom.js',str(blank),'--receipt','--blank','--lot=0001'])
    assert load_workbook(blank).active['I5'].value=='0001'
    assert '批次号' in cmd(['cli.js','--receipt',str(blank),'--lot=1'],2).decode()
print('ok handoff Excel: reviewed vs importable sheets, source proof, batch edits, formula, explicit zero, leading zeroes, receipt and recovery reuse')
