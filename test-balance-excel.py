"""Check both routing strategies against independent worksheets and optional browser captures."""
import json,sys,tempfile,subprocess
from pathlib import Path
from openpyxl import load_workbook

root=Path(__file__).resolve().parent
capture=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
def run(*args,code=0):
    p=subprocess.run(['node',*args],cwd=root,capture_output=True,timeout=40)
    assert p.returncode==code,(args,p.stderr.decode('utf-8')[:200])
    return p.stdout
with tempfile.TemporaryDirectory(prefix='bd-allocation-') as temp:
    tmp=Path(temp)
    for tag,n,policy in [('before',0,'capacity'),('partial',1,'capacity'),('checked',2,'capacity'),('sequence',2,'sequence')]:
        args=['--transfer','--demo-balance','--strategy='+policy]
        params=args+['--verified=A:L2:1','--verified=A:L7:1'][:n]
        assert json.loads(run('config.js',*params))['mcpServers']['boarddelta']['args'][1:]==params
        report=json.loads(run('cli.js',*params,code=1))
        count=2 if policy=='sequence' else 1+n
        assert report['summary']['verified']==count
        path=tmp/('四批 '+tag+'.xlsx')
        run('export-bom.js',path,*params)
        orig=path.read_bytes()
        if capture:
            assert orig==(capture/('balance-'+tag+'.xlsx')).read_bytes()
            check=capture/('balance-'+tag+'.json')
            snap=json.loads(check.read_bytes())
            assert snap['input']==json.loads((capture/'balance-input.json').read_bytes())
            assert snap['checks']==[['A:2',1],['A:7',1]][:n]
            assert report==json.loads(run('cli.js',*args,'--checks='+str(check),code=1))
        w=load_workbook(path)
        assert w.sheetnames==['批次对比','复点试算','余料复点','账面假设']+(['策略比较'] if policy=='capacity' else [])
        for s in w:
            assert s.freeze_panes=='B5' and s.auto_filter.ref.startswith('A4:')
            assert not any(c.data_type=='f' for row in s for c in row)
        totals,checked,sources,all_parts,*rest=[list(s.values)[4:] for s in w]
        assert totals[-1][3:7]==(1,2 if policy=='sequence' else 3,count,count-1)
        assert [t[8] or 0 for t in sources]==[int(n>=1),int(n>=2)]
        for rows,k in [(checked,n),(all_parts,2)]:
            assert len(rows)-1==rows[-1][6]==k
            receivers=['B','B'] if policy=='sequence' else ['C','D']
            for i,t in enumerate(rows[:-1]):
                assert t[0]==['L2','L7'][i] and t[2]==['C-0421','P-8812'][i]
                assert t[4:]==('A',receivers[i],1,3,2,1,2)
        if rest:
            change=rest[0]
            assert '已证最优' in w['策略比较']['A2'].value
            assert [row[0] for row in change[:-1]]==list('ABCD')
            assert [row[5] for row in change[:-1]]==([0,-1,1,1] if n==2 else [0]*4)
            assert [row[8] for row in change[:-1]]==[0,-1,1,1]
            assert change[-1]==('合计',4,1,min(count,2),count,int(n==2),2,3,1)
            assert all(sum(row[k] for row in change[:-1])==change[-1][k] for k in range(1,9))
        w.close()
        run('export-bom.js',path,*params,code=2)
        assert orig==path.read_bytes()
    bad=tmp/'未填.xlsx'
    run('export-bom.js',bad,'--transfer','--strategy=capacity','--demo-fill',code=1)
    assert not bad.exists()
print('ok balance Excel: 5 sheets and legacy 4, no/one/two confirmations, totals, source and recipient counts, tradeoffs, protected files'+(', browser parity' if capture else ''))
