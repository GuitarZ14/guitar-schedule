'use strict';
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const path=require('node:path');
(async()=>{
 const port=8789, origin='http://127.0.0.1:'+port+'/';
 const server=spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:path.resolve(__dirname,'..'),stdio:'ignore'});
 let browser;
 try{
   for(let i=0;i<45;i++){try{if((await fetch(origin)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
   browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
   for(const width of [1440,390]){
     const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
     const errors=[], violations=[];
     page.on('pageerror',e=>errors.push(e.message));
     await page.route('**/*',route=>{
       const request=route.request();
       if(request.url().startsWith(origin)&&request.method()==='GET')return route.continue();
       if(request.method()!=='GET')violations.push(request.method()+' '+request.url());
       return route.abort();
     });
     await page.goto(origin,{waitUntil:'domcontentloaded'});
     const remaining=page.locator('#cwOverviewRemaining');
     await page.evaluate(()=>{
       const account=opening=>({asOf:'2026-11-01',opening,entries:[]});
       students.push({id:'balance-a',name:'余额甲',lessonAccount:account(5.5)},{id:'balance-b',name:'余额乙',lessonAccount:account(0)},{id:'balance-c',name:'余额丙'});
       const base={studentId:'balance-a',start:'15:00',end:'15:50',courseType:'regular',status:'done',instrument:'guitar'};
       courses.push({...base,id:'balance-done',date:'2026-11-15'},{...base,id:'balance-planned',date:'2026-11-17',status:'planned'},{...base,id:'balance-absent',date:'2026-11-18',status:'absent'});
       openCourseModal('balance-done');
     });
     assert.match(await remaining.innerText(),/未连接|待同步/);
     await page.evaluate(()=>window.dispatchEvent(new CustomEvent('teaching-sync-state',{detail:{state:'saved'}})));
     assert.equal(await remaining.innerText(),'4.5 节','saved lesson is charged only once');
     await page.locator('#fStatusGroup input[value="planned"]').check({force:true});
     assert.equal(await remaining.innerText(),'4.5 节','draft states do not count');
     await page.locator('#fStudentSearch').fill('余额乙');
     await page.locator('#fStudentOptions [data-stu-id="balance-b"]').click();
     assert.equal(await remaining.innerText(),'0 节','zero is not an unknown balance');
     await page.locator('#fStudentSearch').fill('余额丙');
     await page.locator('#fStudentOptions [data-stu-id="balance-c"]').click();
     assert.equal(await remaining.innerText(),'待初始化');
     await page.evaluate(()=>{document.querySelector('#fStudent').value='';document.querySelector('#fStudent').dispatchEvent(new Event('change',{bubbles:true}));});
     assert.equal(await remaining.innerText(),'—');
     await page.locator('#fCourseType [data-type="trial"]').click();
     assert.equal(await remaining.innerText(),'不适用');
     assert((await page.evaluate(()=>document.documentElement.scrollWidth))<=width+2);
     assert.deepEqual(errors,[]);
     assert.deepEqual(violations,[]);
     console.log('PASS course overview remaining '+width+'px');
     await page.close();
   }
 }finally{if(browser)await browser.close();server.kill('SIGTERM');}
})().catch(e=>{console.error(e);process.exitCode=1;});
