/* ================== 設定（ScriptProperties から取得） ================== */
function getConfig() {
  const props = PropertiesService.getScriptProperties();
  return {
    SHEET_ID: props.getProperty('SHEET_ID') || '',
    LINE_TOKEN: props.getProperty('LINE_TOKEN') || '',
    ADMIN_IDS: String(props.getProperty('ADMIN_IDS') || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
  };
}
function getSheetId() {
  const id = getConfig().SHEET_ID;
  if (!id) throw new Error('ScriptProperties に SHEET_ID が未設定です');
  return id;
}

const SEATED = ['RESERVED','CONFIRMED','PENDING_CONTACT'];
const ACTIVE = ['RESERVED','CONFIRMED','PENDING_CONTACT','WAITLIST'];
const DEFAULT_MIN_CAPACITY = 10;
const DEFAULT_CUTOFF_TIME = '15:30';
const SCHEMA_CACHE_KEY = 'activities_schema_v3';
const STATE_CACHE_KEY = 'gas_state_snap_v2';
const CLASS_HEADERS = ['classId', 'name', 'minHeadcountEnabled', 'blacklistEnabled', 'sortOrder', 'updatedAt'];
const CLASS_AUDIT_HEADERS = ['time', 'classId', 'action', 'activityId', 'userId', 'replacementId'];
const CLASS_NAME_MAX = 30;

const STATUS_JA = {
  RESERVED: '管理者予約',
  CONFIRMED: '参加確定',
  PENDING_CONTACT: '連絡不可・確認待ち',
  WAITLIST: 'キャンセル待ち',
  CANCELLED: 'キャンセル済',
  OPEN: '受付中',
  EMERGENCY: '追加募集中',
  DEADLINE: '締切',
  ABORTED: '中止',
  ENDED: '終了'
};

/* ================== キャッシュ ================== */
function clearStateCache() {
  CacheService.getScriptCache().remove(STATE_CACHE_KEY);
}

/* ================== 初期化（初回のみ） ================== */
function initSheets(confirmToken) {
  if (confirmToken !== 'RESET_ALL_SHEETS') {
    throw new Error('安全のため initSheets の実行を中止しました（confirmToken が必要です）');
  }
  const ss = SpreadsheetApp.openById(getSheetId());
  const sheetNames = ['Activities', 'Registrations', 'Blacklist', 'Seq', 'Classes', 'ClassAudit'];
  for (const name of sheetNames) {
    const existing = ss.getSheetByName(name);
    if (existing && existing.getLastRow() > 1) {
      throw new Error(`既存データが存在するため初期化を中止しました（${name}）`);
    }
  }
  const ensure = (name, headers) => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    sh.clear();
    sh.getRange(1,1,1,headers.length).setValues([headers]);
    sh.setFrozenRows(1);
    return sh;
  };
  ensure('Activities',    ['id','title','location','startTime','endTime','deadline','cutoffTime','minCapacity','capacity','note','cutoffResult','cutoffJudgedAt','classId']);
  ensure('Registrations', ['id','activityId','userId','status','kind','queueSeq','createdAt','userName']);
  ensure('Blacklist',     ['userId','until']);
  ensure('Classes', CLASS_HEADERS);
  ensure('ClassAudit', CLASS_AUDIT_HEADERS);
  const seqSh = ensure('Seq', ['key','value']);
  seqSh.getRange(2,1,1,2).setValues([['q', 0]]);
  CacheService.getScriptCache().put(SCHEMA_CACHE_KEY, '1', 21600);
  clearStateCache();
  return 'initSheets done';
}

/* ================== 日時ユーティリティ ================== */
function parseDateTime(s) {
  if (s instanceof Date) return s;
  if (!s) return new Date(NaN);
  const str = String(s).trim().replace(' ', 'T');
  return new Date(str.length === 16 ? str + ':00' : str);
}
function fmtDateTime(d) {
  const p = n => String(n).padStart(2,'0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function normalizeTimeStr(val, fallback) {
  const s = String(val || '').trim();
  const m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback || DEFAULT_CUTOFF_TIME;
  return `${String(Number(m[1])).padStart(2,'0')}:${m[2]}`;
}
function nowDate() { return new Date(); }
function calcDeadline(startStr) {
  const st = parseDateTime(startStr);
  if (isNaN(st)) return null;
  const d = new Date(st.getTime());
  d.setHours(18,30,0,0);
  return fmtDateTime(d);
}
function getActivityDatePart(act) {
  const raw = String(act.startTime || '');
  const m = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}
function getActivityCutoffDate(act) {
  const datePart = getActivityDatePart(act);
  const cutoffTime = normalizeTimeStr(act.cutoffTime, DEFAULT_CUTOFF_TIME);
  if (!datePart) return { cutoffTime, date: new Date(NaN) };
  return { cutoffTime, date: parseDateTime(`${datePart} ${cutoffTime}:00`) };
}
function getActivityEndDate(act) {
  if (act.endTime) {
    const d = parseDateTime(act.endTime);
    if (!isNaN(d)) return d;
  }
  const st = parseDateTime(act.startTime);
  if (isNaN(st)) return new Date(NaN);
  const match = String(act.title || '').match(/(\d{1,2}:\d{2})\s*[〜~-]\s*(\d{1,2}:\d{2})/);
  if (match) {
    const candidate = parseDateTime(`${getActivityDatePart(act)} ${match[2]}`);
    if (!isNaN(candidate)) return candidate <= st ? new Date(candidate.getTime() + 86400000) : candidate;
  }
  return new Date(st.getTime() + 2 * 3600 * 1000);
}

/* ================== Sheets 読み書き（公式注入対策・先書き後消し） ================== */
function sanitizeCell(val) {
  if (val === undefined || val === null) return '';
  if (typeof val === 'string' && /^[=+\-@\t\r]/.test(val)) {
    return "'" + val;
  }
  return val;
}
function readSheet(sh) {
  const values = sh.getDataRange().getValues();
  if (!values.length) return [];
  const headers = values[0];
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const row = {};
    headers.forEach((h, idx) => row[h] = values[i][idx]);
    rows.push(row);
  }
  return rows;
}
function writeSheet(sh, rows) {
  const lastCol = sh.getLastColumn();
  const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  const lastRow = sh.getLastRow();
  if (rows.length) {
    const values = rows.map(row => headers.map(h => sanitizeCell(row[h])));
    sh.getRange(2, 1, rows.length, lastCol).setValues(values);
  }
  const oldDataRows = Math.max(0, lastRow - 1);
  if (oldDataRows > rows.length) {
    sh.getRange(2 + rows.length, 1, oldDataRows - rows.length, lastCol).clearContent();
  }
}
function ensureActivityColumns(sh) {
  const cache = CacheService.getScriptCache();
  if (cache.get(SCHEMA_CACHE_KEY)) return;
  const required = ['endTime', 'cutoffTime', 'minCapacity', 'note', 'cutoffResult', 'cutoffJudgedAt', 'classId'];
  let lastCol = Math.max(sh.getLastColumn(), 1);
  const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  required.forEach(col => {
    if (!headers.includes(col)) {
      lastCol += 1;
      sh.getRange(1, lastCol).setValue(col);
      headers.push(col);
    }
  });
  cache.put(SCHEMA_CACHE_KEY, '1', 21600);
}
function loadDB(ss) {
  const book = ss || SpreadsheetApp.openById(getSheetId());
  const actSh = book.getSheetByName('Activities');
  ensureActivityColumns(actSh);
  const acts = readSheet(actSh);
  const regs = readSheet(book.getSheetByName('Registrations'));
  const bl   = readSheet(book.getSheetByName('Blacklist'));
  const classSheet = book.getSheetByName('Classes');
  if (classSheet && classSheet.getLastRow() > 0) validateClassSheet(classSheet, CLASS_HEADERS);
  const classes = classSheet ? readSheet(classSheet).map(c => ({
    classId: String(c.classId),
    name: String(c.name),
    minHeadcountEnabled: c.minHeadcountEnabled === true || String(c.minHeadcountEnabled).toLowerCase() === 'true',
    blacklistEnabled: c.blacklistEnabled === true || String(c.blacklistEnabled).toLowerCase() === 'true',
    sortOrder: Number(c.sortOrder),
    updatedAt: c.updatedAt instanceof Date ? c.updatedAt.toISOString() : String(c.updatedAt)
  })) : [];
  const seqSh = book.getSheetByName('Seq');
  const seqRows = seqSh.getLastRow() > 1 ? seqSh.getRange(2, 1, seqSh.getLastRow() - 1, 2).getValues() : [];
  const seq = {};
  seqRows.forEach(([k,v]) => { if (k) seq[k] = Number(v) || 0; });

  acts.forEach(a => {
    a.id = Number(a.id);
    a.classId = String(a.classId || '');
    a.deadline = calcDeadline(a.startTime) || a.deadline;
    a.capacity = Number(a.capacity);
    a.minCapacity = (a.minCapacity === '' || a.minCapacity == null) ? DEFAULT_MIN_CAPACITY : Number(a.minCapacity);
    a.cutoffTime = normalizeTimeStr(a.cutoffTime, DEFAULT_CUTOFF_TIME);
    a.note = a.note ? String(a.note) : '';
    const cr = String(a.cutoffResult || '').trim().toUpperCase();
    a.cutoffResult = (cr === 'FORMED' || cr === 'ABORTED') ? cr : '';
    if (a.cutoffJudgedAt instanceof Date && !isNaN(a.cutoffJudgedAt)) {
      a.cutoffJudgedAt = fmtDateTime(a.cutoffJudgedAt);
    } else {
      a.cutoffJudgedAt = a.cutoffJudgedAt ? String(a.cutoffJudgedAt) : '';
    }
    if (a.startTime instanceof Date && !isNaN(a.startTime)) a.startTime = fmtDateTime(a.startTime);
    if (a.endTime instanceof Date && !isNaN(a.endTime)) a.endTime = fmtDateTime(a.endTime);
    if (a.deadline instanceof Date && !isNaN(a.deadline)) a.deadline = fmtDateTime(a.deadline);
  });
  regs.forEach(r => {
    r.id = Number(r.id);
    r.activityId = Number(r.activityId);
    r.queueSeq = (r.queueSeq === '' || r.queueSeq == null) ? null : Number(r.queueSeq);
    r.userName = r.userName ? String(r.userName) : '';
    if (r.createdAt instanceof Date && !isNaN(r.createdAt)) r.createdAt = fmtDateTime(r.createdAt);
  });
  bl.forEach(b => {
    if (b.until instanceof Date && !isNaN(b.until)) b.until = fmtDateTime(b.until);
  });

  return {
    ss: book,
    acts, regs, bl, seq, classes, audit: [],
    nextActId: acts.length ? Math.max(...acts.map(a => a.id)) + 1 : 1,
    nextRegId: regs.length ? Math.max(...regs.map(r => r.id)) + 1 : 1
  };
}
function saveDB(db, dirty) {
  const flags = dirty || { acts: true, regs: true, bl: true, seq: true };
  if ((flags.regs || flags.bl) && reorderBlacklisted(db)) {
    flags.regs = true;
    flags.seq = true;
  }
  const ss = db.ss || SpreadsheetApp.openById(getSheetId());
  if (flags.classes || (db.audit && db.audit.length)) {
    saveClassChangesAtomically(db, flags);
    clearStateCache();
    return;
  }
  if (flags.acts) writeSheet(ss.getSheetByName('Activities'),    db.acts);
  if (flags.regs) writeSheet(ss.getSheetByName('Registrations'), db.regs);
  if (flags.bl)   writeSheet(ss.getSheetByName('Blacklist'),     db.bl);
  if (flags.seq) {
    const seqSh = ss.getSheetByName('Seq');
    const seqArr = Object.entries(db.seq).map(([k,v]) => [k, v]);
    if (seqArr.length) seqSh.getRange(2, 1, seqArr.length, 2).setValues(seqArr);
  }
  clearStateCache();
}

function ensureClassStorage(ss) {
  let created = false;
  for (const [name, headers] of [['Classes', CLASS_HEADERS], ['ClassAudit', CLASS_AUDIT_HEADERS]]) {
    let sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
    }
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
      created = true;
    } else {
      validateClassSheet(sheet, headers);
    }
  }
  if (created) SpreadsheetApp.flush();
}

function validateClassSheet(sheet, headers) {
  const width = sheet.getLastColumn();
  const actual = sheet.getRange(1, 1, 1, width).getValues()[0];
  if (width !== headers.length || headers.some((header, index) => actual[index] !== header)) {
    throw new Error(`Invalid ${sheet.getName()} sheet headers`);
  }
}

function sheetCell(value) {
  if (value === undefined || value === null || value === '') return {};
  if (typeof value === 'boolean') return { userEnteredValue: { boolValue: value } };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Invalid numeric sheet value');
    return { userEnteredValue: { numberValue: value } };
  }
  return { userEnteredValue: { stringValue: String(value) } };
}

function sheetRowsRequest(sheet, rows) {
  const width = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, width).getValues()[0];
  const count = Math.max(rows.length, sheet.getLastRow() - 1);
  if (!count) return null;
  return {
    updateCells: {
      start: { sheetId: sheet.getSheetId(), rowIndex: 1, columnIndex: 0 },
      rows: Array.from({ length: count }, (_, i) => ({
        values: headers.map(header => sheetCell(rows[i] && rows[i][header]))
      })),
      fields: 'userEnteredValue'
    }
  };
}

function saveClassChangesAtomically(db, flags) {
  const ss = db.ss || SpreadsheetApp.openById(getSheetId());
  ensureClassStorage(ss);
  const requests = [];
  const addRows = (name, rows) => {
    const sheet = ss.getSheetByName(name);
    const extraRows = rows.length + 1 - sheet.getMaxRows();
    if (extraRows > 0) {
      requests.push({ appendDimension: { sheetId: sheet.getSheetId(), dimension: 'ROWS', length: extraRows } });
    }
    const request = sheetRowsRequest(sheet, rows);
    if (request) requests.push(request);
  };
  if (flags.classes) addRows('Classes', db.classes);
  if (flags.acts) addRows('Activities', db.acts);
  if (flags.regs) addRows('Registrations', db.regs);
  if (flags.bl) addRows('Blacklist', db.bl);
  if (flags.seq) addRows('Seq', Object.entries(db.seq).map(([key, value]) => ({ key, value })));
  if (db.audit && db.audit.length) {
    requests.push({
      appendCells: {
        sheetId: ss.getSheetByName('ClassAudit').getSheetId(),
        rows: db.audit.map(entry => ({ values: CLASS_AUDIT_HEADERS.map(header => sheetCell(entry[header])) })),
        fields: 'userEnteredValue'
      }
    });
  }
  if (requests.length) Sheets.Spreadsheets.batchUpdate({ requests }, ss.getId());
}

function buildStateSnapshot(db) {
  const actsWithPhase = db.acts.map(a => Object.assign({}, a, {
    cutoffResult: a.cutoffResult || '',
    cutoffJudgedAt: a.cutoffJudgedAt || '',
    phase: getActivityPhaseServer(db, a)
  }));
  return {
    acts: actsWithPhase,
    regs: db.regs,
    bl: db.bl,
    classes: db.classes || [],
    now: fmtDateTime(nowDate())
  };
}

/* ================== 排他ロック ================== */
function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try { return fn(); }
  finally { lock.releaseLock(); }
}

function classAdminAuthorized(password) {
  const expected = PropertiesService.getScriptProperties().getProperty('CLASS_ADMIN_PASSWORD');
  return Boolean(expected) && typeof password === 'string' && password === expected;
}

function classError(code) {
  return { ok: false, code };
}

function classVersion(previous) {
  const previousTime = Date.parse(previous || '');
  return new Date(Math.max(Date.now(), Number.isNaN(previousTime) ? 0 : previousTime + 1)).toISOString();
}

function saveClass(action, body) {
  if (!classAdminAuthorized(body.adminPassword)) return classError('CLASS_AUTH');
  return withLock(() => {
    const db = loadDB();
    const classes = db.classes;
    const current = action === 'createClass' ? null : classes.find(c => c.classId === String(body.classId || ''));
    if (action !== 'createClass' && (!current || current.updatedAt !== body.expectedUpdatedAt)) {
      return classError('CLASS_CONFLICT');
    }
    if (action === 'deleteClass') {
      const active = db.acts.some(act => {
        if (act.classId !== current.classId) return false;
        const phase = getActivityPhaseServer(db, act);
        return phase !== 'ENDED' && phase !== 'ABORTED';
      });
      if (active) return classError('CLASS_ACTIVE');
      db.classes = classes.filter(c => c.classId !== current.classId);
      db.audit.push({ time: new Date().toISOString(), classId: current.classId, action: 'delete' });
      saveDB(db, { classes: true });
      return { ok: true, data: { state: buildStateSnapshot(db) } };
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || Array.from(name).length > CLASS_NAME_MAX) return classError('CLASS_NAME_INVALID');
    if (typeof body.minHeadcountEnabled !== 'boolean' || typeof body.blacklistEnabled !== 'boolean') {
      return classError('CLASS_INVALID');
    }
    if (classes.some(c => c.name === name && (!current || c.classId !== current.classId))) {
      return classError('CLASS_DUPLICATE');
    }
    const target = current || {
      classId: Utilities.getUuid(),
      sortOrder: classes.reduce((max, c) => Math.max(max, c.sortOrder), 0) + 1
    };
    target.name = name;
    target.minHeadcountEnabled = body.minHeadcountEnabled;
    target.blacklistEnabled = body.blacklistEnabled;
    target.updatedAt = classVersion(current && current.updatedAt);
    if (!current) classes.push(target);
    db.audit.push({ time: target.updatedAt, classId: target.classId, action: current ? 'update' : 'create' });
    const reordered = target.blacklistEnabled && reorderBlacklisted(db, target.classId);
    saveDB(db, { classes: true, regs: reordered, seq: reordered });
    return { ok: true, data: { classId: target.classId, state: buildStateSnapshot(db) } };
  });
}

/* ================== 状態計算 ================== */
function occupied(db, actId) {
  return db.regs.filter(r => r.activityId === actId && SEATED.includes(r.status)).length;
}
function waitlistCount(db, actId) {
  return db.regs.filter(r => r.activityId === actId && r.status === 'WAITLIST').length;
}
function waitlistPosition(db, actId, seq) {
  if (seq == null) return 0;
  return db.regs.filter(r => r.activityId === actId && r.status === 'WAITLIST' && r.queueSeq <= seq).length;
}
function nextSeq(db) {
  db.seq.q = db.regs.reduce((max, r) => Math.max(max, Number(r.queueSeq) || 0), Number(db.seq.q) || 0) + 1;
  return db.seq.q;
}
function blacklistActive(db, uid) {
  const b = db.bl.find(x => x.userId === uid);
  return !!(b && nowDate() < parseDateTime(b.until));
}
function classForActivity(db, act) {
  return (db.classes || []).find(c => c.classId === String(act.classId || ''));
}
function minimumEnabled(db, act) {
  if (!act.classId) return true;
  const cls = classForActivity(db, act);
  return Boolean(cls && cls.minHeadcountEnabled);
}
function blacklistEnabled(db, act) {
  if (!act.classId) return true;
  const cls = classForActivity(db, act);
  return Boolean(cls && cls.blacklistEnabled);
}
function judgeActivityCutoff(db, act) {
  if (!act) return false;
  if (!minimumEnabled(db, act)) return false;
  if (act.cutoffResult === 'FORMED' || act.cutoffResult === 'ABORTED') return false;
  const now = nowDate();
  const { date: cutoffDate } = getActivityCutoffDate(act);
  if (isNaN(cutoffDate) || now < cutoffDate) return false;
  act.cutoffResult = 'FORMED';
  act.cutoffJudgedAt = fmtDateTime(now);
  return true;
}
function getActivityStateServer(db, act, uid) {
  const now = nowDate();
  const endDate = getActivityEndDate(act);
  const checkDate = getActivityCutoffDate(act).date;
  const datePart = getActivityDatePart(act);
  const deadline = datePart ? parseDateTime(`${datePart} 18:30:00`) : new Date(NaN);
  const current = occupied(db, act.id);
  const waiting = waitlistCount(db, act.id);
  const rawMin = act.minCapacity == null || act.minCapacity === '' ? DEFAULT_MIN_CAPACITY : Number(act.minCapacity);
  const minimum = !isNaN(rawMin) && rawMin >= 0 ? rawMin : DEFAULT_MIN_CAPACITY;
  const deadlinePassed = !isNaN(deadline) && now >= deadline;
  const registered = uid != null && db.regs.some(r => r.activityId === act.id && r.userId === uid && ACTIVE.includes(r.status));
  const phase = String(act.cutoffResult || '').trim().toUpperCase() === 'ABORTED' ? 'ABORTED'
    : !isNaN(endDate) && now >= endDate ? 'ENDED'
      : minimumEnabled(db, act) && !isNaN(checkDate) && now >= checkDate && current < minimum ? 'EMERGENCY' : 'OPEN';
  return {
    phase, deadlinePassed, current, waiting, registered,
    canJoin: phase !== 'ABORTED' && phase !== 'ENDED' && !deadlinePassed && !registered,
    joinsWaitlist: current >= Number(act.capacity || 0) || waiting > 0
  };
}
function getActivityPhaseServer(db, act) {
  const status = getActivityStateServer(db, act);
  return status.phase === 'OPEN' || status.phase === 'EMERGENCY'
    ? (status.deadlinePassed ? 'DEADLINE' : status.phase) : status.phase;
}

/* ================== キュー操作 ================== */
function promote(db, act) {
  if (!act || act.cutoffResult === 'ABORTED') return [];
  const promoted = [];
  while (occupied(db, act.id) < act.capacity) {
    const w = db.regs.filter(r => r.activityId === act.id && r.status === 'WAITLIST')
      .sort((a,b) => (a.queueSeq||0) - (b.queueSeq||0))[0];
    if (!w) break;
    w.status = 'CONFIRMED'; w.queueSeq = null; w.createdAt = fmtDateTime(nowDate());
    promoted.push(w.userName || w.userId);
  }
  return promoted;
}

function reorderBlacklisted(db, classId) {
  let changed = false;
  for (const act of db.acts) {
    if (!act.classId || (classId && act.classId !== classId) || !blacklistEnabled(db, act)) continue;
    const phase = getActivityPhaseServer(db, act);
    if (phase === 'ENDED' || phase === 'ABORTED') continue;
    const blocked = db.regs.filter(r => r.activityId === act.id && r.status === 'CONFIRMED' && blacklistActive(db, r.userId));
    for (const reg of blocked) {
      const replacement = db.regs.filter(r => r.activityId === act.id && r.status === 'WAITLIST' && !blacklistActive(db, r.userId))
        .sort((a, b) => (Number(a.queueSeq) || 0) - (Number(b.queueSeq) || 0))[0];
      if (!replacement) break;
      reg.status = 'WAITLIST';
      reg.queueSeq = nextSeq(db);
      replacement.status = 'CONFIRMED';
      replacement.queueSeq = null;
      replacement.createdAt = fmtDateTime(nowDate());
      if (!db.audit) db.audit = [];
      db.audit.push({
        time: new Date().toISOString(), classId: act.classId, action: 'blacklist_reorder',
        activityId: act.id, userId: reg.userId, replacementId: replacement.userId
      });
      changed = true;
    }
  }
  return changed;
}

function demote(db, reg, act) {
  let seqChanged = false;
  reg.status = 'CANCELLED'; reg.queueSeq = null;
  if (act.cutoffResult === 'ABORTED') return false;
  const occ = occupied(db, act.id), wl = waitlistCount(db, act.id);
  if (occ < act.capacity && wl === 0) {
    reg.status = 'CONFIRMED'; reg.createdAt = fmtDateTime(nowDate());
  } else {
    reg.status = 'WAITLIST'; reg.queueSeq = nextSeq(db);
    seqChanged = true;
  }
  promote(db, act);
  return seqChanged;
}
function tickInternal(db) {
  let actsChanged = false;
  let regsChanged = false;
  let seqChanged = false;
  db.acts.forEach(act => {
    if (judgeActivityCutoff(db, act)) actsChanged = true;
  });
  db.regs.forEach(r => {
    if (r.status === 'PENDING_CONTACT') {
      const act = db.acts.find(a => a.id === r.activityId);
      if (act && nowDate() > parseDateTime(calcDeadline(act.startTime))) {
        if (demote(db, r, act)) seqChanged = true;
        regsChanged = true;
      }
    }
  });
  const before = db.bl.length;
  db.bl = db.bl.filter(b => nowDate() < parseDateTime(b.until));
  const blChanged = db.bl.length !== before;
  if (reorderBlacklisted(db)) {
    regsChanged = true;
    seqChanged = true;
  }
  return {
    changed: actsChanged || regsChanged || blChanged || seqChanged,
    acts: actsChanged,
    regs: regsChanged,
    bl: blChanged,
    seq: seqChanged
  };
}

/* ================== コア業務（日本語メッセージ） ================== */
function signup(actId, uid, kind, userName) {
  kind = kind || 'NORMAL';
  const cleanName = String(userName || '').trim();
  return withLock(() => {
    const db = loadDB();
    const tickRes = tickInternal(db);
    const act = db.acts.find(a => a.id === actId);
    if (!act) return {ok:false, msg:'イベントが見つかりません'};
    const activityState = getActivityStateServer(db, act, uid);
    if (activityState.phase === 'ENDED') return {ok:false, msg:'終了したイベントのため申込できません'};
    if (activityState.phase === 'ABORTED') return {ok:false, msg:'管理者により中止されたイベントのため申込できません'};
    if (activityState.deadlinePassed)
      return {ok:false, msg:'申込は締め切りました'};

    let reg = db.regs.find(r => r.activityId === actId && r.userId === uid);
    if (activityState.registered)
      return {ok:false, msg:`すでに申込済みです（${STATUS_JA[reg.status]}）`};
    const inBL = blacklistEnabled(db, act) && blacklistActive(db, uid);
    let status, seq = null;
    if (!activityState.joinsWaitlist) {
      status = kind === 'UNREACHABLE' ? 'PENDING_CONTACT' : 'CONFIRMED';
    } else {
      status = 'WAITLIST'; seq = nextSeq(db);
    }
    if (reg) {
      reg.status = status;
      reg.kind = kind;
      reg.queueSeq = seq;
      reg.createdAt = fmtDateTime(nowDate());
      if (cleanName) reg.userName = cleanName;
    } else {
      db.regs.push({
        id: db.nextRegId++,
        activityId: actId,
        userId: uid,
        userName: cleanName || uid,
        status,
        kind,
        queueSeq: seq,
        createdAt: fmtDateTime(nowDate())
      });
    }
    saveDB(db, { acts: tickRes.acts, regs: true, bl: tickRes.bl, seq: (status === 'WAITLIST') || tickRes.seq });
    const savedReg = db.regs.find(r => r.activityId === actId && r.userId === uid && ACTIVE.includes(r.status));
    status = savedReg.status;
    seq = savedReg.queueSeq;
    let msg;
    if (status === 'WAITLIST') {
      msg = `キャンセル待ち${waitlistPosition(db, actId, seq)}番目になりました${inBL ? '（ブラックリスト期間中のため末尾）' : ''}`;
    } else if (status === 'PENDING_CONTACT') {
      msg = `仮受付しました（連絡不可）。${act.deadline} までに確定してください`;
    } else {
      msg = `申込が完了しました（現在 ${occupied(db, actId)}/${act.capacity}）${inBL ? '（ブラックリスト期間中）' : ''}`;
    }
    return {ok:true, msg, data:{status, queueSeq:seq, state: buildStateSnapshot(db)}};
  });
}

function cancelReg(actId, uid) {
  return withLock(() => {
    const db = loadDB();
    const tickRes = tickInternal(db);
    const act = db.acts.find(a => a.id === actId);
    if (!act) return {ok:false, msg:'イベントが見つかりません'};
    const reg = db.regs.find(r => r.activityId === actId && r.userId === uid);
    if (!reg || !ACTIVE.includes(reg.status))
      return {ok:false, msg:'キャンセルできる申込がありません'};
    const wasSeated = SEATED.includes(reg.status);
    const late = blacklistEnabled(db, act) && wasSeated && nowDate() > parseDateTime(calcDeadline(act.startTime));
    reg.status = 'CANCELLED'; reg.queueSeq = null;
    let msg = 'キャンセルしました';
    let blDirty = tickRes.bl;
    if (late) {
      const until = fmtDateTime(new Date(nowDate().getTime() + 7*24*3600*1000));
      const b = db.bl.find(x => x.userId === uid);
      if (b) b.until = until; else db.bl.push({userId:uid, until});
      blDirty = true;
      msg += '（18:30以降のためブラックリスト7日間登録）';
    }
    const promoted = promote(db, act);
    saveDB(db, { acts: tickRes.acts, regs: true, bl: blDirty, seq: tickRes.seq });
    if (promoted.length) msg += `／${promoted.join('、')} が繰り上がりました`;
    return {ok:true, msg, data:{promoted, state: buildStateSnapshot(db)}};
  });
}

function confirmReg(actId, uid) {
  return withLock(() => {
    const db = loadDB();
    const tickRes = tickInternal(db);
    const act = db.acts.find(a => a.id === actId);
    if (!act) return {ok:false, msg:'イベントが見つかりません'};
    const phase = getActivityPhaseServer(db, act);
    if (phase === 'ENDED') return {ok:false, msg:'終了したイベントのため確定できません'};
    if (phase === 'ABORTED') return {ok:false, msg:'中止されたイベントのため確定できません'};
    const reg = db.regs.find(r => r.activityId === actId && r.userId === uid);
    if (!reg || reg.status !== 'PENDING_CONTACT')
      return {ok:false, msg:'確認待ちの申込がありません'};
    if (nowDate() >= parseDateTime(calcDeadline(act.startTime)))
      return {ok:false, msg:'締切時刻を過ぎているため確定できません'};
    reg.status = 'CONFIRMED'; reg.createdAt = fmtDateTime(nowDate());
    saveDB(db, { acts: tickRes.acts, regs: true, bl: tickRes.bl, seq: tickRes.seq });
    return {ok:true, msg:'参加を確定しました', data:{state: buildStateSnapshot(db)}};
  });
}

function reserveSpot(actId, uid, toWaitlist) {
  return withLock(() => {
    const db = loadDB();
    const tickRes = tickInternal(db);
    const act = db.acts.find(a => a.id === actId);
    if (!act) return {ok:false, msg:'イベントが見つかりません'};
    const phase = getActivityPhaseServer(db, act);
    if (phase === 'ENDED') return {ok:false, msg:'終了したイベントのため予約できません'};
    if (phase === 'ABORTED') return {ok:false, msg:'中止されたイベントのため予約できません'};
    if (!uid) return {ok:false, msg:'ユーザーIDを入力してください'};
    let reg = db.regs.find(r => r.activityId === actId && r.userId === uid);
    if (reg && ACTIVE.includes(reg.status))
      return {ok:false, msg:'すでに有効な申込があります'};

    const overCap = occupied(db, actId) >= act.capacity;
    if (overCap && !toWaitlist) {
      return {ok:false, needConfirm:true, msg:'満員のため、確認後にキャンセル待ちへ追加します'};
    }

    const status = overCap ? 'WAITLIST' : 'RESERVED';
    const seq = overCap ? nextSeq(db) : null;
    if (reg) {
      reg.status = status;
      reg.kind = overCap ? 'WAITLIST' : 'RESERVED';
      reg.queueSeq = seq;
      reg.createdAt = fmtDateTime(nowDate());
      if (!reg.userName) reg.userName = uid;
    } else {
      db.regs.push({
        id: db.nextRegId++, activityId: actId, userId: uid, userName: uid,
        status, kind: overCap ? 'WAITLIST' : 'RESERVED', queueSeq: seq, createdAt: fmtDateTime(nowDate())
      });
    }
    saveDB(db, { acts: tickRes.acts, regs: true, bl: tickRes.bl, seq: overCap || tickRes.seq });
    const snap = buildStateSnapshot(db);
    if (overCap) {
      return {ok:true, msg:`満員のため ${uid} をキャンセル待ち${waitlistPosition(db, actId, seq)}番に追加しました`, data:{state: snap}};
    }
    return {ok:true, msg:`${uid} の枠を予約しました（現在 ${occupied(db, actId)}/${act.capacity}）`, data:{state: snap}};
  });
}

function removeFromBlacklist(uid) {
  return withLock(() => {
    const db = loadDB();
    db.bl = db.bl.filter(b => b.userId !== uid);
    saveDB(db, { acts: false, regs: false, bl: true, seq: false });
    return {ok:true, msg:`${uid} をブラックリストから解除しました`, data:{state: buildStateSnapshot(db)}};
  });
}
function listBlacklist() {
  const db = loadDB();
  return {ok:true, data: db.bl};
}
function tick() {
  return withLock(() => {
    const db = loadDB();
    const tickRes = tickInternal(db);
    if (tickRes.changed) saveDB(db, { acts: tickRes.acts, regs: tickRes.regs, bl: tickRes.bl, seq: tickRes.seq });
    return {ok:true, data:{changed: tickRes.changed, state: buildStateSnapshot(db)}};
  });
}

function createActivity(title, location, start, cap, note, opts) {
  opts = opts || {};
  return withLock(() => {
    if (!title) return {ok:false, msg:'タイトルを入力してください'};
    if (!location) return {ok:false, msg:'場所を入力してください'};
    if (!start) return {ok:false, msg:'開始日時を入力してください'};
    const st = parseDateTime(start);
    if (isNaN(st)) return {ok:false, msg:'日時形式が正しくありません（例：2026-01-10 19:00）'};
    const capN = Number(cap);
    if (!capN || capN < 1) return {ok:false, msg:'定員は1以上の整数で入力してください'};
    const db = loadDB();
    const cls = (db.classes || []).find(c => c.classId === String(opts.classId || ''));
    if (!cls) return {ok:false, code:'CLASS_CONFLICT', msg:'クラスが見つかりません'};
    let minCapN = (opts.minCapacity === '' || opts.minCapacity == null) ? DEFAULT_MIN_CAPACITY : Number(opts.minCapacity);
    if (!cls.minHeadcountEnabled && Number.isFinite(minCapN)) minCapN = Math.min(minCapN, capN);
    if (isNaN(minCapN) || minCapN < 0 || minCapN > capN) {
      return {ok:false, msg:'最少催行人数は0以上かつ定員以下で入力してください'};
    }
    const cutoffTime = normalizeTimeStr(opts.cutoffTime, DEFAULT_CUTOFF_TIME);
    let endDt = opts.end ? parseDateTime(opts.end) : new Date(st.getTime() + 2 * 3600 * 1000);
    if (!isNaN(endDt) && endDt <= st && String(opts.end).slice(0, 10) === String(start).slice(0, 10)) {
      endDt = new Date(endDt.getTime() + 86400000);
    }
    const endTime = isNaN(endDt) ? fmtDateTime(new Date(st.getTime() + 2 * 3600 * 1000)) : fmtDateTime(endDt);

    const tickRes = tickInternal(db);
    const deadline = calcDeadline(start);
    const act = {
      id: db.nextActId++,
      classId: cls.classId,
      title,
      location,
      startTime: fmtDateTime(st),
      endTime,
      deadline,
      cutoffTime,
      minCapacity: minCapN,
      capacity: capN,
      note: String(note || '').trim(),
      cutoffResult: '',
      cutoffJudgedAt: ''
    };
    db.acts.push(act);
    saveDB(db, { acts: true, regs: tickRes.regs, bl: tickRes.bl, seq: tickRes.seq });
    return {ok:true, msg:`イベントを作成しました（開催判定 ${cutoffTime}／締切 ${deadline}）`, data: act, id: act.id, state: buildStateSnapshot(db)};
  });
}

function updateActivity(id, title, location, start, cap, note, opts) {
  opts = opts || {};
  return withLock(() => {
    const db = loadDB();
    const tickRes = tickInternal(db);
    const act = db.acts.find(a => a.id === id);
    if (!act) return {ok:false, msg:'イベントが見つかりません'};
    const st = parseDateTime(start);
    if (isNaN(st)) return {ok:false, msg:'日時形式が正しくありません'};
    const capN = Number(cap);
    if (!capN || capN < 1) return {ok:false, msg:'定員は1以上の整数で入力してください'};
    if (capN < occupied(db, id))
      return {ok:false, msg:`定員は現在の参加数（${occupied(db, id)}名）未満にできません`};

    if (opts.minCapacity !== undefined && opts.minCapacity !== null && opts.minCapacity !== '') {
      const minCapN = Number(opts.minCapacity);
      if (isNaN(minCapN) || minCapN < 0 || minCapN > capN) {
        return {ok:false, msg:'最少催行人数は0以上かつ定員以下で入力してください'};
      }
      act.minCapacity = minCapN;
    } else if (act.minCapacity > capN) {
      act.minCapacity = capN;
    }

    if (title !== undefined && title !== null && String(title).trim() !== '') act.title = title;
    act.location = location;
    act.startTime = fmtDateTime(st);
    if (opts.end) {
      let ed = parseDateTime(opts.end);
      if (!isNaN(ed) && ed <= st && String(opts.end).slice(0, 10) === String(start).slice(0, 10)) {
        ed = new Date(ed.getTime() + 86400000);
      }
      if (!isNaN(ed)) act.endTime = fmtDateTime(ed);
    }
    act.deadline = calcDeadline(start);
    if (opts.cutoffTime !== undefined && opts.cutoffTime !== null && opts.cutoffTime !== '') {
      act.cutoffTime = normalizeTimeStr(opts.cutoffTime, DEFAULT_CUTOFF_TIME);
    }
    act.capacity = capN;
    if (note !== undefined) act.note = String(note).trim();
    if (opts.forceAborted === true) {
      act.cutoffResult = 'ABORTED';
      act.cutoffJudgedAt = fmtDateTime(nowDate());
    }
    saveDB(db, { acts: true, regs: tickRes.regs, bl: tickRes.bl, seq: tickRes.seq });
    return {ok:true, msg:'イベントを更新しました', data:{act, state: buildStateSnapshot(db)}};
  });
}

function abortActivity(id) {
  return withLock(() => {
    const db = loadDB();
    const tickRes = tickInternal(db);
    const act = db.acts.find(a => a.id === id);
    if (!act) return {ok:false, msg:'イベントが見つかりません'};
    if (act.cutoffResult === 'ABORTED') {
      return {ok:false, msg:'すでに中止されています'};
    }
    act.cutoffResult = 'ABORTED';
    act.cutoffJudgedAt = fmtDateTime(nowDate());
    saveDB(db, { acts: true, regs: tickRes.regs, bl: tickRes.bl, seq: tickRes.seq });
    return {ok:true, msg:'イベントを中止しました', data:{act, state: buildStateSnapshot(db)}};
  });
}

function deleteActivity(id) {
  return withLock(() => {
    const db = loadDB();
    const tickRes = tickInternal(db);
    db.acts = db.acts.filter(a => a.id !== id);
    db.regs = db.regs.filter(r => r.activityId !== id);
    saveDB(db, { acts: true, regs: true, bl: tickRes.bl, seq: tickRes.seq });
    return {ok:true, msg:'イベントを削除しました', data:{state: buildStateSnapshot(db)}};
  });
}

function getOpenChatSummary(actId) {
  const db = loadDB();
  const act = db.acts.find(a => a.id === actId);
  if (!act) return {ok:false, msg:'イベントが見つかりません'};
  const phase = getActivityPhaseServer(db, act);
  const regs = db.regs.filter(r => r.activityId === actId && ACTIVE.includes(r.status));
  const label = r => r.userName || r.userId;
  const seated = regs.filter(r => SEATED.includes(r.status)).map(label);
  const wait = regs.filter(r => r.status === 'WAITLIST')
    .sort((a,b) => (a.queueSeq||0) - (b.queueSeq||0))
    .map(label);
  const lines = [
    `【${act.title}】`,
    `状態：${STATUS_JA[phase] || phase}`,
    `場所：${act.location}`,
    `時間：${act.startTime}（開催判定 ${act.cutoffTime || DEFAULT_CUTOFF_TIME} / 締切 ${act.deadline}）`,
    `定員：${seated.length}/${act.capacity}`,
    `参加：${seated.length ? seated.join('、') : 'なし'}`,
    `待ち：${wait.length ? wait.join('、') : 'なし'}`
  ];
  if (act.note) lines.push(`備考：${act.note}`);
  return {ok:true, data:{text: lines.join('\n')}};
}

function getState() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get(STATE_CACHE_KEY);
  if (cached) {
    try { return JSON.parse(cached); }
    catch (err) { clearStateCache(); }
  }
  return withLock(() => {
    const db = loadDB();
    const tickRes = tickInternal(db);
    if (tickRes.changed) saveDB(db, { acts: tickRes.acts, regs: tickRes.regs, bl: tickRes.bl, seq: tickRes.seq });
    const res = {ok:true, data: buildStateSnapshot(db)};
    try { cache.put(STATE_CACHE_KEY, JSON.stringify(res), 10); }
    catch (err) { console.warn('state cache put failed:', err); }
    return res;
  });
}

/* ================== HTTP ルーティング（JSON API） ================== */
function parsePosInt(v) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}
function parseUid(v) {
  if (v === undefined || v === null) return '';
  return String(v).trim();
}
function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); }
  catch (err) { return json({ok:false, msg:'bad json'}); }

  if (body.events && Array.isArray(body.events)) {
    return handleLineWebhook(body);
  }

  const action = body.action;
  let res;
  try {
    switch (action) {
      case 'state':            res = getState(); break;
      case 'createClass':
      case 'updateClass':
      case 'deleteClass':      res = saveClass(action, body); break;
      case 'signup': {
        const actId = parsePosInt(body.actId);
        const uid = parseUid(body.uid);
        if (!actId) { res = {ok:false, msg:'イベントIDが不正です'}; break; }
        if (!uid)   { res = {ok:false, msg:'ユーザーIDが不正です'}; break; }
        res = signup(actId, uid, body.kind || 'NORMAL', body.name || body.userName || '');
        break;
      }
      case 'cancel': {
        const actId = parsePosInt(body.actId);
        const uid = parseUid(body.uid);
        if (!actId) { res = {ok:false, msg:'イベントIDが不正です'}; break; }
        if (!uid)   { res = {ok:false, msg:'ユーザーIDが不正です'}; break; }
        res = cancelReg(actId, uid);
        break;
      }
      case 'confirm': {
        const actId = parsePosInt(body.actId);
        const uid = parseUid(body.uid);
        if (!actId) { res = {ok:false, msg:'イベントIDが不正です'}; break; }
        if (!uid)   { res = {ok:false, msg:'ユーザーIDが不正です'}; break; }
        res = confirmReg(actId, uid);
        break;
      }
      case 'reserve': {
        const actId = parsePosInt(body.actId);
        const uid = parseUid(body.uid);
        if (!actId) { res = {ok:false, msg:'イベントIDが不正です'}; break; }
        if (!uid)   { res = {ok:false, msg:'ユーザーIDを入力してください'}; break; }
        res = reserveSpot(actId, uid, Boolean(body.toWaitlist));
        break;
      }
      case 'tick':             res = tick(); break;
      case 'blacklist':        res = listBlacklist(); break;
      case 'removeBlacklist': {
        const uid = parseUid(body.uid);
        if (!uid) { res = {ok:false, msg:'ユーザーIDが不正です'}; break; }
        res = removeFromBlacklist(uid);
        break;
      }
      case 'createActivity':   res = createActivity(body.title, body.location, body.start, body.capacity, body.note, {
        classId: body.classId,
        end: body.end,
        minCapacity: body.minCapacity,
        cutoffTime: body.cutoffTime
      }); break;
      case 'updateActivity': {
        const id = parsePosInt(body.id);
        if (!id) { res = {ok:false, msg:'イベントIDが不正です'}; break; }
        res = updateActivity(id, body.title, body.location, body.start, body.capacity, body.note, {
          end: body.end,
          minCapacity: body.minCapacity,
          cutoffTime: body.cutoffTime,
          forceAborted: Boolean(body.forceAborted)
        });
        break;
      }
      case 'abortActivity': {
        const id = parsePosInt(body.id);
        if (!id) { res = {ok:false, msg:'イベントIDが不正です'}; break; }
        res = abortActivity(id);
        break;
      }
      case 'deleteActivity': {
        const id = parsePosInt(body.id);
        if (!id) { res = {ok:false, msg:'イベントIDが不正です'}; break; }
        res = deleteActivity(id);
        break;
      }
      case 'openchatSummary': {
        const actId = parsePosInt(body.actId);
        if (!actId) { res = {ok:false, msg:'イベントIDが不正です'}; break; }
        res = getOpenChatSummary(actId);
        break;
      }
      default:                 res = {ok:false, msg:'unknown action: ' + action};
    }
  } catch (err) {
    console.error('doPost error:', err);
    res = {ok:false, msg:'サーバーエラーが発生しました。しばらくしてから再度お試しください'};
  }
  return json(res);
}
function doGet(e) {
  return json({ok:true, msg:'signup bot is running', time: fmtDateTime(nowDate())});
}
function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ================== LINE Webhook ルーティング ================== */
function handleLineWebhook(body) {
  body.events.forEach(ev => {
    if (ev.type !== 'message' || ev.message.type !== 'text') return;
    const uid = ev.source && ev.source.userId ? String(ev.source.userId) : '';
    const replyToken = ev.replyToken || '';
    if (!uid || !replyToken) return;
    const text = (ev.message.text || '').trim();
    let reply;
    try { reply = routeLine(uid, text); }
    catch (err) { reply = 'エラー：' + err.toString(); }
    replyLine(replyToken, reply);
  });
  return ContentService.createTextOutput('OK');
}

function routeLine(uid, text) {
  const isAdmin = getConfig().ADMIN_IDS.includes(uid);
  const [cmd, ...args] = text.split(/\s+/);
  switch (cmd) {
    case '一覧':
      return listActivitiesMsg();
    case '申込': {
      if (!args.length || args.length > 2 || (args[1] && args[1] !== '連絡不可')) {
        return '使い方：申込 イベントID [連絡不可]';
      }
      const kind = args[1] === '連絡不可' ? 'UNREACHABLE' : 'NORMAL';
      return signup(Number(args[0]), uid, kind).msg;
    }
    case 'キャンセル':
      if (!args.length) return '使い方：キャンセル イベントID';
      return cancelReg(Number(args[0]), uid).msg;
    case '確定':
      if (!args.length) return '使い方：確定 イベントID';
      return confirmReg(Number(args[0]), uid).msg;
    case '確認':
      return myView(uid);
    case '作成':
      return 'チャットコマンドでのイベント作成は終了しました。管理画面または申込Botをご利用ください。';
    case '予約': {
      if (!isAdmin) return '管理者のみ利用可能です';
      if (args.length < 2) return '使い方：予約 イベントID ユーザーID';
      return reserveSpot(Number(args[0]), args[1], false).msg;
    }
    case 'ブラックリスト':
      if (!isAdmin) return '管理者のみ利用可能です';
      return formatBlacklist();
    case '解除':
      if (!isAdmin) return '管理者のみ利用可能です';
      if (!args.length) return '使い方：解除 ユーザーID';
      return removeFromBlacklist(args[0]).msg;
    default:
      return 'コマンド：\n一覧\n申込 イベントID [連絡不可]\nキャンセル イベントID\n確定 イベントID\n確認\n管理：予約 イベントID ユーザーID / ブラックリスト / 解除 ユーザーID';
  }
}

function replyLine(replyToken, text) {
  const token = getConfig().LINE_TOKEN;
  if (!token || !replyToken) return;
  const resp = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/reply', {
    method: 'post',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
    payload: JSON.stringify({
      replyToken,
      messages: [{ type: 'text', text: String(text).slice(0, 4900) }]
    }),
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) {
    console.error('replyLine failed:', resp.getResponseCode(), resp.getContentText());
  }
}

function myView(uid) {
  const snap = getState().data;
  const myRegs = snap.regs.filter(r => r.userId === uid && ACTIVE.includes(r.status));
  if (!myRegs.length) return '申込中のイベントはありません';
  return myRegs.map(r => {
    const act = snap.acts.find(a => a.id === r.activityId);
    if (!act) return `イベント#${r.activityId} は存在しません`;
    let extra = '';
    if (r.status === 'WAITLIST') {
      const pos = snap.regs.filter(x => x.activityId === r.activityId &&
        x.status === 'WAITLIST' && x.queueSeq <= r.queueSeq).length;
      extra = `（待ち${pos}番）`;
    }
    const phaseNote = act.phase === 'ABORTED' ? ' [中止]' : '';
    return `#${act.id} ${act.title} | ${act.startTime} | ${act.location} | ${STATUS_JA[r.status]}${extra}${phaseNote}`;
  }).join('\n');
}

function listActivitiesMsg() {
  const snap = getState().data;
  if (!snap.acts.length) return 'イベントがありません';
  return snap.acts.map(a => {
    const occ = snap.regs.filter(r => r.activityId === a.id && SEATED.includes(r.status)).length;
    const tag = a.phase === 'ABORTED' ? ' [中止]' : a.phase === 'ENDED' ? ' [終了]' : '';
    return `#${a.id} ${a.title} | ${a.startTime} | ${a.location} | ${occ}/${a.capacity}${tag}`;
  }).join('\n');
}

function formatBlacklist() {
  const res = listBlacklist();
  if (!res.data.length) return 'ブラックリストは空です';
  return res.data.map(b => `${b.userId} 〜 ${b.until}`).join('\n');
}

/* ================== 定時トリガー ================== */
function createTriggers() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'tick') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(5).create();
  return 'tick trigger created (every 5 minutes)';
}