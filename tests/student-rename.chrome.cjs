'use strict';
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const core=require('../teaching-core');
const url='http://127.0.0.1:8784/';
const server=spawn('python3',['-m','http.server','8784','--bind','127.0.0.1'],{cwd:require('node:path').resolve(__dirname,'..'),stdio:'ignore'});
(async()=>{
 let browser;
 try{
  for(let n=0;n<40;n++){try{if((await fetch(url)).ok)break;}catch{} await new Promise(r=>setTimeout(r,100));}
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});
  for(const width of [1440,390]){
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   const student={id:'s-fixture',name:'原姓名',color:'#705847',level:'指弹吉他',studentBinding:'binding-unchanged',stuStatus:'active',lessonAccount:{asOf:'2026-11-01',opening:6,entries:[]}};
   const other={id:'s-other',name:'另一位学员',color:'#705847'};
   const course={id:'c-one',studentId:student.id,date:'2026-12-12',start:'10:00',end:'10:50',status:'done',instrument:'guitar',homework:'练习内容保持不变'};
   const base={students:[student,other],courses:[course],extraIncome:[]}, versions={};
   versions['students_s-fixture']=1;versions['courses_c-one']=1;
   let snapshot={data:core.clone(base),versions,revision:1};
   const writes=[],errors=[];
   await ctx.addInitScript(({base,endpoint,versions})=>{
     if(location.origin!==new URL(endpoint).origin||sessionStorage.getItem('fixture-boot'))return;
     sessionStorage.setItem('fixture-boot','1');
     localStorage.setItem('wb_guitar_students',JSON.stringify(base.students));
     localStorage.setItem('wb_guitar_courses',JSON.stringify(base.courses));
     localStorage.setItem('gb_teaching_connection',JSON.stringify({endpoint,token:'synthetic'}));
     localStorage.setItem('gb_teaching_sync_v1',JSON.stringify({base,data:base,versions,revision:1}));
   },{base,endpoint:url+'mock',versions});
   await ctx.route('**/*',r=>{
    const request=r.request();
    if(request.url()===url+'mock'){
      const p=request.postDataJSON();
      if(p.action==='push'){writes.push(...p.operations);snapshot=core.apply(snapshot,p.operations);}
      if(['pull','push'].includes(p.action))return r.fulfill({json:{ok:true,...snapshot}});
      if(request.method()!=='POST')return r.abort();
      if(p.action==='status')return r.fulfill({json:{ok:true,workspaceId:'w-fixture',authorized:true}});
      throw Error('Unexpected action: '+p.action);
    }
    return request.url().startsWith(url)&&request.method()==='GET'?r.continue():r.abort();
   });
   const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
   await p.goto(url);
   await p.waitForFunction(()=>TeachingDesktopHomework.ready());
   const edit=()=>p.locator('.nav-item[data-tab=edit]').first().evaluate(e=>e.click());
   await edit();
   await p.locator('[data-stu-view="s-fixture"]').first().click();
   let panel=p.locator('#balanceDetail');await panel.getByText('修改名称',{exact:true}).click();
   const dialog=p.getByRole('dialog',{name:'修改学员名称'});
   const input=dialog.getByRole('textbox',{name:'学员名称'});
   assert.equal(await input.inputValue(),'原姓名');
   await input.fill('   ');await dialog.getByRole('button',{name:'保存名称'}).click();
   assert.match(await dialog.getByRole('alert').innerText(),/请输入学员名称/);
   await input.fill('取消不可保存');await dialog.getByRole('button',{name:'取消'}).click();
   assert.equal(writes.length,0);
   await panel.getByText('修改名称',{exact:true}).click();
   await input.fill('  新名字 <A>  ');
   await input.press('Enter');
   await dialog.waitFor({state:'hidden'});
   await panel.getByRole('heading',{name:'新名字 <A>'}).waitFor();
   await p.waitForFunction(()=>TeachingDesktopHomework.ready());
   assert.equal(await p.locator('[data-stu-view="s-fixture"]').first().innerText(),'新名字 <A>');
   assert.deepEqual(writes,[{kind:'students',id:'s-fixture',version:1,data:{...student,name:'新名字 <A>'}}]);
   assert.deepEqual(snapshot.data.courses,[course]);
   assert.deepEqual(snapshot.data.students.find(s=>s.id==='s-other'),other);
   await p.reload();await edit();
   await p.locator('[data-stu-view="s-fixture"]').first().click();
   await panel.getByRole('heading',{name:'新名字 <A>'}).waitFor();
   await panel.getByText('修改名称',{exact:true}).click();
   await p.evaluate(()=>{students.find(s=>s.id==='s-fixture').name='并发更新的名字';});
   await input.fill('不能覆盖的旧编辑');await dialog.getByRole('button',{name:'保存名称'}).click();
   assert.match(await dialog.getByRole('alert').innerText(),/已在另一处更新/);
   await input.press('Escape');await dialog.waitFor({state:'hidden'});
   assert.equal(writes.length,1);assert.deepEqual(errors,[]);
   console.log('PASS',width,'px direct rename, validation, cancel, one versioned mock write, persistence, stale-name guard');
   await ctx.close();
  }
 }finally{if(browser)await browser.close();server.kill('SIGTERM');}
})().catch(e=>{console.error(e);process.exitCode=1});
