"""Read, reorder and edit the multi-lot input independently of the app."""
from pathlib import Path
from openpyxl import load_workbook
import sys, tempfile, subprocess, json
base=Path(__file__).resolve().parent
capture=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
def run(*args,code=0):
    p=subprocess.run(['node',*args],cwd=base,capture_output=True,timeout=60)
    assert p.returncode==code,(args,p.returncode,p.stderr.decode()[:180])
    return p.stderr.decode() if code==2 else p.stdout

def load(path,code=1):
    return json.loads(run('cli.js','--dispatch','--filled='+str(path),code=code))
def check(book,report):
    assert book.sheetnames==['分批回填','共享库存复核','批次可配','跨批明细']
    for t in book:
        assert t.freeze_panes=='B5' and t.auto_filter.ref.startswith('A4:')
        assert not any(c.data_type=='f' for row in t for c in row)
    first,bins,lots,trace=[list(s.values)[4:] for s in book]
    assert len(first)==len(trace)==12 and len(bins)==7
    assert len({(row[0],row[4]) for row in first})==12
    assert all(x[8]==report['planId'] for x in first)
    for b in bins:
        values=[x for x in first if x[4]==b[0]]
        assert len(values)==b[3]
        assert sum(x[5] or 0 for x in values)==b[6]
        assert sum(x[6] for x in values if x[5] in (None,''))==b[8]
        assert b[9]==b[4]-b[6] and b[10]==b[9]-b[8]
    assert lots[-1][5]==report['summary']['counted']
    assert (None if lots[-1][-1]=='' else lots[-1][-1])==report['summary']['capacity']
    if report['summary']['capacity']==5:
        assert lots[2][-3:]==('P-8812',1,2)
    if report['summary']['over']:
        assert [x for x in bins if x[0]=='L2'][0][9:]==(-1,-1,'已超可用')
        assert [x for x in bins if x[0]=='L7'][0][9:]==(3,-1,'预计不足')
        assert sum(x[-1]=='已超可用' for x in trace)==2

with tempfile.TemporaryDirectory(prefix='bd-dispatch-') as tmp:
    folder=Path(tmp)
    docs={}
    for tag,args in [('blank',[]),('demo',['--demo-fill'])]:
        path=folder/(tag+'.xlsx')
        run('export-bom.js',path,'--dispatch',*args)
        docs[tag]=json.loads(run('cli.js','--dispatch',*args,code=1))
        assert load(path)==docs[tag]
        check(load_workbook(path),docs[tag])
        if capture:assert path.read_bytes()==(capture/('dispatch-'+tag+'.xlsx')).read_bytes()
        original=path.read_bytes()
        run('export-bom.js',path,'--dispatch',code=2)
        assert path.read_bytes()==original
    if capture:
        for tag,cap in [('demo',None),('short',5),('done',6)]:
            inp=capture/('dispatch-'+tag+'.json')
            xlsx=inp.with_suffix('.xlsx')
            code=0 if tag=='done' else 1
            actual=load(inp,code)
            assert actual==load(xlsx,code)
            assert actual['summary']['capacity']==cap
            check(load_workbook(xlsx),actual)
            out=folder/('from-'+tag+'.xlsx')
            run('export-bom.js',out,'--dispatch','--filled='+str(inp))
            assert xlsx.read_bytes()==out.read_bytes()
    template=folder/'blank.xlsx'
    book=load_workbook(template)
    sheet=book['分批回填']
    initial=list(sheet.values)[4:]
    revised=folder/'倒序 核对.xlsx'
    for i,row in enumerate(reversed(initial),5):
        for j,v in enumerate(row,1):sheet.cell(i,j).value=v
        sheet.cell(i,6).value=row[6]
    book.save(revised)
    exact=load(revised,0)
    assert exact['summary']['capacity']==6 and exact['summary']['counted']==60
    assert json.loads(run('config.js','--dispatch','--filled='+str(revised)))['mcpServers']['boarddelta']['args'][-1]=='--filled='+str(revised)
    run('cli.js','--dispatch','--filled='+str(revised),'--mode=split',code=2)
    run('cli.js','--dispatch','--filled='+str(revised),'--batch=YJ-01:4','--batch=YJ-03:3','--batch=YJ-02:3',code=2)
    run('cli.js','--dispatch','--demo-fill','--filled='+str(revised),code=2)
    run('cli.js','--dispatch','--filled='+str(revised),'--filled='+str(revised),code=2)
    def validate_invalid(tag,fn):
        b=load_workbook(revised)
        fn(b['分批回填'])
        path=folder/(tag+'.xlsx')
        b.save(path)
        run('cli.js','--dispatch','--filled='+str(path),code=2)
    for cell,value in [('A5','unknown'),('B5','bad'),('D5','XX'),('E5','L08'),('F5','=1+1'),('F5',-1),
                       ('F5',2.2),('F5',1000000000),('G5',555),('H5',55),('I5','invalid')]:
        validate_invalid(cell+str(value).replace('=',''),lambda t:t.__setitem__(cell,value))
    validate_invalid('hidden',lambda t:setattr(t.row_dimensions[7],'hidden',True))
    validate_invalid('missing',lambda t:t.delete_rows(9))
    validate_invalid('merged',lambda t:t.merge_cells('F5:F6'))
    validate_invalid('duplicate',lambda t:[setattr(t.cell(6,i),'value',t.cell(5,i).value) for i in range(1,10)])
    data=json.loads(run('cli.js','--dispatch','--demo-fill',code=1))
    data['summary']['capacity']=123
    j=folder/'demo.json'
    j.write_text(json.dumps(data),encoding='utf8')
    assert load(j)==docs['demo']
print('ok dispatch Excel: 4 sheets, reversed rows, shared bin math, 15 invalid worksheets, stale strategy and lot order, exclusive save'+(', CLI and browser byte parity' if capture else ''))
