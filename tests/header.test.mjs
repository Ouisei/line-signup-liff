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

const { renderHeader } = await import('../assets/ui.js?v=20261229a');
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
  assert.match(css, /\.user-ticket\s*\{[^}]*border:2\.5px solid #000;[^}]*background-color:#FAF8F3;[^}]*box-shadow:0 3\.5px 0 #000;/);
  assert.match(css, /\.user-page \.top-card::before,\s*\.user-page \.top-card::after\s*\{[^}]*border-radius:50%;/);
  assert.match(css, /\.user-page \.class-tab\[aria-selected="true"\]\s*\{\s*background:#D4FF00;/);
  assert.match(css, /\.user-page \.mode-strip \.btn\s*\{[^}]*background:#000;[^}]*color:#D4FF00 !important;[^}]*-webkit-text-fill-color:#D4FF00;/);
  assert.match(css, /\.user-page \.countdown-target\s*\{[^}]*white-space:nowrap;[^}]*text-overflow:ellipsis;/);
});
