"""Inspect every exported correction sheet with a reader independent of the JS writer."""
from pathlib import Path
from openpyxl import load_workbook
import json,subprocess,sys,tempfile

base=Path(__file__).resolve().parent
captures=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
def run(code,*args):
    res=subprocess.run(['node',*args],cwd=base,capture_output=True,encoding='utf-8',timeout=40)
    assert res.returncode==code,(args,res.returncode,res.stderr,res.stdout[:100])
    return res.stdout

def data(book,sheet):
    return list(book[sheet].values)[4:]

def cell(x):
    return '' if x is None else x

with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    for tag,status in [('wrong','tradeoff'),('limited','infeasible'),('spare','possible'),('match','met')]:
        args=['--correct','--case='+('wrong' if tag=='limited' else tag)]
        if tag=='limited':args.append('--cap=D:L7:0')
        code=int(tag!='match')
        report=json.loads(run(code,'cli.js',*args))
        assert report['status']==status
        out=root/(tag+'.xlsx')
        run(0,'export-bom.js',out,*args)
        raw=out.read_bytes()
        run(2,'export-bom.js',out,'--correct','--case=wrong')
        assert raw==out.read_bytes()
        if captures:
            assert raw==(captures/('correct-'+tag+'.xlsx')).read_bytes()
            assert report==json.loads((captures/('correct-'+tag+'.json')).read_text(encoding='utf-8'))
            saved='reconcile-wrong.xlsx' if tag=='limited' else ('correct-spare-input.json' if tag=='spare' else 'reconcile-'+tag+'.xlsx')
            params=['--correct','--demo-balance','--checks='+str(captures/'shelf-checked.json'),'--after='+str(captures/saved)]+args[2:]
            assert report==json.loads(run(code,'cli.js',*params))
            conf=json.loads(run(0,'config.js',*params))['mcpServers']['boarddelta']
            assert conf['args'][1:]==params
        book=load_workbook(out)
        assert book.sheetnames==['方案比较','批次得失','纠偏步骤','调出上限','物料缺口','原实点']
        assert not any(c.data_type=='f' for ws in book for row in ws for c in row)
        assert len(data(book,'原实点'))==25
        assert sum(t[5] for t in data(book,'原实点'))==55
        expected=[[],[],[],[]]
        for mode,name in [('keep','保住现有'),('restore','恢复试算')]:
            t=report[mode]
            s=t['summary']
            expected[0].append((name,'可行' if s['feasible'] else '不可行',s['missing'],cell(s['qty']),s['steps'],
                                cell(s['projected']),cell(s['gained']),cell(s['lost']),cell(s['remaining'])))
            expected[1].extend((name,j['lot'],cell(j['minimum']),j['target'],j['count'],j['goal'],cell(j['projected']),cell(j['change'])) for j in t['lots'])
            expected[2].extend((name,j['step'],'L'+str(j['line']),j['location'],j['sku'],j['from'],j['to'],j['qty'],
                                j['fromBefore'],j['fromAfter'],j['toBefore'],j['toAfter']) for j in t['steps'])
            expected[3].extend((name,j['sku'],j['required'],j['missing']) for j in t['materials'])
        for sheet,values in zip(['方案比较','批次得失','纠偏步骤','物料缺口'],expected):
            assert data(book,sheet)==values,(sheet,data(book,sheet),values)
        assert data(book,'调出上限')==[(j['lot'],'L'+str(j['line']),j['location'],j['sku'],j['target'],j['count'],j['diff'],j['limit']) for j in report['sources']]
        assert data(book,'原实点')==[(j['lot'],'L'+str(j['line']),j['location'],j['sku'],j['target'],j['count'],j['diff']) for j in report['observations']]
        if tag=='wrong':
            assert data(book,'纠偏步骤')==[('恢复试算',1,'L7','B02','P-8812','D','B',1,2,1,1,2)]
            assert data(book,'批次得失')[5][-2:]==(1,1)
            assert data(book,'批次得失')[7][-2:]==(0,-1)
        if tag=='limited':
            assert not data(book,'纠偏步骤')
            assert data(book,'调出上限')[0][-1]==0
        book.close()
    for tag in ['pending','over','blank']:
        out=root/(tag+'.xlsx')
        run(1,'export-bom.js',out,'--correct','--case='+tag)
        assert not out.exists()
    print('ok correct Excel: four comparisons, 6 sheets per file, no partial exports or overwrites, quantities and losses'+(', browser, CLI, config and replay match' if captures else ''))
