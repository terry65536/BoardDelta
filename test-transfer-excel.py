"""Independent check of quantities, JSON bindings and workbook exports."""
from pathlib import Path
import json,sys,subprocess,tempfile
from openpyxl import load_workbook
base=Path(__file__).resolve().parent
capture=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None

def run(*params,code=0):
    p=subprocess.run(['node',*params],cwd=base,capture_output=True,timeout=90)
    assert p.returncode==code,(params,p.stderr.decode()[:300])
    return p.stdout

def validate(path,report,checked):
    book=load_workbook(path)
    assert book.sheetnames==['批次对比','复点试算','余料复点','账面假设']
    for ws in book:
        assert ws.freeze_panes=='B5' and ws.auto_filter.ref.startswith('A4:')
        assert not any(c.data_type=='f' for row in ws for c in row)
    lots,actual,donors,estimate=[list(ws.values)[4:] for ws in book]
    assert len(donors)==1 and donors[0][:8]==('YJ-02','L7','B02','P-8812','REG-33',4,5,1)
    if checked is None:assert donors[0][8] in (None,'')
    else:assert donors[0][8]==checked
    assert actual[-1][6]==int(bool(checked)) and estimate[-1][6]==1
    assert lots[-1][3:7]==(5,6,6 if checked else 5,int(bool(checked)))
    assert len(actual)-1==int(bool(checked))
    for table,kind in [(actual,'verifiedMoves'),(estimate,'estimateMoves')]:
        for row,move in zip(table[:-1],report[kind],strict=True):
            assert row[:7]==('L7','B02','P-8812','REG-33','YJ-02','YJ-03',1)
            assert row[7]-row[6]==row[8] and row[9]+row[6]==row[10]
            assert row[7]+row[9]==row[8]+row[10]==8
            assert (move['fromBefore'],move['fromAfter'],move['toBefore'],move['toAfter'])==row[7:]
    assert lots[2][7] in ('',None) if checked else lots[2][7]=='P-8812'

with tempfile.TemporaryDirectory(prefix='bd-transfer-') as tmp:
    folder=Path(tmp)
    raw=json.loads(run('cli.js','--dispatch','--demo-fill',code=1))
    for x in raw['rows']:
        x['actual']=x['take']
        if x['line']==7:x['actual']=5 if x['lot']=='YJ-02' else 3
    observations={'schema':'boarddelta.dispatch-input/1','planId':raw['planId'],'entries':[[x['lot'],x['line'],x['actual']] for x in raw['rows']]}
    current=folder/'初始 实领.json'
    current.write_text(json.dumps(observations),encoding='utf8')
    data=current.read_bytes()
    if capture:assert observations==json.loads((capture/'transfer-input.json').read_text(encoding='utf8'))
    for tag,v in [('before',None),('zero',0),('checked',1)]:
        snap={'schema':'boarddelta.transfer-checks/1','input':observations,'checks':[] if v is None else [['YJ-02:7',v]]}
        checkfile=folder/('复点-'+tag+'.json')
        checkfile.write_text(json.dumps(snap),encoding='utf8')
        original=checkfile.read_bytes()
        params=['--transfer','--filled='+str(current),'--checks='+str(checkfile)]
        report=json.loads(run('cli.js',*params,code=1))
        flags=[] if v is None else ['--verified=YJ-02:L7:'+str(v)]
        assert report==json.loads(run('cli.js','--transfer',*flags,code=1))
        assert json.loads(run('config.js',*params))['mcpServers']['boarddelta']['args'][1:]==params
        out=folder/('test-'+tag+'.xlsx')
        run('export-bom.js',out,*params)
        validate(out,report,v)
        buf=out.read_bytes()
        run('export-bom.js',out,*params,code=2)
        assert out.read_bytes()==buf and current.read_bytes()==data and checkfile.read_bytes()==original
        if capture:
            assert buf==(capture/('transfer-'+tag+'.xlsx')).read_bytes()
            assert json.loads((capture/('transfer-'+tag+'.json')).read_text(encoding='utf8'))==snap
    invalid=folder/'blocked.xlsx'
    run('export-bom.js',invalid,'--transfer','--demo-fill',code=1)
    assert not invalid.exists()
    for extra in ['--checks='+str(checkfile),'--verified=YJ-02:L7:0','--mode=split']:
        run('cli.js',*params,extra,code=2)
    changed=folder/'changed.json'
    observations['entries'][0][2]=3
    changed.write_text(json.dumps(observations),encoding='utf8')
    run('cli.js','--transfer','--filled='+str(changed),'--checks='+str(checkfile),code=2)
print('ok transfer Excel: 4 sheets, unchecked vs zero vs one, conserved quantities, stale checks rejected, existing files intact'+(', browser and CLI byte parity' if capture else ''))
