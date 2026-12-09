'use strict';
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const path=require('node:path');
const core=require('../teaching-core');
const url='http://127.0.0.1:8779/';
const server=spawn('python3',['-m','http.server','8779','--bind','127.0.0.1'],{cwd:path.resolve(__dirname,'..'),stdio:'ignore'});
(async()=>{
 let browser;
 try{
  for(let tries=0;tries<40;tries++){
   try{if((await fetch(url)).ok)break;}catch{}
   await new Promise(r=>setTimeout(r,100));
  }
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
  for(const width of [1440,390]){
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   const base={students:[{id:'s-fixture',name:'模拟学员'}],courses:[{id:'c-yesterday',studentId:'s-fixture',date:'2026-12-09',start:'15:10',end:'16:00',courseType:'regular',courseCategory:'regular',status:'done',instrument:'guitar',lessonContent:'扫弦'}],extraIncome:[]};
   let snapshot={data:core.clone(base),versions:{},revision:1};
   const remote=()=>({ok:true,...snapshot});
   const seen=[],errors=[];
   let failure='', verifiedStartup=false;
   await ctx.addInitScript(({base,endpoint})=>{
     if (location.origin!==new URL(endpoint).origin) return;
     localStorage.setItem('wb_guitar_students',JSON.stringify(base.students));
     localStorage.setItem('wb_guitar_courses',JSON.stringify(base.courses));
     localStorage.setItem('gb_teaching_connection',JSON.stringify({endpoint,token:'synthetic'}));
     localStorage.setItem('gb_teaching_sync_v1',JSON.stringify({base,data:base,versions:{},revision:1}));
   },{base,endpoint:url+'mock'});
   await ctx.route('**/*',r=>{
     const target=r.request().url();
     if(target!==url+'mock')return target.startsWith(url)?r.continue():r.abort();
     const payload=r.request().postDataJSON(), action=payload.request?.action||payload.action;
     seen.push(action);
     if(action==='pull')return failure?r.fulfill({status:403,json:{ok:false,code:failure,error:'mock failure'}}):r.fulfill({json:remote()});
     if(action==='push'&&!verifiedStartup){snapshot=core.apply(snapshot,payload.operations);return r.fulfill({json:remote()});}
     if(action==='status')return r.fulfill({json:{ok:true,workspaceId:'w-test',authorized:true}});
     if(action==='teacherCoursePlan'){
       assert.equal(payload.request.courseId,'c-yesterday');
       return r.fulfill({json:{ok:true,plan:null}});
     }
     if(action==='teacherSheetCatalog')return r.fulfill({json:{ok:true,songs:[],nextCursor:null}});
     throw Error('Unexpected mock action (must never write): '+action);
   });
   const p=await ctx.newPage();
   p.on('pageerror',x=>errors.push(x.message));
   await p.goto(url,{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>TeachingDesktopHomework.ready());
   verifiedStartup=true; seen.length=0;
   await p.evaluate(()=>{const now=Date.now; Date.now=()=>now()+121000; openCourseModal('c-yesterday');});
   assert.equal(await p.evaluate(()=>TeachingDesktopHomework.ready()),false,'stale window must reproduce');
   failure='FORBIDDEN';
   await p.locator('[data-course-tab=homework]').click();
   await p.getByText('云端没有接受当前教师连接',{exact:false}).waitFor();
   assert.equal(await p.locator('#courseHomeworkMain [data-task=contentText]').count(),0);
   assert.equal(seen.filter(x=>x==='teacherCoursePlan').length,0);
   const pulls=seen.filter(x=>x==='pull').length;
   failure='';
   await p.locator('#courseHomeworkMain [data-retry]').click();
   await p.locator('#courseHomeworkMain [data-task=contentText]').first().waitFor({timeout:7000});
   assert.equal(seen.filter(x=>x==='pull').length,pulls+1);
   assert.equal(seen.filter(x=>x==='push'||x==='publishMixed'||x==='saveMixedDraft').length,0);
   await p.locator('[data-course-tab=course]').click();
   await p.evaluate(()=>{const now=Date.now; Date.now=()=>now()+121000;});
   await ctx.setOffline(true);
   const seenBefore=seen.length;
   await p.locator('[data-course-tab=homework]').click();
   await p.getByText('工作台已连接，但当前没有网络',{exact:false}).waitFor();
   assert.equal(seen.length,seenBefore);
   assert.deepEqual(errors,[]);
   console.log('PASS '+width+'px: historical lesson, stale connection, forbidden, read retry, offline, no remote write');
   await ctx.close();
  }
 } finally {if(browser)await browser.close();server.kill('SIGTERM');}
})().catch(e=>{console.error(e);process.exitCode=1});
