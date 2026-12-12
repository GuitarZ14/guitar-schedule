(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.TeachingPreferences=factory();
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const defaults=Object.freeze({regular:50,online:60,trial:30,home:50});
  const types=Object.keys(defaults);
  const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(id);
  function dateValid(date){
    if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
    const time=new Date(date+'T00:00:00Z');
    return Number.isFinite(+time)&&time.toISOString().slice(0,10)===date;
  }
  const validMinutes=x=>Number.isSafeInteger(x)&&x>=1&&x<=720;
  const validCents=x=>x===null||(Number.isSafeInteger(x)&&x>=0&&x<=10000000);
  function normalize(input){
    const durations={...defaults},rates=Object.create(null);
    for(const t of types)if(validMinutes(input?.durations?.[t]))durations[t]=input.durations[t];
    if(input?.rates&&typeof input.rates==='object'){
      for(const [id,entries] of Object.entries(input.rates)){
        if(!validId(id)||!Array.isArray(entries))continue;
        const rows=new Map();
        for(const e of entries)if(dateValid(e?.date)&&validCents(e?.cents))rows.set(e.date,e.cents);
        rates[id]=[...rows.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([date,cents])=>({date,cents}));
      }
    }
    return {durations,rates};
  }
  function read(storage,key){try{return normalize(JSON.parse(storage.getItem(key)||'{}'));}catch(_){return normalize(null);}}
  function duration(state,type){return Object.hasOwn(defaults,type)?(state?.durations?.[type]??defaults[type]):defaults.regular;}
  function setDurations(state,values){
    const next=normalize(state);
    for(const type of types){
      const input=String(values?.[type]??'').trim(), value=Number(input);
      if(!/^\d+$/.test(input)||!validMinutes(value))throw new Error('时长请输入 1–720 之间的整数分钟。');
      next.durations[type]=value;
    }
    return next;
  }
  function toCents(raw){
    const value=String(raw??'').trim();
    if(!/^\d{1,6}(?:\.\d{1,2})?$/.test(value))throw new Error('金额请输入 0–100000 元，最多两位小数。');
    const [whole,decimal='']=value.split('.');
    const cents=Number(whole)*100+Number(decimal.padEnd(2,'0'));
    if(!validCents(cents))throw new Error('金额不能超过 100000 元。');
    return cents;
  }
  function setRate(state,id,date,cents){
    if(!validId(id)||!dateValid(date)||!validCents(cents))throw new Error('请选择学员并填写有效的生效日期。');
    const next=normalize(state);
    const entries=next.rates[id]||[];
    next.rates[id]=[...entries.filter(x=>x.date!==date),{date,cents}].sort((a,b)=>a.date.localeCompare(b.date));
    return next;
  }
  function rateOn(state,id,date){
    if(!validId(id)||!dateValid(date))return null;
    const entries=state?.rates?.[id]||[];
    for(let i=entries.length-1;i>=0;i--)if(entries[i].date<=date)return entries[i].cents;
    return null;
  }
  function feesForMonth(state,courses,month,through,counts){
    const byStudent=new Map();
    let total=0, priced=0, unpriced=0;
    for(const c of courses){
      if(c.status!=='done'||!validId(c.studentId)||!dateValid(c.date)||!c.date.startsWith(month+'-')||c.date>through||!counts(c))continue;
      const row=byStudent.get(c.studentId)||{id:c.studentId,total:0,priced:0,unpriced:0};
      const cents=rateOn(state,c.studentId,c.date);
      if(cents===null){unpriced++;row.unpriced++;}
      else{total+=cents;priced++;row.total+=cents;row.priced++;}
      byStudent.set(c.studentId,row);
    }
    return {total,priced,unpriced,rows:[...byStudent.values()]};
  }
  return {defaults,types,read,normalize,duration,setDurations,toCents,setRate,rateOn,feesForMonth};
});
