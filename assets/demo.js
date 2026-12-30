import { CONFIG, state } from './config.js?v=20261227p';
import { getActivityDatePart, parse, normalizeLocationNumbering } from './format.js?v=20261230clock3';
import { getActivityState, isMinimumEnabled } from './activity.js?v=20261230clock3';
import { t, localizePresetNote } from './i18n.js?v=20261230clock3';

export const DEMO_ENABLED_KEY = 'signup_bot_demo_enabled_v1';
export const DEMO_DB_KEY = 'signup_bot_demo_db_v2';
export const DEMO_USERS_KEY = 'signup_bot_demo_users_v1';

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function formatDateTime(d = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function normalizeDemoEnd(startRaw, endRaw) {
  if (!endRaw) return '';
  const start = parse(startRaw);
  const end = parse(endRaw);
  if (!isNaN(start) && !isNaN(end) && end <= start && String(startRaw).slice(0, 10) === String(endRaw).slice(0, 10)) {
    return formatDateTime(new Date(end.getTime() + 86400000));
  }
  return endRaw;
}

export function createEmptyDb() {
  return {
    now: formatDateTime(),
    classes: [],
    acts: [],
    regs: [],
    bl: []
  };
}

export function isDemoEnabled() {
  return localStorage.getItem(DEMO_ENABLED_KEY) === '1';
}

export function setDemoEnabled(enabled) {
  if (enabled) {
    localStorage.setItem(DEMO_ENABLED_KEY, '1');
    loadDemoDb();
    if (!localStorage.getItem(DEMO_USERS_KEY)) {
      saveDemoUsers([]);
    }
  } else {
    localStorage.removeItem(DEMO_ENABLED_KEY);
  }
}

function getDeadlineDate(act) {
  const datePart = getActivityDatePart(act);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return null;
  const d = parse(`${datePart} 18:30:00`);
  return isNaN(d) ? null : d;
}

function getDemoCutoffDate(act) {
  const startRaw = act?.start || act?.startTime || '';
  const datePart = String(startRaw).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return null;
  const rawTime = String(act?.cutoffTime || act?.checkTime || '15:30').trim();
  const m = rawTime.match(/^(\d{1,2}):(\d{2})$/);
  const hhmm = m ? `${String(Number(m[1])).padStart(2, '0')}:${m[2]}` : '15:30';
  const d = parse(`${datePart} ${hhmm}:00`);
  return isNaN(d) ? null : d;
}

function judgeDemoActivityCutoff(db, act, now, nowStr) {
  if (!act) return false;
  if (!isMinimumEnabled(act, db.classes || [])) return false;
  const cur = String(act.cutoffResult || '').trim().toUpperCase();
  if (cur === 'FORMED' || cur === 'ABORTED') return false;
  const cutoffDate = getDemoCutoffDate(act);
  if (!cutoffDate || now < cutoffDate) return false;
  act.cutoffResult = 'FORMED';
  act.cutoffJudgedAt = nowStr;
  return true;
}

function nextWaitlistSeq(db, actId) {
  return db.regs
    .filter(r => r.activityId === actId && r.status === 'WAITLIST')
    .reduce((m, r) => Math.max(m, Number(r.queueSeq) || 0), 0) + 1;
}

function reindexWaitlist(db, actId) {
  const list = db.regs
    .filter(r => r.activityId === actId && r.status === 'WAITLIST')
    .sort((a, b) => (Number(a.queueSeq) || 0) - (Number(b.queueSeq) || 0));
  list.forEach((r, idx) => {
    r.queueSeq = idx + 1;
  });
}

function clampSeatedToCapacity(db, act, nowStr) {
  const cap = Math.max(0, Number(act?.capacity || 0));
  const seated = db.regs
    .filter(r => r.activityId === act.id && CONFIG.SEATED.includes(r.status))
    .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  if (seated.length <= cap) return false;

  const overflow = seated.slice(cap);
  for (const reg of overflow) {
    reg.status = 'WAITLIST';
    reg.queueSeq = nextWaitlistSeq(db, act.id);
    reg.demotedAt = nowStr;
  }
  reindexWaitlist(db, act.id);
  return true;
}

function promoteWaitlist(db, act, nowStr) {
  if (!act || act.cutoffResult === 'ABORTED') return;
  const cap = Math.max(0, Number(act?.capacity || 0));
  while (
    db.regs.filter(r => r.activityId === act.id && CONFIG.SEATED.includes(r.status)).length < cap
  ) {
    const next = db.regs
      .filter(r => r.activityId === act.id && r.status === 'WAITLIST')
      .sort((a, b) => (Number(a.queueSeq) || 0) - (Number(b.queueSeq) || 0))[0];
    if (!next) break;
    next.status = 'CONFIRMED';
    next.queueSeq = null;
    next.promotedAt = nowStr;
  }
  reindexWaitlist(db, act.id);
}

function demoBlacklistEnabled(db, act) {
  if (!act.classId) return true;
  return Boolean(db.classes.find(cls => cls.classId === act.classId)?.blacklistEnabled);
}

function demoBlacklisted(db, uid) {
  return db.bl.some(entry => entry.userId === uid && parse(db.now) < parse(entry.until));
}

function reorderDemoBlacklist(db, classId = '') {
  let changed = false;
  for (const act of db.acts) {
    if (!act.classId || (classId && act.classId !== classId) || !demoBlacklistEnabled(db, act)) continue;
    const phase = getActivityState(act, { now: parse(db.now), registrations: db.regs, classes: db.classes }).phase;
    if (phase === 'ENDED' || phase === 'ABORTED') continue;
    const blocked = db.regs.filter(r => r.activityId === act.id && r.status === 'CONFIRMED' && demoBlacklisted(db, r.userId));
    for (const reg of blocked) {
      const replacement = db.regs.filter(r => r.activityId === act.id && r.status === 'WAITLIST' && !demoBlacklisted(db, r.userId))
        .sort((a, b) => (Number(a.queueSeq) || 0) - (Number(b.queueSeq) || 0))[0];
      if (!replacement) break;
      reg.status = 'WAITLIST';
      reg.queueSeq = nextWaitlistSeq(db, act.id);
      replacement.status = 'CONFIRMED';
      replacement.queueSeq = null;
      replacement.createdAt = db.now;
      if (!Array.isArray(db.classAudit)) db.classAudit = [];
      db.classAudit.push({ time: db.now, classId: act.classId, action: 'blacklist_reorder', activityId: act.id, userId: reg.userId, replacementId: replacement.userId });
      reindexWaitlist(db, act.id);
      changed = true;
    }
  }
  return changed;
}

/**
 * 1. 对尚未判定的活动在过 cutoffTime 后执行一次性判定并落库；未达最低人数仍进入补位；
 * 2. 过 18:30 截止时间后，将 PENDING_CONTACT 降级到候补队尾；
 * 3. 非 ABORTED 活动校准容量上限并触发递补。
 */
export function runDemoTick(db) {
  if (!db || !Array.isArray(db.acts) || !Array.isArray(db.regs)) return false;
  const now = parse(db.now);
  if (isNaN(now)) return false;
  const nowStr = db.now || formatDateTime(now);

  let changed = false;
  for (const act of db.acts) {
    if (judgeDemoActivityCutoff(db, act, now, nowStr)) changed = true;

    const deadline = getDeadlineDate(act);
    if (deadline && now > deadline) {
      const pending = db.regs
        .filter(r => r.activityId === act.id && r.status === 'PENDING_CONTACT')
        .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));

      for (const reg of pending) {
        if (act.cutoffResult === 'ABORTED') {
          reg.status = 'CANCELLED';
          reg.queueSeq = null;
        } else {
          reg.status = 'WAITLIST';
          reg.queueSeq = nextWaitlistSeq(db, act.id);
        }
        reg.demotedAt = nowStr;
        changed = true;
      }
    }

    if (act.cutoffResult !== 'ABORTED') {
      const beforeSeated = db.regs
        .filter(r => r.activityId === act.id && CONFIG.SEATED.includes(r.status))
        .map(r => `${r.userId}:${r.status}`)
        .join('|');

      if (clampSeatedToCapacity(db, act, nowStr)) changed = true;
      promoteWaitlist(db, act, nowStr);

      const afterSeated = db.regs
        .filter(r => r.activityId === act.id && CONFIG.SEATED.includes(r.status))
        .map(r => `${r.userId}:${r.status}`)
        .join('|');
      if (beforeSeated !== afterSeated) changed = true;
    }
  }
  if (reorderDemoBlacklist(db)) changed = true;
  return changed;
}

export function loadDemoDb({ tick = true } = {}) {
  let db = null;
  try {
    const raw = localStorage.getItem(DEMO_DB_KEY);
    if (raw) db = JSON.parse(raw);
  } catch {}

  if (!db || !Array.isArray(db.acts)) {
    const empty = createEmptyDb();
    saveDemoDb(empty);
    return empty;
  }

  if (!Array.isArray(db.regs)) db.regs = [];
  if (!Array.isArray(db.bl)) db.bl = [];
  if (!Array.isArray(db.classes)) db.classes = [];
  if (!db.now) db.now = formatDateTime();

  if (tick && runDemoTick(db)) {
    saveDemoDb(db);
  }
  return db;
}

export function saveDemoDb(db) {
  localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db));
}

export function resetDemoDb() {
  const empty = createEmptyDb();
  saveDemoDb(empty);
  saveDemoUsers([]);
  state.db = clone(empty);
  return state.db;
}

export function getGeneratedDemoUsers() {
  try {
    const list = JSON.parse(localStorage.getItem(DEMO_USERS_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveDemoUsers(list) {
  localStorage.setItem(DEMO_USERS_KEY, JSON.stringify([...new Set(list)]));
}

export function createOrSwitchDemoUser(rawId) {
  const uid = String(rawId || '').trim();
  if (!uid) return { ok: false, msg: t('demo.userRequired') };

  const users = getGeneratedDemoUsers();
  if (!users.includes(uid)) {
    users.push(uid);
    saveDemoUsers(users);
  }

  state.authMode = 'manual';
  state.currentUser = uid;
  state.currentName = uid;
  localStorage.setItem(CONFIG.USER_KEY, uid);

  const db = loadDemoDb();
  db.regs.forEach(r => {
    if (r.userId === uid && !r.userName) r.userName = uid;
  });
  saveDemoDb(db);

  document.dispatchEvent(new CustomEvent('bot:userchange'));
  return { ok: true, userId: uid, msg: t('demo.userSwitched', { uid }) };
}

export function deleteDemoUser(uid) {
  const target = String(uid || '').trim();
  if (!target) return { ok: false, msg: t('demo.userRequired') };

  const users = getGeneratedDemoUsers().filter(u => u !== target);
  saveDemoUsers(users);

  const db = loadDemoDb();
  db.regs = db.regs.filter(r => r.userId !== target);
  db.bl = db.bl.filter(b => b.userId !== target);
  db.acts.forEach(act => promoteWaitlist(db, act, db.now));
  saveDemoDb(db);

  if (state.currentUser === target) {
    const fallback = users[0] || '';
    state.currentUser = fallback;
    state.currentName = fallback;
    if (fallback) localStorage.setItem(CONFIG.USER_KEY, fallback);
    else localStorage.removeItem(CONFIG.USER_KEY);
    document.dispatchEvent(new CustomEvent('bot:userchange'));
  }
  return { ok: true, msg: t('demo.userDeleted', { uid: target }) };
}

export function advanceDemoTime({ addMinutes = 0, addHours = 0, addDays = 0, exactStr = '' } = {}) {
  const db = loadDemoDb();
  let next;
  if (exactStr) {
    next = parse(exactStr);
    if (isNaN(next)) return { ok: false, msg: t('demo.timeInvalid') };
  } else {
    const base = parse(db.now) || new Date();
    next = new Date(
      base.getTime() +
      ((addMinutes * 60 + addHours * 3600 + addDays * 86400) * 1000)
    );
  }
  db.now = formatDateTime(next);
  runDemoTick(db);
  saveDemoDb(db);
  state.db = clone(db);
  const nowEl = document.getElementById('nowLabel');
  if (nowEl) nowEl.textContent = db.now;
  const serverNowEl = document.getElementById('adminServerNow');
  if (serverNowEl) serverNowEl.textContent = db.now;
  const demoNowEl = document.getElementById('adminDemoNow');
  if (demoNowEl) demoNowEl.textContent = db.now;
  return { ok: true, now: db.now, msg: t('demo.timeChanged', { time: db.now }) };
}

export async function demoApi(action, payload = {}) {
  const isClassWrite = ['createClass', 'updateClass', 'deleteClass'].includes(action);
  const db = loadDemoDb({ tick: !isClassWrite });
  if (!db.now) db.now = formatDateTime();

  if (action === 'state') {
    state.db = clone(db);
    return { ok: true, data: clone(db) };
  }

  if (isClassWrite) {
    const fail = code => ({ ok: false, code, msg: t(`class.error.${code}`) });
    const current = action === 'createClass' ? null : db.classes.find(cls => cls.classId === payload.classId);
    if (action !== 'createClass' && (!current || current.updatedAt !== payload.expectedUpdatedAt)) return fail('CLASS_CONFLICT');
    if (action === 'deleteClass') {
      const active = db.acts.some(act => {
        if (act.classId !== current.classId) return false;
        const phase = getActivityState(act, { now: parse(db.now), registrations: db.regs, classes: db.classes }).phase;
        return phase !== 'ENDED' && phase !== 'ABORTED';
      });
      if (active) return fail('CLASS_ACTIVE');
      db.classes = db.classes.filter(cls => cls.classId !== current.classId);
      if (!Array.isArray(db.classAudit)) db.classAudit = [];
      db.classAudit.push({ time: db.now, classId: current.classId, action: 'delete' });
      saveDemoDb(db);
      return { ok: true, data: { state: clone(db) } };
    }
    const name = typeof payload.name === 'string' ? payload.name.trim() : '';
    if (!name || Array.from(name).length > 30) return fail('CLASS_NAME_INVALID');
    if (typeof payload.minHeadcountEnabled !== 'boolean' || typeof payload.blacklistEnabled !== 'boolean') return fail('CLASS_INVALID');
    if (db.classes.some(cls => cls.name === name && (!current || cls.classId !== current.classId))) return fail('CLASS_DUPLICATE');
    const previousTime = Date.parse(current?.updatedAt || '');
    const cls = current || { classId: crypto.randomUUID(), sortOrder: db.classes.reduce((max, item) => Math.max(max, item.sortOrder), 0) + 1 };
    cls.name = name;
    cls.minHeadcountEnabled = payload.minHeadcountEnabled;
    cls.blacklistEnabled = payload.blacklistEnabled;
    cls.updatedAt = new Date(Math.max(Date.now(), Number.isNaN(previousTime) ? 0 : previousTime + 1)).toISOString();
    if (!current) db.classes.push(cls);
    if (!Array.isArray(db.classAudit)) db.classAudit = [];
    db.classAudit.push({ time: db.now, classId: cls.classId, action: current ? 'update' : 'create' });
    if (cls.blacklistEnabled) reorderDemoBlacklist(db, cls.classId);
    saveDemoDb(db);
    return { ok: true, data: { classId: cls.classId, state: clone(db) } };
  }

  if (action === 'signup') {
    const { actId, uid, name, kind } = payload;
    const act = db.acts.find(a => a.id === actId);
    if (!act) return { ok: false, msg: t('demo.notFound') };
    const now = parse(db.now);
    if (isNaN(now)) return { ok: false, msg: t('demo.nowInvalid') };
    const status = getActivityState(act, { now, registrations: db.regs, classes: db.classes, userId: uid });
    if (status.phase === 'ABORTED') return { ok: false, msg: t('demo.aborted') };
    if (status.phase === 'ENDED') return { ok: false, msg: t('demo.ended') };
    if (status.deadlinePassed) {
      return { ok: false, msg: t('demo.closed') };
    }
    if (status.registered) return { ok: false, msg: t('demo.duplicate') };
    let registrationStatus = status.joinsWaitlist
      ? 'WAITLIST' : (kind === 'UNREACHABLE' ? 'PENDING_CONTACT' : 'CONFIRMED');

    db.regs = db.regs.filter(r => !(r.activityId === actId && r.userId === uid));
    db.regs.push({
      activityId: actId,
      userId: uid,
      userName: name || uid,
      status: registrationStatus,
      queueSeq: registrationStatus === 'WAITLIST' ? nextWaitlistSeq(db, actId) : null,
      createdAt: db.now
    });
    reindexWaitlist(db, actId);
    reorderDemoBlacklist(db);
    registrationStatus = db.regs.find(r => r.activityId === actId && r.userId === uid).status;
    saveDemoDb(db);
    return { ok: true, msg: t('demo.joined', { status: t(`status.short.${registrationStatus}`) }), data: { status: registrationStatus, state: clone(db) } };
  }

  if (action === 'confirm') {
    const act = db.acts.find(a => a.id === payload.actId);
    if (!act) return { ok: false, msg: t('demo.notFound') };
    const now = parse(db.now);
    if (isNaN(now)) return { ok: false, msg: t('demo.nowInvalid') };
    const activityState = getActivityState(act, { now, registrations: db.regs, classes: db.classes });
    if (activityState.phase === 'ABORTED') return { ok: false, msg: t('demo.aborted') };
    if (activityState.phase === 'ENDED') return { ok: false, msg: t('demo.ended') };
    if (activityState.deadlinePassed) return { ok: false, msg: t('demo.closed') };
    const reg = db.regs.find(r => r.activityId === payload.actId && r.userId === payload.uid);
    if (!reg || reg.status !== 'PENDING_CONTACT') return { ok: false, msg: t('demo.noPending') };
    reg.status = 'CONFIRMED';
    reorderDemoBlacklist(db);
    saveDemoDb(db);
    return { ok: true, msg: t('demo.confirmed'), data: { state: clone(db) } };
  }

  if (action === 'cancel') {
    const act = db.acts.find(a => a.id === payload.actId);
    const reg = db.regs.find(r => r.activityId === payload.actId && r.userId === payload.uid);
    const deadline = act ? getDeadlineDate(act) : null;
    const late = act && reg && CONFIG.SEATED.includes(reg.status) && demoBlacklistEnabled(db, act)
      && deadline && parse(db.now) > deadline;
    if (reg) {
      reg.status = 'CANCELLED';
      reg.queueSeq = null;
    }
    if (late) {
      const until = formatDateTime(new Date(parse(db.now).getTime() + 7 * 24 * 3600000));
      const entry = db.bl.find(item => item.userId === payload.uid);
      if (entry) entry.until = until;
      else db.bl.push({ userId: payload.uid, until });
    }
    if (act && act.cutoffResult !== 'ABORTED') promoteWaitlist(db, act, db.now);
    reorderDemoBlacklist(db);
    saveDemoDb(db);
    return { ok: true, msg: t('demo.cancelled'), data: { state: clone(db) } };
  }

  if (action === 'createActivity') {
    const cls = db.classes.find(item => item.classId === payload.classId);
    if (!cls) return { ok: false, code: 'CLASS_CONFLICT', msg: t('class.error.CLASS_CONFLICT') };
    const nextId = db.acts.reduce((m, a) => Math.max(m, a.id), 0) + 1;
    const datePart = String(payload.start || '').slice(0, 10);
    db.acts.unshift({
      id: nextId,
      classId: cls.classId,
      title: payload.title,
      location: payload.location,
      start: payload.start,
      startTime: payload.start,
      endTime: normalizeDemoEnd(payload.start, payload.end),
      deadline: /^\d{4}-\d{2}-\d{2}$/.test(datePart) ? `${datePart} 18:30:00` : '',
      cutoffTime: payload.cutoffTime || '15:30',
      minCapacity: cls.minHeadcountEnabled
        ? (payload.minCapacity !== undefined && payload.minCapacity !== '' ? Number(payload.minCapacity) : 10)
        : Math.min(payload.minCapacity !== undefined && payload.minCapacity !== '' ? Number(payload.minCapacity) : 10, Number(payload.capacity) || 10),
      capacity: Number(payload.capacity) || 10,
      note: payload.note || '',
      cutoffResult: '',
      cutoffJudgedAt: ''
    });
    saveDemoDb(db);
    return { ok: true, id: nextId, msg: t('demo.created'), data: { state: clone(db) } };
  }

  if (action === 'updateActivity') {
    const act = db.acts.find(a => a.id === payload.id);
    if (!act) return { ok: false, msg: t('demo.notFound') };
    const startChanged = payload.start && payload.start !== act.startTime;
    act.title = payload.title ?? act.title;
    act.location = payload.location ?? act.location;
    act.start = payload.start ?? act.start;
    act.startTime = payload.start ?? act.startTime;
    if (payload.end !== undefined) act.endTime = normalizeDemoEnd(act.startTime, payload.end);
    if (payload.minCapacity !== undefined && payload.minCapacity !== '') {
      act.minCapacity = Number(payload.minCapacity);
    }
    if (payload.cutoffTime !== undefined && payload.cutoffTime !== '') {
      act.cutoffTime = payload.cutoffTime;
    }
    act.capacity = Number(payload.capacity) || act.capacity;
    if (payload.note !== undefined) act.note = payload.note;
    if (payload.forceAborted === true) {
      act.cutoffResult = 'ABORTED';
      act.cutoffJudgedAt = db.now;
    } else if (startChanged && !act.cutoffResult) {
      // 未判定前修改日期/开始时间时保持未判定状态，等待新判定时间触发
      act.cutoffResult = '';
      act.cutoffJudgedAt = '';
    }
    const datePart = String(act.start || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) act.deadline = `${datePart} 18:30:00`;
    if (act.cutoffResult !== 'ABORTED') {
      clampSeatedToCapacity(db, act, db.now);
      promoteWaitlist(db, act, db.now);
    }
    saveDemoDb(db);
    return { ok: true, msg: t('demo.saved'), data: { act, state: clone(db) } };
  }

  if (action === 'abortActivity') {
    const act = db.acts.find(a => a.id === payload.id);
    if (!act) return { ok: false, msg: t('demo.notFound') };
    if (act.cutoffResult === 'ABORTED') return { ok: false, msg: t('demo.aborted') };
    act.cutoffResult = 'ABORTED';
    act.cutoffJudgedAt = db.now;
    saveDemoDb(db);
    return { ok: true, msg: t('demo.abortDone'), data: { act, state: clone(db) } };
  }

  if (action === 'deleteActivity') {
    db.acts = db.acts.filter(a => a.id !== payload.id);
    db.regs = db.regs.filter(r => r.activityId !== payload.id);
    saveDemoDb(db);
    return { ok: true, msg: t('demo.deleted'), data: { state: clone(db) } };
  }

  if (action === 'reserve') {
    const uid = payload.uid || 'U0';
    const act = db.acts.find(a => a.id === payload.actId);
    if (!act) return { ok: false, msg: t('demo.notFound') };
    if (act.cutoffResult === 'ABORTED') return { ok: false, msg: t('demo.aborted') };

    const seated = db.regs.filter(
      r => r.activityId === payload.actId && CONFIG.SEATED.includes(r.status)
    ).length;
    const overCap = seated >= Number(act.capacity || 0);

    if (overCap && !payload.toWaitlist) {
      return { ok: false, needConfirm: true, msg: t('demo.full') };
    }

    const status = overCap ? 'WAITLIST' : 'RESERVED';
    const nextSeq = status === 'WAITLIST' ? nextWaitlistSeq(db, payload.actId) : null;

    db.regs = db.regs.filter(r => !(r.activityId === payload.actId && r.userId === uid));
    db.regs.push({
      activityId: payload.actId,
      userId: uid,
      userName: uid,
      status,
      queueSeq: nextSeq,
      createdAt: db.now
    });
    reindexWaitlist(db, payload.actId);
    saveDemoDb(db);
    return {
      ok: true,
      msg: status === 'WAITLIST'
        ? t('demo.waitlisted', { uid, pos: nextSeq })
        : t('demo.reserved', { uid })
    };
  }

  if (action === 'removeBlacklist') {
    db.bl = db.bl.filter(b => b.userId !== payload.uid);
    saveDemoDb(db);
    return { ok: true, msg: t('demo.blacklistRemoved') };
  }

  if (action === 'openchatSummary') {
    const act = db.acts.find(a => a.id === payload.actId);
    if (!act) return { ok: false, msg: t('demo.notFound') };
    const activeRegs = db.regs.filter(r => r.activityId === act.id && CONFIG.ACTIVE.includes(r.status));
    const seated = activeRegs.filter(r => r.status !== 'WAITLIST');
    const waitlist = activeRegs
      .filter(r => r.status === 'WAITLIST')
      .sort((a, b) => (Number(a.queueSeq) || 0) - (Number(b.queueSeq) || 0));

    const lines = [
      normalizeLocationNumbering(act.title),
      t('demo.summarySeated', { count: seated.length, max: act.capacity }),
      ...seated.map((r, i) => `${i + 1}. ${r.userName || r.userId}`)
    ];
    if (waitlist.length) {
      lines.push(t('demo.summaryWaitlist', { count: waitlist.length }));
      waitlist.forEach((r, i) => lines.push(`#${i + 1} ${r.userName || r.userId}`));
    }
    if (act.note) lines.push('', localizePresetNote(act.note));
    return { ok: true, data: { text: lines.join('\n') } };
  }

  return { ok: false, msg: t('demo.unknownAction', { action }) };
}