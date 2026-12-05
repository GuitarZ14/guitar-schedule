'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const core = require('../teaching-core');
const baseUrl = process.env.SCHEDULE_TEST_URL || 'http://127.0.0.1:8774/';
(async () => {
 const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 try {
  for (const width of [1440,390]) {
   const ctx = await browser.newContext({viewport:{width,height:950},serviceWorkers:'block'});
   const p=await ctx.newPage(), errors=[], requests=[], prompts=[];
   p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>{prompts.push(d.message());d.dismiss()});
   const base = {students:[{id:'s1',name:'测试学员'}],courses:[{id:'c1',studentId:'s1',date:'2026-12-05',start:'17:10',end:'18:00',instrument:'guitar',courseType:'regular',courseCategory:'regular',status:'planned',lessonContent:'',homework:'',note:''}],extraIncome:[]};
   let remote={data:core.clone(base),versions:{courses_c1:1},revision:1};
   await ctx.addInitScript(({base,endpoint})=>{
    if(sessionStorage.fixtureSeed) return;
    sessionStorage.fixtureSeed='1';
    localStorage.setItem('wb_guitar_students',JSON.stringify(base.students));
    localStorage.setItem('wb_guitar_courses',JSON.stringify(base.courses));
    localStorage.setItem('gb_teaching_connection',JSON.stringify({endpoint,token:'synthetic-not-a-secret'}));
    localStorage.setItem('gb_teaching_sync_v1',JSON.stringify({base,data:base,versions:{courses_c1:1},revision:1}));
   },{base,endpoint:baseUrl+'mock-teaching'});
   await ctx.route('**/*',async r=>{
    const url=r.request().url();
    if(url===baseUrl+'mock-teaching'){
     const q=r.request().postDataJSON();requests.push(q.action);
     if(q.action==='push')remote=core.apply(remote,q.operations);
     return r.fulfill({json:{ok:true,...remote}});
    }
    return url.startsWith(baseUrl)?r.continue():r.abort();
   });
   await p.goto(baseUrl);
   await p.waitForFunction(()=>document.body.innerText.includes('教师端与电脑已同步') || [...document.querySelectorAll('[aria-live]')].some(el=>el.textContent==='教师端与电脑已同步'));
   const startupPushes=requests.filter(x=>x==='push').length;
   await p.evaluate(()=>openCourseModal('c1'));
   await p.locator('#fLessonContent').fill('新上课重点');await p.locator('#fHomework').fill('新练习作业');
   const evt={from:'planned',to:'done',at:'2026-12-05T10:00:00Z',source:'automatic'};
   remote.data.courses[0]={...remote.data.courses[0],status:'done',attendanceUpdatedAt:evt.at,attendanceHistory:[evt]};
   remote.revision++;remote.versions.courses_c1++;
   await p.locator('#courseSave').click();
   await p.waitForFunction(()=>courses[0]?.status==='done' && courses[0]?.homework==='新练习作业');
   assert.equal(remote.data.courses[0].lessonContent,'新上课重点');
   assert.deepEqual(remote.data.courses[0].attendanceHistory,[evt]);assert.deepEqual(prompts,[]);
   assert.equal(await p.locator('dialog[open]').count(),0);
   await p.evaluate(()=>openCourseModal('c1'));
   await p.locator('#fLessonContent').fill('同一项本机内容');await p.locator('#fHomework').fill('仍要保留的本机作业');
   remote.data.courses[0]={...remote.data.courses[0],lessonContent:'同一项云端内容',note:'仍要保留的云端备注'};
   remote.revision++;remote.versions.courses_c1++;
   await p.locator('#courseSave').click();
   const modal=p.getByRole('dialog').filter({hasText:'课程的同一项在两端修改'});
   await modal.waitFor({state:'visible'});
   const txt=await modal.innerText();
   assert.match(txt,/上课内容/);assert.doesNotMatch(txt,/仍要保留|attendanceHistory|studentId/);
   await modal.getByRole('button',{name:'冲突项用云端'}).click();
   await p.waitForFunction(()=>courses[0]?.homework==='仍要保留的本机作业' && courses[0]?.lessonContent==='同一项云端内容' && [...document.querySelectorAll('[aria-live]')].some(el=>el.textContent==='教师端与电脑已同步'));
   assert.equal(remote.data.courses[0].note,'仍要保留的云端备注');
   assert.equal(remote.data.courses[0].status,'done');
   await p.evaluate(()=>{openStudentDetail('s1','2026-12-05');openLessonRecord('c1');});
   await p.locator('#lessonHomework').fill('短表单写的作业');
   remote.data.courses[0]={...remote.data.courses[0],lessonContent:'打开表单后到达的云端重点'};
   remote.revision++;remote.versions.courses_c1++;
   await p.evaluate(()=>window.dispatchEvent(new Event('online')));
   await p.waitForFunction(()=>courses[0]?.lessonContent==='打开表单后到达的云端重点');
   await p.locator('#lessonRecordForm').getByRole('button',{name:'保存记录'}).click();
   await p.waitForFunction(()=>document.querySelector('#lessonRecordModal').hidden && [...document.querySelectorAll('[aria-live]')].some(el=>el.textContent==='教师端与电脑已同步'));
   assert.equal(remote.data.courses[0].lessonContent,'打开表单后到达的云端重点');
   assert.equal(remote.data.courses[0].homework,'短表单写的作业');
   assert.equal(remote.data.courses[0].status,'done');
   assert.deepEqual(errors,[]);assert.deepEqual(prompts,[]);
   assert.equal(requests.filter(x=>x==='push').length-startupPushes,3);
   console.log(width+'px: 保存、自动合并、同字段提示及保留两端无冲突内容通过');
   await ctx.close();
  }
 } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1});
