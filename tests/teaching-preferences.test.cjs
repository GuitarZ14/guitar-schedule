const test=require('node:test');
const assert=require('node:assert/strict');
const p=require('../teaching-preferences');
test('private defaults and optional adjustment are independent per course type',()=>{
 const initial=p.normalize(null);
 assert.deepEqual(initial.durations,{regular:50,online:60,trial:30,home:50});
 const changed=p.setDurations(initial,{regular:'45',online:'75',trial:'25',home:'90'});
 assert.equal(p.duration(changed,'online'),75);
 assert.equal(p.duration(initial,'online'),60);
 assert.throws(()=>p.setDurations(changed,{regular:'45',online:'60.5',trial:'25',home:'90'}),/整数/);
});
test('dated prices preserve earlier courses, support no charge and removal, and prevent malformed amounts',()=>{
 let s=p.setRate(p.normalize(null),'s1','2026-12-03',p.toCents('120.25'));
 s=p.setRate(s,'s1','2026-12-05',p.toCents('135'));
 s=p.setRate(s,'s1','2026-12-09',null);
 s=p.setRate(s,'s2','2026-12-01',p.toCents('0'));
 assert.deepEqual(['2026-12-01','2026-12-03','2026-12-08','2026-12-09'].map(date=>p.rateOn(s,'s1',date)),[null,12025,13500,null]);
 assert.equal(p.rateOn(s,'s2','2026-12-09'),0);
 assert.throws(()=>p.setRate(s,'s1','2026-02-30',100));
 for(const value of ['','-1','1.234','1e2','100001'])assert.throws(()=>p.toCents(value));
});
test('fee estimate counts exact cents only for eligible completed courses and flags missing prices',()=>{
 const base=p.setRate(p.normalize(null),'s1','2026-12-03',12025);
 const s=p.setRate(base,'s2','2026-12-01',10000);
 const c=(studentId,date,status='done',kind='regular')=>({studentId,date,status,kind});
 const rows=[c('s1','2026-12-02'),c('s1','2026-12-05'),c('s2','2026-12-07'),c('s1','2026-12-08','done','online'),c('s2','2026-12-10','planned'),c('s2','2026-12-16'),c('s1','2026-11-30')];
 assert.deepEqual(p.feesForMonth(s,rows,'2026-12','2026-12-12',c=>c.kind==='regular'),{total:22025,priced:2,unpriced:1,rows:[{id:'s1',total:12025,priced:1,unpriced:1},{id:'s2',total:10000,priced:1,unpriced:0}]});
});
