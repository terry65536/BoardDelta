"""Exercise CLI archives against independently edited and reordered local XLSX files."""
import json, subprocess, sys, tempfile
from pathlib import Path
from openpyxl import load_workbook

base=Path(__file__).resolve().parent
def run(*args,code=0):
    p=subprocess.run(['node',*args],cwd=base,capture_output=True,timeout=60)
    assert p.returncode==code,(p.returncode,p.stderr.decode()[:240])
    if code==2:return p.stderr.decode()
    return json.loads(p.stdout) if p.stdout and args[0]!='export-bom.js' else None

with tempfile.TemporaryDirectory(prefix='bd-handoff-') as tmp:
    folder=Path(tmp)
    params=['--lot=试装-007']
    if len(sys.argv)>1:
        params+=['samples/Reference-stock.csv','--boards=10','--spare=5',str(Path(sys.argv[1]).resolve())]
    template=folder/'计划.xlsx'
    run('export-bom.js',template,'--receipt','--blank',*params)
    book=load_workbook(template)
    sheet=book['实领回填']
    original=list(sheet.values)[4:]
    assert len(original)>=4 and all(r[4]>0 and r[8]=='试装-007' for r in original)
    row=[r[3] for r in original]
    def write(name,values,reverse=False):
        target=folder/name
        for i in range(len(original)):
            j=len(original)-1-i if reverse else i
            for col,v in enumerate(original[j],1):
                sheet.cell(i+5,col).value=values[j] if col==6 else v
        book.save(target)
        return target
    exact=[r[4] for r in original]
    first=write('一组 初填.xlsx',[0,None,0,*exact[3:]])
    second=write('二组.xlsx',exact,True)
    patch=write('一组 修订.xlsx',[exact[0],0,0,*exact[3:]],True)
    archive=folder/'交接.json'
    make=[*params,'--part='+str(first),'--part='+str(second),'--choose='+row[0]+':2','--choose='+row[2]+':2']
    result=run('save-handoff.js',archive,*make)
    assert result['selected']==2 and result['canApply']
    original_bytes=archive.read_bytes()
    assert '已存在' in run('save-handoff.js',archive,code=2)
    resume='--resume='+str(archive)
    replace='--replace=1:'+str(patch)
    args=[*params,resume,replace]
    initial=run('cli.js','--handoff',*params,resume)
    assert initial==run('cli.js','--handoff',*make)
    new=run('cli.js','--handoff',*args,code=1)
    assert new['revision']['summary']==dict(changed=2,retained=1,cleared=1,newConflicts=1,resolved=1,remaining=1)
    assert {r['line'] for r in new['revision']['changes']}=={int(x[1:]) for x in row[:2]}
    assert not new['summary']['canApply']
    cfg=run('config.js','--handoff',*args)['mcpServers']['boarddelta']['args']
    assert cfg[-2:]==[resume,replace]
    choose='--choose='+row[1]+':2'
    done=run('cli.js','--handoff',*args,choose)
    assert done['summary']['total']==sum(exact) and done['summary']['capacity']==6
    dest=folder/'已解决.json'
    run('save-handoff.js',dest,*args,choose)
    updated=run('cli.js','--handoff',*params,'--resume='+str(dest))
    assert updated=={k:v for k,v in done.items() if k!='revision'}
    xlsx=folder/'最终.xlsx'
    run('export-bom.js',xlsx,'--handoff',*params,'--resume='+str(dest))
    assert run('cli.js','--receipt',xlsx,*params)==done['receipt']
    invalid=write('无效.xlsx',['=2+1',*exact[1:]])
    assert '公式' in run('cli.js','--handoff',*params,resume,'--replace=1:'+str(invalid),code=2)
    for bad in [[resume,'--pick=3'],[resume,'--part='+str(first)],[resume,resume],[replace],
                [resume,replace,replace],[resume,'--replace=3:'+str(patch)],[resume,'--choose='+row[1]+':1']]:
        run('cli.js','--handoff',*params,*bad,code=2)
    run('cli.js','--handoff','--lot=试装-008',*params[1:],resume,code=2)
    assert archive.read_bytes()==original_bytes
    print('ok session CLI: shuffled XLSX, blank to zero, exclusive save, invalid options, formula and plan rejection, MCP paths, '+str(sum(exact))+' simulated parts, 6 boards')
