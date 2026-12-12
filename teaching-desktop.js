/* GuitarBuddy 教师同步；保留现有课表的业务页面和本地存储键。 */
(function () {
  'use strict';
  const core = window.TeachingCore;
  const CONNECTION = 'gb_teaching_connection';
  const DEFAULT_ENDPOINT = 'https://cloud1-d8g72uobwdbbdb2eb-1452920132.ap-shanghai.app.tcloudbase.com/teaching';
  const CACHE = 'gb_teaching_sync_v1';
  let client = null, connection = null, flushTimer = null, pollTimer = null, retryTimer = null, retryStreak = 0, conflictOpen = false, lastState = 'disconnected', lastSavedAt = 0, lastSyncError = '';
  // CONFLICT（服务端版本已更新）后的补同步：指数退避 + 次数上限，避免两端持续同时编辑时无限 300ms 空转。
  const RETRY_BASE_MS = 300, RETRY_MAX_STREAK = 5;
  function resetRetry() { clearTimeout(retryTimer); retryTimer = null; retryStreak = 0; }
  function scheduleRetry() {
    clearTimeout(retryTimer);
    if (!client || document.hidden) return;
    retryStreak += 1;
    if (retryStreak > RETRY_MAX_STREAK) {
      retryStreak = 0;
      balanceStatus('error');
      status('自动重试未成功，请在教师端核对后手动刷新');
      return;
    }
    retryTimer = setTimeout(() => { retryTimer = null; flush(); }, Math.min(RETRY_BASE_MS * Math.pow(2, retryStreak - 1), 4800));
  }
  const snapshot = () => ({ students, courses, extraIncome: loadExtraIncome() });
  const label = document.createElement('span');
  label.style.cssText = 'display:block;font-size:12px;line-height:1.5;margin:6px 0;';
  label.setAttribute('aria-live', 'polite');
  const button = document.createElement('button');
  button.id = 'btnTeachingConnect'; button.type = 'button'; button.textContent = '连接 GuitarBuddy';
  document.querySelector('.data-tools .acts').prepend(button, label);
  const conflictButton = document.createElement('button');
  conflictButton.type = 'button'; conflictButton.textContent = '处理同步冲突'; conflictButton.hidden = true;
  conflictButton.onclick = () => { if (client && client.conflicts()) resolveConflicts(client.conflicts()); };
  label.after(conflictButton);

  function status(text) { label.textContent = text; }
  function balanceStatus(state) { lastState = state; if(state==='saved')lastSavedAt=Date.now(); window.dispatchEvent(new CustomEvent('teaching-sync-state', { detail: { state } })); }
  // Ordinary schedule sync has no caller-supplied abort, so apply a bounded
  // timeout here. A timeout is an *unknown result*, never a confirmed rejection:
  // the local draft is kept and the next sync re-verifies (requestId idempotency
  // plus expectedRevision concurrency guard prevent duplicate billing/scheduling).
  const SYNC_TIMEOUT_MS = 30000;
  async function request(input, config = connection, signal) {
    let controller = null, timer = null, effectiveSignal = signal;
    if (!signal) {
      controller = new AbortController();
      timer = setTimeout(() => controller.abort(), SYNC_TIMEOUT_MS);
      effectiveSignal = controller.signal;
    }
    try {
      const response = await fetch(config.endpoint, { method: 'POST', headers: { Authorization: 'Bearer ' + config.token, 'Content-Type': 'application/json' }, body: JSON.stringify(input), cache: 'no-store', signal: effectiveSignal });
      const result = await response.json();
      if (!response.ok || !result.ok) { const e = new Error(result.error || '同步服务请求失败'); e.code = result.code; throw e; }
      return result;
    } catch (e) {
      if (e && e.name === 'AbortError' && controller && !signal) {
        const t = new Error('同步请求超时，结果未知，本地修改已保留；请检查网络后重试');
        t.code = 'TIMEOUT';
        throw t;
      }
      throw e;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  let composing = false, deferredRender = false;
  document.addEventListener('compositionstart', () => { composing = true; }, true);
  document.addEventListener('compositionend', () => {
    composing = false;
    if (deferredRender) {
      deferredRender = false;
      setTimeout(() => render(), 0);
    }
  }, true);
  function apply(data) {
    // A successful periodic pull is not itself a data change. Never redraw active forms
    // unless the remote records actually differ from local records (order independent).
    if (core.diff(snapshot(), data, {}).length === 0) return;
    students = data.students; courses = data.courses;
    localStorage.setItem(STORE.students, JSON.stringify(students));
    localStorage.setItem(STORE.courses, JSON.stringify(courses));
    localStorage.setItem(EXTRA_INCOME_KEY, JSON.stringify(data.extraIncome));
    if (composing) deferredRender = true;
    else render();
  }
  function toggleLegacy() {
    for (const id of ['btnImport', 'btnClear']) {
      const node = document.getElementById(id);
      if (node) node.title = connection ? 'GuitarBuddy 已连接：整库覆盖已禁用，请使用逐条编辑或导出备份' : '';
    }
    ['btnCloudBackup', 'btnCloudRestore', 'cloudStatus'].forEach(id => { const el = document.getElementById(id); if (el) el.hidden = !!connection; });
    const toggle = document.getElementById('remindToggle');
    if (connection && toggle) {
      toggle.disabled = true;
      document.getElementById('remindSub').textContent = '原提醒使用旧备份数据；教师端订阅提醒待配置';
    }
    button.textContent = connection ? 'GuitarBuddy 连接设置' : '连接 GuitarBuddy';
  }
  function start(initial) {
    lastSyncError = '';
    balanceStatus('disconnected');
    const config = { ...connection };
    let instance;
    instance = window.TeachingSync.create({
      request: input => request(input, config),
      load: () => initial || (() => { const saved = JSON.parse(localStorage.getItem(CACHE) || 'null'); return saved ? { ...saved, data: snapshot() } : { base: core.empty(), data: snapshot(), versions: {}, revision: 0 }; })(),
      save: state => { if (client === instance) localStorage.setItem(CACHE, JSON.stringify(state)); },
      onChange: (state, detail) => {
        if (client !== instance) return;
        const labels = { syncing: '正在与教师端同步…', pending: '本地已保存 · 待同步', saved: '教师端与电脑已同步', retry: '检测到新版本，正在重新检查', conflict: '同一记录在两端修改，请处理冲突', error: '同步失败 · 本地修改已保留' };
        status(labels[state] || state);
        if (state === 'saved' || state === 'pending') apply(client.getData());
        if (state === 'error') lastSyncError = detail?.code || (detail?.name === 'TypeError' ? 'NETWORK' : 'UNKNOWN');
        else if (state === 'saved') lastSyncError = '';
        balanceStatus(state);
        if (state === 'error') label.textContent += '：' + detail.message;
        if (state === 'retry') scheduleRetry();
        else if (state !== 'syncing') resetRetry();
        conflictButton.hidden = state !== 'conflict';
        if (state === 'conflict') resolveConflicts(detail);
      },
    });
    client = instance;
    toggleLegacy(); flush();
  }
  // 后台轮询按状态自适应：有未同步修改时 15 秒重试，空闲时 5 分钟即可。
  // 原实现用固定 15 秒的 setInterval 无条件 pull，即使无改动也照样发请求，
  // 是云端调用次数暴涨的直接原因。编辑后的即时同步仍由 schedule() 负责（500ms）。
  const POLL_DIRTY_MS = 15000;
  const POLL_IDLE_MS = 300000;
  // force：本次是「刚编辑完」的推送，不再受可见性限制。
  // 反例：老师排完课立刻切到微信开发者工具看小程序，标签页进入 hidden，
  // 旧逻辑会直接 return，改动要等切回浏览器或下一次轮询才上传，
  // 小程序端就会看到「课表没更新」。后台标签页仍可发 fetch，推送照常完成。
  // 定时轮询（pollTick）与冲突重试仍按 document.hidden 跳过，不增加空闲调用。
  async function flush(force) {
    if (!client || (document.hidden && !force)) return;
    const ok = await client.sync();
    if (ok && client.dirty()) schedule();
  }
  function schedule() { clearTimeout(flushTimer); flushTimer = setTimeout(() => flush(true), 500); }
  function pollTick() {
    // 每次 tick 都 pull，保留「教师端改动电脑端可见」的双向同步；
    // 只是把空闲间隔从 15 秒拉长到 5 分钟。用户切回页面时由 visibilitychange 立即同步。
    if (client && !document.hidden) flush();
    clearTimeout(pollTimer);
    pollTimer = setTimeout(pollTick, client && client.dirty() ? POLL_DIRTY_MS : POLL_IDLE_MS);
  }
  function changed() {
    if (!client) { balanceStatus('disconnected'); return; }
    try { client.write(snapshot()); schedule(); }
    catch (e) {
      // Physical deletion is not a valid local draft: restore the last safe snapshot.
      if (/禁止直接删除学员或课程/.test(e.message)) apply(client.getData());
      status('本地修改未同步：' + e.message); balanceStatus('error');
    }
  }
  function dialog(title) {
    const d = document.createElement('dialog');
    d.style.cssText = 'max-width:520px;width:calc(100% - 32px);border:1px solid #dfd9cc;border-radius:16px;padding:24px;color:#392e24;background:#fffdf8;';
    const h = document.createElement('h3'); h.textContent = title; d.append(h);
    const close = document.createElement('button'); close.textContent = '关闭'; close.type = 'button'; close.style.marginTop = '18px'; close.onclick = () => d.close();
    document.body.append(d); d.addEventListener('close', () => d.remove(), { once: true });
    return { d, close };
  }
  function resolveConflicts(conflicts) {
    if (conflictOpen) return; conflictOpen = true;
    const fieldsOnly = conflicts.length > 0 && conflicts.every(c => (c.kind === 'courses' && c.fields) || c.nameConflict);
    const { d, close } = dialog(fieldsOnly ? '同一项目在两端修改' : '同一记录在两端修改');
    const explain = document.createElement('p');
    explain.textContent = fieldsOnly ? '下面只列有冲突的项目。选本机或云端，只会替换这些项目，其他改动会自动保留。' : '下面列出待确认的冲突。课程已列出的项目按字段处理，其他冲突仍按整条记录处理。';
    d.append(explain);
    const describe = x => x ? JSON.stringify(x, null, 2) : '已删除';
    conflicts.forEach(c => {
      const h = document.createElement('h4'); h.textContent = c.kind === 'students' ? '学员：' + (c.local?.name || c.remote?.name || c.id) : c.kind + ' / ' + c.id;
      const pre = document.createElement('pre'); pre.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;';
      pre.textContent = '本机：\n' + describe(c.local) + '\n\n云端：\n' + describe(c.remote);
      d.append(h);
      if (c.kind === 'students' && c.nameConflict) {
        const comparison = document.createElement('p');
        comparison.textContent = '学员名称 · 本机：' + c.local.name + '；云端：' + c.remote.name;
        d.append(comparison);
      } else if (c.kind === 'students' && c.local && c.remote) {
        const names = window.TeachingStudentStatus.labels;
        const comparison = document.createElement('p'); comparison.textContent = '本机状态：' + (names[c.local.stuStatus || 'active'] || '未知') + '；GuitarBuddy 状态：' + (names[c.remote.stuStatus || 'active'] || '未知');
        const details = document.createElement('details'), summary = document.createElement('summary'); summary.textContent = '查看完整记录差异'; details.append(summary, pre); d.append(comparison, details);
      } else if (c.kind === 'courses' && c.fields) {
        h.textContent = '课程：' + [c.local.date, c.local.start].filter(Boolean).join(' ');
        const labels = { lessonContent: '上课内容', homework: '作业', note: '备注', song: '曲目', focus: '重点', instrument: '乐器', attendance: '上课状态', slot: '上课时间', type: '课程类型' };
        const valueText = (key, value) => {
          if (key === 'attendance' && value) return [core.STATUS[value.status] || value.status, value.leaveReason].filter(Boolean).join(' · ') || '未填写';
          if (key === 'slot' && value) return [value.date, value.start, value.end].filter(Boolean).join(' ');
          if (key === 'type' && value) {
            const type = value.courseCategory || value.courseType;
            return ({ regular: '常规课', trial: '体验课', online: '网课', home: '上门教学' })[type] || type || '未填写';
          }
          if (value == null || value === '') return '未填写';
          return typeof value === 'object' ? JSON.stringify(value) : String(value);
        };
        for (const key of c.fields) {
          const heading = document.createElement('h5'); heading.textContent = Object.hasOwn(labels, key) ? labels[key] : key;
          const comparison = document.createElement('pre'); comparison.style.cssText = pre.style.cssText;
          comparison.textContent = '本机：' + valueText(key, c.localFields[key]) + '\n云端：' + valueText(key, c.remoteFields[key]);
          d.append(heading, comparison);
        }
      } else d.append(pre);
    });
    const accountConflict = conflicts.some(c => c.kind === 'students' && !c.localRenameOnly &&
      !core.same(c.local && c.local.lessonAccount || null, c.remote && c.remote.lessonAccount || null));
    if (accountConflict) {
      const warning = document.createElement('p');
      warning.textContent = '检测到课包流水冲突。请先导出本机备份并逐条核对余额；为避免重复充值，不允许用本机旧课包覆盖云端。采用云端版本会舍弃未同步的本机课包修改，不能直接重复充值。';
      warning.style.color = '#9f4938'; warning.setAttribute('role','alert'); d.append(warning);
    }
    [true, false].forEach(useLocal => {
      const b = document.createElement('button'); b.textContent = fieldsOnly
        ? (useLocal ? '冲突项用本机' : '冲突项用云端')
        : (useLocal ? '保留本机版本' : '采用云端版本');
      b.disabled = accountConflict && useLocal;
      if (b.disabled) b.title = '课包冲突不能用本机版本覆盖云端，请先核对流水';
      b.onclick = () => {
        if (accountConflict && !useLocal && !window.confirm('确认已导出本机备份并核对课包？采用云端会舍弃本机未同步的课包修改，不能直接重复充值。')) return;
        try {
          const latest = client.conflicts();
          if (!core.same(latest, conflicts)) {
            d.addEventListener('close', () => { if (latest) resolveConflicts(latest); else flush(); }, { once: true });
            d.close();
            return;
          }
          client.resolve(useLocal); d.close(); flush();
        }
        catch (e) { window.alert('无法处理冲突：' + e.message); }
      };
      b.style.marginRight = '10px'; d.append(b);
    });
    if (conflicts.some(c => c.kind === 'students')) {
      const stateHint = document.createElement('p'); stateHint.textContent = '学员状态冲突会保留云端最新课包；未采用的本机状态操作会标记在历史中。'; d.append(stateHint);
    }
    close.textContent = '稍后处理'; d.append(close); d.addEventListener('close', () => { conflictOpen = false; }, { once: true }); d.showModal();
  }
  // Package operations are the only write path for lessonAccount on desktop.
  // They require a fresh cloud pull and an acknowledged push before success.
  const packageWriter = window.TeachingPackageActions.create({
    connected: () => !!connection && !!client,
    client: () => client,
    request: input => request(input),
    today: () => todayStr(),
    now: () => new Date().toISOString(),
  });
  window.TeachingDesktopPackages = {
    ready: () => !!connection && !!client && lastState === 'saved' && !client.dirty() && !client.conflicts() && !packageWriter.isBusy(),
    commit: input => packageWriter.commit(input),
  };
  function homeworkBlocked() {
    const issue = (code, note) => Object.assign(new Error(note), { code });
    if (!connection || !client) return issue('NO_CONNECTION', '尚未连接 GuitarBuddy，请在连接设置里核对。');
    if (navigator.onLine === false) return issue('OFFLINE', '工作台已连接，但当前没有网络。恢复网络后重新读取。');
    if (client.conflicts()) return issue('SYNC_CONFLICT', '工作台已连接，但存在同步冲突。请处理冲突后重新读取。');
    if (client.dirty()) return issue('SYNC_PENDING', '工作台已连接，但有本地修改尚未同步。同步完成后再读取。');
    if (lastState === 'error') {
      if (['FORBIDDEN','UNAUTHORIZED','INVALID_TOKEN','TOKEN_EXPIRED','AUTH_REQUIRED'].includes(lastSyncError))
        return issue('AUTH_REQUIRED', '云端没有接受当前教师连接，请在连接设置核对口令。');
      if (['TIMEOUT','NETWORK'].includes(lastSyncError))
        return issue(lastSyncError, '工作台已连接，但这次云端响应超时或网络失败。');
      return issue('SYNC_ERROR', '工作台已连接，但读取最新课表失败。可重新读取。');
    }
    return issue('SYNC_NOT_READY', '工作台已连接，尚未完成同步，请稍后重新读取。');
  }
  window.TeachingDesktopHomework = {
    ready: () => !!connection && !!client && lastState === 'saved' && Date.now()-lastSavedAt>=0 && Date.now()-lastSavedAt<=60000 && navigator.onLine!==false && !client.dirty() && !client.conflicts(),
    async prepare() {
      if (this.ready()) return;
      if (!connection || !client || navigator.onLine === false || client.dirty() || client.conflicts())
        throw homeworkBlocked();
      const selected = connection, selectedClient = client;
      await selectedClient.sync({ readOnly: true });
      if (selected !== connection || selectedClient !== client)
        throw Object.assign(new Error('教师连接已变化，请重新核对课程。'), { code: 'CONNECTION_CHANGED' });
      if (!this.ready()) throw homeworkBlocked();
    },
    async scope() {
      if (!this.ready()) throw homeworkBlocked();
      const selected = connection;
      const result = await request({ action: 'status' }, selected);
      if (selected !== connection || !result.workspaceId || !result.authorized) throw new Error('教师连接已变化，请重新连接');
      return result.workspaceId;
    },
    async request(input, expectedWorkspaceId) {
      // Plan reads may refresh stale state on demand. Drafts, publishing and
      // assessment retain the same fresh-sync guard and never auto-retry.
      if (!this.ready() && ['teacherCoursePlan','teacherCoursePlans'].includes(input?.action)) await this.prepare();
      if (!this.ready()) throw homeworkBlocked();
      if (!input || !['generateHomeworkDraft', 'teacherCoursePlan', 'teacherCoursePlans', 'teacherSheetCatalog', 'teacherPracticeState', 'teacherBindingInfo', 'teacherKnowledgeCatalog', 'teacherSheetInteractiveEntry', 'saveMixedDraft', 'publishMixed', 'reviewMixed', 'assessMixed', 'renameMixed', 'editMixedTask', 'revokeMixed', 'updateMixedAssessment', 'deleteMixedAssessment', 'withdrawMixed', 'linkMixedKnowledge', 'saveLegacyCandidate', 'publishLegacyCandidate'].includes(input.action)) throw new Error('该作业操作暂未开放');
      const selected=connection, controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),input.action==='generateHomeworkDraft'?60000:15000);
      try {
        const result=await request({ action: 'desktopHomework', request: input, ...(expectedWorkspaceId ? {expectedWorkspaceId} : {}) },selected,controller.signal);
        if (selected!==connection) throw new Error('教师连接已变化，请重新核对结果');
        return result;
      } catch(error) {
        if(error.name==='AbortError') { const timeout = new Error('请求超时'); timeout.code = 'TIMEOUT'; throw timeout; }
        throw error;
      } finally { clearTimeout(timer); }
    },
  };
  button.onclick = () => {
    const { d, close } = dialog('连接 GuitarBuddy 教师端');
    const text = document.createElement('p'); text.textContent = '在小程序「教师小天地 → 设置」生成连接口令。首次连接前请导出当前课表备份。'; d.append(text);
    function input(title, type, value) { const l = document.createElement('label'); l.textContent = title; l.style.display = 'block'; l.style.margin = '12px 0'; const i = document.createElement('input'); i.type = type; i.value = value || ''; i.style.cssText = 'display:block;width:100%;box-sizing:border-box;padding:10px;margin-top:6px;'; l.append(i); d.append(l); return i; }
    const endpoint = input('教学云函数 HTTPS 地址', 'url', connection && connection.endpoint || DEFAULT_ENDPOINT);
    const token = input('电脑连接口令', 'password', ''); token.autocomplete = 'off';
    const mode = document.createElement('select');
    [['cloud', '使用教师端数据（替换本机数据）'], ['merge', '将电脑数据合并到教师端']].forEach(([value, name]) => { const option = document.createElement('option'); option.value = value; option.textContent = name; mode.append(option); });
    mode.style.cssText = 'width:100%;padding:10px;margin:12px 0;'; d.append(mode);
    const feedback = document.createElement('p'); feedback.setAttribute('role', 'status'); d.append(feedback);
    const connect = document.createElement('button'); connect.textContent = '连接并预览数据量'; connect.type = 'button';
    connect.onclick = async () => {
      connect.disabled = true;
      try {
        const url = new URL(endpoint.value.trim());
        if (url.protocol !== 'https:' || url.username || url.password || url.hash) throw new Error('请填写有效的 HTTPS 云函数地址');
        const config = { endpoint: url.href, token: token.value.trim() };
        if (!/^[a-f0-9]{64}$/.test(config.token)) throw new Error('连接口令格式不正确');
        const remote = await request({ action: 'pull' }, config);
        const current = core.normalize(snapshot());
        const counts = '电脑：' + current.students.length + ' 名学员、' + current.courses.length + ' 节课、' + current.extraIncome.length + ' 笔收入。\n教师端：' + remote.data.students.length + ' 名学员、' + remote.data.courses.length + ' 节课、' + remote.data.extraIncome.length + ' 笔收入。';
        if (!window.confirm(counts + '\n\n' + (mode.value === 'cloud' ? '使用教师端数据替换本机？' : '将电脑数据合并上传？同一记录冲突时会再次提示。'))) return;
        connection = config;
        const initial = mode.value === 'cloud' ? { base: remote.data, data: remote.data, versions: remote.versions, revision: remote.revision } : { base: core.empty(), data: current, versions: {}, revision: 0 };
        localStorage.setItem(CONNECTION, JSON.stringify(connection)); localStorage.setItem(CACHE, JSON.stringify(initial));
        if (mode.value === 'cloud') apply(remote.data);
        start(initial); d.close();
      } catch (e) { feedback.textContent = e.message; }
      finally { connect.disabled = false; }
    };
    d.append(connect);
    if (connection) {
      const disconnect = document.createElement('button'); disconnect.textContent = '断开本机连接'; disconnect.type = 'button'; disconnect.style.margin = '12px';
      disconnect.onclick = () => { if (!window.confirm('断开连接？本地数据保留，未同步修改请先导出备份。')) return; client = null; connection = null; localStorage.removeItem(CONNECTION); localStorage.removeItem(CACHE); clearTimeout(flushTimer); clearTimeout(pollTimer); resetRetry(); toggleLegacy(); balanceStatus('disconnected'); status('已断开，本地数据保留；刷新页面可重新使用原云备份'); d.close(); };
      d.append(disconnect);
    }
    d.append(close); d.showModal();
  };
  const originalSaveStudents = saveStudents, originalSaveCourses = saveCourses, originalSaveIncome = saveExtraIncome;
  saveStudents = function () { originalSaveStudents(); changed(); };
  saveCourses = function () { originalSaveCourses(); changed(); };
  saveExtraIncome = function (records) { originalSaveIncome(records); changed(); };
  window.addEventListener('online', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) resetRetry(); else flush(); });
  // 用自适应 setTimeout 链替代原固定 15 秒 interval：
  // 空闲 5 分钟轮询一次，未同步时才回到 15 秒，断开连接时完全停止请求。
  clearTimeout(pollTimer);
  pollTimer = setTimeout(pollTick, POLL_IDLE_MS);
  try { connection = JSON.parse(localStorage.getItem(CONNECTION) || 'null'); if (connection) start(); }
  catch (e) { status('连接配置无法读取，请重新连接'); balanceStatus('error'); }
}());
