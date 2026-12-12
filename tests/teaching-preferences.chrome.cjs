'use strict';
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const url='http://127.0.0.1:8785/';
const server=spawn('python3',['-m','http.server','8785','--bind','127.0.0.1'],{cwd:require('node:path').resolve(__dirname,'..'),stdio:'ignore'});
(async()=>{
 let browser;
 try{
  for(let n=0;n<40;n++){try{if((await fetch(url)).ok)break;}catch{} await new Promise(r=>setTimeout(r,100));}
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
  for(const width of [1440,390]){
   const p=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
   const errors=[];p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/*',r=>r.request().method()==='GET'&&r.request().url().startsWith(url)?r.continue():r.abort());
   const students=[{id:'a',name:'示例 A',color:'#a88d76'},{id:'b',name:'示例 B',color:'#a88d76'}];
   const course=(id,studentId,date,courseCategory='regular',status='done')=>({id,studentId,date,courseCategory,status,start:'10:00',end:'10:50',instrument:'guitar'});
   const courses=[course('a1','a','2026-11-10'),course('a2','a','2026-11-18'),course('b1','b','2026-11-20'),course('x1','a','2026-11-22','online'),course('a3','a','2026-11-23','regular','planned')];
   await p.addInitScript(({students,courses})=>{
     if(sessionStorage.getItem('settings-fixture'))return;
     sessionStorage.setItem('settings-fixture','1');
     localStorage.setItem('wb_guitar_students',JSON.stringify(students));
     localStorage.setItem('wb_guitar_courses',JSON.stringify(courses));
   },{students,courses});
   await p.goto(url);
   const nav=key=>p.locator((width===1440?'.sidebar .nav-item':'.bottomnav button')+'[data-tab="'+key+'"]').click();
   await nav('settings');
   const profile=p.locator('#view-settings'), duration=profile.locator('#teachingDurationForm');
   const online=duration.locator('[name=online]'), trial=duration.locator('[name=trial]');
   assert.equal(await online.inputValue(),'60');assert.equal(await trial.inputValue(),'30');
   await online.fill('0');await duration.getByRole('button',{name:'保存时长'}).click();
   assert.match(await duration.getByRole('status').innerText(),/整数分钟/);
   await online.fill('75');await duration.locator('[name=home]').fill('55');
   await duration.getByRole('button',{name:'保存时长'}).click();
   assert.match(await duration.getByRole('status').innerText(),/已保存/);
   const form=profile.locator('#teachingStudentFeeForm');
   const set=async(id,date,amount)=>{
    await form.locator('[name=student]').selectOption(id);await form.locator('[name=date]').fill(date);await form.locator('[name=amount]').fill(amount);
    await form.getByRole('button',{name:'保存单价'}).click();
    assert.match(await form.getByRole('status').innerText(),/已保存/);
   };
   await set('a','2026-11-01','100');await set('a','2026-11-15','120');await set('b','2026-11-01','150.25');
   await nav('salary');
   await p.locator('#salaryMonth').fill('2026-11');
   await p.waitForFunction(()=>document.querySelector('[data-student-fee-total]')?.textContent==='¥370.25');
   assert.match(await p.locator('#salaryResultBox').innerText(),/5[,.]?500/);
   assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('wb_guitar_courses')).length),courses.length);
   await nav('week');
   await p.evaluate(()=>openCourseModal(null));
   assert.equal(await p.locator('#fEnd').inputValue(),'16:50');
   await p.locator('#fCourseType [data-type=online]').click();
   assert.equal(await p.locator('#fEnd').inputValue(),'17:15');
   await p.locator('#fStart').fill('13:00');
   assert.equal(await p.locator('#fEnd').inputValue(),'14:15');
   await p.locator('#fCourseType [data-type=trial]').click();
   assert.equal(await p.locator('#fEnd').inputValue(),'13:30');
   await p.locator('#fEnd').fill('13:45');
   assert.equal(await p.locator('#fEnd').inputValue(),'13:45');
   await p.evaluate(()=>{closeCourseModal();openCourseModal('x1');});
   assert.equal(await p.locator('#fEnd').inputValue(),'10:50','historical lesson time remains intact');
   await p.evaluate(()=>closeCourseModal());
   await p.reload();await nav('settings');
   assert.equal(await online.inputValue(),'75');
   assert.equal(await profile.locator('[name=home]').inputValue(),'55');
   assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('wb_guitar_courses'))),courses);
   assert.equal(await p.evaluate(()=>readTeachingPrefs().rates.b[0].cents),15025);
   assert.deepEqual(errors,[]);
   await p.close();console.log('PASS',width,'px: durations, rate history, separate payroll and historical courses');
  }
 }finally{if(browser)await browser.close();server.kill('SIGTERM');}
})().catch(e=>{console.error(e);process.exitCode=1});
