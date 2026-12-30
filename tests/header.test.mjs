import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const storage = new Map();
globalThis.localStorage = {
  getItem: key => storage.has(key) ? storage.get(key) : null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: key => storage.delete(key)
};

const handlers = new Map();
const host = {
  innerHTML: '',
  querySelector(selector) {
    return { addEventListener(type, handler) { handlers.set(`${selector}:${type}`, handler); } };
  }
};
globalThis.document = {
  documentElement: {},
  getElementById(id) { return id === 'siteHeader' ? host : null; }
};
let destination = '';
globalThis.window = { location: { assign(url) { destination = url; } } };

const { renderHeader, updateHeaderCountdown } = await import('../assets/ui.js?v=20261229a');
const { t, LANG_KEY } = await import('../assets/i18n.js?v=20261229a');

test('basketball retains its compact proportions and larger touch target', async () => {
  const css = await readFile(new URL('../assets/style.css', import.meta.url), 'utf8');
  const rule = selector => css.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';

  assert.match(rule('.brand'), /align-items:\s*center\s*;/);
  assert.match(rule('.brand .ball'), /width:\s*30px\s*;/);
  assert.match(rule('.brand .ball'), /height:\s*30px\s*;/);
  assert.match(rule('.brand .ball .icon'), /width:\s*22px\s*;/);
  assert.match(rule('.brand .ball .icon'), /height:\s*22px\s*;/);
  assert.match(rule('.brand .ball::before'), /inset:\s*-9px\s*;/);
});

for (const lang of ['zh', 'ja', 'en']) {
  test(`basketball toggles user/admin views and countdown label is shared (${lang})`, () => {
    localStorage.setItem(LANG_KEY, lang);
    renderHeader('user');
    assert.match(host.innerHTML, /class="ball-icon" id="btnModeSwitch"/);
    if (lang === 'zh') assert.ok(host.innerHTML.includes('<span class="brand-title">报名Bot</span>'));
    if (lang === 'ja') assert.ok(host.innerHTML.includes('<span class="brand-title">申込Bot</span>'));
    assert.match(host.innerHTML, /aria-pressed="false"/);
    assert.ok(host.innerHTML.includes(`aria-label="${t('header.adminMode')}"`));
    assert.ok(host.innerHTML.includes(`title="${t('header.switchToAdmin')}"`));
    assert.ok(host.innerHTML.includes('<span>NEXT TIP-OFF</span>'));
    assert.doesNotMatch(host.innerHTML, /mode-switch|>Adm<\/a>|>Usr<\/a>/);
    handlers.get('#btnModeSwitch:click')({ stopPropagation() {} });
    assert.equal(destination, 'admin.html');

    renderHeader('admin');
    assert.match(host.innerHTML, /class="ball is-active" id="btnModeSwitch"/);
    assert.match(host.innerHTML, /aria-pressed="true"/);
    assert.ok(host.innerHTML.includes(`title="${t('header.switchToUser')}"`));
    assert.doesNotMatch(host.innerHTML, /class="countdown"/);
    handlers.get('#btnModeSwitch:click')({ stopPropagation() {} });
    assert.equal(destination, 'index.html');
  });
}

test('user ticket retains editable identity controls without rendering refresh', async () => {
  const { state } = await import('../assets/config.js?v=20261227p');
  const app = await readFile(new URL('../assets/app.js', import.meta.url), 'utf8');
  const css = await readFile(new URL('../assets/style.css', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

  localStorage.setItem('signup_bot_demo_enabled_v1', '1');
  state.currentUser = 'U1';
  renderHeader('user', { showDemoSwitcher: true });
  assert.match(host.innerHTML, /<label class="mode-label" for="demoUserInput">DEMO ROSTER<\/label>/);
  assert.match(host.innerHTML, /id="demoUserInput" value="U1"/);
  assert.match(host.innerHTML, /class="switch-btn" id="btnDemoSwitch"/);
  assert.match(host.innerHTML, /class="ticket-card"/);
  assert.match(host.innerHTML, /class="perforation" aria-hidden="true"/);
  assert.match(host.innerHTML, /class="stub-step" aria-hidden="true"/);
  assert.doesNotMatch(host.innerHTML, /btnRefresh|refresh-btn/);
  assert.doesNotMatch(app, /btnRefresh/);

  localStorage.removeItem('signup_bot_demo_enabled_v1');
  state.currentName = 'Player';
  renderHeader('user', { showDemoSwitcher: true });
  assert.match(host.innerHTML, /<label class="mode-label" for="playerInput">/);
  assert.match(host.innerHTML, /id="playerInput" value="Player"/);
  assert.match(host.innerHTML, /class="switch-btn" id="btnPlayerChange"/);
  renderHeader('admin');

  assert.match(html, /class="hoops-shell">\s*<div id="siteHeader"><\/div>\s*<div id="classNav"><\/div>/);
  assert.match(css, /\.ticket-card\s*\{[^}]*border:3px solid var\(--ticket-ink\);[^}]*border-radius:20px;[^}]*box-shadow:0 6px 0 #050505;/);
  assert.match(css, /\.hoops-shell \.stub-tab\s*\{[^}]*height:46px;[^}]*border:3px solid var\(--ticket-ink\);[^}]*box-shadow:0 4px 0 #050505;/);
  assert.match(css, /\.hoops-shell \.stub-tab\[aria-selected="true"\]\s*\{\s*background:var\(--ticket-lime\);/);
  assert.match(css, /\.switch-btn\s*\{[^}]*height:44px;[^}]*border:2\.5px solid var\(--ticket-ink\);[^}]*box-shadow:0 4px 0 #050505;/);
});

test('street ticket uses rounded upright countdown typography', async () => {
  const css = await readFile(new URL('../assets/style.css', import.meta.url), 'utf8');
  assert.match(css, /body\.user-page\s*\{[^}]*background-color:#101214;[^}]*linear-gradient\(45deg/);
  assert.match(css, /\.tip-dot\s*\{[^}]*border-radius:50%;[^}]*background:#74f23c;/);
  const countdown = css.match(/\.countdown\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(countdown, /font-family:"Rubik"/);
  assert.match(countdown, /font-weight:900/);
  assert.match(countdown, /font-style:normal/);
  assert.match(countdown, /transform:none/);
  assert.doesNotMatch(countdown, /scale[XY]/);
  assert.match(css, /\.countdown\.is-long\s*\{\s*font-size:clamp\(44px,/);
  assert.match(css, /\.event-meta\s*\{[^}]*font-size:clamp\(14px, 4vw, 17px\);[^}]*font-weight:800;/);
});

test('ticket countdown renders both a numeric countdown and LIVE NOW', async () => {
  const { state } = await import('../assets/config.js?v=20261227p');
  const originalGetElementById = document.getElementById;
  const originalDb = state.db;
  const originalClassId = state.currentClassId;
  const originalNow = Date.now;
  const originalLang = localStorage.getItem(LANG_KEY);
  const classes = new Set();
  const valueClasses = new Set();
  const elements = {
    countdownValue: { textContent: '', classList: { toggle: (value, enabled) => enabled ? valueClasses.add(value) : valueClasses.delete(value) } },
    countdownTarget: { textContent: '' },
    countdownLive: { classList: { add: value => classes.add(value), remove: value => classes.delete(value) } }
  };
  try {
    Date.now = () => 1_800_000_000_000;
    localStorage.setItem(LANG_KEY, 'zh');
    document.getElementById = id => elements[id] || null;
    state.currentClassId = 'c1';
    state.db = {
      now: '2027-01-15 16:00:00',
      acts: [{ classId: 'c1', startTime: '2027-01-15 19:00:00', endTime: '2027-01-15 21:00:00', location: '蕨市立東中学校 #5' }]
    };
    updateHeaderCountdown();
    assert.equal(elements.countdownValue.textContent, '03:00:00');
    assert.equal(elements.countdownTarget.textContent, '01/15(五) 19:00 · 蕨市立東中学校 #5');
    assert.equal(classes.has('is-live'), false);
    assert.equal(valueClasses.has('is-long'), false);

    localStorage.setItem(LANG_KEY, 'ja');
    updateHeaderCountdown();
    assert.equal(elements.countdownTarget.textContent, '01/15(金) 19:00 · 蕨市立東中学校 #5');
    localStorage.setItem(LANG_KEY, 'zh');

    state.db.acts[0].startTime = '2027-01-22 16:00:00';
    state.db.acts[0].endTime = '2027-01-22 18:00:00';
    updateHeaderCountdown();
    assert.equal(elements.countdownValue.textContent, '168:00:00');
    assert.equal(valueClasses.has('is-long'), false);

    state.db.acts[0].startTime = '2027-02-26 08:00:00';
    state.db.acts[0].endTime = '2027-02-26 10:00:00';
    updateHeaderCountdown();
    assert.equal(elements.countdownValue.textContent, '1000:00:00');
    assert.equal(valueClasses.has('is-long'), true);

    state.db.acts[0].startTime = '2027-01-15 19:00:00';
    state.db.acts[0].endTime = '2027-01-15 21:00:00';
    state.db.now = '2027-01-15 19:30:00';
    updateHeaderCountdown();
    assert.equal(elements.countdownValue.textContent, t('header.liveNow'));
    assert.equal(classes.has('is-live'), true);
    assert.equal(valueClasses.has('is-long'), false);
  } finally {
    document.getElementById = originalGetElementById;
    Date.now = originalNow;
    state.db = originalDb;
    state.currentClassId = originalClassId;
    if (originalLang === null) localStorage.removeItem(LANG_KEY);
    else localStorage.setItem(LANG_KEY, originalLang);
  }
});
