'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const base=process.env.WB_TEST_URL||'http://127.0.0.1:8772/';
const file={name:'mock.png',mimeType:'image/png',buffer:Buffer.from('mock')};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});
 try {for(const width of [1440,390]){
  const p=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
  await p.route('**/*',r=>r.request().method()==='GET'&&r.request().url().startsWith(base)?r.continue():r.abort());
  await p.goto(base);
  await p.evaluate(()=>{
   document.body.innerHTML='<main id="test" class="hw-detail"></main>';
   window.calls=[];window.TeachingDesktopHomework.scope=async()=> 'test';
   window.TeachingDesktopHomework.request=async a=>{
    calls.push(a.action);
    if(a.action!=='teacherCoursePlan') throw Error('Unexpected network write: '+a.action);
    return {plan:a.courseId==='cloud'?{revision:1,assignments:[{id:'cloud-draft',lifecycle:'draft'}]}:null};
   };
   window.key=id=>'gb_hw_editor_v1_test_'+id+'_new';
   window.openCourse=id=>TeachingHomeworkEditor.openEditor(document.querySelector('#test'),{id,studentId:'fixture',studentName:'模拟学员',date:'2026-12-11',instrument:'guitar'},null,()=>{});
   window.realOCR=window.TeachingHomeworkImage.recognize;
   window.TeachingHomeworkImage.recognize=async()=>new Promise(resolve=>{window.finish=()=>resolve({title:'作业示例',focus:'课堂重点示例',optional:['选练示例'],tasks:[{contentText:'模拟练习 <b>标签</b>',acceptanceCriteria:'标准示例'}]});});
  });
  const open=id=>p.evaluate(id=>openCourse(id),id);
  const title=p.locator('[name=title]');
  const task=p.locator('[data-task=contentText]');
  const button=p.getByRole('button',{name:'上传课后反馈图'});
  const chooser=async(f=file)=>{
   const ch=p.waitForEvent('filechooser',{timeout:3500});await button.click();await (await ch).setFiles(f);
  };
  const start=async()=>{
   await p.evaluate(()=>{window.finish=null;});
   await chooser();
   await p.waitForFunction(()=>!!window.finish);
  };
  const finish=()=>p.evaluate(()=>finish());
  const preview=()=>p.getByText('识别预览（未写入草稿）',{exact:true}).waitFor();

  await open('cleared');
  await title.fill('原有标题');
  await task.fill('原有任务');
  await title.fill('');
  await task.fill('');
  assert.ok(await p.evaluate(()=>localStorage.getItem(key('cleared'))));
  await open('cleared');
  await start();await finish();
  await p.locator('[data-message]').filter({hasText:'已填入本机草稿'}).waitFor();
  assert.equal(await title.inputValue(),'作业示例');
  assert.equal(await task.inputValue(),'模拟练习 <b>标签</b>');

  const saved=await p.evaluate(()=>localStorage.getItem(key('cleared')));
  await start();await finish();await preview();
  assert.equal(await p.evaluate(()=>localStorage.getItem(key('cleared'))),saved);
  assert.equal(await p.locator('details[open] ol b').count(),0);
  assert.equal(await p.locator('details[open] ol li').textContent(),'模拟练习 <b>标签</b>：标准示例');

  await open('hidden');
  await p.locator('.hw-advanced summary').click();
  await p.locator('[name=notes]').fill('仍要保留的备注');
  await p.locator('.hw-advanced summary').click();
  await start();await finish();await preview();
  assert.equal(await p.locator('[name=notes]').inputValue(),'仍要保留的备注');
  assert.equal(await title.inputValue(),'');

  await open('cloud');await start();await finish();await preview();
  assert.equal(await title.inputValue(),'');
  assert.equal(await p.evaluate(()=>localStorage.getItem(key('cloud'))),null);

  await open('race');await start();
  await p.evaluate(()=>localStorage.setItem(key('race'),'other tab'));
  await finish();await preview();
  assert.equal(await p.evaluate(()=>localStorage.getItem(key('race'))),'other tab');
  assert.equal(await title.inputValue(),'');

  await open('during');await start();await title.fill('识别中手写');await finish();await preview();
  assert.equal(await title.inputValue(),'识别中手写');
  assert.deepEqual(await p.evaluate(()=>[...new Set(calls)]),['teacherCoursePlan']);

  if(width===1440&&process.env.WB_RECAP_FIXTURE){
   await open('live-ocr');
   await p.evaluate(()=>{window.TeachingHomeworkImage.recognize=window.realOCR;});
   await chooser(process.env.WB_RECAP_FIXTURE);
   await p.locator('[data-message]').filter({hasText:'已填入本机草稿'}).waitFor({timeout:100000});
   const rows=await task.evaluateAll(xs=>xs.map(x=>x.value));
   const notes=await p.locator('[name=notes]').inputValue();
   assert.match(rows.join(' '),/手指独立|基本功/);
   assert.match(rows.join(' '),/雨中华尔兹/);
   assert.match(notes,/选练/);
   console.log('real PNG OCR', rows);
  }
  await p.close(); console.log(width+'px file picker, clear/reopen, preview and protection passed');
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
