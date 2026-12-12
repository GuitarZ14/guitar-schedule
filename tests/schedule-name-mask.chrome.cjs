'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const root=path.resolve(__dirname,'..');
const baseline=process.argv[2]?path.resolve(process.argv[2]):null;
let serving=baseline||root;
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{
  const file=path.resolve(serving,new URL(req.url,'http://localhost').pathname.slice(1)||'index.html');
  if(!file.startsWith(serving+path.sep)) return res.writeHead(404).end();
  try{res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(await fs.readFile(file));}
  catch{res.end();}
});
const old='20261212-schedule-name-mask-v1',version='20261212-schedule-privacy-v2';
const worker=(page,v)=>page.waitForFunction(v=>navigator.serviceWorker.controller?.scriptURL.endsWith('?v='+v),v,{timeout:22000});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url='http://127.0.0.1:'+server.address().port+'/';
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
  try{
    if(baseline){
      const ctx=await browser.newContext(), page=await ctx.newPage();
      await ctx.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
      await page.goto(url);await worker(page,old);
      serving=root;
      await page.reload();await worker(page,version);
      await page.waitForFunction(v=>caches.match(new URL('./theme-warm.css?v='+v,location.href)).then(Boolean),version);
      await ctx.setOffline(true);await page.reload();
      assert.equal(await page.locator('#scheduleNameMask').textContent(),'隐藏姓名和重点');
      await ctx.close();
      console.log('PASS: existing PWA upgrades and new button works offline');
    }
    serving=root;
    for(const width of [1440,390,320]){
      const ctx=await browser.newContext({viewport:{width,height:920},serviceWorkers:'block'});
      await ctx.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
      const page=await ctx.newPage();await page.goto(url);
      const initial=await page.evaluate(()=>{
        const date=todayStr();
        const ss=[{id:'mock1',name:'张三',status:'active'},{id:'mock2',name:'李晓月',status:'active'},{id:'mock3',name:'单',status:'active'}];
        const row=(id,studentId,status,extra={})=>({id,studentId,status,date,start:'00:00',end:'00:01',...extra});
        const cs=[row('plan','mock1','planned',{lessonContent:'慢练前奏'}),row('cancel','mock2','cancelled'),row('hidden','mock2','planned',{hiddenFromSchedule:true}),row('done','mock2','done',{song:'验证旧曲名',focus:'验证旧重点'}),row('past','mock1','planned',{date:ymd(addDays(parseYMD(date),-1)),lessonContent:'验证往期重点'}),row('single','mock3','absent'),row('trial','','planned',{isTrial:true,trialName:'周同学'})];
        students=ss;courses=cs;localStorage.setItem(STORE.students,JSON.stringify(ss));localStorage.setItem(STORE.courses,JSON.stringify(cs));render();
        return [localStorage.getItem(STORE.students),localStorage.getItem(STORE.courses)];
      });
      const btn=page.locator('#scheduleNameMask'), card=page.locator('[data-edit="plan"] .cn');
      assert.equal((await card.textContent()).trim(),'张三');
      const summaries='#view-week, #todayBar, #pendingBar';
      assert.match(await page.locator('[data-edit="plan"] .cc').textContent(),/慢练前奏/);
      assert.match(await page.locator('#todayBar').textContent(),/慢练前奏/);
      assert.match(await page.locator('#pendingBar').textContent(),/慢练前奏/);
      await btn.click();
      assert.doesNotMatch((await page.locator(summaries).allInnerTexts()).join(' '),/慢练前奏|验证旧曲名|验证旧重点|验证往期重点/);
      assert.doesNotMatch((await page.locator(summaries).evaluateAll(nodes=>nodes.map(n=>n.outerHTML))).join(' '),/慢练前奏|验证旧曲名|验证旧重点|验证往期重点/);
      assert.equal(await page.locator('[data-edit="plan"] .cc, #todayBar .tf-course').count(),0);
      assert.equal(await btn.textContent(),'显示姓名和重点');
      assert.equal(await btn.getAttribute('aria-pressed'),'true');
      assert.equal((await card.textContent()).trim(),'张*');
      assert.match(await page.locator('[data-edit="plan"]').getAttribute('aria-label'),/张\*/);
      assert.match(await page.locator('#pendingBar').textContent(),/张\*/);
      assert.match(await page.locator('#todayBar').textContent(),/张\*/);
      assert.match(await page.locator('[data-open-cancelled="cancel"]').textContent(),/李\*/);
      assert.match(await page.locator('[data-open-hidden="hidden"]').textContent(),/李\*/);
      assert.equal(await page.locator('#filterStudent option[value=mock1]').textContent(),'张*');
      assert.match(await page.locator('[data-edit="trial"] .cn').textContent(),/周\*/);
      assert.equal((await page.locator('[data-edit="single"] .cn').textContent()).trim(),'*');
      assert.doesNotMatch(await page.locator('#view-week, #todayBar,#pendingBar,#filterStudent').allTextContents().then(x=>x.join('\n')),/张三|李晓月|周同学/);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      if(process.env.PREVIEW && width===1440) await page.locator('.schedule-panel').screenshot({path:process.env.PREVIEW});
      await page.locator('#viewToggle [data-mode=month]').evaluate(b=>b.click());
      assert.equal(await page.locator('[data-edit="plan"] .month-name').textContent(),'张*');
      await page.reload();
      assert.equal(await btn.getAttribute('aria-pressed'),'true');
      await btn.click();
      assert.equal((await card.textContent()).trim(),'张三');
      assert.match(await page.locator('[data-edit="plan"] .cc').textContent(),/慢练前奏/);
      assert.match(await page.locator('#pendingBar').textContent(),/验证往期重点/);
      const saved=await page.evaluate(()=>[localStorage.getItem(STORE.students),localStorage.getItem(STORE.courses)]);
      // init may normalize persisted UI color tags; toggling never writes names or course data.
      assert.deepEqual(saved.map(JSON.parse).map(rows=>rows.map(({color,...r})=>r)),initial.map(JSON.parse).map(rows=>rows.map(({color,...r})=>r)));
      await ctx.close();
      console.log('PASS '+width+'px: mask/unmask, monthly/weekly, pending, cancelled, trial, filter, no storage change');
    }
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
