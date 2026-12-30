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
    assert.match(host.innerHTML, /class="ball" id="btnModeSwitch"/);
    if (lang === 'zh') assert.ok(host.innerHTML.includes('<span>报名Bot</span>'));
    assert.match(host.innerHTML, /aria-pressed="false"/);
    assert.ok(host.innerHTML.includes(`aria-label="${t('header.adminMode')}"`));
    assert.ok(host.innerHTML.includes(`title="${t('header.switchToAdmin')}"`));
    assert.ok(host.innerHTML.includes('class="countdown-label">NEXT TIP-OFF</span>'));
    assert.doesNotMatch(host.innerHTML, /mode-switch|>Adm<\/a>|>Usr<\/a>/);
    handlers.get('#btnModeSwitch:click')({ stopPropagation() {} });
    assert.equal(destination, 'admin.html');

    renderHeader('admin');
    assert.match(host.innerHTML, /class="ball is-active" id="btnModeSwitch"/);
    assert.match(host.innerHTML, /aria-pressed="true"/);
    assert.ok(host.innerHTML.includes(`title="${t('header.switchToUser')}"`));
    assert.doesNotMatch(host.innerHTML, /class="countdown-label"/);
    handlers.get('#btnModeSwitch:click')({ stopPropagation() {} });
    assert.equal(destination, 'index.html');
  });
}

test('countdown uses its condensed font only when it is available', async () => {
  const originalQuerySelector = host.querySelector;
  const toggles = [];
  const countdownValue = { classList: { toggle: (name, enabled) => toggles.push([name, enabled]) } };
  host.querySelector = selector => selector === '#countdownValue'
    ? countdownValue
    : originalQuerySelector.call(host, selector);
  try {
    document.fonts = { load: async () => [] };
    renderHeader('user');
    await Promise.resolve();
    assert.deepEqual(toggles.pop(), ['has-condensed-font', false]);

    document.fonts.load = async () => [{}];
    renderHeader('user');
    await Promise.resolve();
    assert.deepEqual(toggles.pop(), ['has-condensed-font', true]);
  } finally {
    delete document.fonts;
    host.querySelector = originalQuerySelector;
    renderHeader('admin');
  }
});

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
  assert.match(host.innerHTML, /id="btnDemoSwitch"/);
  assert.doesNotMatch(host.innerHTML, /btnRefresh|refresh-btn/);
  assert.match(app, /closest\('#btnRefresh'\)[\s\S]*?await loadState\(\);[\s\S]*?await onReady\('refresh'\)/);

  localStorage.removeItem('signup_bot_demo_enabled_v1');
  state.currentName = 'Player';
  renderHeader('user', { showDemoSwitcher: true });
  assert.match(host.innerHTML, /<label class="mode-label" for="playerInput">/);
  assert.match(host.innerHTML, /id="playerInput" value="Player"/);
  assert.match(host.innerHTML, /id="btnPlayerChange"/);
  renderHeader('admin');

  assert.match(html, /class="user-ticket">\s*<header id="siteHeader"><\/header>\s*<div id="classNav"><\/div>/);
  assert.match(css, /\.user-page \.top-card::before,\s*\.user-page \.top-card::after\s*\{[^}]*clip-path:polygon\([^}]*55% 100%[^}]*mask-image:[^}]*radial-gradient\([^}]*radial-gradient\([^}]*mask-composite:intersect;/);
  assert.match(css, /\.user-page \.top-card::before\s*\{[^}]*--notch-radius:11px;[^}]*--notch-y:77px;[^}]*inset:0 0 -6px;[^}]*background:#050505;/);
  assert.match(css, /\.user-page \.top-card::after\s*\{[^}]*--notch-radius:14px;[^}]*--notch-y:74px;[^}]*inset:3px;[^}]*background-color:#f7f3e6;/);
  assert.match(css, /\.user-page #classNav\s*\{[^}]*margin:0 12px;/);
  assert.doesNotMatch(css, /\.user-page #classNav::before/);
  assert.match(css, /\.user-page \.mode-strip::before\s*\{[^}]*border-top:1px solid #d5cdbc;[^}]*background:#fbf8ed;[^}]*clip-path:polygon/);
  assert.match(css, /\.user-page \.class-tab\s*\{[^}]*flex-basis:calc\(\(100% - 24px\) \/ 4\);[^}]*min-height:48px;[^}]*border:3px solid #0a0a0a;[^}]*box-shadow:0 5px 0 #050505;/);
  assert.match(css, /\.user-page \.class-tab\[aria-selected="true"\]\s*\{\s*background:#ccff00;/);
  assert.match(css, /\.user-page \.mode-strip \.btn\s*\{[^}]*border:3px solid #0a0a0a;[^}]*background:#f7f3e6;[^}]*box-shadow:0 4px 0 #050505;[^}]*color:#0a0a0a !important;/);
  assert.match(css, /\.user-page \.countdown-target\s*\{[^}]*white-space:nowrap;[^}]*text-overflow:ellipsis;/);
});

test('street ticket uses mesh, paper and a circular countdown indicator', async () => {
  const css = await readFile(new URL('../assets/style.css', import.meta.url), 'utf8');
  assert.match(css, /body\s*\{[^}]*background-color:#121212;[^}]*repeating-linear-gradient\(45deg[^}]*repeating-linear-gradient\(-45deg/);
  assert.doesNotMatch(css, /background-image:radial-gradient\((?:var\(--dot\)|#332454)/);
  assert.match(css, /\.user-page \.brand \.ball\s*\{[^}]*width:44px;[^}]*height:44px;[^}]*background:#ccff00;[^}]*border:3px solid #0a0a0a;/);
  assert.match(css, /\.user-page \.lang-badge\s*\{[^}]*background:#f7f3e6;[^}]*border:2\.5px solid #0a0a0a;/);
  assert.match(css, /\.user-page \.countdown-live\s*\{[^}]*width:11px;[^}]*height:11px;[^}]*border:2px solid #0a0a0a;[^}]*border-radius:50%;[^}]*background:#7cf53a;/);
  assert.match(css, /\.user-page \.countdown-value\s*\{[^}]*font-family:"Oswald"[^}]*font-style:normal;[^}]*font-weight:900;[^}]*transform:scaleX\(\.84\) scaleY\(1\.12\);/);
  assert.match(css, /\.user-page \.countdown-value\.has-condensed-font\s*\{[^}]*transform:none;/);
  assert.match(css, /\.user-page \.countdown-colon::before,\s*\.user-page \.countdown-colon::after\s*\{[^}]*border-radius:50%;/);
  assert.match(css, /\.user-page \.countdown-target\s*\{[^}]*color:#0b0b0b;[^}]*font-family:var\(--font-display\);[^}]*font-size:18px;[^}]*font-weight:800;/);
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
    countdownValue: {
      html: '',
      set innerHTML(value) { this.html = value; },
      get textContent() { return this.html.replace(/<[^>]*>/g, ''); },
      classList: { toggle: (value, enabled) => enabled ? valueClasses.add(value) : valueClasses.delete(value) }
    },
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
      acts: [{ classId: 'c1', startTime: '2027-01-15 19:00:00', endTime: '2027-01-15 21:00:00', location: 'Gym' }]
    };
    updateHeaderCountdown();
    assert.equal(elements.countdownValue.textContent, '03:00:00');
    assert.equal(elements.countdownValue.html, '03<span class="countdown-colon">:</span>00<span class="countdown-colon">:</span>00');
    assert.equal(elements.countdownTarget.textContent, '01/15(五) 19:00 · Gym');
    assert.equal(classes.has('is-live'), false);
    assert.equal(valueClasses.has('is-long'), false);

    state.db.acts[0].startTime = '2027-01-22 16:00:00';
    state.db.acts[0].endTime = '2027-01-22 18:00:00';
    updateHeaderCountdown();
    assert.equal(elements.countdownValue.textContent, '168:00:00');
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
