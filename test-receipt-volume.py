"""Generate 50k one-piece pick rows and use the actual CLI to reload a saved large report."""
import tempfile,subprocess,json
from pathlib import Path
base=Path(__file__).resolve().parent
def read(args,code):
    result=subprocess.run(['node','cli.js','--receipt',*args],cwd=base,capture_output=True,timeout=120)
    assert result.returncode==code,result.stderr[:300]
    return json.loads(result.stdout)
with tempfile.TemporaryDirectory(prefix='boarddelta-receipt-') as root:
    folder=Path(root)
    stock=folder/'large.csv'
    pool=['C-0421','L-3060','J-1120','R-2100','P-8812','U-4384','R-2100','R-2100']
    with stock.open('x',encoding='utf-8') as f:
        f.write('SKU,Location,Available\n')
        for i in range(50000):f.write(f'{pool[i%8]},LOC{i+1},1\n')
    args=[stock,'--boards=100000','--spare=0','samples/Orbit.eprj3','samples/Located.epcb2','samples/V-Power.esch2','samples/V-Logic.esch2']
    blank=read(['--blank',*args],1)
    assert blank['summary']['counts']['pending']==50000 and blank['summary']['capacity'] is None
    for row in blank['items']:row['actual']=row['take']
    report=folder/'saved.json'
    with report.open('x',encoding='utf-8') as f:json.dump(blank,f,ensure_ascii=False,indent=2)
    assert report.stat().st_size>8388608
    summary=read([report,*args],0)['summary']
    assert summary['capacity']==6250 and summary['counts']['match']==50000 and summary['counted']==50000
    print('ok receipt CLI: 50,000 rows, JSON > 8 MiB, independent re-import and recomputation, 6,250 boards')
