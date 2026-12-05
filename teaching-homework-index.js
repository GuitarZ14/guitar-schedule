(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TeachingHomeworkIndex = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const BATCH_SIZE = 28;
  function eligible(courses) {
    const seen = new Set();
    return (courses || []).filter(c => {
      if (!c || typeof c.id !== 'string' || !c.id || !c.studentId || c.isTrial || seen.has(c.id)) return false;
      seen.add(c.id); return true;
    }).sort((a,b) => String(b.date || '').localeCompare(String(a.date || '')) ||
      String(b.start || '').localeCompare(String(a.start || '')) || String(a.id).localeCompare(String(b.id)));
  }
  function quickCourses(courses, names, options) {
    const {query='', date='', range='recent', today, rows=[], complete=false}=options;
    const needle=query.trim().toLowerCase(), dayMs=86400000;
    const base=new Date(today+'T00:00:00').getTime();
    const assigned=new Set(rows.filter(r=>r.assignment).map(r=>r.course.id));
    return courses.filter(c=>{
      const time=new Date((c.date||'')+'T00:00:00').getTime(), offset=Math.round((time-base)/dayMs);
      const recent=Number.isFinite(offset) && offset>=-14 && offset<=14 && (c.status==='done'||c.status==='planned');
      return c.status!=='absent' && c.status!=='cancelled' && (range==='all'||needle||date||recent) &&
        (!date||c.date===date) && (!needle||[names.get(c.studentId),c.date].some(v=>String(v||'').toLowerCase().includes(needle)));
    }).sort((a,b)=>{
      const rank=c=>{
        const offset=Math.round((new Date((c.date||'')+'T00:00:00').getTime()-base)/dayMs);
        if(c.status==='done' && offset>=-14 && offset<=0) return complete?(assigned.has(c.id)?1:0):0;
        if(c.status==='planned' && offset>=0 && offset<=14) return 2;
        return 3;
      };
      const ar=rank(a),br=rank(b);if(ar!==br)return ar-br;
      if(ar===2)return String(a.date||'').localeCompare(String(b.date||'')) || String(a.start||'').localeCompare(String(b.start||''));
      return String(b.date||'').localeCompare(String(a.date||'')) || String(b.start||'').localeCompare(String(a.start||''));
    });
  }
  function reviewProgress(row) {
    if(!row || !row.assignment || row.assignment.lifecycle!=='published' || !Array.isArray(row.tasks) || !row.tasks.length || row.tasks.some(t=>!t || !['approved','revision_requested','not_started','pending'].includes(t.status))) return {key:'unknown',label:'待核对'};
    const total=row.tasks.length, approved=row.tasks.filter(t=>t.status==='approved').length;
    const key=approved===total?'complete':approved>0?'partial':row.tasks.some(t=>t.status==='revision_requested')?'revision':'pending';
    return {key,label:{complete:'全部通过',partial:'部分通过',pending:'待验收',revision:'需加强'}[key],approved,total};
  }
  function extract(items, response) {
    if (!response || !Array.isArray(response.courses) || response.courses.length !== items.length)
      throw new Error('课程作业批量响应不完整');
    const ids = new Set(items.map(c=>c.id)), found = new Map(), rows = [];
    for (const item of response.courses) {
      if (!item || !ids.has(item.courseId) || found.has(item.courseId))
        throw new Error('云端课程作业归属或编号异常');
      found.set(item.courseId, item);
    }
    for (const course of items) {
      const entry = found.get(course.id);
      if (!entry) throw new Error('云端课程作业未覆盖本批课程');
      if (entry.error) { rows.push({course,error:String(entry.error),readFailure:true}); continue; }
      if (!Object.prototype.hasOwnProperty.call(entry, 'plan')) throw new Error('课程作业状态缺失');
      const plan=entry.plan;
      if (!plan) continue;
      if (plan.lessonId && plan.lessonId !== course.id) throw new Error('作业关联的课程编号不一致');
      if (plan.teachingStudentId && plan.teachingStudentId !== course.studentId)
        throw new Error('作业关联的学员编号不一致');
      if (!Array.isArray(plan.assignments)) {
        rows.push({course,error:plan.kind==='courseFeedback'?'历史课程反馈，请在小程序查看':'旧版作业待核对'});
        continue;
      }
      if (!plan.publishedProgress || !Array.isArray(plan.publishedProgress.assignments))
        throw new Error('课程作业进度不完整');
      for (const assignment of plan.assignments) {
        if (!assignment || !assignment.id) throw new Error('任务编号无效');
        const progress=plan.publishedProgress.assignments.find(a=>a.id===assignment.id);
        const tasks=progress && Array.isArray(progress.tasks)?progress.tasks:[];
        rows.push({course,assignment,tasks});
      }
    }
    return rows;
  }
  async function scan(courses, request, onProgress, shouldContinue, previous) {
    const source=eligible(courses), sourceCourseIds=source.map(c=>c.id);
    const canRetry=previous && previous.state==='partial' &&
      Array.isArray(previous.sourceCourseIds) &&
      previous.sourceCourseIds.length===source.length &&
      previous.sourceCourseIds.every((id,i)=>id===sourceCourseIds[i]);
    const retryIds=new Set(canRetry?previous.failedCourseIds:sourceCourseIds);
    const work=source.filter(c=>retryIds.has(c.id));
    const indexed=new Map(source.map(c=>[c.id,[]]));
    if (canRetry) {
      for(const row of previous.rows) {
        if(row.course && indexed.has(row.course.id) && !retryIds.has(row.course.id))
          indexed.get(row.course.id).push(row);
      }
    }
    // Put a smaller recent slice first, then keep full historical coverage
    // with batches no larger than the existing API request size.
    const batches=[], firstSize=canRetry||work.length<=BATCH_SIZE?BATCH_SIZE:12;
    for(let i=0,size=firstSize;i<work.length;i+=size,size=BATCH_SIZE)batches.push(work.slice(i,i+size));
    const pending=new Set(work.map(c=>c.id));
    let next=0;
    function snapshot() {
      const rows=Array.from(indexed.values()).flat();
      const failures=rows.filter(r=>r.batchFailure||r.readFailure);
      const failedIds=new Set(failures.flatMap(r=>r.failedCourseIds||[r.course.id]));
      return {rows,checked:source.length-pending.size,total:source.length,
        found:rows.filter(x=>x.assignment).length,errors:failures.length,sourceCourseIds,
        failedCourseIds:sourceCourseIds.filter(id=>failedIds.has(id)),
        pendingCourseIds:sourceCourseIds.filter(id=>pending.has(id)),
        state:pending.size?'loading':failedIds.size?'partial':'complete'};
    }
    const alive=()=>!shouldContinue||shouldContinue();
    function publish() { if(onProgress && alive())onProgress(snapshot()); }
    async function worker() {
      while(next<batches.length && alive()) {
        const index=next++, batch=batches[index];
        // Only retry reads, splitting transient failures within a fixed budget.
        let recoveryBudget=6;
        async function readBatch(items) {
          if(!alive())return [];
          try {
            const response=await request({action:'teacherCoursePlans',courseIds:items.map(c=>c.id)});
            return alive()?extract(items,response):[];
          } catch(error) {
            if(!alive())return [];
            const code=error && error.code || '';
            const transient=['TIMEOUT','UNAVAILABLE'].includes(code) ||
              (!code && /timeout|timed out|超时|Failed to fetch|NetworkError/i.test(error && error.message || ''));
            if (transient && items.length>1 && recoveryBudget>=2) {
              recoveryBudget-=2;
              const middle=Math.ceil(items.length/2);
              return (await readBatch(items.slice(0,middle))).concat(await readBatch(items.slice(middle)));
            }
            return [{course:items[0],error:'第 '+(index+1)+' 批读取失败'+(code?' ['+code+']':'')+'：'+
              (error && error.message || '未知错误'),batchFailure:true,failedCourseIds:items.map(c=>c.id)}];
          }
        }
        const batchRows=await readBatch(batch);
        if(!alive())return;
        for(const row of batchRows)indexed.get(row.course.id).push(row);
        for(const course of batch)pending.delete(course.id);
        publish();
      }
    }
    publish();
    await Promise.all(Array.from({length:Math.min(2,batches.length)},()=>worker()));
    return snapshot();
  }
  return {eligible,quickCourses,reviewProgress,extract,scan,BATCH_SIZE};
}));