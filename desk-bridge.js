  if(window.frameElement?.dataset.desk==='boarddelta'){
    const mode='@@MODULE@@';
    window.boardDesk=Object.freeze({
      async exportDoc(){
        if(!$('json')||$('json').disabled)throw Error('请先载入方案，并应用或取消尚未确认的编辑。');
        if(mode==='quote'){
          if(!a.plan)throw Error('没有满足条件的到货方案，请检查预算、天数和报价。');
          return JSON.stringify(await BoardJoint.webSave(a.plan));
        }
        return JSON.stringify(await api.webSave(a));
      },
      async importDoc(raw,quotes){
        const b=await api.webOpen(api.parse(raw));
        open(mode==='quote'&&quotes?api.compute(b.base,{raw:quotes}):b);
        controls();
      }
    });
  }
