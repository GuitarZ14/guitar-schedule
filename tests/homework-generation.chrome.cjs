'use strict';
const { chromium }=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
  try{
    for(const width of [1440,390]){
      const p=await browser.newPage({viewport:{width,height:940},serviceWorkers:'block'});
      await p.route('**/*',r=>r.request().method()==='GET'&&r.request().url().startsWith('http://127.0.0.1:8769/')?r.continue():r.abort());
      await p.goto('http://127.0.0.1:8769/');
      await p.evaluate(()=>{
        document.body.innerHTML='<main class="hw-detail" id="test"></main>';
        window.calls=[];window.TeachingDesktopHomework.scope=async()=> 'test';
        window.TeachingDesktopHomework.request=async data=>{
          calls.push(data);
          if(data.action==='teacherCoursePlan')return {plan:null};
          if(data.action==='saveMixedDraft'||data.action==='publishMixed')return {revision:1};
          throw Error(data.action);
        };
        window.openCourse=id=>TeachingHomeworkEditor.openEditor(document.querySelector('#test'),{id,studentId:'test-student',studentName:'模拟学员',date:'2026-12-09',instrument:'guitar'},null,()=>{});
      });
      await p.evaluate(()=>openCourse('fixture'));
      const button=p.getByRole('button',{name:'上传课后反馈图'});
      assert.equal(await button.count(),1);
      const picker=p.locator('input[type=file][accept^="image/"]');
      if(process.env.PRIVATE_TEST_RECAP && width===1440){
        await picker.setInputFiles(process.env.PRIVATE_TEST_RECAP);
        await p.waitForFunction(()=> Array.from(document.querySelectorAll('[role=status]')).some(n=>/已填入本机草稿|没能完整识别|不够清晰|超时|识别组件|失败/.test(n.textContent)),null,{timeout:110000});
        const task=await p.locator('[data-task=contentText]').evaluateAll(xs=>xs.map(x=>x.value));
        const focus=await p.locator('[name=notes]').inputValue();
        assert.equal(task.length,4);
        assert.deepEqual(task,['前奏 / 间奏','主歌一','主歌二','指板探索']);
        const criteria=await p.locator('[data-task=acceptanceCriteria]').evaluateAll(xs=>xs.map(x=>x.value));
        assert.deepEqual(criteria,['边弹边唱唱名','先弹准附点，再弹唱','护住琴弦，只练右手','全关全对，再提速']);
        assert.match(focus,/主歌一：附点八分/);
        assert.match(focus,/主歌二：左手护弦/);
        assert.deepEqual(await p.evaluate(()=>calls.map(r=>r.action)),['teacherCoursePlan']);
        await p.evaluate(()=>openCourse('safe'));
      }
      await p.evaluate(()=>{window.TeachingHomeworkImage.recognize=async()=>new Promise(resolve=>{window.finish=()=>resolve({title:'本周作业',focus:'重点',tasks:[{contentText:'前奏',acceptanceCriteria:'拍点稳定'},{contentText:'主歌',acceptanceCriteria:'不漏拍'}]});});});
      const load=async()=>{
        await p.evaluate(()=>{window.finish=null;});
        await picker.setInputFiles({name:'fake.png',mimeType:'image/png',buffer:Buffer.from('mock')});
        await p.waitForFunction(()=>Boolean(window.finish));
      };
      await load();await p.evaluate(()=>finish());
      await p.locator('[data-message]').filter({hasText:'已填入本机草稿'}).waitFor();
      assert.equal(await p.locator('[name=title]').inputValue(),'本周作业');
      assert.equal(await p.locator('[name=notes]').inputValue(),'课堂重点\n重点');
      assert.deepEqual(await p.locator('[data-task=contentText]').evaluateAll(xs=>xs.map(x=>x.value)),['前奏','主歌']);
      await button.click();await p.getByText('已有作业草稿，请继续编辑原草稿。',{exact:true}).waitFor();
      await p.locator('[data-save]').click();
      await p.waitForFunction(()=>calls.some(r=>r.action==='saveMixedDraft'));
      const saves=await p.evaluate(()=>calls.filter(r=>r.action==='saveMixedDraft'||r.action==='publishMixed'));
      assert.deepEqual(saves.map(r=>r.action),['saveMixedDraft']);
      assert.equal(saves[0].assignment.notes,'课堂重点\n重点');
      assert(saves[0].assignment.tasks.length===2);
      await p.evaluate(()=>openCourse('changed'));await load();
      await p.locator('[name=title]').fill('手写作业');await p.evaluate(()=>finish());
      await p.getByText('作业表单已修改，已保留当前内容。',{exact:true}).waitFor();
      assert.equal(await p.locator('[name=title]').inputValue(),'手写作业');
      await p.evaluate(()=>openCourse('left'));await load();
      await p.evaluate(()=>openCourse('other'));await p.evaluate(()=>finish());
      assert.equal(await p.locator('[name=title]').inputValue(),'');
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await p.close();console.log(width+'px PASS');
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
