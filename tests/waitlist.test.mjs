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

const { DEMO_DB_KEY, demoApi } = await import('../assets/demo.js?v=20261228h');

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
