'use strict';
const assert=require('node:assert/strict');
const {scan,eligible}=require('../teaching-homework-index');
const total=57;
const courses=Array.from({length:total},(_,i)=>({id:'course-'+i,studentId:'student-'+i,date:new Date(Date.UTC(2026,9,i+1)).toISOString().slice(0,10)}));
const newestFirst=eligible(courses).map(c=>c.id);
const oldId=newestFirst[56], recentId=newestFirst[0];
function response(ids,override={}) {
  return {courses:ids.map(courseId=>override[courseId]||{courseId,plan:[oldId,recentId].includes(courseId)?{lessonId:courseId,assignments:[{id:'homework-'+courseId}],publishedProgress:{assignments:[]}}:null})};
}
async function main(){
  let release, signal;
  const held=new Promise(resolve=>{release=resolve});
  const oldStarted=new Promise(resolve=>{signal=resolve});
  const calls=[], snapshots=[];
  const running=scan(courses,async({action,courseIds})=>{
    assert.equal(action,'teacherCoursePlans');
    calls.push(courseIds);
    if(courseIds.includes(oldId)){signal();await held;}
    return response(courseIds);
  },state=>snapshots.push(state));
  await oldStarted;
  assert.equal(snapshots[0].state,'loading');
  assert(snapshots.some(s=>s.state==='loading'&&s.rows.some(r=>r.course.id===recentId)&&s.pendingCourseIds.includes(oldId)));
  assert.deepEqual(calls.map(x=>x.length),[12,28,17]);
  assert.deepEqual(calls.flat(),newestFirst);
  release();
  const all=await running;
  assert.equal(all.state,'complete');
  assert.equal(all.checked,total);
  assert.deepEqual(all.rows.map(r=>r.course.id),[recentId,oldId]);

  const partial=await scan(courses,async({courseIds})=>{
    if(courseIds.includes(oldId)) throw Object.assign(new Error('synthetic failure'),{code:'TEST_READ_ERROR'});
    return response(courseIds);
  });
  assert.equal(partial.state,'partial');
  assert.equal(partial.checked,total);
  assert.equal(partial.errors,1);
  assert.deepEqual(partial.failedCourseIds,newestFirst.slice(-17));
  assert(partial.rows.some(r=>r.course.id===recentId&&r.assignment));
  const retries=[], reloadSnapshots=[];
  const recovered=await scan(courses,async({courseIds})=>{retries.push(...courseIds);return response(courseIds);},s=>reloadSnapshots.push(s),null,partial);
  assert.deepEqual(retries,partial.failedCourseIds);
  assert.equal(reloadSnapshots[0].checked,40);
  assert(reloadSnapshots[0].rows.some(r=>r.course.id===recentId&&r.assignment));
  assert.deepEqual(recovered.rows.map(r=>r.course.id),[recentId,oldId]);
  assert.equal(recovered.state,'complete');

  const courseFailure=await scan(courses,async({courseIds})=>response(courseIds,{[oldId]:{courseId:oldId,error:'temporary course RPC failure'}}));
  assert.equal(courseFailure.state,'partial');
  assert.deepEqual(courseFailure.failedCourseIds,[oldId]);

  let continueScan=true;
  const cancelled=await scan(courses,async({courseIds})=>{continueScan=false;return response(courseIds);},null,()=>continueScan);
  assert.equal(cancelled.state,'loading');
  assert.equal(cancelled.pendingCourseIds.length,total);
  console.log('Homework history indexing: 57-course delayed match, partial failure, targeted retry, per-course failure and stale scan passed');
}
main().catch(error=>{console.error(error);process.exitCode=1});
