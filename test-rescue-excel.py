"""Read exports independently and compare them with CLI and browser snapshots."""
import json,subprocess,sys,tempfile
from pathlib import Path
from openpyxl import load_workbook

base=Path(__file__).resolve().parent
capture=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
def run(code,*args):
    res=subprocess.run(['node',*args],cwd=base,capture_output=True,encoding='utf-8',timeout=60)
    assert res.returncode==code,(args,res.returncode,res.stderr,res.stdout[:120])
    return res.stdout
def val(x):return '' if x is None else x
def rows(book,key):return list(book[key].values)[4:]
with tempfile.TemporaryDirectory() as tmp:
    folder=Path(tmp)
    for tag,amount,status in [('pending',None,'check'),('zero',0,'short'),('checked',1,'ready'),('mixed',1,'ready'),('limited',1,'short')]:
        mixed=tag in ['mixed','limited']
        cap=['--cap=A:L7:0'] if tag=='limited' else []
        params=['--rescue','--case='+('mixed' if mixed else 'wrong')]+cap
        args=params+([] if amount is None else ['--reserve=L7:'+str(amount)])
        code=int(status!='ready')
        r=json.loads(run(code,'cli.js',*args))
        s=r['summary']
        assert r['status']==status
        out=folder/(tag+'.xlsx')
        run(0,'export-bom.js',out,*args)
        raw=out.read_bytes()
        run(2,'export-bom.js',out,*params)
        assert raw==out.read_bytes()
        if capture:
            archive=capture/('rescue-'+tag+'.json')
            assert raw==(capture/('rescue-'+tag+'.xlsx')).read_bytes()
            assert json.loads(archive.read_text(encoding='utf-8'))['reserves']==([] if amount is None else [[7,amount]])
            replay=['--rescue','--demo-balance','--checks='+str(capture/'shelf-checked.json'),
                '--after='+str(capture/('rescue-mixed-input.json' if mixed else 'reconcile-wrong.xlsx')),*cap,'--reserves='+str(archive)]
            assert json.loads(run(code,'cli.js',*replay))==r
            assert json.loads(run(0,'config.js',*replay))['mcpServers']['boarddelta']['args'][1:]==replay
            if tag=='checked':
                run(2,'cli.js',*replay,'--cap=D:L7:0')
                run(2,'cli.js',*replay,'--reserve=L7:1')
        book=load_workbook(out)
        assert book.sheetnames==['保产比较','本次仓余','联合步骤','缺口明细','调出限制','数量复核']
        assert all(c.data_type!='f' for ws in book for row in ws for c in row)
        assert rows(book,'保产比较')[:-1]==[(t['lot'],val(t['minimum']),t['target'],t['count'],val(t['restore']),t['goal'],
            val(t['projected']),val(t['change'])) for t in r['lots']]
        assert rows(book,'保产比较')[-1][3:7]==(3,val(s['restore']),4,4 if not code else '')
        assert rows(book,'本次仓余')==[('L7','B02','P-8812',8,7,1,val(amount),1 if not code else '',0 if not code else '')]
        assert rows(book,'联合步骤')==[(x['step'],'补领' if x['kind']=='stock' else '调剂','L'+str(x['line']),x['location'],
            x['sku'],x['from'] or '仓余',x['to'],x['qty'],x['fromBefore'],x['fromAfter'],x['toBefore'],x['toAfter']) for x in r['steps']]
        assert rows(book,'缺口明细')==[(x['sku'],x['required'],x['gap'],x['covered'],x['missing'],x['bestMissing']) for x in r['materials']]
        assert rows(book,'调出限制')==[(x['lot'],'L'+str(x['line']),x['location'],x['sku'],x['target'],x['count'],x['diff'],x['limit']) for x in r['sources']]
        if code:
            assert rows(book,'联合步骤')==[]
            assert rows(book,'数量复核')==[(55,'','','','')]
        else:
            assert rows(book,'保产比较')[3][3:]==(1,0,1,1,0)
            assert rows(book,'数量复核')==[(55,1,int(mixed),56,1)]
            assert rows(book,'联合步骤')[-1][5:]==('仓余','B',1,1,0,1,2)
        book.close()
    for tag in ['match','pending','over','spare']:
        invalid=folder/('invalid-'+tag+'.xlsx')
        run(2,'export-bom.js',invalid,'--rescue','--case='+tag)
        assert not invalid.exists()
    print('ok rescue Excel: 5 outcomes, 6 sheets each, blank vs zero, mixed steps, zero partial steps, no overwrites'+(', browser, archives, CLI and config agree' if capture else ''))
