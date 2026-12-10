'use strict';
const {spawn}=require('node:child_process');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
(async()=>{
 const port=8799, src='http://127.0.0.1:'+port+'/';
 const server=spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:require('node:path').resolve(__dirname,'..'),stdio:'ignore'});
 let browser;
 try{
  for(let i=0;i<40;i++){try{if((await fetch(src)).ok)break;}catch{} await new Promise(r=>setTimeout(r,100));}
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});
  for(const width of [1440,390]){
   const p=await browser.newPage({viewport:{width,height:800},acceptDownloads:true,serviceWorkers:'block'});
   await p.route('**/*',route=>route.request().url().startsWith(src)?route.continue():route.abort());
   await p.addInitScript(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}));
   await p.goto(src,{waitUntil:'domcontentloaded'});
   const result=await p.evaluate(()=>{
    const homework='12.10：\n1️⃣左手：2、3指上下行练习，20bpm–40bpm\n2️⃣右手：2、3弦交替拨弦\n12.11:\n①左手：3、4指上下行练习，20–40 BPM\n②右手：3、4弦交替拨弦\n12.12:\n1、左手：1、2、3、4指上下行组合练习，30bpm–40bpm\n2、右手：4、5弦交替拨弦';
    students.push({id:'preview-student',name:'示例学员'});
    courses.push({id:'preview-test',studentId:'preview-student',courseType:'regular',date:'2026-12-09',start:'17:50',end:'18:40',status:'done',homework,lessonContent:'1、左手姿势以及按弦细节调整\n2、右手节奏讲解',note:'不应出图'});
    const undated='《示例一》整首背谱 45bpm–65bpm\n《示例一》间奏单独练习 40BPM—65BPM\n《示例二》跟伴奏复习 原速\n右手 用较长的练习描述测试换行。先单独熟悉两个节奏，再连接到前后两个短乐句，结束时保持最后两个音清楚。 60 BPM';
    students.push({id:'undated-student',name:'另一位学员'});
    courses.push({id:'undated-test',studentId:'undated-student',courseType:'regular',date:'2026-12-10',start:'16:20',end:'17:10',status:'done',homework:undated,lessonContent:'节拍和力度',note:'不应出图'});
    const scope=lessonShareSections(homework,'2026-12-09');
    const fallback=lessonShareSections('先复习。\n3.35: 这不是日期\n再练八小节','2026-12-09');
    const roll=lessonShareSections('1月2日：前八小节','2026-12-30');
    const other=lessonShareSections(undated,'2026-12-10');
    const edge=lessonShareSections('复习 90–50 BPM\n第三遍听 30 BPM 的示范\n12.11：','2026-12-10');
    const captured=[], speeds=[];
    const original=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(t,...args){captured.push(String(t));if(/^[0-9].* BPM$/.test(t))speeds.push({x:args[0],align:this.textAlign});if(args[0]===112)captured.push('unexpected-exercise-number');return original.call(this,t,...args);};
    openLessonShare('preview-test',true);
    CanvasRenderingContext2D.prototype.fillText=original;
    return {scope,fallback,roll,other,edge,captured,speeds};
   });
   assert.deepEqual(result.scope.map(x=>x.date),['12.10','12.11','12.12']);
   assert.deepEqual(result.scope.map(x=>x.rows.map(y=>y.hand)),[['左手','右手'],['左手','右手'],['左手','右手']]);
   assert.deepEqual(result.scope.flatMap(x=>x.rows.map(y=>y.tempo)).filter(Boolean),['20–40 BPM','20–40 BPM','30–40 BPM']);
   assert.equal(result.fallback[0].rows[1].text,'3.35: 这不是日期');
   assert.equal(result.roll[0].weekday,'周六');
   assert.equal(result.other.length,1);
   assert.equal(result.other[0].date,'');
   assert.deepEqual(result.other[0].rows.map(r=>r.tempo),['45–65 BPM','40–65 BPM','原速','60 BPM']);
   assert.equal(result.other[0].rows[1].text,'《示例一》间奏单独练习');
   assert.equal(result.other[0].rows[3].hand,'右手');
   assert.deepEqual(result.edge.map(b=>b.rows.map(r=>r.tempo)),[['','']]);
   assert.deepEqual(result.captured.slice(-5),['上课重点','1','左手姿势以及按弦细节调整','2','右手节奏讲解']);
   assert(!result.captured.includes('不应出图'));
   assert.equal(result.captured[0],'张老师吉他课');
   assert(result.captured.includes('课后作业'));
   assert(!result.captured.includes('unexpected-exercise-number'),'dated cards keep their date instead of per-row serials');
   assert.equal(result.speeds.length,3);
   assert(result.speeds.every(s=>s.align==='center'&&s.x===result.speeds[0].x),'BPM labels share a centered column');
   await p.waitForFunction(()=>document.querySelector('#lessonShareImage').naturalWidth===1520);
   const visible=await p.locator('#lessonShareSave').evaluate(x=>x.getBoundingClientRect().bottom<=innerHeight);
   assert(visible,'save link must be visible without scrolling');
   const original=await p.locator('#lessonShareImage').getAttribute('src');
   const topPixel=await p.locator('#lessonShareImage').evaluate(img=>{
    const canvas=document.createElement('canvas');canvas.width=1;canvas.height=1;
    const ctx=canvas.getContext('2d');ctx.drawImage(img,5,5,1,1,0,0,1,1);
    return Array.from(ctx.getImageData(0,0,1,1).data);
   });
   assert.deepEqual(topPixel,[248,250,247,255],'top is the paper background, not a colored stripe');
   const ready=p.waitForEvent('download');
   await p.locator('#lessonShareSave').click();
   const download=await ready;
   assert.match(download.suggestedFilename(),/作业总结\.png$/);
   const data=await fs.readFile(await download.path());
   assert(data.equals(Buffer.from(original.split(',')[1],'base64')),'preview and downloaded PNG must be byte-identical');
   if(width===1440&&process.env.LESSON_RECAP_TEST_OUTPUT)await fs.writeFile(process.env.LESSON_RECAP_TEST_OUTPUT,data);
   const undatedDraw=await p.evaluate(()=>{
    const seen=[];
    const original=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(t,x,y,...args){seen.push({t:String(t),x,y,align:this.textAlign});return original.call(this,t,x,y,...args);};
    try{openLessonShare('undated-test',true);}finally{CanvasRenderingContext2D.prototype.fillText=original;}
    return seen;
   });
   assert.deepEqual(undatedDraw.slice(0,2).map(x=>x.t),['张老师吉他课','课后练习']);
   assert(undatedDraw.some(x=>x.t==='课后作业'));
   assert(!undatedDraw.some(x=>x.t==='本次'));
   const exerciseNumbers=undatedDraw.filter(x=>x.x===112&&x.align==='center');
   assert.deepEqual(exerciseNumbers.map(x=>x.t),['1','2','3','4']);
   assert.deepEqual(exerciseNumbers.map(x=>x.y),undatedDraw.filter(x=>['《示例一》整首背谱','《示例一》间奏单独练习','《示例二》跟伴奏复习','右手'].includes(x.t)).map(x=>x.y));
   assert(undatedDraw.some(x=>x.t==='《示例一》整首背谱'&&x.x===199),'undated uses the same inset as dated body text');
   assert(!undatedDraw.some(x=>x.t==='12.10'||x.t==='周四'),'undated work never receives invented dates');
   assert(!undatedDraw.some(x=>x.t==='不应出图'));
   const otherSpeeds=undatedDraw.filter(x=>x.t==='原速'||/^[0-9].* BPM$/.test(x.t));
   assert.equal(otherSpeeds.length,4);
   assert(otherSpeeds.every(s=>s.align==='center'&&s.x===result.speeds[0].x),'one badge column for both formats even with wrapped rows');
   await p.waitForFunction(()=>document.querySelector('#lessonShareImage').complete&&document.querySelector('#lessonShareImage').naturalWidth===1520);
   const second=await p.locator('#lessonShareImage').getAttribute('src');
   assert.notEqual(second,original);
   const secondReady=p.waitForEvent('download');
   await p.locator('#lessonShareSave').click();
   const secondDownload=await secondReady;
   const secondData=await fs.readFile(await secondDownload.path());
   assert(secondData.equals(Buffer.from(second.split(',')[1],'base64')),"switching students must export the current preview, not the prior student's data");
   if(width===1440&&process.env.LESSON_RECAP_PLAIN_OUTPUT)await fs.writeFile(process.env.LESSON_RECAP_PLAIN_OUTPUT,secondData);
   await p.close();
   console.log('PASS',width,'px dated and undated share, aligned badges, student switch, identical exports');
  }
 }finally{if(browser)await browser.close();server.kill('SIGTERM');}
})().catch(e=>{console.error(e);process.exitCode=1;});
