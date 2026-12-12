/**
 * 学员管理表格视图 — 工具函数回归测试
 * ------------------------------------------------------------------
 * 覆盖：电话脱敏 maskPhone / 日期标签 dateTags（全展开、只显日号、3 天内高亮）/
 *       本月上课详情 stuMonthRecords（导出数据源）。
 * 与 extra-income-month.test.js 相同思路：直接从 index.html 抽取真实函数运行。
 *
 * 运行：TZ=Asia/Shanghai node tests/stu-table.test.js
 */
const fs = require('fs');
const path = require('path');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function extractFn(name) {
  const re = new RegExp('function\\s+' + name + '\\s*\\(');
  const m = re.exec(HTML);
  if (!m) throw new Error('index.html 中找不到函数：' + name);
  let i = HTML.indexOf('{', m.index), depth = 0, end = -1;
  for (let p = i; p < HTML.length; p++) {
    if (HTML[p] === '{') depth++;
    else if (HTML[p] === '}') { depth--; if (depth === 0) { end = p + 1; break; } }
  }
  if (end < 0) throw new Error('函数体括号不匹配：' + name);
  return HTML.slice(m.index, end);
}

const src = [
  'function pad(n){ return String(n).padStart(2,"0"); }',
  extractFn('ymd'),
  extractFn('parseYMD'),
  extractFn('maskPhone'),
  extractFn('dateTags'),
  'return { maskPhone, dateTags };'
].join('\n');
const { maskPhone, dateTags } = new Function(src)();

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); console.log('  ✓ ' + name); pass++; }
  catch (e) { console.log('  ✗ ' + name + '\n      ' + e.message); fail++; }
}
function ok(cond, msg) { if (!cond) throw new Error(msg || '断言失败'); }

const TODAY = '2026-09-04';

console.log('\n=== 1. 电话脱敏 maskPhone ===');
t('11 位手机号 → 前3后4保留，中间4位掩码', () => ok(maskPhone('13812345678') === '138****5678'));
t('空号码 → 空串（调用方显示 —）', () => ok(maskPhone('') === '' && maskPhone(null) === ''));
t('带空格先清洗', () => ok(maskPhone('138 1234 5678') === '138****5678'));
t('非 11 位但有 7 位以上 → 首3尾2掩码', () => ok(maskPhone('021655588') === '021****88'));
t('过短号码原样返回', () => ok(maskPhone('12345') === '12345'));

console.log('\n=== 2. 日期标签 dateTags（全展开 · 只显日号）===');
t('空数组 → 占位符 —', () => ok(dateTags([], TODAY).indexOf('dtag-none') >= 0));
t('只显示日号，不再带 MM/ 前缀（月份由表头承载）', () => {
  const h = dateTags(['2026-09-01', '2026-09-03'], TODAY);
  ok(h.indexOf('>1<') >= 0 && h.indexOf('>3<') >= 0, '应显示日号 1 / 3');
  ok(h.indexOf('09/') < 0, '不应再出现 MM/ 前缀');
});
t('超过 3 个全部展开，不折叠 +N，也不依赖悬停 title', () => {
  const h = dateTags(['2026-09-01','2026-09-02','2026-09-05','2026-09-08','2026-09-20'], TODAY);
  ['>1<','>2<','>5<','>8<','>20<'].forEach(k=>ok(h.indexOf(k) >= 0, '应可见日号 ' + k));
  ok(h.indexOf('+') < 0, '不应出现 +N 折叠');
  ok(h.indexOf('title=') < 0, '不应再依赖 title 悬停提示');
});
t('7 个日期渲染 7 个标签（不再截断到前 3 个）', () => {
  const h = dateTags(['2026-09-03','2026-09-04','2026-09-06','2026-09-07','2026-09-08','2026-09-09','2026-09-10'], TODAY);
  ok((h.match(/class="dtag/g)||[]).length === 7, '应渲染 7 个标签');
});
t('3 天内（今天 2026-09-04 → 截止 09-07）待上日期高亮 soon', () => {
  const h = dateTags(['2026-09-06'], TODAY);
  ok(h.indexOf('dtag soon') >= 0, '09-06 应带 soon');
});
t('超出 3 天不高亮', () => {
  const h = dateTags(['2026-09-20'], TODAY);
  ok(h.indexOf('soon') < 0, '09-20 不应高亮');
});
t('过去的日期不高亮（只高亮今天起 3 天内）', () => {
  const h = dateTags(['2026-09-01'], TODAY);
  ok(h.indexOf('soon') < 0);
});
t('边界：第 3 天（09-07）高亮，第 4 天（09-08）不高亮', () => {
  ok(dateTags(['2026-09-07'], TODAY).indexOf('soon') >= 0);
  ok(dateTags(['2026-09-08'], TODAY).indexOf('soon') < 0);
});
t('乱序输入自动升序', () => {
  const h = dateTags(['2026-09-08','2026-09-01','2026-09-03','2026-09-05','2026-09-02'], TODAY);
  ok(h.indexOf('>1<') < h.indexOf('>2<') && h.indexOf('>2<') < h.indexOf('>3<'));
});

console.log('\n=== 3. 页面静态检查 ===');
t('renderEdit 使用表格 + 全部必需列（表头为动态月份文案）', () => {
  ["mLabel+'已上日期","mLabel+'待上日期","mLabel+'已上/计划 ",'剩余课时','课程类型','状态','排课','data-stu-book','stuClearFilter','stuPrev','stuNext'].forEach(k=>{
    ok(HTML.indexOf(k) >= 0, 'index.html 缺少关键字：' + k);
  });
});
t('列表与搜索已移除电话/老师（弹窗录入字段保留）', () => {
  ['<th>联系电话</th>','<th>老师</th>','class="phone"','搜索姓名 / 手机号',
   "String(r.s.phone||'').indexOf(kw)",'完整电话'].forEach(k=>{
    ok(HTML.indexOf(k) < 0, '应已移除：' + k);
  });
  ok(HTML.indexOf('id="sPhone"') >= 0, '弹窗录入字段应保留（避免存量数据丢失）');
});
t('表格 8 列且 colspan 一致（无空列/错位）', () => {
  ok(HTML.indexOf('colspan="8"') >= 0, '空态行与详情行 colspan 应为 8');
  ok(HTML.indexOf('colspan="10"') < 0, '不应残留 colspan="10"');
});
t('导出入口：按钮 + 两列 CSV + 空数据提示', () => {
  ['id="expStuMonth"','stuMonthRecords','exportStuMonth',
   "['学员名字','已上日期']",'暂无上课记录','-学员上课详情.csv'].forEach(k=>{
    ok(HTML.indexOf(k) >= 0, 'index.html 缺少导出关键字：' + k);
  });
});
t('月份切换：状态变量 + 选择器 + 回本月 + 空占位文案', () => {
  ["let stuMonth=","id=\"stuMonthPick\"","id=\"stuMonthBack\"","stuMonth||today.slice(0,7)",'该月无待上'].forEach(k=>{
    ok(HTML.indexOf(k) >= 0, 'index.html 缺少月份切换关键字：' + k);
  });
});
t('日期全展开样式：可换行 + 宽度上限 + 字号提升 + 旧折叠样式移除', () => {
  ok(HTML.indexOf('.dtags{display:flex; gap:4px; align-items:center; flex-wrap:wrap; max-width:210px;}') >= 0, '.dtags 应可换行且有宽度上限');
  ok(HTML.indexOf('font-size:13px; font-weight:600; padding:2px 7px') >= 0, '.dtag 字号应提升到 13px');
  ok(HTML.indexOf('.dtag.more') < 0, '旧 +N 折叠样式应已移除');
  ok(HTML.indexOf("class=\"dtag more\"") < 0, '旧 +N 折叠渲染逻辑应已移除');
});
t('弹窗含新增字段（电话/老师/在读状态）', () => {
  ['id="sPhone"','id="sTeacher"','id="sStuStatus"'].forEach(k=>{
    ok(HTML.indexOf(k) >= 0, '学员弹窗缺少：' + k);
  });
});
t('旧卡片视图的删除按钮已收进弹窗，表格操作列无删除', () => {
  ok(HTML.indexOf('data-stu-del') < 0, 'data-stu-del 应已移除（删除入口在编辑弹窗内）');
});

console.log('\n=== 4. 本月上课详情 stuMonthRecords（导出数据源）===');
const isTrial = c => !!(c && c.isTrial);
const buildRecs = new Function('students', 'courses', 'isTrialCourse',
  extractFn('courseKind') + '\n' + extractFn('isNonCountingCourse') + '\n' + extractFn('stuMonthRecords') + '\nreturn stuMonthRecords;');
const STU = [
  {id:'s1', name:'小明'},
  {id:'s2', name:'乐乐'},
  {id:'s3', name:'张同学'}
];
const CRS = [
  {studentId:'s1', date:'2026-09-03', status:'done'},
  {studentId:'s1', date:'2026-09-10', status:'done'},
  {studentId:'s1', date:'2026-09-20', status:'planned'},   // 待上：不计
  {studentId:'s1', date:'2026-09-05', status:'absent'},    // 请假：不计
  {studentId:'s1', date:'2026-08-31', status:'done'},      // 上月：不计
  {studentId:'s2', date:'2026-09-02', status:'done'},
  {studentId:'s3', date:'2026-09-09', status:'cancelled'}, // 取消：不计
];
const recs = buildRecs(STU, CRS, isTrial)('2026-09');
t('只取 done 且限定所选自然月', () => {
  ok(recs.length === 3, '应为 3 条（待上/请假/上月/取消均排除），实际 ' + recs.length);
  ok(recs.every(r => String(r.date).indexOf('2026-09') === 0), '日期应都在 2026-09');
});
t('同一学员多次上课按日期分行且升序', () => {
  const m = recs.filter(r => r.name === '小明').map(r => r.date);
  ok(m.join(',') === '2026-09-03,2026-09-10', '小明应为 09-03、09-10，实际 ' + m.join(','));
});
t('学员按姓名升序；每条仅含 name/date 两字段', () => {
  const order = [...new Set(recs.map(r => r.name))].join(',');
  ok(order === '乐乐,小明', '学员顺序应为 乐乐、小明，实际 ' + order);
  ok(Object.keys(recs[0]).sort().join(',') === 'date,name', '仅应有 name/date 两字段');
});
t('该月无记录 → 空数组（触发「暂无上课记录」提示）', () => {
  ok(buildRecs(STU, CRS, isTrial)('2026-07').length === 0);
});
t('体验课：学员不在名单也单独成行，姓名后标「（体验）」', () => {
  const withTrial = CRS.concat([
    {isTrial:true, trialName:'小美', date:'2026-09-04', status:'done'},
    {isTrial:true, trialName:'小美', date:'2026-09-11', status:'done'},
    {isTrial:true, trialName:'小刚', date:'2026-09-06', status:'planned'}, // 待上不计
  ]);
  const r = buildRecs(STU, withTrial, isTrial)('2026-09');
  const names = [...new Set(r.map(x => x.name))];
  ok(names.indexOf('小美（体验）') >= 0, '体验课应成行并带（体验）标记，实际 ' + names.join(','));
  ok(names.indexOf('小刚（体验）') < 0, '待上的体验课不应计入');
  const days = r.filter(x => x.name === '小美（体验）').map(x => x.date);
  ok(days.join(',') === '2026-09-04,2026-09-11', '两次体验课都应保留，实际 ' + days.join(','));
});

console.log('\n=== 5. 按学员分组聚合 shortDate / groupByStudent ===');
const buildGroup = new Function(
  extractFn('shortDate') + '\n' + extractFn('groupByStudent') + '\nreturn { shortDate, groupByStudent };'
);
const { shortDate, groupByStudent } = buildGroup();
t('shortDate：2026-09-03 → 9.3（月.日、去前导零）', () => {
  ok(shortDate('2026-09-03') === '9.3', '实际 ' + shortDate('2026-09-03'));
  ok(shortDate('2026-10-15') === '10.15', '实际 ' + shortDate('2026-10-15'));
});
t('groupByStudent：同人合并一行、日期升序、中文逗号分隔', () => {
  const g = groupByStudent([
    {name:'学生A', date:'2026-09-02'},
    {name:'学生A', date:'2026-09-01'},
    {name:'学生A', date:'2026-09-03'},
    {name:'学生B', date:'2026-09-05'}
  ]);
  ok(g.length === 2, '应为 2 行（每生一行），实际 ' + g.length);
  ok(g[0][0] === '学生A' && g[0][1] === '9.1，9.2，9.3', '学生A 应为 9.1，9.2，9.3，实际 ' + g[0][1]);
  ok(g[1][0] === '学生B' && g[1][1] === '9.5', '学生B 应为 9.5，实际 ' + g[1][1]);
});
t('groupByStudent：同日重复只保留一次', () => {
  const g = groupByStudent([
    {name:'学生A', date:'2026-09-03'},
    {name:'学生A', date:'2026-09-03'}
  ]);
  ok(g.length === 1 && g[0][1] === '9.3', '同日应去重为 9.3，实际 ' + g[0][1]);
});
t('groupByStudent：保留传入的学员顺序', () => {
  const g = groupByStudent([
    {name:'乐乐', date:'2026-09-02'},
    {name:'小明', date:'2026-09-03'}
  ]);
  ok(g.map(r => r[0]).join(',') === '乐乐,小明', '实际 ' + g.map(r => r[0]).join(','));
});

console.log('\n=== 6. 体验课：课程键 / 取名 / 分色 / 重复校验 / 工资口径 ===');
/* 常量从 index.html 原样抽取，避免测试自己写死一份而与实现脱节 */
const trialConsts = (HTML.match(/const TRIAL_COLOR='[^']*';/) || [''])[0] + '\n'
                  + (HTML.match(/const TRIAL_KEY_PREFIX='[^']*';/) || [''])[0];
const buildTrial = new Function('students', 'courses', trialConsts
  + '\n' + extractFn('studentName')
  + '\n' + extractFn('studentColor')
  + '\n' + extractFn('isTrialCourse')
  + '\n' + extractFn('courseWho')
  + '\n' + extractFn('courseColor')
  + '\n' + extractFn('courseKey')
  + '\n' + extractFn('keyWho')
  + '\n' + extractFn('keyColor')
  + '\n' + extractFn('findDuplicateCourse')
  + '\nreturn { isTrialCourse, courseWho, courseColor, courseKey, keyWho, keyColor, findDuplicateCourse };');

const TRIAL_CRS = [
  {id:'c1', studentId:'s1', date:'2026-09-03', start:'16:00', end:'17:00'},
  {id:'c2', isTrial:true, trialName:'小美', date:'2026-09-04', start:'18:00', end:'19:00'},
  {id:'c3', isTrial:true, trialName:'小明', date:'2026-09-05', start:'18:00', end:'19:00'},
];
const T = buildTrial(STU, TRIAL_CRS);

t('isTrialCourse：体验课按 isTrial 判定，常规课不受影响', () => {
  ok(T.isTrialCourse({isTrial:true}) === true, 'isTrial 应判为体验课');
  ok(T.isTrialCourse({studentId:'s1'}) === false, '常规课不应判为体验课');
  ok(T.isTrialCourse(null) === false, '空值不应报错');
});
t('courseWho：体验课取课程上的姓名，常规课查在读名单', () => {
  ok(T.courseWho({isTrial:true, trialName:'小美'}) === '小美', '体验课应取 trialName');
  ok(T.courseWho({studentId:'s1'}) === '小明', '常规课应查在读名单');
});
t('courseKey：体验课用 T| 前缀与学员 id 空间隔离', () => {
  ok(T.courseKey({isTrial:true, trialName:'小美'}) === 'T|小美', '体验课键应为 T|姓名');
  ok(T.courseKey({studentId:'s1'}) === 's1', '常规课键应为学员 id');
});
t('keyWho：体验课回查带（体验）标记，不与同名在读学员混淆', () => {
  ok(T.keyWho('T|小美') === '小美（体验）', '实际 ' + T.keyWho('T|小美'));
  ok(T.keyWho('s1') === '小明', '实际 ' + T.keyWho('s1'));
});
t('courseColor / keyColor：体验课固定木棕，常规课走学员分色', () => {
  ok(T.courseColor({isTrial:true}) === '#B07A3F', '体验课应为木棕');
  ok(T.keyColor('T|小美') === '#B07A3F', '体验课统计键应为木棕');
  ok(T.keyColor('s1') !== '#B07A3F', '常规课不应使用体验课色');
});
t('重复校验：体验课按「姓名 + 日期 + 起止」比对', () => {
  const dup = T.findDuplicateCourse('', '2026-09-04', '18:00', '19:00', null, '小美');
  ok(dup && dup.id === 'c2', '应命中已有体验课 c2');
  ok(!T.findDuplicateCourse('', '2026-09-04', '18:00', '19:00', null, '小刚'), '不同姓名不应判重');
  ok(!T.findDuplicateCourse('', '2026-09-04', '18:00', '19:00', 'c2', '小美'), 'excludeId 应生效');
});
t('体验课与在读学员同名时互不判重（决策：体验课独立记录）', () => {
  ok(!T.findDuplicateCourse('s1', '2026-09-05', '18:00', '19:00', null, ''),
     '常规课校验不应被同名体验课拦截');
  const dup = T.findDuplicateCourse('', '2026-09-05', '18:00', '19:00', null, '小明');
  ok(dup && dup.id === 'c3', '体验课自身的同名应能判重');
});
t('已取消的课程不占时段：同一时段可以重新排课', () => {
  const T2 = buildTrial(STU, [
    {id:'k1', studentId:'s1', date:'2026-09-10', start:'17:30', end:'18:20', status:'cancelled'},
    {id:'k2', studentId:'s1', date:'2026-09-11', start:'17:30', end:'18:20', status:'planned'},
    {id:'k3', studentId:'s1', date:'2026-09-12', start:'17:30', end:'18:20', status:'done'},
    {id:'k4', studentId:'s1', date:'2026-09-13', start:'17:30', end:'18:20', status:'absent'},
  ]);
  ok(!T2.findDuplicateCourse('s1', '2026-09-10', '17:30', '18:20', null, ''),
     '取消记录不应拦住重新录入（误取消后要能补回来）');
  ok(T2.findDuplicateCourse('s1', '2026-09-11', '17:30', '18:20', null, ''),
     '待上记录仍应判重');
  ok(T2.findDuplicateCourse('s1', '2026-09-12', '17:30', '18:20', null, ''),
     '已上记录仍应判重');
  ok(T2.findDuplicateCourse('s1', '2026-09-13', '17:30', '18:20', null, ''),
     '请假记录仍应判重');
});

const CRS_SALARY = [
  {studentId:'s1', date:'2026-09-03', status:'done'},
  {studentId:'s1', date:'2026-09-10', status:'done'},
  {isTrial:true, trialName:'小美', date:'2026-09-04', status:'done'},
  {studentId:'s2', date:'2026-09-05', status:'planned'},
];
const TRIAL_ONLY = [{isTrial:true, trialName:'小美', date:'2026-09-04', status:'done'}];
const countDone = new Function('courses', 'todayStr', 'isTrialCourse',
  extractFn('courseKind') + '\n' + extractFn('isNonCountingCourse') + '\n' + extractFn('countsForSalary') + '\n' + extractFn('countDoneInMonth') + '\nreturn countDoneInMonth;')(
  CRS_SALARY, () => '2026-09-30', isTrial);
const countToToday = new Function('courses', 'todayStr', 'isTrialCourse',
  extractFn('courseKind') + '\n' + extractFn('isNonCountingCourse') + '\n' + extractFn('countsForSalary') + '\n' + extractFn('countMonthDoneToToday') + '\nreturn countMonthDoneToToday;')(
  CRS_SALARY, () => '2026-09-30', isTrial);
const salaryMonths = new Function('courses', 'loadExtraIncome', 'isTrialCourse',
  extractFn('courseKind') + '\n' + extractFn('isNonCountingCourse') + '\n' + extractFn('countsForSalary') + '\n' + extractFn('getSalaryMonths') + '\nreturn getSalaryMonths;')(CRS_SALARY, () => [], isTrial);

t('工资口径：体验课不计入课时（decision 2026-09-29）', () => {
  ok(countDone('2026-09') === 2, '应为 2 节常规课，实际 ' + countDone('2026-09'));
  ok(countToToday() === 2, '当月口径同样应为 2，实际 ' + countToToday());
  ok(countDone('2026-06') === 0, '无关月份应为 0');
});
t('工资口径：只有体验课的月份不产生工资课时，也不进工资月份列表', () => {
  const onlyTrial = new Function('courses', 'todayStr', 'isTrialCourse',
    extractFn('courseKind') + '\n' + extractFn('isNonCountingCourse') + '\n' + extractFn('countsForSalary') + '\n' + extractFn('countDoneInMonth') + '\nreturn countDoneInMonth;')(TRIAL_ONLY, () => '2026-09-30', isTrial);
  ok(onlyTrial('2026-09') === 0, '体验课不应计入课时');
  const months = new Function('courses', 'loadExtraIncome', 'isTrialCourse',
    extractFn('courseKind') + '\n' + extractFn('isNonCountingCourse') + '\n' + extractFn('countsForSalary') + '\n' + extractFn('getSalaryMonths') + '\nreturn getSalaryMonths;')(TRIAL_ONLY, () => [], isTrial);
  ok(months().length === 0, '体验课不应产生工资月份，实际 ' + months().join(','));
  ok(salaryMonths().indexOf('2026-09') >= 0, '有常规课的月份应保留');
});

console.log('\n=== 7. 体验课：表单与校验契约 ===');
t('表单含课程类型分段控件，默认选中「常规课」', () => {
  ok(HTML.indexOf('id="fCourseType"') >= 0, '缺少课程类型分段控件');
  ok(HTML.indexOf('data-type="trial"') >= 0, '缺少体验课选项');
  ok(HTML.indexOf('class="seg-btn on" data-type="regular"') >= 0, '默认应选中常规课');
});
t('体验课模式下为自由文本输入框（非下拉）', () => {
  ok(HTML.indexOf('id="fTrialName"') >= 0, '缺少体验课姓名输入框');
  ok(extractFn('setCourseType').indexOf("fTrialRow") >= 0, '应能切换到体验课姓名行');
});
t('常规课校验未被放宽：仍要求必须选择在读学员', () => {
  const body = extractFn('saveCourse');
  ok(body.indexOf("alert('请先选择或新建学员')") >= 0, '常规课「必须选择学员」校验不应被移除');
  ok(body.indexOf("document.getElementById('fStudent').value") >= 0, '常规课仍应读取学员下拉');
});
t('体验课校验：仅要求姓名非空，不做名单校验', () => {
  const body = extractFn('saveCourse');
  ok(body.indexOf("alert('请输入体验课学员姓名')") >= 0, '体验课应校验姓名非空');
  ok(body.indexOf('students.find') < 0 && body.indexOf('students.some') < 0,
     '体验课分支不应出现在读名单校验');
});

console.log('\n=== 8. 课程弹窗「开始 → 结束」自动时长 ===');
const addMinutes = new Function(extractFn('addMinutes') + '\nreturn addMinutes;')();
const buildSync = new Function('document', 'addMinutes', 'updateCourseDurDisplay', 'defaultLessonMinutes', 'courseFormType',
  extractFn('syncEndFromStart') + '\nreturn syncEndFromStart;');
function makeDom(start, end) {
  const nodes = { fStart:{value:start}, fEnd:{value:end}, courseDurDisplay:{textContent:''} };
  return { nodes, doc: { getElementById: id => nodes[id] || null } };
}
const mkSync = (nodes, doc, type='regular') => buildSync(doc, addMinutes, () => {}, t=>({regular:50,online:60,trial:30,home:50})[t], type);

t('addMinutes：开始 + 50 分钟', () => {
  ok(addMinutes('20:00', 50) === '20:50', '实际 ' + addMinutes('20:00', 50));
  ok(addMinutes('09:00', 50) === '09:50', '实际 ' + addMinutes('09:00', 50));
  ok(addMinutes('16:00', 50) === '16:50', '实际 ' + addMinutes('16:00', 50));
});
t('addMinutes：跨零点回绕', () => {
  ok(addMinutes('23:30', 50) === '00:20', '实际 ' + addMinutes('23:30', 50));
});

t('改开始 → 结束自动 = 开始 + 50 分钟', () => {
  const { nodes, doc } = makeDom('20:00', '16:50');
  mkSync(nodes, doc)();
  ok(nodes.fEnd.value === '20:50', '结束应为 20:50，实际 ' + nodes.fEnd.value);
  ok(nodes.courseDurDisplay.textContent === '', '本用例的时长显示为桩函数，不应有内容');
});
t('网课和体验课使用各自时长', () => {
  const { nodes, doc } = makeDom('10:00', '16:50');
  mkSync(nodes, doc, 'online')();
  ok(nodes.fEnd.value === '11:00', '网课应为60分钟');
  mkSync(nodes, doc, 'trial')();
  ok(nodes.fEnd.value === '10:30', '体验课应为30分钟');
});
t('开始为空时不动结束时间', () => {
  const { nodes, doc } = makeDom('', '16:50');
  mkSync(nodes, doc)();
  ok(nodes.fEnd.value === '16:50', '不应改动，实际 ' + nodes.fEnd.value);
});
t('回归（2026-10-11 报障）：手动改过结束时间后，再改开始仍应重算', () => {
  /* 旧版这里会失败：fEnd.dataset.manual 一旦置 1 就永不重置，
     且 fEnd 元素跨弹窗复用 → 用户手动调过一次结束时间，后续自动计算全部失效。 */
  const { nodes, doc } = makeDom('20:00', '16:50');
  const fn = mkSync(nodes, doc);
  fn();                                     // 自动 → 20:50
  nodes.fEnd.value = '21:30';               // 模拟用户手动改成 21:30
  nodes.fStart.value = '09:00';             // 再改开始
  fn();
  ok(nodes.fEnd.value === '09:50', '应重算为 09:50，实际 ' + nodes.fEnd.value);
  nodes.fStart.value = '23:30';
  fn();
  ok(nodes.fEnd.value === '00:20', '再次改动应继续生效（跨零点），实际 ' + nodes.fEnd.value);
});
t('回归：不得再出现「粘性手动标记」dataset.manual 的赋值', () => {
  /* 锁死：该标记是本 bug 的根源，源码中不允许再出现对它的赋值（注释里提及旧字段名不算）。 */
  ok(!/\S+\.dataset\.manual\s*=/.test(HTML), '不应再出现 dataset.manual 粘性标记的赋值');
});
t('开始时间同时监听 change 与 input（选择器里调时间即实时更新）', () => {
  ok(HTML.indexOf("'fStart').addEventListener('change', syncEndFromStart") >= 0, '缺少 fStart change 监听');
  ok(HTML.indexOf("'fStart').addEventListener('input', syncEndFromStart") >= 0, '缺少 fStart input 监听');
});
t('结束时间变动仍会刷新「课时」显示', () => {
  ok(HTML.indexOf("'fEnd').addEventListener('change', updateCourseDurDisplay") >= 0, '缺少 fEnd change 监听');
  ok(HTML.indexOf("'fEnd').addEventListener('input', updateCourseDurDisplay") >= 0, '缺少 fEnd input 监听');
});
t('新增课程的默认值：开始 16:00、结束 16:50', () => {
  const body = extractFn('openCourseModal');
  ok(body.indexOf("fStart').value='16:00'") >= 0, '默认开始应为 16:00');
  ok(body.indexOf("addMinutes('16:00',defaultLessonMinutes('regular'))") >= 0, '默认结束应为 开始+默认时长');
});

console.log('\n=== 9. 课程学员搜索选择器 ===');
t('可见搜索框 + 结果列表 + 隐藏原生下拉同时存在', () => {
  ok(HTML.indexOf('id="fStudentSearch"') >= 0, '缺少学员搜索输入框');
  ok(HTML.indexOf('id="fStudentOptions"') >= 0, '缺少学员结果列表');
  ok(HTML.indexOf('id="fStudent" aria-label="选择学员" hidden') >= 0, '应保留隐藏原生下拉作为数据出口');
});
t('输入姓名实时筛选，点选后回填并关闭列表', () => {
  const sel={value:'s1', dispatchEvent(){ this.changed=true; }};
  const input={value:'', setAttribute(k,v){ this[k]=v; }};
  const list={hidden:true, innerHTML:''};
  const doc={getElementById:id=>({fStudent:sel,fStudentSearch:input,fStudentOptions:list})[id]||null};
  const students=[{id:'s1',name:'胡启桓'},{id:'s2',name:'胡煜千'},{id:'s3',name:'张元锐'}];
  const api=new Function('document','students','Event',[
    extractFn('esc'), extractFn('hideStudentOptions'),
    extractFn('renderStudentOptions'), extractFn('selectStudentOption'),
    'return {renderStudentOptions,selectStudentOption};'
  ].join('\n'))(doc, students, class Event { constructor(type,opts){ this.type=type; Object.assign(this,opts||{}); } });
  input.value='胡';
  api.renderStudentOptions();
  ok(list.hidden===false, '输入后应展开结果列表');
  ok(list.innerHTML.indexOf('胡启桓')>=0 && list.innerHTML.indexOf('胡煜千')>=0, '应列出匹配学员');
  ok(list.innerHTML.indexOf('张元锐')<0, '不应列出不匹配学员');
  ok(list.innerHTML.indexOf('stu-combo-opt active')>=0, '应有默认高亮项供键盘选择');
  api.selectStudentOption('s2');
  ok(sel.value==='s2' && input.value==='胡煜千', '点选应同步隐藏下拉与可见输入框');
  ok(sel.changed===true, '点选应发出 change 事件');
  ok(list.hidden===true && list.innerHTML==='', '点选后应收起并清空结果列表');
});

console.log('\n=== 9.1 新增课程不预选学员（防止静默记错人） ===');
t('学员下拉首项必须是空选项，且新增分支不按索引默认选中第一个学员', () => {
  const sel = { innerHTML: '' };
  const input = { value: 'should-be-cleared', setAttribute(){} };
  const doc = { getElementById: id => ({ fStudent: sel, fStudentSearch: input, fStudentOptions: null })[id] || null };
  const roster = [{ id: 's1', name: '乐乐' }, { id: 's2', name: '郑洁' }];
  const fill = new Function('document', 'students',
    [extractFn('esc'), extractFn('hideStudentOptions'), extractFn('syncStudentSearchFromSelect'), extractFn('fillStudentSelect'), 'return fillStudentSelect;'].join('\n')
  )(doc, roster);
  fill();
  ok(sel.innerHTML.indexOf('<option value="">') === 0, '首项必须是 value="" 的空选项');
  ok(sel.innerHTML.indexOf('乐乐') > 0, '学员仍应全部列出');
  ok(input.value === '', '空选项时搜索框必须清空，不能残留上一个学员名');

  const body = extractFn('openCourseModal');
  ok(body.indexOf("fStudent').selectedIndex=0") < 0, '新增分支不得用 selectedIndex=0（会默认选中第一个学员）');
  ok(body.indexOf("fStudent').value=''") >= 0, '新增分支应显式清空学员选择');
});

console.log('\n' + '─'.repeat(52));
console.log(fail === 0 ? `全部通过：${pass} 项 ✓` : `通过 ${pass} 项，失败 ${fail} 项 ✗`);
process.exit(fail === 0 ? 0 : 1);
