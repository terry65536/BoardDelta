'use strict';
const bom=require('./bom'),source=require('./bom-open'),cross=require('./cross-open');
const {compare}=require('./bom-recheck');
function load(args){
  if(!args.length){
    const c=require('./bom-cases'),sample=c.sample('located');
    const project=bom.prepare(sample.files);
    return compare(project.reconcile(sample.table),project.reconcile(c.files.revised));
  }
  if(args.length<3)throw Error('请依次提供修订前物料表、修订后物料表和工程');
  const [first,last,...rest]=args,old=[],current=[];
  for(const a of rest){
    if(/^--old-(sheet|header|map)=/.test(a))old.push('--'+a.slice(6));
    else if(a.startsWith('--old-'))throw Error('修订前选项仅支持 --old-sheet、--old-header 和 --old-map');
    else current.push(a);
  }
  const a=source.read([first,...old]),b=source.read([last,...current]);
  if(!b.paths.length)throw Error('请提供工程目录或工程文件');
  const files=cross.inputFiles(b.paths,b.variant!==null||b.paths.some(p=>/\.evar$/i.test(p)));
  const project=bom.prepare(files);
  const audit=input=>project.reconcile(input.data,{variant:b.variant,columns:input.columns});
  return compare(audit(a),audit(b));
}
module.exports=load;
