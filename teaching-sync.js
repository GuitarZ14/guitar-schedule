(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./teaching-core'), require('./teaching-student-status'));
  else root.TeachingSync = factory(root.TeachingCore, root.TeachingStudentStatus);
}(typeof globalThis !== 'undefined' ? globalThis : this, function (core, status) {
  'use strict';
  const onlyStatus = (old, next) => old && next && core.same(status.withoutStatus(old), status.withoutStatus(next));
  const withoutName = record => Object.fromEntries(Object.entries(record).filter(([key]) => key !== 'name'));
  const onlyName = (old, next) => old && next && next.name !== old.name && core.same(withoutName(old), withoutName(next));
  function confirmsOperation(op, saved) {
    if (core.same(op.data, saved)) return true;
    if (!op.data || !saved || !['students', 'courses'].includes(op.kind)) return false;
    const field = op.kind === 'students' ? 'stuStatusHistory' : 'attendanceHistory';
    const expected = { ...op.data }, actual = { ...saved };
    const history = Array.isArray(expected[field]) ? expected[field] : [];
    const savedHistory = Array.isArray(actual[field]) ? actual[field] : [];
    delete expected[field]; delete actual[field];
    return core.same(expected, actual) && history.every(entry => savedHistory.some(item => core.same(entry, item)));
  }
  // Compare each field to the last acknowledged snapshot. Keep dependent
  // scheduling and attendance fields together rather than mixing half a change.
  const courseGroups = {
    student: ['studentId', 'isTrial', 'trialName'],
    slot: ['date', 'start', 'end'],
    type: ['courseType', 'courseCategory'],
    attendance: ['status', 'leaveReason', 'attendanceUpdatedAt'],
  };
  const groupedCourseFields = new Set(['id', 'attendanceHistory', ...Object.values(courseGroups).flat()]);
  const selectFields = (record, keys) => Object.fromEntries(keys.filter(k => Object.hasOwn(record, k)).map(k => [k, record[k]]));
  function mergeCourse(old, local, remote, preferLocal = true) {
    // Never auto-attach notes or attendance written for one student to another.
    const mine = selectFields(local, courseGroups.student);
    const theirs = selectFields(remote, courseGroups.student);
    const original = selectFields(old, courseGroups.student);
    if (!core.same(mine, original) || !core.same(theirs, original)) return null;
    const fields = [];
    let attendanceConflict = false;
    function pick(before, a, b, field) {
      if (core.same(a, before)) return b;
      if (core.same(b, before) || core.same(a, b)) return a;
      fields.push(field);
      if (field === 'attendance') attendanceConflict = true;
      return preferLocal ? a : b;
    }
    const pairs = [['id', old.id]];
    for (const [field, keys] of Object.entries(courseGroups)) {
      const before = selectFields(old, keys), a = selectFields(local, keys), b = selectFields(remote, keys);
      // A timestamp alone is not a competing decision when both sides record the
      // same status and reason (e.g. the same class completed on both devices).
      const stateFields = ['status', 'leaveReason'];
      const chosen = field === 'attendance' && core.same(selectFields(a, stateFields), selectFields(b, stateFields))
        ? ((a.attendanceUpdatedAt || '') > (b.attendanceUpdatedAt || '') ? a : b)
        : pick(before, a, b, field);
      pairs.push(...Object.entries(chosen));
    }
    for (const key of new Set([...Object.keys(old), ...Object.keys(local), ...Object.keys(remote)])) {
      if (groupedCourseFields.has(key)) continue;
      const chosen = pick(selectFields(old, [key]), selectFields(local, [key]), selectFields(remote, [key]), key);
      pairs.push(...Object.entries(chosen));
    }
    const history = [], historyInputs = [old, remote, ...(!attendanceConflict || preferLocal ? [local] : [])];
    for (const record of historyInputs) {
      for (const entry of (Array.isArray(record.attendanceHistory) ? record.attendanceHistory : [])) {
        if (!history.some(saved => core.same(saved, entry))) history.push(entry);
      }
    }
    if (history.length || historyInputs.some(record => Array.isArray(record.attendanceHistory))) pairs.push(['attendanceHistory', history]);
    const value = Object.fromEntries(pairs);
    try { core.validate('courses', value); } catch (_) { return null; }
    return { value, fields };
  }
  function courseConflictFields(record, fields) {
    return Object.fromEntries(fields.map(field => [field, courseGroups[field]
      ? selectFields(record, courseGroups[field]) : (Object.hasOwn(record, field) ? record[field] : null)]));
  }
  function merge(base, local, remote) {
    const result = core.merge(base, local, remote);
    // A state-only edit may merge with remote profile/package changes. A state
    // changed differently on both devices still requires an explicit decision.
    result.conflicts = result.conflicts.filter(c => {
      if (c.kind === 'courses' && c.local && c.remote) {
        const old = base.courses.find(s => s.id === c.id);
        const combined = old && mergeCourse(old, c.local, c.remote);
        if (combined) {
          result.data.courses = result.data.courses.map(s => s.id === c.id ? combined.value : s);
          if (!combined.fields.length) return false;
          c.fields = combined.fields;
          c.localFields = courseConflictFields(c.local, c.fields);
          c.remoteFields = courseConflictFields(c.remote, c.fields);
        }
        return true;
      }
      const old = base.students.find(s => s.id === c.id);
      if (c.kind !== 'students' || !old || !c.local || !c.remote) return true;
      const renamedHere = onlyName(old, c.local), renamedThere = onlyName(old, c.remote);
      if (renamedHere || renamedThere) {
        const bothRenamed = c.local.name !== old.name && c.remote.name !== old.name;
        if (bothRenamed && c.local.name !== c.remote.name) {
          c.nameConflict = true;
          c.localRenameOnly = renamedHere;
          return true;
        }
        const value = renamedHere ? { ...c.remote, name: c.local.name } : { ...c.local, name: c.remote.name };
        result.data.students = result.data.students.map(s => s.id === c.id ? value : s);
        return false;
      }
      let value;
      if (onlyStatus(old, c.local) && [status.current(old), status.current(c.local)].includes(status.current(c.remote))) value = { ...c.remote, stuStatus: status.current(c.local) };
      else if (onlyStatus(old, c.remote) && status.current(c.local) === status.current(old)) value = { ...c.local, stuStatus: status.current(c.remote) };
      if (!value) return true;
      value.stuStatusHistory = status.mergeHistory(c.local, c.remote);
      result.data.students = result.data.students.map(s => s.id === c.id ? value : s);
      return false;
    });
    return result;
  }
  function create(options) {
    const loaded = options.load();
    let state = loaded || { base: core.empty(), data: core.empty(), versions: {}, revision: 0 };
    let running = null, pendingConflict = loaded && loaded.pendingConflict || null;
    const emit = (value, detail) => options.onChange && options.onChange(value, detail);
    const persist = () => options.save(core.clone({ ...state, pendingConflict }));
    const hold = (remote, merged) => { pendingConflict = { remote, merged }; persist(); emit('conflict', merged.conflicts); };
    function valid(response) {
      if (!response || !response.data || !response.versions || !Number.isInteger(response.revision)) throw new Error('同步响应不完整');
      core.normalize(response.data);
      return response;
    }
    const api = {
      getData: () => core.clone(state.data),
      dirty: () => core.diff(state.base, state.data, state.versions).length > 0,
      write(data) {
        const next = core.normalize(data);
        // Teaching records may own published homework and financial history in other collections.
        // Do not allow legacy UI paths to stage a physical deletion for cloud sync.
        for (const kind of ['students', 'courses']) {
          const nextIds = new Set(next[kind].map(item => item.id));
          if (state.data[kind].some(item => !nextIds.has(item.id)))
            throw new Error('禁止直接删除学员或课程，请通过停课、结课、取消或隐藏保留历史');
        }
        state.data = next; persist();
        const conflicts = api.conflicts();
        emit(conflicts ? 'conflict' : 'pending', conflicts);
      },
      conflicts() {
        if (!pendingConflict) return null;
        const conflicts = merge(state.base, state.data, pendingConflict.remote.data).conflicts;
        return conflicts.length ? core.clone(conflicts) : null;
      },
      resolve(useLocal) {
        if (!pendingConflict) return;
        const { remote } = pendingConflict;
        const latest = merge(state.base, state.data, remote.data);
        latest.conflicts.forEach(c => {
          let chosen = useLocal ? c.local : c.remote;
          if (c.kind === 'courses' && c.fields) {
            const before = state.base.courses.find(s => s.id === c.id);
            const combined = mergeCourse(before, c.local, c.remote, useLocal);
            if (!combined) throw new Error('课程字段组合无效，请重新核对');
            chosen = combined.value;
          }
          const old = state.base.students.find(s => s.id === c.id);
          if (c.kind === 'students' && chosen && c.local && c.remote && (onlyName(old, c.local) || onlyName(old, c.remote))) {
            // Only the conflicting name is chosen. Keep the other side's unrelated edits.
            const otherFields = onlyName(old, c.local) ? c.remote : c.local;
            chosen = { ...otherFields, name: chosen.name };
          }
          else if (c.kind === 'students' && chosen && c.local && c.remote && onlyStatus(old, c.local)) {
            // Resolve only the requested state; always retain the newest cloud
            // account/profile. Keep rejected local attempts as such in history.
            const localHistory = status.history(c.local).map(entry => status.history(old).some(e => e.id === entry.id) ? entry : { ...entry, outcome: 'discarded' });
            chosen = { ...c.remote, stuStatusHistory: status.mergeHistory({stuStatusHistory:localHistory}, c.remote) };
            if (useLocal) chosen = status.change(chosen, status.current(c.local), '同步冲突：确认保留本机状态', 'resolve_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8), new Date().toISOString());
          }
          if (c.kind === 'students' && chosen && c.remote) {
            chosen = { ...chosen };
            if (c.remote.lessonAccount) chosen.lessonAccount = core.clone(c.remote.lessonAccount);
            else delete chosen.lessonAccount;
          }
          latest.data[c.kind] = latest.data[c.kind].filter(x => x.id !== c.id);
          if (chosen) latest.data[c.kind].push(chosen);
        });
        state = { base: remote.data, data: latest.data, versions: remote.versions, revision: remote.revision };
        pendingConflict = null; persist(); emit(api.dirty() ? 'pending' : 'saved');
      },
      sync({ readOnly = false } = {}) {
        if (running) return running;
        if (pendingConflict) {
          const conflicts = api.conflicts();
          if (conflicts) { emit('conflict', conflicts); return Promise.resolve(false); }
          // Re-evaluate old whole-record conflicts after updating the client.
          // Re-pull before sending, since the held server revision may be stale.
          pendingConflict = null; persist();
        }
        running = (async () => {
          emit('syncing');
          try {
            const remote = valid(await options.request({ action: 'pull' }));
            const merged = merge(state.base, state.data, remote.data);
            if (merged.conflicts.length) { hold(remote, merged); return false; }
            const localAtSend = core.clone(state.data);
            const sent = merged.data;
            const ops = core.diff(remote.data, sent, remote.versions);
            // Opening a homework tab is a read, not permission to push edits
            // that might have arrived while this pull was in flight.
            if (readOnly && ops.length) { emit('pending'); return false; }
            if (ops.some(op => ['students','courses'].includes(op.kind) && op.data == null))
              throw new Error('检测到待同步的物理删除记录，已阻止上传。请保留历史并从备份核对');
            const saved = ops.length ? valid(await options.request({ action: 'push', operations: ops })) : remote;
            if (ops.some(op => !confirmsOperation(op, saved.data[op.kind].find(x => x.id === op.id) || null))) throw new Error('云端返回结果未确认本次更改，本地修改已保留');
            // Only edits made while this request was running remain pending.
            const final = merge(localAtSend, state.data, saved.data);
            if (final.conflicts.length) { hold(saved, final); return false; }
            state = { base: saved.data, data: final.data, versions: saved.versions, revision: saved.revision };
            pendingConflict = null; persist(); emit(api.dirty() ? 'pending' : 'saved'); return true;
          } catch (e) { emit(e.code === 'CONFLICT' ? 'retry' : 'error', e); return false; }
          finally { running = null; }
        })();
        return running;
      },
    };
    return api;
  }
  return { create };
}));
