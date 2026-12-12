const test=require('node:test');
const assert=require('node:assert/strict');
const core=require('../teaching-core');
const sync=require('../teaching-sync');
const student={id:'sid',name:'原名',studentBinding:'untouched',stuStatus:'active',level:'示例课程',lessonAccount:{asOf:'2026-11-01',opening:9,entries:[]}};
const course={id:'cid',studentId:'sid',date:'2026-12-12',start:'10:00',end:'10:50',status:'done',homework:'练习不变'};
function fixture(local,server){
 const base={students:[student],courses:[course],extraIncome:[]};
 let remote={data:{...base,students:[server]},revision:2,versions:{students_sid:2,courses_cid:1}};
 const ops=[];
 const client=sync.create({load:()=>({base:core.clone(base),data:{...core.clone(base),students:[local]},revision:1,versions:{students_sid:1,courses_cid:1}}),save:()=>{},request:async input=>{
  if(input.action==='push'){ops.push(...input.operations);remote=core.apply(remote,input.operations);}
  return core.clone(remote);
 }});
 return {client,ops,get remote(){return remote}};
}
const changed={...student,note:'远端更新的备注',stuStatus:'paused',lessonAccount:{...student.lessonAccount,entries:[{id:'credit',type:'recharge',delta:5,date:'2026-12-12',note:'新课包充值',createdAt:'2026-12-12T00:00:00Z'}]}};
test('rename stages a single student record with existing ID and preserves new cloud profile and credits',async()=>{
 const f=fixture({...student,name:'新名'},changed);
 assert(await f.client.sync());assert.equal(f.ops.length,1);
 assert.deepEqual(f.ops[0],{kind:'students',id:'sid',version:2,data:{...changed,name:'新名'}});
 assert.deepEqual(f.remote.data.courses,[course]);
});
test('Remote rename preserves independent local changes',async()=>{
 const f=fixture({...student,note:'刚写的备注'},{...student,name:'远端名称'});
 assert(await f.client.sync());assert.deepEqual(f.remote.data.students[0],{...student,note:'刚写的备注',name:'远端名称'});
});
for(const local of [true,false])test('competing names require a choice, unrelated cloud data remains: '+local,async()=>{
 const f=fixture({...student,name:'本机名'},{...changed,name:'云端名'});
 assert.equal(await f.client.sync(),false);assert.equal(f.ops.length,0);
 assert.equal(f.client.conflicts()[0].nameConflict,true);
 f.client.resolve(local);assert(await f.client.sync());
 assert.deepEqual(f.remote.data.students[0],{...changed,name:local?'本机名':'云端名'});
 assert.deepEqual(f.remote.data.courses,[course]);
});
