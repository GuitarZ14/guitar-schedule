'use strict';
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const core=require('../teaching-core');
const base='http://127.0.0.1:8773/';
const server=spawn('python3',['-m','http.server','8773','--bind','127.0.0.1'],{cwd:require('node:path').resolve(__dirname,'..'),stdio:'ignore'});
(async()=>{
 let browser;
 try{
  for(let n=0;n<40;n++){try{if((await fetch(base)).ok)break;}catch{} await new Promise(r=>setTimeout(r,100));}
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
  for(const width of [1440,390]){
   const p=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
   const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/*',r=>r.request().method()==='GET'&&r.request().url().startsWith(base)?r.continue():r.abort());
   await p.goto(base);
   const ref=await p.evaluate(()=>{
     students=[{id:'s1',name:'示例一',color:'#805c42'},{id:'s2',name:'示例二',color:'#805c42'}];
     const make=(id,date,status,extra={})=>({id,date,status,studentId:'s1',start:'08:30',end:'09:20',instrument:'guitar',note:'不更改备注',homework:'不更改作业',...extra});
     courses=[make('a','2026-12-14','planned'), make('b','2026-12-20','planned',{studentId:'s2',note:'另一位'}),make('c','2026-12-15','done'),
       make('d','2026-12-16','absent',{leaveReason:'已请假'}),make('e','2026-12-17','cancelled'),make('f','2026-12-18','planned',{hiddenFromSchedule:true}),
       make('g','2026-12-21','planned'),make('h','2026-12-13','planned'),make('s','2026-12-19','planned',{isTrial:true,trialName:'体验学员'})];
     weekStart='2026-12-14';currentTab='week';viewMode='week';
     window.saves=0;
     const original=saveCourses;
     saveCourses=()=>{window.saves++;original();};
     render();
     return TeachingCore.clone(courses);
   });
   const action=p.locator('[data-cancel-week="2026-12-14"]');
   const rect=await action.evaluate(el=>{
     const a=el.getBoundingClientRect(),b=el.previousElementSibling.getBoundingClientRect(),c=el.closest('.dh').getBoundingClientRect();
     return {right:a.left>=b.right-1,fits:a.right<=c.right+1,visible:a.width>0&&a.height>0};
   });
   assert.deepEqual(rect,{right:true,fits:true,visible:true});
   await action.click();
   const week=p.getByRole('dialog',{name:'取消所选周的待上课程？'});
   assert.match(await week.innerText(),/2026-12-14 至 2026-12-20/);
   assert.match(await week.innerText(),/共 3 节待上课程/);
   assert.equal(await p.evaluate(()=>saves),0);
   await week.getByRole('button',{name:'返回'}).click();
   await week.waitFor({state:'hidden'});
   assert.equal(await p.evaluate(()=>saves),0);
   await action.click();
   await p.evaluate(()=>{courses.find(c=>c.id==='b').status='done';});
   await week.getByRole('button',{name:'确认取消 3 节'}).click();
   assert.match(await week.getByRole('alert').innerText(),/已变化/);
   await week.getByRole('button',{name:'返回'}).click();
   await p.evaluate(()=>{courses.find(c=>c.id==='b').status='planned';});
   await p.locator('#filterStudent').selectOption('s1');
   assert.equal(await action.count(),0,'filtered views must not cancel hidden other students');
   await p.locator('#filterStudent').selectOption('');
   await action.click();
   await week.getByRole('button',{name:'确认取消 3 节'}).click();
   await week.waitFor({state:'hidden'});
   assert.equal(await p.evaluate(()=>saves),1);
   const now=await p.evaluate(()=>TeachingCore.clone(courses));
   for(const old of ref){
     const c=now.find(c=>c.id===old.id);
     if(['a','b','s'].includes(old.id)){
       assert.equal(c.status,'cancelled');
       assert.deepEqual(c.attendanceHistory.map(h=>[h.from,h.to,h.source]),[['planned','cancelled','desktop']]);
       const left={...c};delete left.attendanceUpdatedAt;delete left.attendanceHistory;delete left.leaveReason;
       assert.deepEqual(left,{...old,status:'cancelled'});
     }else assert.deepEqual(c,old);
   }
   const stateBefore={students:[{id:'s1',name:'测试一'},{id:'s2',name:'测试二'}],courses:ref,extraIncome:[]};
   const versions=Object.fromEntries(ref.map(c=>['courses_'+c.id,1]));
   const ops=core.diff(stateBefore,{...stateBefore,courses:now},versions);
   assert.deepEqual(ops.map(op=>[op.id,op.version]).sort(),[['a',1],['b',1],['s',1]]);
   assert.deepEqual(core.apply({data:stateBefore,versions,revision:1},ops).data.courses.sort((a,b)=>a.id.localeCompare(b.id)),now.sort((a,b)=>a.id.localeCompare(b.id)));
   assert.throws(()=>core.apply({data:stateBefore,versions:{...versions,courses_b:2},revision:2},ops),/另一台设备/);
   assert.equal(await p.locator('[data-open-cancelled]').count(),4);
   assert.equal(await action.count(),0,'no command when no eligible courses');
   await p.evaluate(()=>{weekStart='2026-12-21';render();});
   await p.locator('[data-edit="g"]').click();
   const footer=p.locator('#courseDelete');
   await footer.click();
   const one=p.getByRole('dialog',{name:'取消这节课？'});
   assert.match(await one.innerText(),/2026-12-21 08:30/);
   await one.getByRole('button',{name:'返回'}).press('Escape');
   await one.waitFor({state:'hidden'});
   assert(await p.locator('#courseModal').isVisible(),'Escape closes only child confirmation');
   await p.locator('#fHomework').fill('未保存的表单变动');
   await footer.click();
   await one.getByRole('button',{name:'确认取消'}).click();
   await p.locator('#courseModal').waitFor({state:'hidden'});
   assert.equal(await p.evaluate(()=>saves),2);
   assert.deepEqual(await p.evaluate(()=>[courses.find(c=>c.id==='g').status,courses.find(c=>c.id==='g').homework]),['cancelled','不更改作业']);
   await p.locator('[data-open-cancelled="g"]').click();
   assert.equal(await footer.isVisible(),false);
   await p.evaluate(()=>{document.querySelector('input[name="fStatus"][value="planned"]').checked=true;});
   await p.locator('#courseSave').click();
   assert.equal(await p.evaluate(()=>courses.find(c=>c.id==='g').status),'planned');
   assert.deepEqual(errors,[]);
   console.log('PASS',width,'px adjacency, cancellation preview, scope, protected records, one save, single shortcut, restore');
   await p.close();
  }
 }finally{if(browser)await browser.close();server.kill('SIGTERM');}
})().catch(e=>{console.error(e);process.exitCode=1;});
