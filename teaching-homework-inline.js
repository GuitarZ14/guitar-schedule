/* Select and review tasks directly inside a student's homework card. */
(function(root,factory){
  if(typeof module==='object'&&module.exports) module.exports=factory();
  else root.TeachingHomeworkInline=factory(root.TeachingHomeworkActions);
}(typeof globalThis!=='undefined'?globalThis:this,function(actions){
  'use strict';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const statuses={approved:'已通过',revision_requested:'需加强',pending:'待验收',not_started:'待验收'};
  const eligible=t=>t&&typeof t.id==='string'&&t.id&&Number.isInteger(t.version)&&t.version>=0&&['revision_requested','pending','not_started'].includes(t.status);
  const key=item=>JSON.stringify([item.courseId,item.assignmentId,item.taskId,item.taskVersion]);
  function group(rows,names=new Map()){
    const groups=new Map();
    for(const row of rows){
      const c=row.course;if(!c)continue;
      const id=c.studentId?'s:'+c.studentId:'c:'+c.id;
      if(!groups.has(id))groups.set(id,{id,studentId:c.studentId,name:names.get(c.studentId)||'学员待核对',rows:[]});
      groups.get(id).rows.push(row);
    }
    return [...groups.values()];
  }
  async function submitSelected({input,result,comment,api,writer,alive,onChanged,pinScope}){
    if(!['approved','revision_requested'].includes(result)||(result==='revision_requested'&&!comment))throw new Error('需加强时请填写教师评价');
    const courses=new Map(), out=[];
    for(const item of input){
      if(!courses.has(item.courseId))courses.set(item.courseId,new Map());
      courses.get(item.courseId).set(key(item),item);
    }
    const scope=await api.scope();
    if(!scope)throw new Error('请先连接 GuitarBuddy');
    pinScope?.(scope);
    const ensure=async()=>{if(!alive()||await api.scope()!==scope||!alive())throw new Error('页面或教师连接已变化，请重新核对');};
    for(const [courseId,byKey] of courses){
      const items=[...byKey.values()];let plan,rev,blocked;
      try{
        await ensure();
        if(await writer.pending(courseId))throw new Error('有上次请求待确认，请在作业详情重试同一请求');
        const response=await api.request({action:'teacherCoursePlan',courseId},scope);
        plan=response?.plan;
        if(!plan||!Number.isInteger(plan.revision)||(plan.lessonId&&plan.lessonId!==courseId)||
          (plan.teachingStudentId&&items.some(x=>x.studentId!==plan.teachingStudentId))||
          !Array.isArray(plan.assignments)||!Array.isArray(plan.publishedProgress?.assignments))throw new Error('作业版本无法核对，请刷新');
        rev=plan.revision;
      }catch(e){blocked=e.message;}
      for(const item of items){
        if(blocked){out.push({item,reason:blocked});continue;}
        const assignments=plan.assignments.filter(x=>x.id===item.assignmentId&&x.lifecycle==='published');
        const progress=plan.publishedProgress.assignments.filter(x=>x.id===item.assignmentId);
        const tasks=progress.length===1&&Array.isArray(progress[0].tasks)?progress[0].tasks.filter(t=>t.id===item.taskId):[];
        if(assignments.length!==1||tasks.length!==1||!eligible(tasks[0])||tasks[0].version!==item.taskVersion){
          out.push({item,reason:'任务已变化或已通过，请刷新核对'});continue;
        }
        try{
          await ensure();
          const response=await writer.submit({action:'reviewMixed',courseId,assignmentId:item.assignmentId,taskId:item.taskId,
            taskVersion:item.taskVersion,expectedRevision:rev,result,comment});
          if(!Number.isInteger(response?.revision)||response.revision<=rev){
            blocked='上一步版本尚未核对，本项未提交';out.push({item,reason:'云端版本需要重新核对，请刷新'});continue;
          }
          rev=response.revision;out.push({item,ok:true});
          try{onChanged?.({...item,result});}catch(_){/* Cloud confirmation stands. */}
        }catch(e){
          out.push({item,reason:e.message,pending:!!e.pending});
          blocked=e.pending?'同一课程上一步未确认，本项未提交':'同一课程上一步失败，本项未提交';
        }
      }
    }
    return out;
  }
  function create({api,names,alive=()=>true,onOpen,onChanged,writerOptions,writer,reviewProgress}){
    let pinnedScope=null;
    writer=writer||actions.create({...writerOptions,async scope(){
      const scope=await api.scope();
      if(pinnedScope&&scope!==pinnedScope)throw new Error('教师连接已变化，请重新核对');
      return scope;
    },request:(payload,scope)=>api.request(payload,scope)});
    const cards=new Map(),confirmed=new Map();
    let view,busy=false,feedback='';
    const get=id=>{if(!cards.has(id))cards.set(id,{open:false,selected:new Set(),result:'approved',comment:'',issues:[]});return cards.get(id);};
    function candidates(g){
      const all=new Map();
      for(const {course,assignment,tasks} of g.rows){
        if(assignment?.lifecycle!=='published'||!Array.isArray(tasks))continue;
        for(const t of tasks){
          if(!eligible(t))continue;
          const item={courseId:course.id,studentId:course.studentId,assignmentId:assignment.id,taskId:t.id,taskVersion:t.version,
            taskTitle:t.contentText||'练习任务',assignmentTitle:assignment.title||'课后作业'};
          if(confirmed.get(key(item))!=='approved')all.set(key(item),item);
        }
      }
      return all;
    }
    function draw(){
      if(!view||!alive())return;
      const {node,groups,flags}=view, rows=[];
      const locked=g=>flags.isComplete?!flags.isComplete(g):!flags.complete||!!flags.failed;
      const focused=node.contains(node.ownerDocument?.activeElement)?node.ownerDocument.activeElement:null;
      const data=focused?{group:focused.closest('[data-inline-group]')?.dataset.inlineId,task:focused.dataset.inlineTask,
        control:Object.keys(focused.dataset).find(k=>/^inline(All|Result|Comment|Submit)$/.test(k)),
        start:focused.selectionStart,end:focused.selectionEnd}:null;
      const summary=data?.group&&focused?.tagName==='SUMMARY';
      node.innerHTML=(feedback?'<p class="hw-summary-note" role="status">'+esc(feedback)+'</p>':'')+(!groups.length&&flags.empty?'<p class="hw-empty" role="status">'+esc(flags.empty)+'</p>':'')+groups.map((g,i)=>{
        const s=get(g.id), available=candidates(g), noAll=locked(g);
        const tasksHtml=g.rows.map(row=>{
          const j=rows.push(row)-1, a=row.assignment, mode=a?.lifecycle||'';
          const progress=mode==='published'&&reviewProgress?.(row);
          const caption=(({published:'已发布',draft:'草稿',withdrawn:'已撤回'}[mode])||'待核对')+(progress?' · '+progress.label:'');
          const pieces=mode!=='published'?'':((Array.isArray(row.tasks)?row.tasks:[]).map((t,k)=>{
            if(!t)return '';
            const id=key({courseId:row.course.id,assignmentId:a.id,taskId:t.id,taskVersion:t.version});
            const label=t.contentText||'练习 '+(k+1);
            const text='<span><strong>'+esc(label)+'</strong><small>验收标准：'+esc(t.acceptanceCriteria||'未填写')+'</small></span><span class="hw-inline-state">'+esc(statuses[confirmed.get(id)||t.status]||'待核对')+'</span>';
            if(!available.has(id))return '<div class="hw-inline-task">'+text+'</div>';
            return '<label class="hw-inline-task"><input type="checkbox" data-inline-task="'+esc(id)+'" aria-label="'+esc('选择 '+label)+'" '+(s.selected.has(id)?'checked ':'')+(busy?'disabled':'')+'>'+text+'</label>';
          }).join('')||'<p class="hw-empty">任务尚未核对，请查看详情。</p>');
          return '<section class="hw-inline-assignment"><div class="hw-inline-head"><div><strong>'+esc(a?.title||row.error||'作业待核对')+'</strong><small>'+esc(row.course.date||'')+' · '+esc(caption)+'</small></div>'+
            (a?'<button type="button" data-inline-open="'+j+'" '+(busy?'disabled':'')+'>'+(mode==='draft'?'编辑':'查看详情')+'</button>':'')+'</div>'+pieces+'</section>';
        }).join('');
        const label=flags.filtered?'全选当前筛选结果':'全选可验收任务';
        const controls=!available.size?'':'<div class="hw-inline-controls"><label class="hw-inline-all"><input type="checkbox" data-inline-all '+(busy||noAll?'disabled':'')+'> '+label+'</label>'+
          (noAll?'<small>'+(flags.failed?'有作业未能读取，重试后才能全选。':'还在读取全部作业，可先逐项勾选。')+'</small>':'')+
          '<p class="hw-inline-safety">提交前请按实际练习情况验收；学员自评仍可到作业详情查看。</p><label>验收结果 <select data-inline-result '+(busy?'disabled':'')+'><option value="approved">通过</option><option value="revision_requested">需加强</option></select></label>'+
          '<label>教师评价（学员可见）<textarea data-inline-comment rows="2" maxlength="300" '+(busy?'disabled':'')+'>'+esc(s.comment)+'</textarea></label>'+
          '<button type="button" data-inline-submit class="primary" disabled>验收所选 0 项</button></div>';
        return '<details class="hw-inline-student" data-inline-group="'+i+'" data-inline-id="'+esc(g.id)+'" '+(s.open?'open':'')+'><summary><strong>'+esc(g.name)+'</strong><span>'+g.rows.filter(x=>x.assignment).length+' 份作业 · '+available.size+' 项可验收</span></summary>'+
          '<div class="hw-inline-body">'+controls+tasksHtml+'<div class="hw-inline-feedback" role="status">'+s.issues.map(x=>'<p>'+esc(x)+'</p>').join('')+'</div></div></details>';
      }).join('');
      node.querySelectorAll('[data-inline-open]').forEach(b=>b.onclick=()=>{if(!busy&&alive())onOpen?.(rows[Number(b.dataset.inlineOpen)]);});
      node.querySelectorAll('[data-inline-group]').forEach(el=>{
        const g=groups[Number(el.dataset.inlineGroup)],s=get(g.id),available=candidates(g);
        const title=el.querySelector('summary');
        title.onclick=()=>{s.open=!el.open;};
        const all=el.querySelector('[data-inline-all]'),button=el.querySelector('[data-inline-submit]');
        const checks=[...el.querySelectorAll('[data-inline-task]')];
        const result=el.querySelector('[data-inline-result]'),comment=el.querySelector('[data-inline-comment]');
        const update=()=>{
          const n=[...available.keys()].filter(k=>s.selected.has(k)).length;
          all.checked=n===available.size;all.indeterminate=n>0&&n<available.size;
          button.disabled=busy||!n;button.textContent='验收所选 '+n+' 项';
        };
        if(all){
          result.value=s.result;result.onchange=()=>{s.result=result.value;};
          comment.oninput=()=>{s.comment=comment.value;};
          checks.forEach(check=>check.onchange=()=>{
            if(busy)return;
            if(check.checked)s.selected.add(check.dataset.inlineTask);else s.selected.delete(check.dataset.inlineTask);
            update();
          });
          all.onchange=()=>{
            if(busy||locked(g))return;
            for(const check of checks){
              check.checked=all.checked;
              if(check.checked)s.selected.add(check.dataset.inlineTask);else s.selected.delete(check.dataset.inlineTask);
            }
            update();
          };
          button.onclick=async()=>{
            if(busy||!alive())return;
            const input=[...available].filter(([id])=>s.selected.has(id)).map(([,item])=>item);
            const result=s.result, comment=s.comment.trim();
            if(!input.length)return;
            if(result==='revision_requested'&&!comment){s.issues=['需加强时请填写教师评价。'];draw();return;}
            busy=true;s.issues=[];feedback='正在验收 '+g.name+' 的 '+input.length+' 项任务…';draw();
            try{
              const out=await submitSelected({input,result,comment,api,writer,alive,pinScope(scope){pinnedScope=scope;},onChanged(change){
                confirmed.set(key(change),change.result);s.selected.delete(key(change));onChanged?.(change);
              }});
              const ok=out.filter(x=>x.ok).length;
              feedback='已确认 '+ok+' 项，未确认 '+(out.length-ok)+' 项。';
              s.issues=out.filter(x=>!x.ok).map(x=>x.item.assignmentTitle+' · '+x.item.taskTitle+'：'+x.reason);
              if(ok===out.length)s.comment='';
            }catch(e){feedback='未能提交验收：'+e.message;}
            finally{pinnedScope=null;busy=false;draw();}
          };
          update();
        }
        if(data?.group===g.id){
          const next=summary?title:data.task?checks.find(c=>c.dataset.inlineTask===data.task):[all,button,result,comment].find(c=>c&&data.control&&data.control in c.dataset);
          if(next&&!next.disabled){next.focus({preventScroll:true});if(next===comment&&Number.isInteger(data.start))next.setSelectionRange(data.start,data.end);}
        }
      });
    }
    return {group(rows){return group(rows,names);},render(node,groups,flags={}){view={node,groups,flags};draw();},
      feedback(){return feedback;},busy(){return busy;},clearSelection(){for(const s of cards.values())s.selected.clear();}};
  }
  return {group,create,submitSelected};
}));
