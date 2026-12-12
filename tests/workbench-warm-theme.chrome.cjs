'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const root = path.resolve(__dirname, '..');
const baseline = path.resolve(process.argv[2] || root);
const previous = '20261212-workbench-settings-v1';
const current = '20261212-lesson-status-warm-v1';
const cssVersion = '20261212-lesson-status-warm-v1';
const paper = 'rgb(246, 239, 228)';
const surface = 'rgb(255, 251, 245)';
const primary = 'rgb(103, 70, 47)';
let serving = baseline;
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml'};
const server = http.createServer(async (req,res) => {
  const name = new URL(req.url,'http://localhost').pathname.slice(1) || 'index.html';
  const file = path.resolve(serving,name);
  if(!file.startsWith(serving + path.sep)){res.writeHead(404).end();return;}
  try {
    const data=await fs.readFile(file);
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(data);
  } catch {res.writeHead(404).end();}
});

async function fixture(page) {
  return page.evaluate(async () => {
    weekStart='2026-12-07';
    students.length=0; courses.length=0;
    students.push({id:'demo',name:'示例学员',status:'active'});
    for(const [i,status] of ['planned','done','absent'].entries()){
      courses.push({id:'demo'+i,studentId:'demo',date:'2026-12-09',start:'1'+(i+5)+':00',end:'1'+(i+5)+':50',status,courseType:'regular',homework:'《示例》分段练习 45–65 BPM',lessonContent:'注意节拍均匀'});
    }
    renderWeek();
    const style = (selector,p) => getComputedStyle(document.querySelector(selector))[p];
    const layout = selector => Array.from(document.querySelectorAll(selector),el=>[el.offsetWidth,el.offsetHeight]);
    const status = [':not(.done):not(.absent)','.done','.absent'].map(c=>style('.ccard'+c,'borderLeftColor'));
    const schedule={layout:layout('.weekgrid,.ccard'),bg:style('.schedule-panel','backgroundColor'),status};
    openLessonShare('demo1',true);
    const img=document.querySelector('#lessonShareImage');
    await img.decode();
    const share={layout:layout('.lesson-share-sheet,#lessonShareSave'),bg:style('.lesson-share-sheet','backgroundColor'),btn:style('#lessonShareSave','backgroundColor'),image:img.src};
    document.querySelector('#lessonShareModal').hidden=true;
    renderEdit();
    document.querySelector('#view-week').hidden=true;
    document.querySelector('#view-edit').hidden=false;
    const student={layout:layout('.stu-table,.stu-row'),btn:style('#addStudent','backgroundColor'),bg:style('.student-panel','backgroundColor')};
    const header={body:style('body','backgroundColor'),nav:style('.sidebar','backgroundColor')};
    return {schedule,share,student,header,overflow:document.documentElement.scrollWidth>innerWidth};
  });
}
async function waitForWorker(page, version) {
  await page.waitForFunction(v=>navigator.serviceWorker.controller?.scriptURL.endsWith('?v='+v),version,{timeout:20000});
}
async function openContext(browser,url, width,worker) {
  const context=await browser.newContext({viewport:{width,height:850},serviceWorkers:worker?'allow':'block'});
  await context.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
  return context;
}
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port+'/';
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
  try{
    for(const width of [1440,390,320]) {
      serving=baseline;
      const ctx=await openContext(browser,url,width,false), page=await ctx.newPage();
      await page.goto(url);
      const before=await fixture(page);
      serving=root;
      await page.goto(url+'?test='+width);
      const after=await fixture(page);
      assert.equal(after.header.body,paper);
      assert.equal(after.header.nav,'rgb(241, 232, 218)');
      assert.equal(after.schedule.bg,surface);
      assert.deepEqual(after.schedule.status,['rgb(161, 103, 70)','rgb(109, 116, 85)','rgb(140, 124, 110)']);
      assert.equal(after.share.bg,paper);
      assert.equal(after.share.btn,primary);
      assert.equal(after.student.btn,primary);
      assert.equal(after.student.bg,surface);
      assert.equal(after.overflow,false);
      if(baseline!==root){
        assert.equal(after.share.image,before.share.image,'export bytes changed');
        for(const k of ['schedule','share','student']) assert.deepEqual(after[k].layout,before[k].layout,k+' layout changed');
      }
      await ctx.close();
      console.log('PASS '+width+'px: schedule statuses, share, student management, same layout and PNG');
    }
    serving=baseline;
    const ctx=await openContext(browser,url,1440,true), page=await ctx.newPage();
    await page.goto(url);
    await waitForWorker(page,baseline===root?current:previous);
    await page.evaluate(()=>localStorage.setItem('warm-theme-test-marker','preserved'));
    serving=root;
    await page.reload();
    await waitForWorker(page,current);
    await page.waitForFunction(v=>caches.match(new URL('./theme-warm.css?v='+v,location.href)).then(Boolean),cssVersion);
    await ctx.setOffline(true);
    await page.reload();
    assert.equal(await page.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor),paper);
    assert.equal(await page.evaluate(()=>localStorage.getItem('warm-theme-test-marker')),'preserved');
    await ctx.close();
    console.log('PASS existing PWA worker update, cached theme, offline reopening, storage preserved');
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
