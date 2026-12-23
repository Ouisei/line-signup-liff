import { CONFIG, state } from './config.js';
import { parse } from './format.js';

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

export function createEmptyDb() {
  return {
    now: formatDateTime(),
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

export function loadDemoDb() {
  try {
    const raw = localStorage.getItem(DEMO_DB_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  const empty = createEmptyDb();
  saveDemoDb(empty);
  return empty;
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
  if (!uid) return { ok: false, msg: '请输入用户 ID' };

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
  return { ok: true, userId: uid, msg: `已切换至演示用户 ${uid}` };
}

export function deleteDemoUser(uid) {
  const target = String(uid || '').trim();
  if (!target) return { ok: false, msg: '用户 ID 为空' };

  const users = getGeneratedDemoUsers().filter(u => u !== target);
  saveDemoUsers(users);

  const db = loadDemoDb();
  db.regs = db.regs.filter(r => r.userId !== target);
  db.bl = db.bl.filter(b => b.userId !== target);
  saveDemoDb(db);

  if (state.currentUser === target) {
    const fallback = users[0] || '';
    state.currentUser = fallback;
    state.currentName = fallback;
    if (fallback) localStorage.setItem(CONFIG.USER_KEY, fallback);
    else localStorage.removeItem(CONFIG.USER_KEY);
    document.dispatchEvent(new CustomEvent('bot:userchange'));
  }
  return { ok: true, msg: `已删除演示用户 ${target}` };
}

export function advanceDemoTime({ addMinutes = 0, addHours = 0, addDays = 0, exactStr = '' } = {}) {
  const db = loadDemoDb();
  let next;
  if (exactStr) {
    next = parse(exactStr);
    if (isNaN(next)) return { ok: false, msg: '时间格式无效' };
  } else {
    const base = parse(db.now) || new Date();
    next = new Date(
      base.getTime() +
      ((addMinutes * 60 + addHours * 3600 + addDays * 86400) * 1000)
    );
  }
  db.now = formatDateTime(next);
  saveDemoDb(db);
  state.db = clone(db);
  const nowEl = document.getElementById('nowLabel');
  if (nowEl) nowEl.textContent = db.now;
  return { ok: true, now: db.now, msg: `演示时间已跳至 ${db.now}` };
}

export async function demoApi(action, payload = {}) {
  const db = loadDemoDb();
  if (!db.now) db.now = formatDateTime();

  if (action === 'state') {
    state.db = clone(db);
    return { ok: true, data: clone(db) };
  }

  if (action === 'signup') {
    const { actId, uid, name, kind } = payload;
    const act = db.acts.find(a => a.id === actId);
    if (!act) return { ok: false, msg: '[Demo] 活动不存在' };
    const seated = db.regs.filter(r => r.activityId === actId && CONFIG.SEATED.includes(r.status)).length;
    const status = kind === 'UNREACHABLE'
      ? 'PENDING_CONTACT'
      : (seated < act.capacity ? 'CONFIRMED' : 'WAITLIST');
    const maxSeq = db.regs
      .filter(r => r.activityId === actId && r.status === 'WAITLIST')
      .reduce((m, r) => Math.max(m, r.queueSeq || 0), 0);

    db.regs = db.regs.filter(r => !(r.activityId === actId && r.userId === uid));
    db.regs.push({
      activityId: actId,
      userId: uid,
      userName: name || uid,
      status,
      queueSeq: status === 'WAITLIST' ? maxSeq + 1 : null,
      createdAt: db.now
    });
    saveDemoDb(db);
    return { ok: true, msg: `[Demo] 已提交（${status}）` };
  }

  if (action === 'confirm') {
    const reg = db.regs.find(r => r.activityId === payload.actId && r.userId === payload.uid);
    if (reg) reg.status = 'CONFIRMED';
    saveDemoDb(db);
    return { ok: true, msg: '[Demo] 已确认参加' };
  }

  if (action === 'cancel') {
    const reg = db.regs.find(r => r.activityId === payload.actId && r.userId === payload.uid);
    if (reg) reg.status = 'CANCELLED';
    saveDemoDb(db);
    return { ok: true, msg: '[Demo] 已取消' };
  }

  if (action === 'createActivity') {
    const nextId = db.acts.reduce((m, a) => Math.max(m, a.id), 0) + 1;
    db.acts.unshift({
      id: nextId,
      title: payload.title,
      location: payload.location,
      start: payload.start,
      startTime: payload.start,
      capacity: Number(payload.capacity) || 10,
      note: payload.note || ''
    });
    saveDemoDb(db);
    return { ok: true, id: nextId, msg: '[Demo] 已创建活动' };
  }

  if (action === 'updateActivity') {
    const act = db.acts.find(a => a.id === payload.id);
    if (!act) return { ok: false, msg: '[Demo] 活动不存在' };
    act.title = payload.title ?? act.title;
    act.location = payload.location ?? act.location;
    act.start = payload.start ?? act.start;
    act.startTime = payload.start ?? act.startTime;
    act.capacity = Number(payload.capacity) || act.capacity;
    if (payload.note !== undefined) act.note = payload.note;
    saveDemoDb(db);
    return { ok: true, msg: '[Demo] 已保存修改' };
  }

  if (action === 'deleteActivity') {
    db.acts = db.acts.filter(a => a.id !== payload.id);
    db.regs = db.regs.filter(r => r.activityId !== payload.id);
    saveDemoDb(db);
    return { ok: true, msg: '[Demo] 已删除活动' };
  }

  if (action === 'reserve') {
    const uid = payload.uid || 'U0';
    const act = db.acts.find(a => a.id === payload.actId);
    if (!act) return { ok: false, msg: '[Demo] 活动不存在' };

    const seated = db.regs.filter(
      r => r.activityId === payload.actId && CONFIG.SEATED.includes(r.status)
    ).length;
    const overCap = seated >= Number(act.capacity || 0);

    if (overCap && !payload.toWaitlist) {
      return { ok: false, needConfirm: true, msg: '[Demo] 名额已满，需确认后加入候补' };
    }

    const status = overCap ? 'WAITLIST' : 'RESERVED';
    const maxSeq = db.regs
      .filter(r => r.activityId === payload.actId && r.status === 'WAITLIST')
      .reduce((m, r) => Math.max(m, r.queueSeq || 0), 0);

    db.regs = db.regs.filter(r => !(r.activityId === payload.actId && r.userId === uid));
    db.regs.push({
      activityId: payload.actId,
      userId: uid,
      userName: uid,
      status,
      queueSeq: status === 'WAITLIST' ? maxSeq + 1 : null,
      createdAt: db.now
    });
    saveDemoDb(db);
    return {
      ok: true,
      msg: status === 'WAITLIST'
        ? `[Demo] 名额已满，已将 ${uid} 加入候补 #${maxSeq + 1}`
        : `[Demo] 已为 ${uid} 预留名额`
    };
  }

  if (action === 'removeBlacklist') {
    db.bl = db.bl.filter(b => b.userId !== payload.uid);
    saveDemoDb(db);
    return { ok: true, msg: '[Demo] 已移出黑名单' };
  }

  if (action === 'openchatSummary') {
    const act = db.acts.find(a => a.id === payload.actId);
    return {
      ok: true,
      data: { text: act ? `${act.title}\n${act.note || ''}`.trim() : '[Demo 摘要]' }
    };
  }

  return { ok: true, msg: `[Demo] 已模拟 ${action}` };
}