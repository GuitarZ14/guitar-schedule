const test=require('node:test'), assert=require('node:assert/strict');
const Pick=require('../teaching-homework-inline.js'), Actions=require('../teaching-homework-actions.js');
const items=[
{courseId:'c1',studentId:'s',assignmentId:'a',taskId:'t1',taskVersion:1},
{courseId:'c1',studentId:'s',assignmentId:'a',taskId:'t2',taskVersion:2},
{courseId:'c1',studentId:'s',assignmentId:'a',taskId:'t3',taskVersion:3},
{courseId:'c2',studentId:'s',assignmentId:'b',taskId:'t4',taskVersion:1}
];
function rig(fail){
 const rev={c1:10,c2:20}, reads=[], writes=[], pending=new Map();
 const scope=async()=> 'fake-workspace';
 const request=async(p,ws)=>{
   assert.equal(ws,'fake-workspace');
   if(p.action==='teacherCoursePlan'){
     reads.push(p.courseId);
     return {plan:{lessonId:p.courseId,teachingStudentId:'s',revision:rev[p.courseId],assignments:[{id:p.courseId==='c1'?'a':'b',lifecycle:'published'}],publishedProgress:{assignments:[{id:p.courseId==='c1'?'a':'b',tasks:items.filter(i=>i.courseId===p.courseId).map(i=>({id:i.taskId,version:i.taskVersion,status:'pending'}))}]}}};
   }
   writes.push(p);assert.equal(p.action,'reviewMixed');assert.equal(p.expectedRevision,rev[p.courseId]);
   if(fail===p.taskId){fail=null;throw new Error('网络超时');}
   return {revision:++rev[p.courseId]};
 };
 const writer=Actions.create({storage:{getItem:k=>pending.get(k)??null,setItem:(k,v)=>pending.set(k,v),removeItem:k=>pending.delete(k)},scope,request,id:()=>'rid-'+(writes.length+1)});
 const run=input=>Pick.submitSelected({input,result:'approved',comment:'',api:{scope,request},writer,alive:()=>true});
 return {writer,run,reads,writes};
}
test('only selected tasks are submitted, duplicates removed, expected revision advances for each selected course task',async()=>{
 const r=rig();
 const out=await r.run([items[0],items[0],items[2],items[3]]);
 assert.equal(out.filter(x=>x.ok).length,3);
 assert.deepEqual(r.reads,['c1','c2']);
 assert.deepEqual(r.writes.map(x=>[x.taskId,x.expectedRevision]),[['t1',10],['t3',11],['t4',20]]);
});
test('stale task does not write; other selected tasks still complete',async()=>{
 const r=rig(), out=await r.run([{...items[0],taskVersion:0},items[2]]);
 assert.equal(out[0].ok,undefined);assert.equal(out[1].ok,true);assert.deepEqual(r.writes.map(x=>x.taskId),['t3']);
});
test('timeout retains request ID, skips remaining tasks from that course, continues the other course',async()=>{
 const r=rig('t1'),out=await r.run([items[0],items[2],items[3]]);
 assert.equal(out[0].pending,true);assert.equal(out[1].ok,undefined);assert.equal(out[2].ok,true);
 assert.deepEqual(r.writes.map(x=>x.taskId),['t1','t4']);await r.writer.retry('c1');
 assert.equal(r.writes[0].requestId,r.writes[2].requestId);
});
test('two students with the same name do not merge; multiple courses for same ID do',()=>{
 const rows=[{course:{id:'c1',studentId:'s'}},{course:{id:'c2',studentId:'s'}},{course:{id:'c3',studentId:'v'}}];
 const groups=Pick.group(rows,new Map([['s','同名'],['v','同名']]));
 assert.equal(groups.length,2);assert.equal(groups[0].rows.length,2);assert.notEqual(groups[0].id,groups[1].id);
});
