'use strict';
// In-memory stress test. File imports still enforce the 64 MiB combined limit.
const a=require('node:assert/strict'),d=require('./draft-open')(['--boards=100000','--spare=0']).report;
const raw='SKU,Location,Available\n'+Array.from({length:50000},(_,i)=>d.groups[[0,1,2,3,4,5,3,3][i%8]].values.sku+',LOC'+(i+1)+',1').join('\n');
const k=require('./kit').plan(require('./stock').plan(d,require('./bom-table').parse({name:'large.csv',raw})).report,undefined,'YJ-50000').report;
const rc=require('./receipt'),h=require('./handoff'),id=rc.id(k);
const parts=Array.from({length:12},(_,i)=>({name:'Team'+i,counts:new Map(k.picks.map(p=>[p.line,p.line===7&&i===0?0:1]))}));
const first=h.build(k,id,parts);
a.equal(first.report.summary.classes.same,49999);a.equal(first.report.summary.classes.conflict,1);
a.equal(first.report.summary.total,49999);a.equal(first.report.summary.capacity,null);
const done=h.build(k,id,parts,new Map([[7,2]]));
a.equal(done.report.summary.total,50000);a.equal(done.report.summary.capacity,6250);
a.equal(done.query({offset:49999}).items.length,1);
a.equal(done.query({scope:'selected'}).items[0].choices[1].ids.length,11);
console.log('PASS 12 simulated sources x 50,000 bins, one conflicting row with explicit zero, resolved 6,250 boards, no count inflation');
