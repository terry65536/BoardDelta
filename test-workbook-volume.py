"""Optional, in-memory 10,000-row integration test. No user files or network."""
from io import BytesIO
from pathlib import Path
import subprocess
from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell

wb=Workbook(write_only=True)
ws=wb.create_sheet('Parts')
ws.append(['BOM'])
ws.append([])
ws.append(['Designator','Qty','LCSC Part #','Value','Footprint'])
for i in range(1,10001):
    code=WriteOnlyCell(ws,value=i)
    code.number_format='000000'
    ws.append([f'X{i}',1,code,'10k','R0603'])
data=BytesIO()
wb.save(data)
script=r"""
const assert=require('node:assert/strict');
const w=require('./xlsx').openSync('volume.xlsx',require('node:fs').readFileSync(0));
const t=w.sheet().select();
const audit=require('./bom').prepare(require('./bom-cases').sample().files).reconcile(t);
const {summary,lines}=audit.report;
assert.equal(summary.rows,10000);
assert.equal(summary.unique,10000);
assert.equal(summary.counts.extra,10000);
assert.equal(lines[0].values.sku,'000001');
assert.equal(lines.at(-1).values.sku,'010000');
assert.equal(lines.at(-1).addresses.sku,'C10003');
const r=audit.query({scope:'extra',offset:9999,limit:1});
assert.equal(r.items[0].ref,'X10000');assert.equal(r.nextOffset,null);
console.log('ok workbook at 10,000 rows: 10,000 extra refs, 000001 to 010000, last C10003, final page verified');
"""
subprocess.run(['node','-e',script],input=data.getvalue(),cwd=Path(__file__).resolve().parent,check=True)
