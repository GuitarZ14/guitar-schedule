/* GuitarBuddy 课程作业：查询所有课程的作业索引，不以最近 28 节课程代替全量作业。 */
(function () {
  'use strict';
  let page = 0, generation = 0, detailGeneration = 0, active = false;
  const limit=28;
  const escape=value=>String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const stateLabel=a=>a.lifecycle==='published'?'已发布':a.lifecycle==='draft'?'草稿':a.lifecycle==='withdrawn'?'已撤回':'待核对';
  function render(root, allCourses, students) {
    if (!root || (active && !root.hidden)) return;
    active=true; page=0;
    const source=window.TeachingHomeworkIndex.eligible(allCourses);
    const names=new Map(students.map(s=>[s.id,s.name]));
    const own=++generation;
    root.innerHTML='<div class="hw-toolbar"><nav class="hw-tabs" aria-label="作业视图"><button type="button" data-tab="courses" aria-pressed="true">按课程管理</button><button type="button" data-tab="all" aria-pressed="false">全部作业</button><button type="button" data-tab="anomalies" aria-pressed="false">异常记录</button></nav><div><input type="search" data-search placeholder="搜索学员、日期或作业" aria-label="搜索学员、日期或作业"><button type="button" data-refresh>刷新</button></div></div>'+
      '<div class="hw-status" data-status aria-live="polite">准备读取课程作业…</div><button type="button" data-retry-index hidden>重试未读取的课程</button><div data-course-view class="hw-course-layout"><section class="hw-course-panel"><div class="hw-course-heading"><h3>快速选课</h3><select data-range aria-label="课程范围"><option value="recent">近期课程</option><option value="all">全部课程</option></select></div><input type="search" data-course-search placeholder="搜索学员姓名或课程日期" aria-label="搜索学员姓名或课程日期"><label class="hw-date">课程日期 <input type="date" data-date></label><div data-courses class="hw-course-scroll"></div><div class="hw-pages"><span data-course-page></span></div></section><section class="hw-detail" data-course-detail>选择一节课程查看作业</section></div>'+
      '<div data-all-view hidden><label class="hw-assignment-filter">作业状态 <select data-lifecycle-filter><option value="all">全部状态</option><option value="published">已发布</option><option value="draft">草稿</option><option value="withdrawn">已撤回</option><option value="history">历史或待核对</option></select></label><div class="hw-progress-filters" role="group" aria-label="筛选验收进度"><button type="button" data-progress-filter="all" aria-pressed="true">全部</button><button type="button" data-progress-filter="pending" aria-pressed="false">待验收</button><button type="button" data-progress-filter="revision" aria-pressed="false">需加强</button><button type="button" data-progress-filter="partial" aria-pressed="false">部分通过</button><button type="button" data-progress-filter="complete" aria-pressed="false">全部通过</button></div><div class="hw-layout"><div class="hw-list" aria-label="学员作业列表">正在读取作业…</div><aside class="hw-detail" data-all-detail>选择一条作业查看详情</aside></div><div class="hw-pages"><button type="button" data-prev>上一页</button><span data-page>第 1 页</span><button type="button" data-next>下一页</button></div></div><div class="hw-detail" data-anomalies hidden>异常记录请前往 GuitarBuddy 小程序的「教师小天地 → 异常记录」查看。</div>';
    const list=root.querySelector('.hw-list'),detail=root.querySelector('[data-all-detail]');
    const courseDetail=root.querySelector('[data-course-detail]');
    const retryIndex=root.querySelector('[data-retry-index]');
    const studentByCourse=new Map(source.map(course=>[String(course.id),String(course.studentId||'')]));
    let indexResult=null, scanning=false;
    const status=root.querySelector('[data-status]'),search=root.querySelector('[data-search]');
    const prev=root.querySelector('[data-prev]'),next=root.querySelector('[data-next]');
    const showPage=root.querySelector('[data-page]');
    let rows=[],checked=0,total=source.length,errors=0,complete=false,query='',progressFilter='all',lifecycleFilter='all',courseQuery='',selected=null,tab='courses';
    const alive=()=>own===generation&&active&&!root.hidden;
    const inline=window.TeachingHomeworkInline.create({api:window.TeachingDesktopHomework,writerOptions:{storage:localStorage,id:()=>crypto.randomUUID()},names,alive,onOpen:openRow,onChanged:updateConfirmed,reviewProgress:row=>window.TeachingHomeworkIndex.reviewProgress(row)});
    const refresh=()=>{active=false;render(root,allCourses,students);};
    root.querySelector('[data-refresh]').onclick=refresh;
    function updateConfirmed({courseId,assignmentId,taskId,taskVersion,result}) {
      const row=rows.find(r=>r.course.id===courseId&&r.assignment?.id===assignmentId);
      if(row)row.tasks=row.tasks.map(t=>t.id===taskId&&t.version===taskVersion?{...t,status:result}:t);
    }
    function courseRows() {
      const range=root.querySelector('[data-range]').value,date=root.querySelector('[data-date]').value;
      const now=new Date(),today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
      const filtered=window.TeachingHomeworkIndex.quickCourses(source,names,{range,date,today,query:courseQuery,rows,complete:complete&&!errors&&!rows.some(r=>r.error)});
      root.querySelector('[data-course-page]').textContent='共 '+filtered.length+' 节课程';
      const slot=root.querySelector('[data-courses]'),slice=filtered;
      slot.innerHTML=slice.length?slice.map((c,i)=>'<button type="button" class="hw-course-item'+(selected&&selected.id===c.id?' selected':'')+'" data-course-index="'+i+'"><strong>'+escape(names.get(c.studentId)||'学员待核对')+'</strong><span>'+escape(c.date)+' '+escape(c.start||'')+'</span></button>').join(''):'<p class="hw-empty">没有匹配的课程，可切换全部课程或调整筛选。</p>';
      slot.querySelectorAll('[data-course-index]').forEach(button=>button.onclick=()=>{detailGeneration++;selected=slice[Number(button.dataset.courseIndex)];courseRows();showCourse();});
    }
    async function showCourse() {
      if(!selected)return;
      const course={...selected,studentName:names.get(selected.studentId)||'学员待核对'};
      const requestId=++detailGeneration;
      courseDetail.innerHTML='<div class="hw-course-heading"><div><h3>'+escape(course.studentName)+'</h3><p>'+escape(course.date)+' '+escape(course.start||'')+'</p><p>课程内容：'+escape(course.lessonContent||'暂无课程内容')+'</p></div></div><p>正在核对本课作业…</p>';
      let matches;
      try {
        const response=await window.TeachingDesktopHomework.request({action:'teacherCoursePlan',courseId:course.id});
        if(!alive()||requestId!==detailGeneration)return;
        if(!response || !Object.prototype.hasOwnProperty.call(response,'plan'))throw new Error('课程作业状态缺失');
        matches=window.TeachingHomeworkIndex.extract([course],{courses:[{courseId:course.id,plan:response.plan}]});
      } catch(e) {if(alive()&&requestId===detailGeneration)courseDetail.insertAdjacentHTML('beforeend','<p class="hw-warning">读取失败：'+escape(e.message)+'。请刷新后核对，避免重复布置。</p>');return;}

      const published=matches.filter(r=>r.assignment&&r.assignment.lifecycle==='published');
      const tasks=published.flatMap(r=>r.tasks||[]),approved=tasks.filter(t=>t.status==='approved').length;
      const summary=!matches.some(r=>r.error)?'<div class="hw-summary"><div><span>本课作业</span><strong>'+matches.filter(r=>r.assignment).length+' 份</strong></div><div><span>已通过</span><strong>'+approved+' / '+tasks.length+' 项</strong></div><div><span>尚未通过</span><strong>'+(tasks.length-approved)+' 项</strong></div></div>':'<p class="hw-summary-note">查询尚未完整，统计暂不可用</p>';
      courseDetail.innerHTML='<div class="hw-course-heading"><div><h3>'+escape(course.studentName)+'</h3><p>'+escape(course.date)+' '+escape(course.start||'')+'</p><p>课程内容：'+escape(course.lessonContent||'暂无课程内容')+'</p></div>'+(!matches.some(r=>r.error)?'<button type="button" class="primary" data-create>'+(matches.some(r=>r.assignment)?'再布置一份':'布置作业')+'</button>':'')+'</div>'+summary+'<h4>本课作业</h4><div data-course-assignments></div><div data-course-editor></div>';
      const assignments=courseDetail.querySelector('[data-course-assignments]'), editor=courseDetail.querySelector('[data-course-editor]');
      assignments.innerHTML=matches.length?matches.map((r,i)=>{const passed=(r.tasks||[]).filter(t=>t.status==='approved').length;return '<div class="hw-assignment"><div><strong>'+escape(r.assignment?r.assignment.title:r.error)+'</strong><p>'+escape(r.assignment?stateLabel(r.assignment):'待核对')+(r.assignment&&r.assignment.lifecycle==='published'?' · 已通过 '+passed+' / '+r.tasks.length:'')+'</p></div>'+(r.assignment?'<button type="button" data-open="'+i+'">'+(r.assignment.lifecycle==='draft'?'编辑':'查看')+'</button>':'')+'</div>';}).join(''):'<p>本课暂无作业</p>';
      const create=courseDetail.querySelector('[data-create]');if(create)create.onclick=()=>window.TeachingHomeworkEditor.openEditor(editor,course,null,refresh);
      assignments.querySelectorAll('[data-open]').forEach(button=>button.onclick=async()=>{
        const row=matches[Number(button.dataset.open)],requestId=++detailGeneration;
        const open=async()=>{try{editor.textContent='正在读取作业详情…';const response=await window.TeachingDesktopHomework.request({action:'teacherCoursePlan',courseId:course.id});if(!alive()||requestId!==detailGeneration)return;const plan=response.plan,assignment=plan&&Array.isArray(plan.assignments)&&plan.assignments.find(a=>a.id===row.assignment.id);if(!assignment)throw new Error('作业已变化，请刷新列表');if(assignment.lifecycle==='draft')await window.TeachingHomeworkEditor.openEditor(editor,course,assignment.id,refresh);else if(assignment.lifecycle==='published')await window.TeachingHomeworkEditor.showReview(editor,course,plan,assignment,open);else window.TeachingHomeworkEditor.showWithdrawn(editor,course,plan,assignment);}catch(e){if(alive()&&requestId===detailGeneration)editor.textContent='读取失败：'+e.message;}};await open();
      });
    }
    root.querySelectorAll('[data-tab]').forEach(button=>button.onclick=()=>{tab=button.dataset.tab;root.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));root.querySelector('[data-course-view]').hidden=tab!=='courses';root.querySelector('[data-all-view]').hidden=tab!=='all';root.querySelector('[data-anomalies]').hidden=tab!=='anomalies';});
    root.querySelector('[data-range]').onchange=courseRows;
    root.querySelector('[data-date]').onchange=courseRows;
    root.querySelector('[data-course-search]').oninput=event=>{courseQuery=event.target.value.trim().toLowerCase();courseRows();};
    courseRows();
    const progressFor=window.TeachingHomeworkIndex.reviewProgress;
    root.querySelectorAll('[data-progress-filter]').forEach(button=>button.onclick=()=>{inline.clearSelection();progressFilter=button.dataset.progressFilter;root.querySelectorAll('[data-progress-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));page=0;showRows();});
    root.querySelector('[data-lifecycle-filter]').onchange=event=>{inline.clearSelection();lifecycleFilter=event.target.value;page=0;showRows();};
    function showRows() {
      if(!alive())return;
      const filtered=rows.filter(r=>(lifecycleFilter==='all'||(lifecycleFilter==='history'?!r.assignment:r.assignment&&r.assignment.lifecycle===lifecycleFilter)) && (progressFilter==='all'||progressFor(r).key===progressFilter) && (!query ||
        [names.get(r.course.studentId),r.course.date,r.assignment&&r.assignment.title,r.error].some(v=>String(v||'').toLowerCase().includes(query))));
      const groups=inline.group(filtered);
      page=Math.min(page,Math.max(0,Math.ceil(groups.length/limit)-1));
      const sliced=groups.slice(page*limit,(page+1)*limit);
      prev.disabled=page===0;next.disabled=(page+1)*limit>=groups.length;
      showPage.textContent='第 '+(page+1)+' / '+Math.max(1,Math.ceil(groups.length/limit))+' 页 · '+groups.length+' 位学员';
      const recentCount=rows.filter(r=>r.assignment).length;
      status.textContent=(complete?(errors?'部分课程读取失败':'查询完成'):'正在核对课程')+' · 已检查 '+checked+' / '+total+' 节课程 · 找到 '+recentCount+' 份作业'+
        (errors?' · '+(indexResult?.failedCourseIds?.length||errors)+' 节课程待重试':'');
      status.classList.toggle('hw-status-warning',errors>0);
      retryIndex.hidden=!complete||!errors;
      retryIndex.disabled=scanning;
      if(!sliced.length) {
        const empty=!complete?'仍在核对课程，较早的作业还可能出现…':
          errors?'部分课程未读取，暂不能确认是否有匹配的作业。请重试。':
          (query||progressFilter!=='all'||lifecycleFilter!=='all')?'没有匹配的作业':
          '已检查全部 '+total+' 节课程，没有找到相关作业。';
        inline.render(list,[],{empty});
        return;
      }
      const incomplete = new Set([...(indexResult?.failedCourseIds||[]),...(indexResult?.pendingCourseIds||[])].map(id=>studentByCourse.get(String(id))));
      inline.render(list,sliced,{
        complete:complete&&!errors,
        failed:complete&&errors>0,
        filtered:!!query||progressFilter!=='all'||lifecycleFilter!=='all',
        isComplete:group=>!!indexResult && !!group.studentId && !incomplete.has(String(group.studentId)) &&
          (complete||Array.isArray(indexResult.pendingCourseIds)),
      });
    }
    async function openRow(row) {
        if(!row?.assignment)return;
        const requestId=++detailGeneration;
        detail.textContent='正在读取作业详情…';
        const openDetail=async()=>{
          try{
            const response=await window.TeachingDesktopHomework.request({action:'teacherCoursePlan',courseId:row.course.id});
            if(!alive()||requestId!==detailGeneration)return;
            const plan=response.plan;
            const assignment=plan&&Array.isArray(plan.assignments)&&plan.assignments.find(a=>a.id===row.assignment.id);
            if(!assignment)throw new Error('作业已变化，请刷新列表');
            const progress=plan.publishedProgress&&Array.isArray(plan.publishedProgress.assignments)&&plan.publishedProgress.assignments.find(item=>item.id===assignment.id);
            if(assignment.lifecycle==='published'&&progress&&Array.isArray(progress.tasks)) {
              row.assignment=assignment;row.tasks=progress.tasks;showRows();
            }
            const course={...row.course,studentName:names.get(row.course.studentId)||'学员待核对'};
            if(assignment.lifecycle==='draft')await window.TeachingHomeworkEditor.openEditor(detail,course,assignment.id,refresh);
            else if(assignment.lifecycle==='published')await window.TeachingHomeworkEditor.showReview(detail,course,plan,assignment,openDetail);
            else window.TeachingHomeworkEditor.showWithdrawn(detail,course,plan,assignment);
          }catch(e){if(alive()&&requestId===detailGeneration)detail.textContent='读取失败：'+e.message;}
        };
        await openDetail();
    }
    search.oninput=()=>{inline.clearSelection();query=search.value.trim().toLowerCase();page=0;showRows();};
    prev.onclick=()=>{page=Math.max(0,page-1);showRows();};
    next.onclick=()=>{page++;showRows();};
    prev.disabled=true;next.disabled=true;
    if(!window.TeachingDesktopHomework.ready()){root.querySelector('[data-course-view]').hidden=true;status.textContent='请先连接 GuitarBuddy 并完成同步';list.textContent='连接尚未准备好，暂不能读取作业。';return;}
    if(!source.length){complete=true;showRows();return;}
    async function scanIndex(previous) {
      if(scanning||!alive())return;
      scanning=true;complete=false;showRows();
      const apply=progress=>{
        indexResult=progress;rows=progress.rows;checked=progress.checked;total=progress.total;errors=progress.errors;
      };
      try{
        const result=await window.TeachingHomeworkIndex.scan(source,input=>window.TeachingDesktopHomework.request(input),
          progress=>{if(!alive())return;apply(progress);showRows();courseRows();},alive,previous);
        if(!alive())return;
        apply(result);
      }catch(e){
        if(!alive())return;
        errors=Math.max(1,errors);
        indexResult=null;
      }finally{
        scanning=false;
        if(alive()){complete=true;showRows();courseRows();}
      }
    }
    retryIndex.onclick=()=>scanIndex(indexResult);
    scanIndex();
  }
  document.addEventListener('teaching-sync-state',event=>{
    if(!['error','disconnected','conflict','pending'].includes(event.detail.state))return;
    active=false;generation++;
    const root=document.getElementById('view-homework');
    if(root&&!root.hidden)root.textContent='连接或同步状态已变化，请在同步完成后重新打开课程作业。';
  });
  window.TeachingHomeworkPage={render,leave(){active=false;generation++;}};
}());
