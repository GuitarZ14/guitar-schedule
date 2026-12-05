'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../teaching-core');
const sync = require('../teaching-sync');
const course = {id:'c1',studentId:'s1',date:'2026-12-05',start:'17:10',end:'18:00',status:'planned',lessonContent:'',homework:'',note:'',courseCategory:'regular',instrument:'guitar'};
const data = c => ({students:[{id:'s1',name:'模拟学员'}],courses:[c],extraIncome:[]});
const event = {from:'planned',to:'done',at:'2026-12-05T10:00:00.000Z',source:'automatic'};
const done = {...course,status:'done',attendanceUpdatedAt:event.at,attendanceHistory:[event]};
function fixture(local, remote, pending = false) {
  let cloud = {data:data(remote),versions:{courses_c1:2},revision:2};
  const events = [], requests = [];
  let stored;
  const start = {base:data(course),data:data(local),versions:{courses_c1:1},revision:1};
  if (pending) start.pendingConflict = {remote:core.clone(cloud),merged:{conflicts:[{kind:'courses',id:'c1',local,remote}]}};
  const client = sync.create({load:()=>start,save:s=>{stored=s},onChange:(s,d)=>events.push([s,d]),request:async req=>{
    requests.push(core.clone(req));
    if (req.action==='push') cloud=core.apply(cloud, req.operations);
    return core.clone(cloud);
  }});
  return {client,events,requests, get stored(){return stored}, get cloud(){return cloud}};
}
for(const pending of [false,true]) test('lesson content and homework merge with automatic completion, including an old held conflict: '+pending,async()=>{
  const f=fixture({...course,lessonContent:'上课内容',homework:'课后作业'},done,pending);
  assert.equal(await f.client.sync(),true);
  assert.deepEqual(f.cloud.data.courses[0],{...done,lessonContent:'上课内容',homework:'课后作业'});
  assert.deepEqual(f.requests.map(x=>x.action),['pull','push']);
  assert.equal(f.requests[1].operations[0].version,2);
  assert.equal(f.stored.pendingConflict,null);
  assert.ok(!f.events.some(e=>e[0]==='conflict')); assert.equal(f.client.dirty(),false);
});
for(const useLocal of [true,false]) test('same field conflict preserves unrelated homework, notes, and auto attendance: '+useLocal,async()=>{
  const f=fixture({...course,lessonContent:'本机',homework:'本机作业'},{...done,lessonContent:'云端',note:'云端备注'});
  assert.equal(await f.client.sync(),false);
  const [conflict]=f.client.conflicts();
  assert.deepEqual(conflict.fields,['lessonContent']);assert.deepEqual(conflict.localFields,{lessonContent:'本机'});
  assert.equal(f.requests.length,1);
  f.client.resolve(useLocal); assert.equal(await f.client.sync(),true);
  assert.deepEqual(f.cloud.data.courses[0],{...done,lessonContent:useLocal?'本机':'云端',homework:'本机作业',note:'云端备注'});
});
test('two identical attendance states do not conflict merely over timestamp; clear of existing text still counts as an edit',async()=>{
  const f=fixture({...done,note:''},{...done,note:'云端备注',attendanceUpdatedAt:'2026-12-05T10:01:00.000Z'});
  assert.equal(await f.client.sync(),true);
  assert.equal(f.client.getData().courses[0].note,'云端备注');
  assert.equal(f.client.getData().courses[0].attendanceUpdatedAt,'2026-12-05T10:01:00.000Z');
  const a=fixture({...course,note:null},done);
  assert.equal(await a.client.sync(),true);
  assert.equal(a.cloud.data.courses[0].note,null);
});
test('a change of student does not merge another student’s lesson notes',async()=>{
  const f=fixture({...course,lessonContent:'原学员的笔记'},{...done,studentId:'s2'});
  assert.equal(await f.client.sync(),false);
  assert.equal(f.client.conflicts()[0].fields,undefined);
  assert.deepEqual(f.requests.map(x=>x.action),['pull']);
});
test('opposing attendance updates still ask; keeping cloud protects the cloud history',async()=>{
 const f=fixture({...course,status:'absent',leaveReason:'请假',attendanceUpdatedAt:'2026-12-05T09:59:00Z',attendanceHistory:[{from:'planned',to:'absent',at:'2026-12-05T09:59:00Z',source:'desktop'}]},done);
 assert.equal(await f.client.sync(),false);
 assert.deepEqual(f.client.conflicts()[0].fields,['attendance']);
 f.client.resolve(false);assert.equal(await f.client.sync(),true);
 assert.deepEqual(f.client.getData().courses[0],done);
});
