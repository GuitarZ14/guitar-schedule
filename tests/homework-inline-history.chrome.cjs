'use strict';
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const url='http://127.0.0.1:8771/';
async function run(){
 const b=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 try{
  for(const width of [1440,390]){
   const p=await b.newPage({viewport:{width,height:900},serviceWorkers:'block'});
   await p.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await p.goto(url);
   await p.evaluate(()=>{
     let release,fail=true;const pause=new Promise(r=>release=r);
     const rev={c0:1,c1:1,c56:1}, student=id=>id==='c1'?'s2':'s1';
     const plan=id=>({lessonId:id,teachingStudentId:student(id),revision:rev[id],assignments:[{id:'a'+id,title:id==='c56'?'较早的布鲁斯作业':'近期作业 '+id,lifecycle:'published'}],publishedProgress:{assignments:[{id:'a'+id,tasks:[{id:'t'+id,version:1,status:'not_started',contentText:'弹八遍',acceptanceCriteria:'60 BPM 不间断'}]}]}});
     const requests=[],writes=[];
     window.fixture={release,requests,writes};
     Object.assign(TeachingDesktopHomework,{ready:()=>true,scope:async()=> 'mock-workspace',
       async request(o,scope){
        requests.push(o);
        if(o.action==='teacherCoursePlans'){
          if(o.courseIds.includes('c56')&&fail){await pause;fail=false;throw Object.assign(Error('模拟查询失败'),{code:'FORBIDDEN'});}
          return {courses:o.courseIds.map(courseId=>({courseId,plan:rev[courseId]?plan(courseId):null}))};
        }
        if(scope!=='mock-workspace')throw Error('workspace mismatch');
        if(o.action==='teacherCoursePlan')return {plan:plan(o.courseId)};
        if(o.action==='reviewMixed'){writes.push(o);if(o.expectedRevision!==rev[o.courseId])throw Error('revision mismatch');return {revision:++rev[o.courseId]};}
        throw Error('unexpected request '+o.action);
       }});
     document.querySelectorAll('.view').forEach(v=>v.hidden=true);
     const root=document.querySelector('#view-homework');root.hidden=false;
     TeachingHomeworkPage.render(root,Array.from({length:57},(_,i)=>({id:'c'+i,studentId:student('c'+i),date:new Date(Date.UTC(2026,10,30-i)).toISOString().slice(0,10),status:'done'})),[{id:'s1',name:'模拟学员一'},{id:'s2',name:'模拟学员二'}]);
   });
   await p.locator('[data-tab=all]').click();
   const group=p.locator('[data-inline-id="s:s1"]');
   await group.locator('summary').click();
   assert.equal(await group.locator('[data-inline-all]').isDisabled(),true);
   const search=p.locator('[data-search]'), list=p.locator('.hw-list');
   await search.fill('布鲁斯');
   await list.getByText('仍在核对课程',{exact:false}).waitFor();
   await p.evaluate(()=>fixture.release());
   await list.getByText('部分课程未读取',{exact:false}).waitFor();
   await p.locator('[data-retry-index]').click();
   await list.getByText('较早的布鲁斯作业').waitFor();
   assert.deepEqual(await p.evaluate(()=>fixture.requests.filter(x=>x.action==='teacherCoursePlans').at(-1).courseIds.some(id=>id==='c0')),false);
   await search.fill('');
   await group.getByText('验收标准：60 BPM 不间断').first().waitFor();
   await group.locator('[data-inline-all]').check();
   await group.locator('[data-inline-task]').first().uncheck();
   await group.getByRole('button',{name:'验收所选 1 项'}).click();
   await list.getByText('已确认 1 项，未确认 0 项。').waitFor();
   assert.deepEqual(await p.evaluate(()=>fixture.writes.map(x=>x.courseId)),['c56']);
   await search.fill('完全不存在');
   await list.getByText('没有匹配的作业').waitFor();
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   console.log(width+' inline review & historical retry PASS');
   await p.close();
  }
 }finally{await b.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
