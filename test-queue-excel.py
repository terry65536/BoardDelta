"""Read all four sheets independently and compare each allocation with the CLI."""
import json, sys, subprocess, tempfile
from pathlib import Path
from openpyxl import load_workbook

base=Path(__file__).resolve().parent
capture=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
def run(*args,code=0):
    p=subprocess.run(['node',*args],cwd=base,capture_output=True,timeout=60)
    assert p.returncode==code,(p.returncode,p.stderr.decode()[:220])
    return p.stdout

def verify(path,data):
    doc=load_workbook(path)
    assert doc.sheetnames==['分批安排','库位分配','合并缺口','策略比较']
    for sheet in doc:
        assert sheet.freeze_panes=='B5' and sheet.auto_filter.ref.startswith('A4:')
        assert not any(c.data_type=='f' for row in sheet for c in row)
    batches,rows,items,methods=[list(t.values)[4:] for t in doc]
    s=data['summary']
    assert batches[-1][2:5]==(s['target'],s['boards'],s['deferred'])
    assert [x[0] for x in batches[:-1]]==[x['lot'] for x in data['lots']]
    assert [x[3] for x in batches[:-1]]==[x['pick'] for x in data['lots']]
    assert [list(x[4:]) for x in methods]==[j['picks'] for j in data['strategies']]
    assert sum(x[1]=='是' for x in methods)==1
    balances={}
    assert len(rows)==1+s['lines']
    for row,expected in zip(rows[:-1],data['picks']):
        lot,sku,mpn,location,line,initial,before,take,after=row
        assert (lot,sku,line)==(expected['lot'],expected['sku'],'L'+str(expected['line']))
        assert before==balances.get(line,initial) and after==before-take>=0
        balances[line]=after
    assert rows[-1][7]==sum(x[7] for x in rows[:-1])==s['take']
    for sku,mpn,rate,stock,single,total,extra,used,left,later,gap,moq,pack,buy in items[:-1]:
        assert total==single+extra==used+later
        assert stock==used+left and gap==max(later-left,0)
        assert buy==((max(moq,gap)+pack-1)//pack*pack if gap else 0)
        assert used==sum(x[7] for x in rows[:-1] if x[1]==sku)
    assert items[-1][13]==sum(x[13] for x in items[:-1])==s['buy']

cases={'best':[], 'whole':['--mode=whole'], 'split':['--mode=split'],
       'order':['--mode=whole','--batch=YJ-02:3','--batch=YJ-03:3','--batch=YJ-01:4'],
       'custom':['--mode=whole','--batch=急单-01:2','--batch=YJ-03:4','--batch=YJ-01:4']}
with tempfile.TemporaryDirectory(prefix='bd-queue-') as tmp:
    for key,params in cases.items():
        output=Path(tmp)/('queue-'+key+'.xlsx')
        data=json.loads(run('cli.js','--queue',*params,code=1))
        run('export-bom.js',output,'--queue',*params)
        verify(output,data)
        clean=output.read_bytes()
        run('export-bom.js',output,'--queue',code=2)
        assert output.read_bytes()==clean
        assert json.loads(run('config.js','--queue',*params))['mcpServers']['boarddelta']['args'][1:]==['--queue',*params]
        if capture:
            assert data==json.loads((capture/(output.stem+'.json')).read_text(encoding='utf8'))
            assert clean==(capture/output.name).read_bytes()
    bad=Path(tmp)/'invalid.xlsx'
    run('export-bom.js',bad,'--queue','--batch=X:1','--batch=Y:1',code=2)
    assert not bad.exists()
    files=['samples/Orbit.eprj3','samples/Aligned.epcb2','samples/V-Power.esch2','samples/V-Logic.esch2']
    for qty,boards in [(0,0),(1000,10)]:
        stock=Path(tmp)/'test.csv'
        stock.write_text('SKU,Location,Available\n'+'\n'.join(x['sku']+',A,'+str(qty) for x in data['items']),encoding='utf8')
        args=['--queue',stock,'--boards=10','--spare=5',*files]
        result=json.loads(run('cli.js',*args,code=1 if boards==0 else 0))
        assert result['summary']['boards']==boards
        workbook=Path(tmp)/f'plan-{qty}.xlsx'
        run('export-bom.js',workbook,*args)
        verify(workbook,result)
print('ok queue Excel: four sheets, 5 plans, zero/full inventory, row conservation, combined MOQ/MPQ, exclusive save, rejected invalid sum'+(', browser equals CLI' if capture else ''))
