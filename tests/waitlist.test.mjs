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

const { DEMO_DB_KEY, demoApi } = await import('../assets/demo.js?v=20261229a');
const { getActivityState, getActivityPhase, hasActivityStarted, isActivityInProgress, isFormedUnderMin } = await import('../assets/activity.js?v=20261230q');
const { state } = await import('../assets/config.js?v=20261227p');

function fixture(now = '2027-01-15 17:00:00') {
  return {
    now,
    acts: [{
      id: 1,
      startTime: '2027-01-15 19:00:00',
      endTime: '2027-01-15 21:00:00',
      deadline: '2027-01-15 18:30:00',
      minCapacity: 2,
      capacity: 2,
      cutoffResult: 'FORMED'
    }],
    regs: [
      { activityId: 1, userId: 'seated1', status: 'CONFIRMED', createdAt: '2027-01-15 10:00:00' },
      { activityId: 1, userId: 'seated2', status: 'RESERVED', createdAt: '2027-01-15 10:01:00' }
    ],
    bl: [],
    seq: { q: 0 },
    nextRegId: 3
  };
}

function gasContext(db) {
  const context = vm.createContext({ Date, console });
  vm.runInContext(readFileSync(new URL('../Code.gs', import.meta.url), 'utf8'), context);
  context.loadDB = () => db;
  context.saveDB = () => {};
  context.withLock = fn => fn();
  context.nowDate = () => new Date(db.now.replace(' ', 'T'));
  return context;
}

function status(db, uid) {
  return db.regs.find(reg => reg.userId === uid);
}

test('Demo full signup queues unreachable users, rejects duplicates, and promotes in order', async () => {
  storage.clear();
  localStorage.setItem(DEMO_DB_KEY, JSON.stringify(fixture()));
  const first = await demoApi('signup', { actId: 1, uid: 'wait1', kind: 'UNREACHABLE' });
  const second = await demoApi('signup', { actId: 1, uid: 'wait2', kind: 'NORMAL' });
  assert.equal(first.data.status, 'WAITLIST');
  assert.equal(second.data.status, 'WAITLIST');
  assert.equal((await demoApi('signup', { actId: 1, uid: 'wait1', kind: 'NORMAL' })).ok, false);

  const result = await demoApi('cancel', { actId: 1, uid: 'seated1' });
  assert.equal(status(result.data.state, 'wait1').status, 'CONFIRMED');
  assert.equal(status(result.data.state, 'wait2').status, 'WAITLIST');
  assert.equal(status(result.data.state, 'wait2').queueSeq, 1);
  assert.equal(result.data.state.regs.filter(r => ['CONFIRMED', 'RESERVED', 'PENDING_CONTACT'].includes(r.status)).length, 2);
});

test('GAS full signup preserves queue order and promotes the first waitlisted user', () => {
  const db = fixture();
  const gas = gasContext(db);
  assert.equal(gas.signup(1, 'wait1', 'UNREACHABLE', 'wait1').data.status, 'WAITLIST');
  assert.equal(gas.signup(1, 'wait2', 'NORMAL', 'wait2').data.status, 'WAITLIST');
  assert.equal(gas.signup(1, 'wait1', 'NORMAL', 'wait1').ok, false);
  assert.equal(gas.cancelReg(1, 'seated1').ok, true);
  assert.equal(status(db, 'wait1').status, 'CONFIRMED');
  assert.equal(status(db, 'wait2').status, 'WAITLIST');
  assert.equal(db.regs.filter(r => ['CONFIRMED', 'RESERVED', 'PENDING_CONTACT'].includes(r.status)).length, 2);
});

test('Demo and GAS enforce the deadline but allow signup after an early start', async () => {
  const closed = fixture('2027-01-15 18:30:00');
  storage.clear();
  localStorage.setItem(DEMO_DB_KEY, JSON.stringify(closed));
  assert.equal((await demoApi('signup', { actId: 1, uid: 'new' })).ok, false);
  assert.equal(gasContext(closed).signup(1, 'new', 'NORMAL', 'new').ok, false);

  const started = fixture('2027-01-15 17:30:00');
  started.acts[0].startTime = '2027-01-15 17:00:00';
  storage.clear();
  localStorage.setItem(DEMO_DB_KEY, JSON.stringify(started));
  assert.equal((await demoApi('signup', { actId: 1, uid: 'new' })).data.status, 'WAITLIST');
  assert.equal(gasContext(started).signup(1, 'new', 'NORMAL', 'new').data.status, 'WAITLIST');
});

test('Demo and GAS reject signup for ended and aborted events', async () => {
  for (const reason of ['ended', 'aborted']) {
    const db = fixture();
    if (reason === 'ended') db.acts[0].endTime = '2027-01-15 16:00:00';
    else db.acts[0].cutoffResult = 'ABORTED';
    storage.clear();
    localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db));
    assert.equal((await demoApi('signup', { actId: 1, uid: 'new' })).ok, false);
    assert.equal(gasContext(db).signup(1, 'new', 'NORMAL', 'new').ok, false);
  }
});

test('browser and GAS agree on state boundaries, reserved seats, and eligibility', () => {
  const cases = [
    ['2027-01-15 15:29:59', 1, '', 'OPEN', false],
    ['2027-01-15 15:30:00', 1, '', 'EMERGENCY', false],
    ['2027-01-15 16:00:00', 2, 'FORMED', 'OPEN', false],
    ['2027-01-15 16:00:00', 1, 'FORMED', 'EMERGENCY', false],
    ['2027-01-15 18:30:00', 1, 'FORMED', 'EMERGENCY', true],
    ['2027-01-15 20:00:00', 1, 'ABORTED', 'ABORTED', true],
    ['2027-01-15 21:00:00', 1, '', 'ENDED', true]
  ];
  for (const [now, count, result, phase, deadlinePassed] of cases) {
    const db = fixture(now);
    db.acts[0].cutoffTime = '15:30';
    db.acts[0].cutoffResult = result;
    db.regs = db.regs.slice(0, count);
    const gas = gasContext(db);
    const front = getActivityState(db.acts[0], { now: new Date(now.replace(' ', 'T')), registrations: db.regs, userId: 'new' });
    const back = gas.getActivityStateServer(db, db.acts[0], 'new');
    for (const key of ['phase', 'deadlinePassed', 'current', 'waiting', 'registered', 'canJoin', 'joinsWaitlist']) {
      assert.equal(front[key], back[key], `${now}: ${key}`);
    }
    assert.equal(front.phase, phase);
    assert.equal(front.deadlinePassed, deadlinePassed);
  }
  const db = fixture('2027-01-15 17:30:00');
  db.acts[0].startTime = '2027-01-15 17:00:00';
  state.db = db;
  assert.equal(getActivityPhase(db.acts[0]), 'OPEN');
  const full = getActivityState(db.acts[0], { now: new Date('2027-01-15T17:30:00'), registrations: db.regs, userId: 'new' });
  assert.equal(full.current, 2);
  assert.equal(full.canJoin, true);
  assert.equal(full.joinsWaitlist, true);
  assert.equal(getActivityState(db.acts[0], { now: new Date('2027-01-15T17:30:00'), registrations: db.regs, userId: 'seated2' }).registered, true);
  const gas = gasContext(db);
  assert.equal(gas.calcDeadline('2027-01-15 19:00:00'), '2027-01-15 18:30');
  assert.equal(gas.calcDeadline('2027-01-15 17:00:00'), '2027-01-15 18:30');
});

test('emergency decoration ends at start without changing the business phase or archiving early', () => {
  const previous = state.db;
  const db = fixture();
  db.acts[0].cutoffTime = '15:30';
  db.regs = db.regs.slice(0, 1);
  state.db = db;
  const act = db.acts[0];
  try {
    for (const [time, started, highlighted, phase] of [
      ['2027-01-15 18:59:59', false, true, 'EMERGENCY'],
      ['2027-01-15 19:00:00', true, false, 'EMERGENCY'],
      ['2027-01-15 20:59:59', true, false, 'EMERGENCY'],
      ['2027-01-15 21:00:00', true, false, 'ENDED']
    ]) {
      db.now = time;
      assert.equal(hasActivityStarted(act), started, time);
      assert.equal(isActivityInProgress(act), started && phase !== 'ENDED', time);
      assert.equal(isFormedUnderMin(act), highlighted, time);
      assert.equal(getActivityState(act).phase, phase, time);
      assert.equal(getActivityState(act).phase, gasContext(db).getActivityStateServer(db, act).phase, time);
      assert.equal(['ENDED', 'ABORTED'].includes(getActivityPhase(act)), phase === 'ENDED', time);
    }
    db.now = '2027-01-15 18:59:59';
    act.cutoffResult = 'ABORTED';
    assert.equal(isFormedUnderMin(act), false);
    assert.equal(getActivityPhase(act), 'ABORTED');
    db.now = '2027-01-15 19:00:00';
    assert.equal(isActivityInProgress(act), false);
  } finally {
    state.db = previous;
  }
});

test('in-progress boundaries handle overnight, cancelled and invalid activities', () => {
  const act = { startTime: '2027-01-15 23:00:00', endTime: '2027-01-16 01:00:00' };
  for (const [time, expected] of [
    ['2027-01-15T22:59:59', false],
    ['2027-01-15T23:00:00', true],
    ['2027-01-16T00:59:59', true],
    ['2027-01-16T01:00:00', false]
  ]) {
    assert.equal(isActivityInProgress(act, new Date(time)), expected, time);
  }
  act.cutoffResult = 'ABORTED';
  assert.equal(isActivityInProgress(act, new Date('2027-01-15T23:30:00')), false);
  assert.equal(isActivityInProgress({ startTime: 'invalid' }, new Date('2027-01-15T23:30:00')), false);
});

test('Demo and GAS only confirm pending registrations before the deadline', async () => {
  for (const [time, status, expected] of [
    ['2027-01-15 18:29:59', 'PENDING_CONTACT', true],
    ['2027-01-15 18:30:00', 'PENDING_CONTACT', false],
    ['2027-01-15 17:00:00', 'WAITLIST', false]
  ]) {
    const db = fixture(time);
    db.regs[0].status = status;
    db.regs[0].queueSeq = status === 'WAITLIST' ? 1 : null;
    storage.clear();
    localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db));
    const demo = await demoApi('confirm', { actId: 1, uid: 'seated1' });
    const gas = gasContext(db).confirmReg(1, 'seated1');
    assert.equal(demo.ok, expected, `Demo ${time} ${status}`);
    assert.equal(gas.ok, expected, `GAS ${time} ${status}`);
  }
});

test('Demo messages use the active language and unknown actions fail explicitly', async () => {
  for (const [lang, word] of [['zh', '已报名'], ['ja', '申込完了'], ['en', 'Signed up']]) {
    storage.clear();
    localStorage.setItem('signup_bot_lang', lang);
    localStorage.setItem(DEMO_DB_KEY, JSON.stringify(fixture()));
    assert.ok((await demoApi('signup', { actId: 1, uid: 'new' })).msg.includes(word));
    assert.equal((await demoApi('unsupported')).ok, false);
  }
});

test('first under-minimum check remains open for recruitment in Demo and GAS', async () => {
  const db = fixture('2027-01-15 15:30:00');
  db.acts[0].cutoffResult = '';
  db.acts[0].cutoffTime = '15:30';
  db.regs = db.regs.slice(0, 1);
  storage.clear();
  localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db));
  const demo = await demoApi('state');
  const gas = gasContext(db);
  gas.tickInternal(db);
  assert.notEqual(demo.data.acts[0].cutoffResult, 'ABORTED');
  assert.notEqual(db.acts[0].cutoffResult, 'ABORTED');
  assert.equal(getActivityState(demo.data.acts[0], { now: new Date('2027-01-15T15:30:00'), registrations: demo.data.regs }).phase, 'EMERGENCY');
  assert.equal(gas.getActivityStateServer(db, db.acts[0]).phase, 'EMERGENCY');
});

test('a reservation in another activity does not block a normal signup', async () => {
  const db = fixture();
  db.acts.push({ ...db.acts[0], id: 2 });
  storage.clear();
  localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db));
  assert.equal((await demoApi('signup', { actId: 2, uid: 'seated2' })).data.status, 'CONFIRMED');
  assert.equal(gasContext(db).signup(2, 'seated2', 'NORMAL', 'seated2').data.status, 'CONFIRMED');
});
