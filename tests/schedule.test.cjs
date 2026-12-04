const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');

const html = fs.readFileSync(require('node:path').join(__dirname, '../index.html'), 'utf8');
const source = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1].replace(/\ninit\(\);\s*$/, '');

function workspace() {
  const elements = new Map();
  const context = vm.createContext({
    console,
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : ['2026-10-24T12:00:00+08:00'])); }
    },
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, {
          innerHTML: '', hidden: false, classList: { toggle() {} }, querySelectorAll: () => []
        });
        return elements.get(id);
      }
    }
  });
  vm.runInContext(source, context);
  const run = code => vm.runInContext(code, context);
  run(`weekStart='2026-10-19'; monthCursor='2026-10';
    students=[{id:'a',name:'甲'},{id:'b',name:'乙'}];
    courses=[
      {id:'1',studentId:'a',date:'2026-10-19',start:'09:00',end:'10:00',status:'done'},
      {id:'2',studentId:'a',date:'2026-10-24',start:'23:30',end:'00:30',status:'planned'},
      {id:'3',studentId:'b',date:'2026-10-24',start:'10:00',end:'11:00',status:'absent'},
      {id:'4',studentId:'b',date:'2026-10-24',start:'12:00',end:'13:00',status:'cancelled'},
      {id:'5',studentId:'a',date:'2026-10-26',start:'09:00',end:'10:00',status:'planned'}
    ];`);
  return { run, elements };
}

test('teacher categories remain separate from wages while legacy website types still work', () => {
  const { run } = workspace();
  assert.equal(run("courseKind({courseCategory:'online'})"),'online');
  assert.equal(run("courseKind({courseCategory:'home',courseType:'regular'})"),'home');
  assert.equal(run("countsForSalary({courseCategory:'online'})"),false);
  assert.equal(run("countsForSalary({courseCategory:'home'})"),false);
  assert.equal(run("countsForSalary({courseType:'online'})"),false);
  assert.equal(run("countsForSalary({isTrial:true})"),false);
  assert.equal(run("countsForSalary({courseCategory:'regular'})"),true);
});

test('weekly overview respects date boundaries, statuses and overnight duration', () => {
  const { run, elements } = workspace();
  run('renderWorkspaceSummary()');
  const result = elements.get('workspaceSummary').innerHTML;
  assert.match(result, /<b>3<small>节/);
  assert.match(result, /已完成<\/span><b>1<small>节/);
  assert.match(result, /<b>2<small>小时/);
});

test('weekly view and student filter share the same overview scope', () => {
  const { run, elements } = workspace();
  run("viewMode='week'; filterStudent='a'; renderWorkspaceSummary()");
  assert.match(elements.get('workspaceSummary').innerHTML, /本周课程<\/span><b>2/);
  assert.match(elements.get('workspaceSummary').innerHTML, /已完成<\/span><b>1/);
  run("filterStudent='b'; renderWorkspaceSummary()");
  assert.match(elements.get('workspaceSummary').innerHTML, /<b>0<small>小时/);
  run("currentTab='edit'; renderWorkspaceSummary()");
  assert.equal(elements.get('workspaceSummary').hidden, true);
  assert.equal(elements.get('todayBar').hidden, true);
});

test('monthly overview uses the selected natural month', () => {
  const { run, elements } = workspace();
  run("viewMode='month'; renderWorkspaceSummary()");
  const result = elements.get('workspaceSummary').innerHTML;
  assert.match(result, /本月课程<\/span><b>4<small>节/);
  assert.match(result, /已完成<\/span><b>1<small>节/);
  assert.match(result, /<b>3<small>小时/);
  assert.equal(elements.get('todayBar').hidden, false);
  assert.equal(elements.get('workspaceSummary').hidden, false);
});

test('month view renders six weeks and expands every course with only the student surname', () => {
  const { run, elements } = workspace();
  run(`students[0].name='张同学';
    courses.push(
      {id:'6',studentId:'a',date:'2026-10-24',start:'14:00',end:'15:00',status:'planned'},
      {id:'7',studentId:'a',date:'2026-10-24',start:'15:00',end:'16:00',status:'planned'},
      {id:'8',studentId:'a',date:'2026-10-24',start:'16:00',end:'17:00',status:'planned'}
    ); renderMonth()`);
  const result = elements.get('view-week').innerHTML;
  assert.equal((result.match(/class=\"month-cell/g) || []).length, 42);
  assert.match(result, /class="month-name">张<\/span>/);
  assert.match(result, /aria-label="编辑 张同学 09:00 已上"/);
  assert.match(result, /class="month-courses"/);
  assert.doesNotMatch(result, /class="month-time"/);
  assert.doesNotMatch(result, /class="month-name">张同学<\/span>/);
  assert.doesNotMatch(result, /data-edit="4"/);
  assert.match(result, /data-edit="6"/);
  assert.match(result, /data-edit="7"/);
  assert.match(result, /data-edit="8"/);
  assert.doesNotMatch(result, /data-dayjump|month-more/);
});

test('week view removes the schedule detail section and keeps repeat scheduling available', () => {
  const { run, elements } = workspace();
  run('renderWeek()');
  const result = elements.get('view-week').innerHTML;
  assert.doesNotMatch(result, /排课详情|courseCollapse/);
  assert.match(result, /id="addRepeat"/);
});

test('today overview keeps stats while pending action list moves to its own right-side bar', () => {
  const { run, elements } = workspace();
  run(`todayStr=()=> '2026-10-24';
    courses.push({id:'6',studentId:'a',date:'2026-10-20',start:'09:00',end:'10:00',status:'planned'});
    renderToday(); renderPendingBar()`);
  const overview = elements.get('todayBar').innerHTML;
  const pending = elements.get('pendingBar').innerHTML;
  assert.match(overview, /tf-sub-n">1<\/span><span class="tf-sub-l">待上/);
  assert.doesNotMatch(overview, /data-done=/);
  assert.match(pending, /<details class="overdue-list"><summary>/);
  assert.doesNotMatch(pending, /<details[^>]*\sopen/);
  assert.equal((pending.match(/data-done=/g) || []).length, 2);
  run(`students[0].name='<script>alert(1)</script>'`);
  assert.match(run('courseCardHTML(courses[1])'), /&lt;script&gt;/);
  assert.match(run('courseCardHTML(courses[1])'), /tabindex="0"/);
});

test('monthly report preserves completed, absent and trial course grouping', () => {
  const { run } = workspace();
  run(`courses.push({id:'trial',isTrial:true,trialName:'甲',date:'2026-10-24',start:'14:00',end:'14:30',status:'done'});`);
  const map = JSON.parse(run("JSON.stringify(monthMap('2026-10'))"));
  assert.deepEqual(map.a, { count: 1, min: 60, absent: 0 });
  assert.deepEqual(map.b, { count: 0, min: 0, absent: 1 });
  assert.deepEqual(map['T|甲'], { count: 1, min: 30, absent: 0 });
  assert.equal(Object.keys(JSON.parse(run("JSON.stringify(monthMap('2026-11'))"))).length, 0);
});

test('duration chart shows zero time accurately and escapes student names', () => {
  const { run } = workspace();
  run(`students[0].name='<b>甲</b>'`);
  const chart = run("svgBars(monthMap('2026-10'))");
  assert.match(chart, /width:0%/);
  assert.match(chart, /width:100%/);
  assert.match(chart, /&lt;b&gt;甲&lt;\/b&gt;/);
  assert.doesNotMatch(chart, /NaN|Infinity/);
});

test('monthly lesson dates can be expanded by click or keyboard', () => {
  const { run, elements } = workspace();
  run("currentMonth='2026-10'; renderStats()");
  const report = elements.get('view-stats').innerHTML;
  assert.match(report, /<details class="stat-dates"><summary aria-label="查看甲的上课日期">/);
  assert.match(report, /10月19号/);
  assert.doesNotMatch(report, /10月24号/);
});

test('calendar offers only week and month without removing the Today summary',()=>{
 assert.deepEqual([...html.matchAll(/<button data-mode="([^"]+)"/g)].map(x=>x[1]),['week','month']);
 assert.doesNotMatch(source,/renderDay\(|dayCursor/);
 assert.match(html,/id="todayBar"/);
 assert.match(html,/id="navToday"/);
});
