"""Check all five supplement sheets plus handoff between old and new archives."""
import json,subprocess,sys,tempfile
from pathlib import Path
from openpyxl import load_workbook
base=Path(__file__).resolve().parent
capture=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
def run(*args,code=0):
    p=subprocess.run(['node',*args],cwd=base,capture_output=True,timeout=70)
    assert p.returncode==code,(p.returncode,args,p.stderr.decode()[:200])
    return p.stdout
def check(path,v):
    w=load_workbook(path)
    assert w.sheetnames==['保底复核','仓余复点','联合步骤','物料缺口','批次余料']
    for ws in w:
        assert ws.freeze_panes=='B5' and ws.auto_filter.ref.startswith('A4:')
        assert not any(c.data_type=='f' or c.value=='null' for row in ws for c in row)
    lots,bins,steps,materials,donors=[list(s.values)[4:] for s in w]
    assert lots[-1][:4]==('合计',4,1,2)
    assert [t[0] for t in lots[:-1]]==list('ABCD')
    assert len(bins)==1 and bins[0][:7]==('L2','A01','C-0421','CAP-100N',8,7,1)
    assert bins[0][7]==('' if v is None else v)
    assert all(t[1]==t[2]+t[3] and t[3]==t[4]+t[5] for t in materials)
    assert materials[-1][:4]==('合计',3,2,1)
    assert [t[7] for t in donors]==[1,1]
    if v==1:
        assert bins[0][8:]==(1,0) and materials[-1][4:]==(1,0,0)
        assert lots[-1][4:]==(3,2) and [t[4] for t in lots[:-1]]==[1,1,1,0]
        assert [t[8] for t in donors]==[1,1]
        assert [t[:3] for t in steps]==[(1,'调剂','L2'),(2,'调剂','L7'),(3,'补领','L2')]
        assert [t[5:7] for t in steps]==[('A','B'),('A','B'),('仓余','C')]
        for t in steps:
            assert t[7]==1 and t[8]-t[7]==t[9] and t[10]+t[7]==t[11]
        assert steps[-1][8:10]==(1,0)
        assert bins[0][5]+sum(t[7] for t in steps if t[1]=='补领')==bins[0][4]
    else:
        assert not steps and all(t[8]=='' for t in donors)
        assert bins[0][8:]==('','') and materials[-1][4:]==(0,1,int(v==0))
        assert all(t[4:]==('','') for t in lots)
    w.close()
with tempfile.TemporaryDirectory(prefix='bd-shelf-') as td:
    root=Path(td)
    for tag,v in [('before',None),('zero',0),('checked',1)]:
        flags=[] if v is None else ['--shelf=L2:'+str(v)]
        args=['--transfer','--demo-shelf',*flags]
        assert json.loads(run('config.js',*args))['mcpServers']['boarddelta']['args'][1:]==args
        r=json.loads(run('cli.js',*args,code=1))
        assert r['summary']['verified'] is None and not r['verifiedMoves']
        assert r['shelf']['summary']['feasible']==(v==1)
        path=root/(tag+' 仓余对照.xlsx')
        message=run('export-bom.js',path,*args).decode('utf8')
        assert ('最少补领 1 件' if v==1 else '无联合步骤') in message
        check(path,v)
        original=path.read_bytes()
        run('export-bom.js',path,*args,code=2)
        assert path.read_bytes()==original
        if capture:
            archive=capture/('shelf-'+tag+'.json')
            raw=archive.read_bytes()
            obj=json.loads(raw)
            assert obj['schema']=='boarddelta.transfer-checks/3'
            assert obj['shelf']==([] if v is None else [[2,v]])
            assert (capture/('shelf-'+tag+'.xlsx')).read_bytes()==original
            prior=capture/'protect-conflict.json'
            old=json.loads(prior.read_bytes())
            for key in ['input','checks','minima']:assert old[key]==obj[key]
            params=['--transfer','--demo-balance','--checks='+str(archive)]
            assert r==json.loads(run('cli.js',*params,code=1))
            assert r==json.loads(run('cli.js','--transfer','--demo-balance','--checks='+str(prior),'--shelf',*flags,code=1))
            for extra in ['--shelf','--shelf=L2:0','--protect=B:1','--strategy=sequence']:
                run('cli.js',*params,extra,code=2)
            assert archive.read_bytes()==raw
    bad=root/'bad.xlsx'
    run('export-bom.js',bad,'--transfer','--demo-shelf','--shelf=L2:2',code=2)
    assert not bad.exists()
print('ok shelf Excel: five sheets, blank/0/1, original bin balance, source and receiver deltas, no blocked steps, existing files unchanged'+(', old and new archives, byte parity' if capture else ''))
