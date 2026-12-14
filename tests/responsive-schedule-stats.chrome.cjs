'use strict';
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base=process.env.WB_TEST_URL||'http://127.0.0.1:8773/';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 try{
 const p=await browser.newPage({viewport:{width:1440,height:1000},serviceWorkers:'block',acceptDownloads:true,reducedMotion:'reduce'});
 await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
 await p.goto(base);
 await p.evaluate(()=>{
   students=[{id:'regular',name:'林同学'},{id:'absent',name:'仅请假'},{id:'online',name:'仅网课'},{id:'home',name:'仅上门'}];
   weekStart=mondayOf(todayStr());
   const fixture=(id,date,start='18:00',extra={})=>({id,studentId:'regular',date,start,end:start==='18:00'?'18:50':'19:40',status:'done',instrument:'guitar',...extra});
   courses=[
     fixture('regular1','2026-11-04','18:00',{courseType:'regular'}),
     fixture('regular2','2026-11-17'),
     fixture('trial','2026-11-07','18:00',{courseType:'trial',trialName:'新体验'}),
     fixture('oldtrial','2026-11-08','18:00',{isTrial:true,trialName:'旧体验'}),
     fixture('online','2026-11-11','18:00',{studentId:'online',courseCategory:'online'}),
     fixture('home','2026-11-12','18:00',{studentId:'home',courseType:'home'}),
     fixture('absent','2026-11-13','18:00',{studentId:'absent',status:'absent'}),
     fixture('canceled','2026-11-14','18:00',{status:'cancelled'}),
     fixture('planned','2026-11-16','18:00',{status:'planned'}),
     fixture('othermonth','2026-10-17'),
     ...Array.from({length:7},(_,i)=>fixture('week'+i,ymd(addDays(parseYMD(weekStart),i)),i%2?'18:50':'18:00',{status:'planned',lessonContent:'合成的课程重点'}))
   ];
   currentTab='week';viewMode='week';render();
 });
 for(const width of [1600,1440,1420,1419,1251,1100,1024,900,861,860,700,520,390,320]){
   await p.setViewportSize({width,height:1000});
   const m=await p.evaluate(()=>{
     const q=s=>document.querySelector(s), bounds=e=>e.getBoundingClientRect(), g=q('#view-week .weekgrid');
     return {overflow:document.documentElement.scrollWidth>innerWidth,
       calendarScroll:g.scrollWidth>g.clientWidth+1, cw:g.clientWidth, sw:g.scrollWidth, count:g.children.length,
       pendingAbove:bounds(q('#pendingBar')).top<bounds(q('#view-week')).top,
       rightPanel:bounds(q('#pendingBar')).left>=bounds(q('#view-week')).right-1,
       headingAligned:[...g.querySelectorAll('.dh')].every(x=>Math.abs(bounds(x).bottom-bounds(g.querySelector('.dh')).bottom)<1),
       badHeader:[...g.querySelectorAll('.dh')].some(x=>bounds(x.querySelector('.dh-date span')).right>bounds(x.querySelector('.dhead-add')).left),
       badTime:[...g.querySelectorAll('.ct')].some(x=>x.scrollWidth>x.clientWidth+1)};
   });
   assert.equal(m.count,7);
   for(const key of ['overflow','badHeader','badTime']) assert.equal(m[key],false,width+' '+key);
   assert.equal(m.headingAligned,true,width+' header alignment');
   assert.equal(m.rightPanel,width>=1420,width+' pending layout');
   assert.equal(m.pendingAbove,width>=861&&width<1420,width+' pending above week');
   if(width===1024) assert.equal(m.calendarScroll,false,JSON.stringify(m));
   if(width===390) assert.equal(m.calendarScroll,true);
   if(process.env.WB_TEST_SHOTS && [1440,1024,390].includes(width)) await p.screenshot({path:'/tmp/workbench-calendar-'+width+'.png',animations:'disabled',style:'.sidebar{transition:none!important}'});
   console.log('week '+width+' PASS');
 }
 await p.setViewportSize({width:1024,height:1100});
 await p.locator('#view-week [data-addday]').first().click();
 assert.equal(await p.locator('#courseModal').isVisible(),true);
 await p.evaluate(()=>closeAllModals());
 await p.locator('#view-week .ccard').first().click();
 assert.equal(await p.locator('#courseModal').isVisible(),true);
 await p.evaluate(()=>{closeAllModals();currentMonth='2026-11';currentTab='stats';render();});
 assert.deepEqual(await p.locator('#view-stats .kpi b').allTextContents(),['2节','1.7小时','1位']);
 assert.equal(await p.locator('#view-stats .duration-row').count(),1);
 assert.equal(await p.locator('#view-stats .report-panel tbody tr').count(),1);
 await p.locator('#view-stats .stat-dates summary').click();
 assert.deepEqual(await p.locator('#view-stats .stat-dates-list span').allTextContents(),['11月4号','11月17号']);
 const dl=p.waitForEvent('download');
 await p.locator('#expCsv').click();
 const csv=fs.readFileSync(await (await dl).path(),'utf8');
 assert.match(csv,/"总课时\(节\)","2"/);
 assert.match(csv,/"林同学","2","100"/);
 assert.doesNotMatch(csv,/体验|仅网课|仅上门|仅请假/);
 assert.equal(await p.evaluate(()=>countDoneInMonth('2026-11')),2);
 console.log('monthly totals, details, CSV and salary count PASS');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
