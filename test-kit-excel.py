"""Read the actual workbook independently and recompute picks from the raw snapshots."""
import csv,sys,subprocess
from io import BytesIO
from pathlib import Path
from openpyxl import load_workbook
root=Path(__file__).resolve().parent
capture=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else None
def verify(tag,boards,total,gap,checked=()):
    real=tag=='kit-real'
    if capture:binary=(capture/(tag+'.xlsx')).read_bytes()
    else:
        script="const m=require('./kit-open')(['--pick="+str(boards)+"']).report;process.stdout.write(require('./draft-xlsx').kit(m,new Set("+str(list(checked))+")));"
        binary=subprocess.check_output(['node','-e',script],cwd=root)
    book=load_workbook(BytesIO(binary))
    assert book.sheetnames==['领料单','齐套分析','库存来源','位号来源']
    for ws in book:
        assert ws.freeze_panes=='B5' and ws.auto_filter.ref.startswith('A4:')
        assert all(c.data_type!='f' for row in ws for c in row)
    with (root/'samples'/('Reference-stock.csv' if real else 'Orbit-kit.csv')).open(encoding='utf-8-sig',newline='') as f:
        source=list(csv.reader(f))
    available={i:max(0,int(t[3])-int(t[4])-int(t[5])) for i,t in enumerate(source[1:],2)}
    picks=list(book.worksheets[0].values)[4:]
    groups=list(book.worksheets[1].values)[4:]
    evidence=list(book.worksheets[2].values)[4:]
    refs=list(book.worksheets[3].values)[4:]
    assert picks[-1][5]==total==groups[-1][7]
    assert groups[-1][10]==gap
    assert len(refs)==(12 if real else 8)
    assert [p[0] for p in picks[:-1]]==sorted(p[0] for p in picks[:-1])
    seen={}
    for loc,sku,mpn,key,n,take,after,line,check in picks[:-1]:
        i=int(line[1:])
        assert i not in seen and source[i-1][:3]==[sku,mpn,loc]
        assert n==available[i] and 0<take<=n and after==n-take
        assert (check or '')==('已核对' if i in checked else ''),check
        seen[i]=take
    assert sum(seen.values())==total
    for key,sku,per,n,cap,net,spare,pick,left,next_need,next_gap,target_gap in groups[:-1]:
        def required(size):return (per*size*105+99)//100
        assert len([v for v in refs if v[0]==key and v[2]==sku and v[6] and v[7]])==per
        assert cap==max(i for i in range(11) if required(i)<=n)
        assert net==boards*per and pick==net+spare==required(boards) and left==n-pick
        assert next_need==required(7) and next_gap==max(0,next_need-n) and target_gap==max(0,required(10)-n)
        needed=pick
        for i,t in enumerate(source[1:],2):
            if t[0]!=sku:continue
            assert any(e[0]==key and e[3]=='L'+str(i) and e[7]==available[i] for e in evidence)
            qty=min(needed,available[i])
            assert seen.get(i,0)==qty
            needed-=qty
        assert not needed
verify('kit',6,54,3)
verify('kit-small',3,30,3)
verify('kit-checked',6,54,3,(5,6))
if capture:verify('kit-real',6,76,8)
print('ok kit Excel: recomputed quantities and allocations from original CSV, per-bin balance, check marks, caps, deficits, refs, no formulas')
