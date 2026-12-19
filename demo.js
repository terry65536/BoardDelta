'use strict';
const {spawnSync}=require('node:child_process');
const {kinds}=require('./core');
const tasks={
  planned:['base.epcb2','planned.epcb2','intent.json'],
  extra:['base.epcb2','extra.epcb2','intent.json'],
  rename:['base.epcb2','rename.epcb2'],
  invalid:['base.epcb2','intent.json']
};
const key=process.argv[2];
if(!Object.hasOwn(tasks,key)){
  console.error('node demo.js planned | extra | rename | invalid');
  process.exit(2)
}
const args=tasks[key].map(s=>'samples/'+s);
console.log('node cli.js '+args.join(' '));
const run=spawnSync(process.execPath,['cli.js',...args],{encoding:'utf8',cwd:__dirname});
if(run.error)throw run.error;
const data=JSON.parse(run.status===2?run.stderr:run.stdout);
console.log('exit '+run.status+'   /   '+data.status.toUpperCase());
if (data.rows){
  console.log('发现 '+data.rows.length+' 项变化，未匹配 '+data.pending+' 项，漏改 '+data.missing.length+' 项');
  for(const r of data.rows) {
    console.log((r.approved?'已匹配':'待复核')+'    '+r.label+'    '+kinds[r.kind]+'    '+r.count+' 项');
    console.log('  L'+r.src+'  '+r.before+'  →  L'+r.dst+'  '+r.after);
  }
}else console.log(data.message);
process.exitCode=run.status;

