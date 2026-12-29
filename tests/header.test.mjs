import assert from 'node:assert/strict';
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
