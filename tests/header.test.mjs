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
  assert.match(css, /\.user-page \.top-card::before\s*\{[^}]*--notch-radius:10px;[^}]*inset:0 0 -6px;[^}]*background:#0a0d12;/);
  assert.match(css, /\.user-page \.top-card::after\s*\{[^}]*--notch-radius:12\.5px;[^}]*inset:2\.5px;[^}]*background-color:#f6f1e4;/);
  assert.match(css, /\.user-page #classNav\s*\{[^}]*margin:-8px 12px 0;/);
  assert.doesNotMatch(css, /\.user-page #classNav::before/);
  assert.match(css, /\.user-page \.class-tab\s*\{[^}]*flex-basis:calc\(\(100% - 18px\) \/ 4\);/);
  assert.match(css, /\.user-page \.class-tab\[aria-selected="true"\]\s*\{\s*background:#d8ff3e;/);
  assert.match(css, /\.user-page \.mode-strip \.btn\s*\{[^}]*border:2px solid #0a0d12;[^}]*background:#f6f1e4;[^}]*box-shadow:0 3px 0 #080b10;[^}]*color:#0a0d12 !important;/);
  assert.match(css, /\.user-page \.countdown-target\s*\{[^}]*white-space:nowrap;[^}]*text-overflow:ellipsis;/);
});

test('street ticket uses mesh, paper and a circular countdown indicator', async () => {
  const css = await readFile(new URL('../assets/style.css', import.meta.url), 'utf8');
  assert.match(css, /body\s*\{[^}]*background-color:#141a1e;[^}]*repeating-linear-gradient\(45deg[^}]*repeating-linear-gradient\(-45deg/);
  assert.doesNotMatch(css, /background-image:radial-gradient\((?:var\(--dot\)|#332454)/);
  assert.match(css, /\.brand \.ball\s*\{[^}]*border-radius:50%;[^}]*background:#d8ff3e;[^}]*border:2\.5px solid #0a0d12;/);
  assert.match(css, /\.lang-badge\s*\{[^}]*background:#f6f1e4;[^}]*border:2\.5px solid #0a0d12;/);
  assert.match(css, /\.user-page \.countdown-live\s*\{[^}]*border-radius:50%;[^}]*background:#d8ff3e;/);
  assert.match(css, /\.user-page \.countdown-target\s*\{[^}]*color:#0a0d12;[^}]*font-weight:900;/);
});

test('ticket countdown renders both a numeric countdown and LIVE NOW', async () => {
  const { state } = await import('../assets/config.js?v=20261227p');
  const originalGetElementById = document.getElementById;
  const originalDb = state.db;
  const originalClassId = state.currentClassId;
  const originalNow = Date.now;
  const classes = new Set();
  const elements = {
    countdownValue: { textContent: '' },
    countdownTarget: { textContent: '' },
    countdownLive: { classList: { add: value => classes.add(value), remove: value => classes.delete(value) } }
  };
  try {
    Date.now = () => 1_800_000_000_000;
    document.getElementById = id => elements[id] || null;
    state.currentClassId = 'c1';
    state.db = {
      now: '2027-01-15 16:00:00',
      acts: [{ classId: 'c1', startTime: '2027-01-15 19:00:00', endTime: '2027-01-15 21:00:00', location: 'Gym' }]
    };
    updateHeaderCountdown();
    assert.equal(elements.countdownValue.textContent, '03:00:00');
    assert.match(elements.countdownTarget.textContent, /19:00.*Gym/);
    assert.equal(classes.has('is-live'), false);

    state.db.now = '2027-01-15 19:30:00';
    updateHeaderCountdown();
    assert.equal(elements.countdownValue.textContent, t('header.liveNow'));
    assert.equal(classes.has('is-live'), true);
  } finally {
    document.getElementById = originalGetElementById;
    Date.now = originalNow;
    state.db = originalDb;
    state.currentClassId = originalClassId;
  }
});
