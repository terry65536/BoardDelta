'use strict';
// Bounded event reader for the UTF-8 XML subset in conventional XLSX files.
// No DTD, external entity, XInclude, script or relationship resolution.
const BoardXml=(()=>{
  const invalid=()=>{throw Error('工作簿 XML 结构异常或未支持')};
  function unescape(v){
    if(!v.includes('&'))return v;
    const named={lt:'<',gt:'>',amp:'&',quot:'"',apos:"'"};
    return v.replace(/&(?:([a-z]+|#(?:x[\da-fA-F]+|\d+));)?/g,(_,s)=>{
      if(!s)invalid();
      if(Object.hasOwn(named,s))return named[s];
      if(!s.startsWith('#'))invalid();
      const n=s[1]==='x'?parseInt(s.slice(2),16):Number(s.slice(1));
      if(!n||n>0x10ffff||(n>=0xd800&&n<=0xdfff))invalid();
      return String.fromCodePoint(n);
    });
  }
  function read(xml,root,open,close=()=>{},chars=()=>{}){
    const stack=[],names=[];
    const start=/<([A-Za-z_][\w.:-]*)/y;
    const attr=/\s+([\w.:-]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
    const stop=/\s*(\/?)>/y;
    const end=/<\/([A-Za-z_][\w.:-]*)\s*>/y;
    let pos=0,seen=false,count=0;
    function skip(term){
      const j=xml.indexOf(term,pos+2);
      if(j<0)invalid();
      pos=j+term.length;
    }
    function pop(){
      const name=names.pop();stack.pop();close(name,names.at(-1));
    }
    while(pos<xml.length){
      if(xml[pos]!=='<'){
        let i=xml.indexOf('<',pos);
        if(i<0)i=xml.length;
        const text=xml.slice(pos,i);pos=i;
        if(!names.length){if(text.trim())invalid()}
        else chars(unescape(text),names.at(-1),names.at(-2));
        continue;
      }
      if(xml.startsWith('<!--',pos)){skip('-->');continue}
      if(xml.startsWith('<?',pos)){skip('?>');continue}
      if(xml.startsWith('<![CDATA[',pos)&&stack.length){
        const begin=pos+9;skip(']]>');chars(xml.slice(begin,pos-3),names.at(-1),names.at(-2));continue;
      }
      if(xml.startsWith('</',pos)){
        end.lastIndex=pos;
        const m=end.exec(xml);
        if(!m||m[1]!==stack.at(-1))invalid();
        pos=end.lastIndex;pop();continue;
      }
      start.lastIndex=pos;
      const m=start.exec(xml);
      if(!m||stack.length>=64||++count>1500000)invalid();
      const name=m[1].split(':').at(-1);
      if(!stack.length&&(seen||name!==root))invalid();
      seen=true;pos=start.lastIndex;
      const attrs=Object.create(null);
      for(let i=0;;i++){
        attr.lastIndex=pos;
        const a=attr.exec(xml);
        if(!a)break;
        if(i>128||Object.hasOwn(attrs,a[1]))invalid();
        attrs[a[1]]=unescape(a[2]??a[3]);pos=attr.lastIndex;
      }
      stop.lastIndex=pos;
      const fin=stop.exec(xml);
      if(!fin)invalid();
      pos=stop.lastIndex;
      open(name,attrs,names.at(-1));
      names.push(name);stack.push(m[1]);
      if(fin[1])pop();
    }
    if(!seen||stack.length)invalid();
  }
  return read;
})();
if(typeof module!=='undefined')module.exports=BoardXml;
