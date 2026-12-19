"""Validate protected plans and infeasible workbooks independently of the JS reader."""
from pathlib import Path
from openpyxl import load_workbook
import json,subprocess,sys,tempfile
base=Path(__file__).resolve().parent
capture=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
def run(*args,code=0):
    p=subprocess.run(['node',*args],capture_output=True,cwd=base,timeout=60)
    assert p.returncode==code,(args,p.returncode,p.stderr.decode()[:160])
    return p.stdout
def check(path,stage,n):
    w=load_workbook(path)
    assert w.sheetnames==['急单保底','保底缺口','复点试算','账面假设','余料复点']
    for ws in w:
        assert ws.freeze_panes=='B5' and ws.auto_filter.ref.startswith('A4:')
        assert not any(c.data_type=='f' or c.value=='null' for row in ws for c in row)
    lots,gaps,real,rough,sources=[list(ws.values)[4:] for ws in w]
    conflict=stage=='conflict'
    assert lots[-1][:6]==('合计',4,0,1,2 if conflict else 1,1+n)
    assert lots[1][4]==1 and (lots[2][4]==1 if conflict else lots[2][4] in ('',None))
    assert [row[8] or 0 for row in sources]==[int(n>=1),int(n>=2)]
    for col,table,ok in [(6,real,stage=='checked'),(9,rough,not conflict)]:
        if ok:
            assert lots[-1][col:col+2]==(2,-1)
            assert [row[col] for row in lots[:-1]]==[1,1,0,0]
            assert len(table)==3 and table[-1][6]==2
            for i,t in enumerate(table[:-1]):
                assert t[0]==('L2','L7')[i] and t[2]==('C-0421','P-8812')[i]
                assert t[4:]==('A','B',1,3,2,1,2)
        else:
            assert not table
            assert all(row[col] in (None,'') and row[col+1] in (None,'') for row in lots)
            assert all(s[9 if col==6 else 10] in (None,'') for s in sources)
    if conflict:
        assert [t[0] for t in gaps]==['复点','账面']
        assert all(t[1:]==('C-0421',2,1,1,'多批争用','B 批需 1 件，C 批需 1 件') for t in gaps)
    else:
        assert [t[1] for t in gaps]==['C-0421','P-8812'][n:]
        assert all(t[0]=='复点' and t[2:6]==(1,0,1,'可调量不足') for t in gaps)
    w.close()
with tempfile.TemporaryDirectory(prefix='bd-protect-') as td:
    tmp=Path(td)
    common=['--transfer','--demo-balance']
    for tag,n in [('before',0),('partial',1),('checked',2),('conflict',2)]:
        extra=['--protect=C:1'] if tag=='conflict' else []
        args=common+['--protect=B:1']+extra+['--verified=A:L2:1','--verified=A:L7:1'][:n]
        assert json.loads(run('config.js',*args))['mcpServers']['boarddelta']['args'][1:]==args
        r=json.loads(run('cli.js',*args,code=1))
        path=tmp/(tag+' 急单.xlsx')
        message=run('export-bom.js',path,*args).decode('utf8')
        assert ('未达保底' in message)==(tag!='checked') and 'null' not in message
        check(path,tag,n)
        old=path.read_bytes()
        run('export-bom.js',path,*args,code=2)
        assert path.read_bytes()==old
        if capture:
            assert old==(capture/('protect-'+tag+'.xlsx')).read_bytes()
            archive=capture/('protect-'+tag+'.json')
            raw=archive.read_bytes()
            snap=json.loads(raw)
            assert snap['schema']=='boarddelta.transfer-checks/2'
            assert snap['minima']==[['B',1]]+([['C',1]] if tag=='conflict' else [])
            params=common+['--checks='+str(archive)]
            assert r==json.loads(run('cli.js',*params,code=1))
            assert r==json.loads(run('cli.js',*common,'--checks='+str(capture/('balance-'+('checked' if n==2 else tag)+'.json')),'--protect=B:1',*extra,code=1))
            for bad in ['--strategy=sequence','--protect=D:1']:
                run('cli.js',*params,bad,code=2)
            assert archive.read_bytes()==raw
print('ok protected Excel: five sheets x four stages, infeasible rows blank, counts and conflict checked, no overwrite'+(', legacy and protected JSON, CLI and browser byte parity' if capture else ''))
