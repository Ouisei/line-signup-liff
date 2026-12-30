import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const storage = new Map();
globalThis.localStorage = {
  getItem: key => storage.has(key) ? storage.get(key) : null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: key => storage.delete(key)
};

const { DEMO_DB_KEY, demoApi, runDemoTick } = await import('../assets/demo.js?v=20261230u');
const { getActivityState } = await import('../assets/activity.js?v=20261230u');
const { state } = await import('../assets/config.js?v=20261227p');
const { saveStateCache, loadStateCache } = await import('../assets/sync.js?v=20261230u');
const code = readFileSync(new URL('../Code.gs', import.meta.url), 'utf8');

function fixture() {
  return {
    now: '2027-01-15 16:00:00',
    classes: [{ classId: 'c1', name: 'Team', minHeadcountEnabled: false, blacklistEnabled: false, sortOrder: 1, updatedAt: '2026-01-01T00:00:00.000Z' }],
    acts: [{ id: 1, classId: 'c1', startTime: '2027-01-15 19:00:00', endTime: '2027-01-15 21:00:00', minCapacity: 2, capacity: 2, cutoffTime: '15:30', cutoffResult: '' }],
    regs: [], bl: [], seq: { q: 0 }, nextRegId: 1
  };
}

function gasContext(db) {
  if (!Array.isArray(db.audit)) db.audit = [];
  const context = vm.createContext({
    Date, console,
    PropertiesService: { getScriptProperties: () => ({ getProperty: key => key === 'CLASS_ADMIN_PASSWORD' ? 'test-password' : '' }) },
    Utilities: { getUuid: () => 'new-class-id' }
  });
  vm.runInContext(code, context);
  context.loadDB = () => db;
  context.saveDB = () => {};
  context.withLock = fn => fn();
  context.nowDate = () => new Date(db.now.replace(' ', 'T'));
  return context;
}

function setDemo(db) {
  storage.clear();
  localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db));
}

test('class tabs drag with a mouse without turning a drag into a click', async () => {
  const source = readFileSync(new URL('../assets/classes-ui.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../assets/style.css', import.meta.url), 'utf8');
  const events = () => ({
    listeners: new Map(),
    addEventListener(type, fn) { this.listeners.set(type, fn); },
    removeEventListener(type) { this.listeners.delete(type); },
    dispatch(type, data = {}) {
      const event = {
        type, pointerId: 1, pointerType: 'mouse', button: 0, clientX: 100, detail: 1,
        preventDefault() { this.prevented = true; },
        stopImmediatePropagation() { this.stopped = true; },
        ...data
      };
      this.listeners.get(type)?.(event);
      return event;
    }
  });
  const win = events();
  const classes = new Set();
  const container = Object.assign(events(), {
    classList: { add: name => classes.add(name), remove: name => classes.delete(name) },
    scrollWidth: 600, clientWidth: 300, scrollLeft: 100,
    setPointerCapture(id) { this.captured = id; }
  });
  const enable = vm.runInNewContext(
    `${source.slice(source.indexOf('function enableClassTabDrag('), source.indexOf('export function initClassTabs('))}\nenableClassTabDrag`,
    { window: win, setTimeout }
  );
  enable(container);

  container.dispatch('pointerdown');
  win.dispatch('pointermove', { clientX: 96 });
  win.dispatch('pointerup', { clientX: 96 });
  assert.equal(container.scrollLeft, 100);
  assert.notEqual(container.dispatch('click').prevented, true);

  container.dispatch('pointerdown');
  assert.equal(win.dispatch('pointermove', { clientX: 70 }).prevented, true);
  assert.equal(container.scrollLeft, 130);
  assert.equal(container.captured, 1);
  assert.ok(classes.has('is-dragging'));
  win.dispatch('pointerup', { clientX: 70 });
  assert.ok(!classes.has('is-dragging'));
  assert.notEqual(container.dispatch('click', { detail: 0 }).prevented, true);
  const dragClick = container.dispatch('click');
  assert.equal(dragClick.prevented, true);
  assert.equal(dragClick.stopped, true);
  assert.notEqual(container.dispatch('click').prevented, true);

  container.dispatch('pointerdown', { pointerType: 'touch' });
  assert.equal(win.listeners.has('pointermove'), false);
  container.dispatch('pointerdown');
  win.dispatch('pointermove', { clientX: 80 });
  win.dispatch('pointercancel');
  assert.notEqual(container.dispatch('click').prevented, true);
  assert.ok(!classes.has('is-dragging'));

  container.dispatch('pointerdown');
  win.dispatch('pointermove', { clientX: 80 });
  win.dispatch('pointerup');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.notEqual(container.dispatch('click').prevented, true);
  container.scrollWidth = container.clientWidth;
  container.dispatch('pointerdown');
  assert.equal(win.listeners.has('pointermove'), false);

  const tabsStyle = css.match(/\.class-tabs\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(tabsStyle, /flex-wrap:\s*nowrap/);
  assert.match(tabsStyle, /overflow-x:\s*auto/);
  assert.match(tabsStyle, /-webkit-overflow-scrolling:\s*touch/);
  assert.match(tabsStyle, /scrollbar-width:\s*none/);
  assert.match(css, /\.class-tabs::-webkit-scrollbar\s*\{\s*display:\s*none/);
  assert.match(css, /\.class-tab\s*\{[^}]*flex:\s*0 0 /);
});

test('class tabs retain scroll on redraw and admin add stays outside the tab list', () => {
  const source = readFileSync(new URL('../assets/classes-ui.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../assets/style.css', import.meta.url), 'utf8');
  let tabList = null;
  let tabMarkup = '';
  let addClick;
  let dialogOpened = false;
  const host = {
    set innerHTML(value) { tabMarkup = value; tabList = value.includes('class="class-tabs') ? { scrollLeft: 0 } : null; },
    querySelector(selector) { return selector === '.class-tabs' ? tabList : null; },
    querySelectorAll() { return []; }
  };
  const addHost = {
    innerHTML: '',
    querySelector() { return { addEventListener(type, fn) { if (type === 'click') addClick = fn; } }; }
  };
  let classes = [{ classId: 'c1', name: 'Team' }];
  const context = {
    document: { getElementById: id => id === 'classNav' ? host : id === 'classAddHost' ? addHost : null },
    state: { db: { classes } }, selectedClassId: '', admin: true, pending: false,
    sortedClasses: () => classes, t: key => key, escapeHtml: value => value,
    enableClassTabDrag() {}, updateHeaderCountdown() {}, openClassDialog() { dialogOpened = true; }
  };
  const render = vm.runInNewContext(
    `${source.slice(source.indexOf('export function renderClassTabs()'), source.indexOf('export function closeClassDialog()')).replace('export function', 'function')}\nrenderClassTabs`,
    context
  );
  render();
  assert.match(addHost.innerHTML, /class="class-add"/);
  addClick();
  assert.equal(dialogOpened, true);
  tabList.scrollLeft = 83;
  render();
  assert.equal(tabList.scrollLeft, 83);
  classes = [];
  render();
  assert.equal(tabList, null);
  assert.match(addHost.innerHTML, /class="class-add"/);
  context.admin = false;
  classes = [{ classId: 'c1', name: 'Team' }];
  render();
  assert.match(tabMarkup, /class="class-tabs stub-tabs" role="tablist"/);
  assert.match(tabMarkup, /class="class-tab stub-tab" role="tab"[^>]*aria-selected="true"/);

  assert.match(html, /class="admin-class-nav">\s*<div id="classNav"><\/div>\s*<div id="classAddHost"><\/div>/);
  assert.match(css, /\.admin-class-nav\s*\{[^}]*display:\s*flex;/);
  assert.match(css, /\.admin-class-nav\s*\{[^}]*margin:\s*4px auto 0;/);
  assert.match(css, /\.admin-class-nav #classNav\s*\{[^}]*min-width:\s*0;/);
  assert.match(css, /#classAddHost\s*\{\s*flex:\s*none;/);
  assert.match(css, /#classAddHost\s*\{[^}]*margin-right:\s*calc\(16px \+ var\(--border-w\)\);/);
  assert.match(css, /\.class-add\s*\{[^}]*position:\s*relative;[^}]*z-index:\s*2;/);
});

test('Demo class names are trimmed, case-sensitive, unique, and activity class is required', async () => {
  const db = fixture();
  db.acts.push({ ...db.acts[0], id: 99, classId: '' });
  setDemo(db);
  const payload = { name: ' Team ', minHeadcountEnabled: true, blacklistEnabled: false };
  assert.equal((await demoApi('createClass', payload)).code, 'CLASS_DUPLICATE');
  const created = await demoApi('createClass', { ...payload, name: ' team ' });
  assert.equal(created.ok, true);
  assert.equal(created.data.state.classes[1].name, 'team');
  assert.equal(created.data.state.acts.find(act => act.id === 99).classId, '');
  const distinct = await demoApi('createClass', { ...payload, name: 'Ｔｅａｍ' });
  assert.equal(distinct.ok, true);
  assert.equal((await demoApi('createActivity', { title: 'X', start: '2027-01-16 19:00' })).code, 'CLASS_CONFLICT');
  const activity = await demoApi('createActivity', { classId: created.data.classId, title: 'X', start: '2027-01-16 19:00', capacity: 10 });
  assert.equal(activity.data.state.acts.find(act => act.id === activity.id).classId, created.data.classId);
});

test('class writes reject stale versions, and deletion only permits finished activities', async () => {
  const db = fixture();
  setDemo(db);
  const update = { classId: 'c1', expectedUpdatedAt: db.classes[0].updatedAt, name: 'New', minHeadcountEnabled: true, blacklistEnabled: false };
  const saved = await demoApi('updateClass', update);
  assert.equal(saved.ok, true);
  const before = localStorage.getItem(DEMO_DB_KEY);
  assert.equal((await demoApi('updateClass', update)).code, 'CLASS_CONFLICT');
  assert.equal(localStorage.getItem(DEMO_DB_KEY), before);
  const version = saved.data.state.classes[0].updatedAt;
  assert.equal((await demoApi('deleteClass', { classId: 'c1', expectedUpdatedAt: version })).code, 'CLASS_ACTIVE');
  const finished = JSON.parse(localStorage.getItem(DEMO_DB_KEY));
  finished.acts[0].endTime = '2027-01-15 15:00:00';
  localStorage.setItem(DEMO_DB_KEY, JSON.stringify(finished));
  const deleted = await demoApi('deleteClass', { classId: 'c1', expectedUpdatedAt: version });
  assert.equal(deleted.ok, true);
  assert.equal(deleted.data.state.classes.length, 0);
  assert.equal(deleted.data.state.acts.length, 1);
});

test('activities retain their assigned class through edits in Demo and GAS', async () => {
  const db = fixture();
  db.nextActId = 2;
  const gas = gasContext(db);
  const created = gas.createActivity('Event', 'Venue', '2027-01-16 19:00', 5, '', { classId: 'c1', minCapacity: 10 });
  assert.equal(created.ok, true);
  assert.equal(created.data.classId, 'c1');
  assert.equal(created.data.minCapacity, 5);
  gas.updateActivity(created.id, 'Event', 'Venue', '2027-01-16 19:00', 5, '', { classId: 'other' });
  assert.equal(db.acts.find(act => act.id === created.id).classId, 'c1');
  setDemo(fixture());
  const result = await demoApi('createActivity', { classId: 'c1', title: 'Event', start: '2027-01-16 19:00', capacity: 5, minCapacity: 10 });
  assert.equal(result.data.state.acts.find(act => act.id === result.id).classId, 'c1');
  const updated = await demoApi('updateActivity', { id: result.id, classId: 'other' });
  assert.equal(updated.data.act.classId, 'c1');
});

test('Demo and GAS endpoint caches are kept separate', () => {
  storage.clear();
  const oldDocument = globalThis.document;
  const oldUrl = state.apiUrl;
  globalThis.document = { getElementById: () => null };
  try {
    state.apiUrl = 'https://example.invalid/a';
    localStorage.setItem('signup_bot_demo_enabled_v1', '1');
    saveStateCache({ acts: [{ id: 1 }], classes: [{ classId: 'demo' }], now: '2027-01-15 16:00:00' });
    localStorage.removeItem('signup_bot_demo_enabled_v1');
    assert.equal(loadStateCache(), null);
    saveStateCache({ acts: [{ id: 2 }], classes: [{ classId: 'real' }], now: '2027-01-15 16:00:00' });
    assert.equal(loadStateCache().classes[0].classId, 'real');
    state.apiUrl = 'https://example.invalid/b';
    assert.equal(loadStateCache(), null);
    localStorage.setItem('signup_bot_demo_enabled_v1', '1');
    assert.equal(loadStateCache().classes[0].classId, 'demo');
  } finally {
    globalThis.document = oldDocument;
    state.apiUrl = oldUrl;
  }
});

test('minimum headcount switch agrees in Demo, browser, and GAS', () => {
  const db = fixture();
  const gas = gasContext(db);
  const now = new Date(db.now.replace(' ', 'T'));
  assert.equal(getActivityState(db.acts[0], { now, registrations: db.regs, classes: db.classes }).phase, 'OPEN');
  assert.equal(gas.getActivityStateServer(db, db.acts[0]).phase, 'OPEN');
  runDemoTick(db);
  assert.equal(db.acts[0].cutoffResult, '');
  db.classes[0].minHeadcountEnabled = true;
  assert.equal(getActivityState(db.acts[0], { now, registrations: db.regs, classes: db.classes }).phase, 'EMERGENCY');
  assert.equal(gas.getActivityStateServer(db, db.acts[0]).phase, 'EMERGENCY');
  runDemoTick(db);
  assert.equal(db.acts[0].cutoffResult, 'FORMED');
});

test('enabling blacklist replaces blocked confirmed members only when an eligible waitlist member exists', async () => {
  const db = fixture();
  db.acts.push({ ...db.acts[0], id: 2 });
  db.regs = [
    { activityId: 1, userId: 'blocked', status: 'CONFIRMED' },
    { activityId: 1, userId: 'other', status: 'CONFIRMED' },
    { activityId: 1, userId: 'blocked-waiter', status: 'WAITLIST', queueSeq: 1 },
    { activityId: 1, userId: 'eligible', status: 'WAITLIST', queueSeq: 2 },
    { activityId: 1, userId: 'next', status: 'WAITLIST', queueSeq: 3 },
    { activityId: 2, userId: 'blocked', status: 'CONFIRMED' }
  ];
  db.bl = ['blocked', 'blocked-waiter'].map(userId => ({ userId, until: '2027-01-20 00:00:00' }));
  const server = structuredClone(db);
  server.classes[0].blacklistEnabled = true;
  assert.equal(gasContext(server).reorderBlacklisted(server, 'c1'), true);
  setDemo(db);
  const result = await demoApi('updateClass', { ...db.classes[0], expectedUpdatedAt: db.classes[0].updatedAt, blacklistEnabled: true });
  assert.equal(result.ok, true);
  for (const data of [server, result.data.state]) {
    const find = (act, uid) => data.regs.find(r => r.activityId === act && r.userId === uid);
    assert.equal(find(1, 'eligible').status, 'CONFIRMED');
    assert.equal(find(1, 'blocked').status, 'WAITLIST');
    assert.ok(find(1, 'blocked').queueSeq > find(1, 'next').queueSeq);
    assert.equal(find(2, 'blocked').status, 'CONFIRMED');
    assert.ok((data.audit || data.classAudit).some(row => row.action === 'blacklist_reorder'));
  }
});

test('late cancellation only adds a blacklist entry when the class enables it', async () => {
  for (const enabled of [false, true]) {
    const db = fixture();
    db.now = '2027-01-15 18:31:00';
    db.classes[0].blacklistEnabled = enabled;
    db.regs = [{ activityId: 1, userId: 'me', status: 'CONFIRMED' }];
    const server = structuredClone(db);
    gasContext(server).cancelReg(1, 'me');
    assert.equal(server.bl.some(row => row.userId === 'me'), enabled);
    setDemo(db);
    const result = await demoApi('cancel', { actId: 1, uid: 'me' });
    assert.equal(result.data.state.bl.some(row => row.userId === 'me'), enabled);
  }
});

test('an eligible new signup replaces a blacklisted confirmed member when enabled', async () => {
  const db = fixture();
  db.classes[0].blacklistEnabled = true;
  db.regs = [
    { activityId: 1, userId: 'blocked', status: 'CONFIRMED' },
    { activityId: 1, userId: 'other', status: 'CONFIRMED' }
  ];
  db.bl = [{ userId: 'blocked', until: '2027-01-20 00:00:00' }];
  const server = structuredClone(db);
  const gas = gasContext(server);
  gas.saveDB = current => gas.reorderBlacklisted(current);
  assert.equal(gas.signup(1, 'eligible', 'NORMAL', 'eligible').data.status, 'CONFIRMED');
  assert.equal(server.regs.find(row => row.userId === 'blocked').status, 'WAITLIST');
  setDemo(db);
  const result = await demoApi('signup', { actId: 1, uid: 'eligible' });
  assert.equal(result.data.status, 'CONFIRMED');
  assert.equal(result.data.state.regs.find(row => row.userId === 'blocked').status, 'WAITLIST');
});

test('GAS class writes require the server password and reject stale versions', () => {
  const db = fixture();
  const gas = gasContext(db);
  const payload = { classId: 'c1', expectedUpdatedAt: db.classes[0].updatedAt, name: 'New', minHeadcountEnabled: true, blacklistEnabled: true };
  assert.equal(gas.saveClass('updateClass', { ...payload, adminPassword: 'wrong' }).code, 'CLASS_AUTH');
  assert.equal(db.classes[0].name, 'Team');
  assert.equal(gas.saveClass('updateClass', { ...payload, adminPassword: 'test-password', expectedUpdatedAt: 'stale' }).code, 'CLASS_CONFLICT');
  assert.equal(db.classes[0].name, 'Team');
  assert.equal(gas.saveClass('updateClass', { ...payload, adminPassword: 'test-password' }).ok, true);
  assert.equal(db.classes[0].name, 'New');
});

test('GAS rejects class deletion with unfinished events but preserves ended history', () => {
  const db = fixture();
  const gas = gasContext(db);
  const payload = { adminPassword: 'test-password', classId: 'c1', expectedUpdatedAt: db.classes[0].updatedAt };
  assert.equal(gas.saveClass('deleteClass', payload).code, 'CLASS_ACTIVE');
  db.acts[0].endTime = '2027-01-15 15:00:00';
  const result = gas.saveClass('deleteClass', payload);
  assert.equal(result.ok, true);
  assert.equal(db.classes.length, 0);
  assert.equal(db.acts.length, 1);
});

test('overnight events still block class deletion until the next-day end', async () => {
  const db = fixture();
  db.now = '2027-01-16 00:30:00';
  db.acts[0].startTime = '2027-01-15 23:00:00';
  db.acts[0].endTime = '2027-01-16 01:00:00';
  const now = new Date(db.now.replace(' ', 'T'));
  assert.notEqual(getActivityState(db.acts[0], { now, registrations: db.regs, classes: db.classes }).phase, 'ENDED');
  const gas = gasContext(structuredClone(db));
  const payload = { adminPassword: 'test-password', classId: 'c1', expectedUpdatedAt: db.classes[0].updatedAt };
  assert.equal(gas.saveClass('deleteClass', payload).code, 'CLASS_ACTIVE');
  setDemo(db);
  assert.equal((await demoApi('deleteClass', payload)).code, 'CLASS_ACTIVE');
});

test('new overnight activities store their end on the following day', async () => {
  const db = fixture();
  db.nextActId = 2;
  const gas = gasContext(db);
  const result = gas.createActivity('Overnight', 'Venue', '2027-01-15 23:00', 10, '', {
    classId: 'c1', end: '2027-01-15 01:00', minCapacity: 1
  });
  assert.match(result.data.endTime, /^2027-01-16 01:00/);
  setDemo(fixture());
  const demo = await demoApi('createActivity', {
    classId: 'c1', title: 'Overnight', start: '2027-01-15 23:00', end: '2027-01-15 01:00', capacity: 10
  });
  assert.match(demo.data.state.acts.find(act => act.id === demo.id).endTime, /^2027-01-16 01:00/);
});

test('LINE list and personal status include class labels and waitlist position', () => {
  const db = fixture();
  db.acts[0].title = 'Basketball';
  db.acts[0].location = 'Gym';
  db.classes.push({ ...db.classes[0], classId: 'c2', name: 'Volleyball' });
  db.acts.push(
    { ...db.acts[0], id: 2, classId: 'c2', title: 'Second' },
    { ...db.acts[0], id: 3, classId: '', title: 'Legacy' },
    { ...db.acts[0], id: 4, classId: 'deleted', title: 'Orphan' }
  );
  db.regs.push(
    { activityId: 1, userId: 'member', status: 'CONFIRMED' },
    { activityId: 2, userId: 'other', status: 'WAITLIST', queueSeq: 1 },
    { activityId: 2, userId: 'member', status: 'WAITLIST', queueSeq: 2 },
    { activityId: 3, userId: 'member', status: 'PENDING_CONTACT' },
    { activityId: 4, userId: 'member', status: 'RESERVED' },
    { activityId: 5, userId: 'member', status: 'CONFIRMED' },
    { activityId: 1, userId: 'member', status: 'CANCELLED' }
  );
  const gas = gasContext(db);
  gas.getState = () => ({ data: db });
  const list = gas.routeLine('member', '一覧');
  assert.equal(gas.routeLine('member', '列表'), list);
  assert.match(list, /^\[Team\] #1 Basketball.*1\/2/m);
  assert.match(list, /^\[Volleyball\] #2 Second/m);
  assert.match(list, /^\[未分類\] #3 Legacy/m);
  assert.match(list, /^\[クラス不明\] #4 Orphan/m);
  const personal = gas.routeLine('member', '確認');
  assert.equal(gas.routeLine('member', '我的'), personal);
  assert.match(personal, /^\[Team\] #1 Basketball.*参加確定/m);
  assert.match(personal, /^\[Volleyball\] #2 Second.*キャンセル待ち（待ち2番）/m);
  assert.match(personal, /^\[未分類\] #3 Legacy.*連絡不可・確認待ち/m);
  assert.match(personal, /^\[クラス不明\] #4 Orphan.*管理者予約/m);
  assert.match(personal, /^\[クラス不明\] イベント#5 は存在しません/m);
  assert.doesNotMatch(personal, /キャンセル済/);
});

test('GAS and Demo summaries and LINE queries normalize duplicate title markers', async () => {
  const db = fixture();
  const original = '1/15(金) 19:00〜21:00 蕨市立東中学校 # #2 定員12名';
  const expected = original.replace('# #2', '#2');
  db.acts[0].title = original;
  db.acts[0].location = '蕨市立東中学校 # #2';
  db.regs.push({ activityId: 1, userId: 'member', status: 'CONFIRMED' });
  const gas = gasContext(db);
  gas.getState = () => ({ data: db });
  for (const output of [
    gas.getOpenChatSummary(1).data.text,
    gas.routeLine('member', '一覧'),
    gas.routeLine('member', '確認')
  ]) {
    assert.ok(output.includes(expected));
    assert.doesNotMatch(output, /#\s+#2/);
  }
  setDemo(db);
  const demo = await demoApi('openchatSummary', { actId: 1 });
  assert.ok(demo.data.text.includes(expected));
  assert.doesNotMatch(demo.data.text, /#\s+#2/);
  assert.equal(db.acts[0].title, original);
});

test('LINE confirmation aliases delegate to confirmReg', () => {
  const gas = gasContext(fixture());
  const calls = [];
  gas.confirmReg = (...args) => { calls.push(args); return { msg: 'confirm result' }; };
  for (const command of ['確定', '确认']) {
    assert.equal(gas.routeLine('member', command), '使い方：確定 イベントID');
    assert.equal(gas.routeLine('member', `${command} 42`), 'confirm result');
  }
  assert.deepEqual(calls, [[42, 'member'], [42, 'member']]);
});

test('disabled LINE commands return one notice without invoking business operations', () => {
  const gas = gasContext(fixture());
  for (const name of ['signup', 'cancelReg', 'confirmReg', 'reserveSpot', 'removeFromBlacklist', 'getState', 'listBlacklist', 'createActivity']) {
    gas[name] = () => { throw new Error('unsupported command must not execute'); };
  }
  const notice = 'このチャットコマンドは終了しました。申込Botまたは管理画面をご利用ください。';
  const disabled = ['作成', '创建', '申込', '报名', 'キャンセル', '取消', '予約', '预留',
    'ブラックリスト', '黑名单', '解除', '移除', '移除黑名单'];
  for (const uid of ['admin', 'member']) {
    for (const command of disabled) {
      assert.equal(gas.routeLine(uid, command), notice);
      assert.equal(gas.routeLine(uid, `${command} 1 user`), notice);
    }
  }
});

test('LINE help lists exactly the three retained commands', () => {
  const gas = gasContext(fixture());
  for (const command of ['help', '帮助', 'ヘルプ', 'unknown', '']) {
    assert.equal(gas.routeLine('member', command), 'コマンド：\n一覧\n確定 イベントID\n確認');
  }
});

test('GAS writes class, registrations, sequence and audit in one Sheets API batch', () => {
  const db = fixture();
  db.classes[0].name = '=Team';
  db.audit = [{ time: db.now, classId: 'c1', action: 'blacklist_reorder', activityId: 1, userId: 'a', replacementId: 'b' }];
  const headers = {
    Classes: ['classId', 'name', 'minHeadcountEnabled', 'blacklistEnabled', 'sortOrder', 'updatedAt'],
    Registrations: ['activityId', 'userId', 'status', 'queueSeq'],
    Seq: ['key', 'value'],
    ClassAudit: ['time', 'classId', 'action', 'activityId', 'userId', 'replacementId']
  };
  const sheets = Object.fromEntries(Object.entries(headers).map(([name, cols], index) => [name, {
    getSheetId: () => index + 1,
    getLastColumn: () => cols.length,
    getLastRow: () => 1,
    getMaxRows: () => 1,
    getRange: () => ({ getValues: () => [cols] })
  }]));
  db.ss = { getSheetByName: name => sheets[name], getId: () => 'sheet-id' };
  db.regs = [{ activityId: 1, userId: 'a', status: 'WAITLIST', queueSeq: 1 }];
  let batch;
  const gas = gasContext(db);
  gas.Sheets = { Spreadsheets: { batchUpdate: (payload, id) => { batch = { payload, id }; } } };
  gas.saveClassChangesAtomically(db, { classes: true, regs: true, seq: true });
  assert.equal(batch.id, 'sheet-id');
  const updates = batch.payload.requests.filter(request => request.updateCells);
  assert.equal(updates.length, 3);
  assert.equal(batch.payload.requests.filter(request => request.appendCells).length, 1);
  assert.equal(batch.payload.requests.filter(request => request.appendDimension).length, 3);
  assert.equal(updates[0].updateCells.rows[0].values[1].userEnteredValue.stringValue, '=Team');
});

test('GAS class update does not persist any state if the atomic batch fails', () => {
  const persisted = fixture();
  const before = structuredClone(persisted);
  const sheets = {
    Classes: ['classId', 'name', 'minHeadcountEnabled', 'blacklistEnabled', 'sortOrder', 'updatedAt'],
    ClassAudit: ['time', 'classId', 'action', 'activityId', 'userId', 'replacementId']
  };
  const book = {
    getId: () => 'sheet-id',
    getSheetByName: name => sheets[name] && {
      getSheetId: () => name === 'Classes' ? 1 : 2,
      getLastColumn: () => sheets[name].length,
      getLastRow: () => 1,
      getMaxRows: () => 100,
      getRange: () => ({ getValues: () => [sheets[name]] })
    }
  };
  const gas = vm.createContext({
    Date, console,
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'test-password' }) },
    Sheets: { Spreadsheets: { batchUpdate: () => { throw new Error('simulated batch failure'); } } }
  });
  vm.runInContext(code, gas);
  gas.loadDB = () => ({ ...structuredClone(persisted), ss: book, audit: [] });
  gas.withLock = fn => fn();
  assert.throws(() => gas.saveClass('updateClass', {
    adminPassword: 'test-password', classId: 'c1', expectedUpdatedAt: persisted.classes[0].updatedAt,
    name: 'Changed', minHeadcountEnabled: false, blacklistEnabled: false
  }), /simulated batch failure/);
  assert.deepEqual(persisted, before);
});
