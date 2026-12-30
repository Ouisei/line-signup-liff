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

const { CONFIG, state } = await import('../assets/config.js?v=20261227p');
const { escapeHtml, getActivityDatePart, normalizeLocationNumbering, normalizeVenueNumbering, formatOpenChatTitle } = await import('../assets/format.js?v=20261230t');
const { t, LANG_KEY, localizePresetNote } = await import('../assets/i18n.js?v=20261229a');
const { occupied, statusBadge, waitlistPosition, getCapacityBand } = await import('../assets/ui.js?v=20261229a');
const { sortParticipants, renderRosterPanel, renderRosterCell } = await import('../assets/roster.js?v=20261229a');
const { isMinimumEnabled, getActivityState, getActivityPhase, getActivityCutoffDate, getActivityMinCapacity, hasActivityStarted, isActivityInProgress } = await import('../assets/activity.js?v=20261230t');

test('activity titles render one location number marker on user and admin screens', () => {
  localStorage.setItem(LANG_KEY, 'ja');
  const pages = ['index.html', 'admin.html'].map(file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
  const user = vm.runInNewContext(
    `${pages[0].slice(pages[0].indexOf('function formatCardTitleWithoutMinCap('), pages[0].indexOf('\nfunction isPastCutoff('))}\n({ text: formatCardTitleWithoutMinCap, html: formatCardTitleHtml })`,
    { normalizeLocationNumbering, escapeHtml, t }
  );
  const admin = vm.runInNewContext(
    `${pages[1].slice(pages[1].indexOf('function formatCardTitleWithoutMinCap('), pages[1].indexOf('\nfunction applyStaticTexts('))}\n({ text: formatDisplayTitle, saved: formatCardTitleWithoutMinCap })`,
    { normalizeLocationNumbering, t }
  );
  for (const number of [1, 2]) {
    const expected = `1/15(金) 19:00〜21:00 蕨市立東中学校 #${number} 定員12名`;
    const source = formatOpenChatTitle('2027-01-15', '19:00', '21:00', `蕨市立東中学校 #${number}`, '', 12);
    assert.equal(source, expected);
    for (const title of [source, source.replace(`#${number}`, `# #${number}`), source.replace(` #${number}`, String(number))]) {
      const act = { title };
      assert.equal(normalizeLocationNumbering(title), expected);
      assert.equal(normalizeLocationNumbering(normalizeLocationNumbering(title)), expected);
      assert.equal(user.text(act), expected);
      assert.equal(admin.text(act), expected);
      assert.equal(admin.saved(act), expected);
      assert.ok(user.html(act).includes(`蕨市立東中学校 #${number} <span class="title-capacity">定員12名</span>`));
    }
  }
  assert.equal(normalizeLocationNumbering('2027/01/15 19:00〜21:00 Court 2'), '2027/01/15 19:00〜21:00 Court 2');
  for (const venue of ['蕨市立東中学校 #2', '蕨市立東中学校 # #2', '蕨市立東中学校2']) {
    assert.equal(normalizeVenueNumbering(venue), '蕨市立東中学校 #2');
  }
});

test('open, recruiting and in-progress indicators share an outlined square and respect reduced motion', () => {
  const css = readFileSync(new URL('../assets/style.css', import.meta.url), 'utf8');
  const indicator = css.match(/\.summary-status\.is-live::before,\s*\.summary-status\.is-in-progress::before\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(indicator, /content:\s*""\s*;/);
  assert.match(indicator, /box-sizing:\s*border-box\s*;/);
  assert.match(indicator, /width:\s*8px\s*;/);
  assert.match(indicator, /height:\s*8px\s*;/);
  assert.match(indicator, /flex:\s*none\s*;/);
  assert.match(indicator, /border:\s*1\.5px\s+solid\s+var\(--ink\)\s*;/);
  assert.match(indicator, /animation:\s*status-pulse\b/);
  assert.match(css, /\.summary-status\.is-emergency\.is-live::before\s*\{\s*background:\s*var\(--red\)/);
  assert.match(css, /\.summary-status\.is-in-progress::before\s*\{\s*background:\s*#4338CA/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.summary-status\.is-live::before,\s*\.summary-status\.is-in-progress::before\s*\{\s*animation:\s*none\s*;/);
});

test('collapsible list arrows reflect expanded state without transitions or animations', () => {
  const css = readFileSync(new URL('../assets/style.css', import.meta.url), 'utf8');
  const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  const blocks = [
    css.match(/\.my-status-arrow\s*\{([^}]*)\}/)?.[1],
    css.match(/\.roster-box \.arrow,\s*\[data-past-toggle\] \.arrow,\s*\.past-toggle \.arrow,\s*\.past-events-toggle \.arrow\s*\{([^}]*)\}/)?.[1],
    css.match(/\.create-box-chevron\s*\{([^}]*)\}/)?.[1],
    css.match(/\.admin-settings-chevron\s*\{([^}]*)\}/)?.[1]
  ];
  for (const block of blocks) {
    assert.ok(block);
    assert.match(block, /transition:\s*none\s*;/);
    assert.match(block, /animation:\s*none\s*;/);
  }
  assert.match(css, /\.my-status-arrow::before,\s*\[data-past-toggle\] \.arrow::before,\s*\.create-box-chevron::before,\s*\.admin-settings-chevron::before\s*\{\s*content:\s*"▼";\s*transition:\s*none;\s*animation:\s*none;/);
  assert.match(css, /\.my-status-toggle\[aria-expanded="true"\] \.my-status-arrow::before,\s*\[data-past-toggle\]\[aria-expanded="true"\] \.arrow::before,\s*\.create-box\[open\] \.create-box-chevron::before,\s*\.admin-collapse\[open\] \.admin-settings-chevron::before\s*\{\s*content:\s*"▲";/);
  assert.match(index, /class="my-status-arrow" aria-hidden="true"><\/span>/);
  assert.match(index, /class="arrow" aria-hidden="true"><\/span>/);
  assert.match(admin, /class="arrow" aria-hidden="true"><\/span>/);
  assert.match(admin, /class="create-box-chevron" aria-hidden="true"><\/span>/);
  assert.match(admin, /class="admin-settings-chevron" aria-hidden="true"><\/span>/);
});

test('user ended and cancelled styles distinguish badges without fading cards', () => {
  const css = readFileSync(new URL('../assets/style.css', import.meta.url), 'utf8');
  const rule = selector => [...css.matchAll(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'g'))].map(match => match[1]).join('\n');
  assert.match(rule('.summary-status.is-aborted'), /border-color:\s*var\(--red-deep\)/);
  assert.match(rule('.summary-status.is-aborted'), /color:\s*var\(--red-deep\)/);
  assert.match(rule('.summary-status.is-ended'), /border-color:\s*#6B7280/);
  assert.match(rule('.summary-status.is-ended'), /color:\s*#4B5563/);
  const pastStyles = css.match(/\.summary-card\.is-aborted,\s*\.summary-card\.is-ended\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(pastStyles, /background:\s*#E5E7EB/);
  assert.match(pastStyles, /border-color:\s*#6B7280/);
  assert.match(pastStyles, /box-shadow:\s*0 4px 0 #9CA3AF/);
  assert.doesNotMatch(pastStyles, /opacity\s*:/);
  const detailStyles = rule('.detail-sheet-body > .event-card.is-past');
  assert.match(detailStyles, /opacity:\s*1/);
  assert.match(detailStyles, /background:\s*#E5E7EB/);
  assert.match(detailStyles, /border-color:\s*#6B7280/);
});

test('my status collapses by default and includes all active upcoming registration states', () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../assets/style.css', import.meta.url), 'utf8');
  const first = page.indexOf('function renderMyStatusBar(');
  const last = page.indexOf('\nfunction openRosterSheet(', first);
  assert.ok(first >= 0 && last > first);
  const statusContext = { state, CONFIG, t, escapeHtml, getActivityDatePart, MY_STATUS_EXPANDED: false };
  const { render, bind } = vm.runInNewContext(
    `${page.slice(first, last)}\n({ render: renderMyStatusBar, bind: bindMyStatusToggle })`,
    statusContext
  );
  const previous = state.db.regs;
  state.db.regs = [
    { activityId: 1, userId: 'me', status: 'CANCELLED' },
    { activityId: 1, userId: 'me', status: 'CONFIRMED' },
    { activityId: 2, userId: 'me', status: 'CONFIRMED' },
    { activityId: 3, userId: 'me', status: 'WAITLIST' },
    { activityId: 4, userId: 'me', status: 'RESERVED' },
    { activityId: 5, userId: 'me', status: 'PENDING_CONTACT' },
    { activityId: 6, userId: 'me', status: 'CANCELLED' },
    { activityId: 7, userId: 'me', status: 'CONFIRMED' },
    { activityId: 8, userId: 'me', status: 'WAITLIST' },
    { activityId: 9, userId: 'other', status: 'CONFIRMED' }
  ];
  try {
    const activities = Array.from({ length: 10 }, (_, i) => ({
      act: { id: i + 1, startTime: `2027-01-${String(i + 1).padStart(2, '0')} 19:00` },
      phase: i === 6 ? 'ENDED' : i === 7 ? 'ABORTED' : i === 1 ? 'DEADLINE' : 'OPEN'
    }));
    for (const [lang, text, empty, labels] of [
      ['zh', '我的状态：已确认 2 · 候补 1', '我的状态：已确认 0 · 候补 0', ['已确认', '候补', '预留', '待确认']],
      ['ja', '自分の状況：確定 2 · 候補 1', '自分の状況：確定 0 · 候補 0', ['確定', '候補', '予約枠', '確認待ち']],
      ['en', 'My status: Confirmed 2 · Waitlist 1', 'My status: Confirmed 0 · Waitlist 0', ['Confirmed', 'WL', 'RESERVED', 'Pending']]
    ]) {
      localStorage.setItem(LANG_KEY, lang);
      const html = render(activities, 'me');
      assert.ok(html.includes(text));
      assert.match(html, /<button id="myStatusToggle"[^>]*type="button" aria-expanded="false" aria-controls="myStatusDetails">/);
      assert.match(html, /id="myStatusDetails"[^>]* hidden>/);
      assert.equal((html.match(/class="my-status-entry-label"/g) || []).length, 5);
      for (const label of labels) assert.ok(html.includes(`class="my-status-entry-label">${label}</span>`));
      for (const day of ['01', '02', '03', '04', '05']) assert.ok(html.includes(`2027-01-${day}`));
      for (const day of ['06', '07', '08', '09', '10']) assert.ok(!html.includes(`2027-01-${day}`));
      const emptyHtml = render([], 'me');
      assert.ok(emptyHtml.includes(empty));
      assert.ok(emptyHtml.includes(t('user.myStatusEmpty')));
    }
    let click;
    const button = {
      addEventListener: (event, handler) => { if (event === 'click') click = handler; },
      setAttribute: (name, value) => { button[name] = value; }
    };
    const details = { hidden: true };
    bind({ querySelector: selector => selector === '#myStatusToggle' ? button : details });
    click();
    assert.equal(button['aria-expanded'], 'true');
    assert.equal(details.hidden, false);
    assert.match(render(activities, 'me'), /aria-expanded="true"/);
    assert.doesNotMatch(render([], 'me'), /id="myStatusDetails"[^>]* hidden>/);
    click();
    assert.equal(button['aria-expanded'], 'false');
    assert.equal(details.hidden, true);
  } finally {
    state.db.regs = previous;
  }
  assert.match(page, /renderMyStatusBar\(\[\], uid\)/);
  assert.match(css, /\.my-status-toggle\s*\{[^}]*min-height:\s*44px;[^}]*flex-wrap:\s*nowrap;[^}]*white-space:\s*nowrap;/);
  assert.match(css, /\.my-status-dot\s*\{[^}]*border:\s*1\.5px solid var\(--ink\);[^}]*animation:\s*status-pulse/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\*\s*\{[^}]*animation:\s*none\s*!important;/);
});

test('all supported languages share translation keys and interpolation parameters', () => {
  const source = readFileSync(new URL('../assets/i18n.js', import.meta.url), 'utf8').replace(/\bexport /g, '');
  const dictionaries = vm.runInNewContext(`${source}\n({ zh, ja, en })`);
  const keys = Object.keys(dictionaries.zh).sort();
  const variables = text => [...new Set(text.match(/\{\w+\}/g) || [])].sort().join(',');
  for (const language of ['ja', 'en']) {
    assert.deepEqual(Object.keys(dictionaries[language]).sort(), keys);
    for (const key of keys) {
      assert.equal(variables(dictionaries[language][key]), variables(dictionaries.zh[key]), `${language}: ${key}`);
    }
  }
});

test('stored note presets follow language while custom notes remain unchanged', () => {
  localStorage.setItem(LANG_KEY, 'zh');
  const standard = t('user.standardNote');
  const holiday = t('user.special.halloween');
  for (const lang of ['ja', 'en', 'zh']) {
    localStorage.setItem(LANG_KEY, lang);
    assert.equal(localizePresetNote(standard), t('user.standardNote'));
    assert.equal(localizePresetNote(holiday), t('user.special.halloween'));
    assert.equal(localizePresetNote('请提前10分钟到场热身，如需取消报名请于活动当天 18:30 前操作。'), t('user.standardNote'));
    assert.equal(localizePresetNote('万圣节特别场 // 可穿戴万圣节元素 // 注意场地防滑 // 取消截止: 当日18:30'), t('user.special.halloween'));
    assert.equal(localizePresetNote('Custom note'), 'Custom note');
    assert.equal(localizePresetNote('toString'), 'toString');
    assert.equal(localizePresetNote(''), '');
  }
});

test('admin capacity bands use the user-view thresholds', () => {
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  const first = admin.indexOf('function renderAdminActivityCard(');
  const last = admin.indexOf('\nasync function renderAdmin()', first);
  assert.ok(first >= 0 && last > first);
  let count = 0;
  let title = 'Test';
  const render = vm.runInNewContext(`${admin.slice(first, last)}\nrenderAdminActivityCard`, {
    EXPANDED: new Set(), EDITING: new Set(), t, escapeHtml, state, CONFIG, getCapacityBand, isMinimumEnabled,
    getActivityNote: () => '', localizePresetNote,
    getActivityDatePart: () => '2027-01-15', getActivityCutoffDate: () => ({}),
    isFormedUnderMin: () => false, hasActivityStarted: () => false, isActivityInProgress: () => false, occupied: () => count,
    getActivityMinCapacity: () => 0, getCutoffResult: () => '',
    formatDisplayTitle: () => title, quotaHtml: () => '',
    sortParticipants, renderRosterCell, blacklistActive: () => false
  });
  for (const [occupiedCount, band] of [[0, 'empty'], [9, 'low'], [10, 'medium'], [16, 'medium'], [17, 'high'], [20, 'full'], [21, 'full']]) {
    count = occupiedCount;
    assert.match(render({ id: 1, capacity: 20 }, {}, 'OPEN', false), new RegExp(`data-capacity-band="${band}"`));
  }
  title = "Team <A & B's 42>";
  assert.ok(render({ id: 1, capacity: 20 }, {}, 'OPEN', false)
    .includes(`Team &lt;A &amp; B&#39;s <span class="admin-number">42</span>&gt;`));
});

test('admin actions keep their order and danger states across activity phases', () => {
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../assets/style.css', import.meta.url), 'utf8');
  const first = admin.indexOf('function renderAdminActivityCard(');
  const last = admin.indexOf('\nasync function renderAdmin()', first);
  const render = vm.runInNewContext(`${admin.slice(first, last)}\nrenderAdminActivityCard`, {
    EXPANDED: new Set(), EDITING: new Set(), t, escapeHtml, state, CONFIG, getCapacityBand, isMinimumEnabled,
    getActivityNote: () => '', localizePresetNote, getActivityDatePart: () => '2027-01-15',
    getActivityCutoffDate: () => ({}), isFormedUnderMin: () => false, hasActivityStarted: () => false, isActivityInProgress: () => false, occupied: () => 0,
    getActivityMinCapacity: () => 0, getCutoffResult: () => '', formatDisplayTitle: () => 'Test',
    quotaHtml: () => ''
  });
  for (const lang of ['zh', 'ja', 'en']) {
    localStorage.setItem(LANG_KEY, lang);
    for (const phase of ['OPEN', 'ENDED', 'ABORTED']) {
      const actions = render({ id: 1, capacity: 10 }, {}, phase, false)
        .match(/<div class="admin-card-actions">([\s\S]*?)<\/div>/)?.[1] || '';
      const buttons = actions.match(/<button\b[^>]*>[^<]*<\/button>/g) || [];
      assert.equal(buttons.length, 5);
      assert.match(buttons[0], /class="btn primary" data-expand="1".*aria-expanded="false"/);
      assert.match(buttons[1], /data-edit="1"/);
      assert.match(buttons[2], /data-copy="1"/);
      if (phase === 'OPEN') assert.match(buttons[3], /class="btn danger" data-abort="1"/);
      else assert.match(buttons[3], /disabled/);
      assert.match(buttons[4], /class="btn btn-cancel" data-delete="1"/);
    }
  }
  const endedCard = render({ id: 1, capacity: 10 }, {}, 'ENDED', true);
  const abortedCard = render({ id: 1, capacity: 10 }, {}, 'ABORTED', true);
  assert.match(endedCard, /class="card admin-activity-card is-past is-ended"/);
  assert.match(abortedCard, /class="card admin-activity-card is-past" data-alert="false"/);
  assert.doesNotMatch(abortedCard, /is-ended/);
  const pastStyle = css.match(/\.admin-page \.admin-activity-card\.is-past\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(pastStyle, /background:\s*#E5E7EB/);
  assert.match(pastStyle, /border-color:\s*#6B7280/);
  assert.match(pastStyle, /border-left-width:\s*var\(--border-w\)/);
  assert.match(pastStyle, /box-shadow:\s*0 4px 0 #9CA3AF/);
  assert.match(pastStyle, /opacity:\s*1/);
  assert.ok(css.indexOf('.admin-page .admin-activity-card.is-past{') > css.indexOf('.admin-page .admin-activity-card[data-alert="true"]:not(.is-past){'));
  assert.match(css, /\.admin-page \.admin-card-actions\s*\{[^}]*grid-template-columns:\s*repeat\(6,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /\.admin-page \.admin-card-actions \.btn\s*\{[^}]*grid-column:\s*span 2;[^}]*min-height:\s*44px;[^}]*white-space:\s*nowrap;/);
  assert.match(css, /\.admin-page \.admin-card-actions \.btn:nth-child\(n\+4\)\s*\{\s*grid-column:\s*span 3;/);
  assert.match(css, /\.admin-page \.admin-card-actions \.btn\s*\{[^}]*-webkit-text-fill-color:\s*currentColor;/);
  assert.match(css, /\.admin-page \.admin-card-actions \[data-delete\]:not\(:disabled\)\s*\{\s*color:\s*#C91832\s*!important;/);
});

test('admin view/manage starts closed and shows the roster directly when opened', () => {
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../assets/style.css', import.meta.url), 'utf8');
  const first = admin.indexOf('function renderAdminActivityCard(');
  const last = admin.indexOf('\nasync function renderAdmin()', first);
  const expanded = new Set();
  const rows = [
    { activityId: 1, userId: 'A', userName: 'Long username', status: 'CONFIRMED' },
    { activityId: 1, userId: 'B', status: 'WAITLIST', queueSeq: 1 }
  ];
  state.db.regs = rows;
  localStorage.setItem(LANG_KEY, 'ja');
  const render = vm.runInNewContext(`${admin.slice(first, last)}\nrenderAdminActivityCard`, {
    EXPANDED: expanded, EDITING: new Set(),
    t, escapeHtml, state, CONFIG, getCapacityBand, sortParticipants, renderRosterCell, isMinimumEnabled,
    getSelectedClass: () => ({ blacklistEnabled: true }),
    getActivityNote: () => '', localizePresetNote, getActivityDatePart: () => '2027-01-15',
    getActivityCutoffDate: () => ({}), isFormedUnderMin: () => false, hasActivityStarted: () => false, isActivityInProgress: () => false, occupied: () => 1,
    getActivityMinCapacity: () => 0, getCutoffResult: () => '', formatDisplayTitle: () => 'Test',
    quotaHtml: () => '', blacklistActive: id => id === 'A'
  });
  const act = { id: 1, capacity: 2 };
  const collapsed = render(act, {}, 'OPEN', false);
  assert.match(collapsed, /data-expand="1" type="button" aria-expanded="false">表示\/操作/);
  assert.doesNotMatch(collapsed, /参加者一覧（2）|data-cancel-act="1"|data-reserve="1"/);
  expanded.add(1);
  const open = render(act, {}, 'OPEN', false);
  assert.match(open, /data-expand="1" type="button" aria-expanded="true">閉じる/);
  assert.match(open, /参加者一覧（2）/);
  assert.doesNotMatch(open, /detail-roster-summary|正選 1\/2 · 候補 1/);
  assert.match(open, /Long username/);
  assert.match(open, /class="pill pill-danger" title="ブラックリスト"/);
  assert.match(open, /data-cancel-act="1" data-uid="A"/);
  assert.match(open, /data-reserve="1"/);
  assert.doesNotMatch(open, /data-roster-toggle|id="adminRoster_1" hidden/);
  assert.match(render(act, {}, 'ENDED', true), /data-cancel-act="1" data-uid="A" type="button" disabled/);
  assert.match(css, /\.admin-page \.detail-roster \.admin-participant-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\);[^}]*max-height:\s*220px;[^}]*overflow-y:\s*auto;/);
  assert.match(css, /\.admin-page \.detail-roster > \.roster-section-title\s*\{\s*margin-bottom:\s*4px;/);
  assert.match(css, /\.admin-page \.admin-participant > \.pill\s*\{[^}]*max-width:\s*25%;[^}]*text-overflow:\s*ellipsis;/);

  const listenerStart = admin.indexOf("  app.querySelectorAll('[data-expand]')");
  const listenerEnd = admin.indexOf("  app.querySelectorAll('[data-copy]')", listenerStart);
  assert.ok(listenerStart >= 0 && listenerEnd > listenerStart);
  let click;
  const button = {
    dataset: { expand: '1' },
    addEventListener: (event, handler) => { if (event === 'click') click = handler; }
  };
  let renders = 0;
  vm.runInNewContext(admin.slice(listenerStart, listenerEnd), {
    EXPANDED: expanded,
    app: { querySelectorAll: () => [button] },
    renderAdmin: () => { renders++; }
  });
  click();
  assert.equal(expanded.has(1), false);
  click();
  assert.equal(expanded.has(1), true);
  assert.equal(renders, 2);
});

test('admin live status badges reuse the user summary styles without changing other phases', () => {
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  const first = admin.indexOf('function renderAdminActivityCard(');
  const last = admin.indexOf('\nasync function renderAdmin()', first);
  let emergency = false;
  let started = false;
  localStorage.setItem(LANG_KEY, 'ja');
  const render = vm.runInNewContext(`${admin.slice(first, last)}\nrenderAdminActivityCard`, {
    EXPANDED: new Set(), EDITING: new Set(), t, escapeHtml, state, CONFIG, getCapacityBand, isMinimumEnabled,
    getActivityNote: () => '', localizePresetNote, getActivityDatePart: () => '2027-01-15',
    getActivityCutoffDate: () => ({}), isFormedUnderMin: () => emergency && !started, hasActivityStarted: () => started,
    isActivityInProgress: () => started, occupied: () => 2,
    getActivityMinCapacity: () => 10, getCutoffResult: act => act.cutoffResult, formatDisplayTitle: () => 'Test',
    quotaHtml: () => ''
  });
  const act = { id: 1, capacity: 2, cutoffResult: 'FORMED' };
  assert.match(render(act, {}, 'OPEN', false), /class="summary-status is-live">受付中/);
  emergency = true;
  assert.match(render(act, {}, 'EMERGENCY', false), /class="summary-status is-emergency is-live">追加募集中/);
  assert.match(render(act, {}, 'EMERGENCY', false), /data-alert="true"/);
  started = true;
  const liveCard = render(act, {}, 'EMERGENCY', false);
  assert.match(liveCard, /data-alert="false"/);
  assert.match(liveCard, /class="pill pill-danger">キャンセル・変更締切/);
  assert.match(liveCard, /class="summary-status is-in-progress">開催中/);
  assert.doesNotMatch(liveCard, /is-emergency|is-past/);
  for (const [lang, label] of [['ja', '開催中'], ['zh', '进行中'], ['en', 'LIVE']]) {
    localStorage.setItem(LANG_KEY, lang);
    assert.ok(render(act, {}, 'DEADLINE', false).includes(`class="summary-status is-in-progress">${label}</span>`));
    assert.doesNotMatch(render(act, {}, 'ABORTED', true), /is-in-progress/);
    for (const isStarted of [false, true]) {
      started = isStarted;
      for (const phase of ['OPEN', 'EMERGENCY', 'DEADLINE', 'ENDED', 'ABORTED']) {
        const card = render(act, {}, phase, phase === 'ENDED' || phase === 'ABORTED');
        assert.ok(!card.includes(t('phase.FORMED')), `${lang} ${phase} ${isStarted}`);
      }
    }
    started = true;
  }
  started = false;
  for (const phase of ['ENDED', 'ABORTED']) {
    const pastCard = render(act, {}, phase, true);
    assert.match(pastCard, /is-past[^"]*" data-alert="false"/);
    assert.ok(pastCard.includes(`<span class="pill pill-danger">${t('user.formationCancelDeadline', { date: '2027-01-15' })}</span>`));
    assert.doesNotMatch(pastCard, /is-emergency/);
  }
  for (const phase of ['DEADLINE', 'ENDED', 'ABORTED']) {
    assert.doesNotMatch(render(act, {}, phase, false), /summary-status/);
  }
});

test('admin create form is collapsed by default and keeps its accessible full-row toggle', () => {
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../assets/style.css', import.meta.url), 'utf8');
  const activity = readFileSync(new URL('../assets/activity.js', import.meta.url), 'utf8');
  assert.match(admin, /<details id="createDetails" class="card create-box"\$\{createFormOpen \? ' open' : ''\}>/);
  assert.match(admin, /<summary class="create-box-summary" aria-expanded="\$\{createFormOpen\}">/);
  assert.match(admin, /createDetails'\)\?\.addEventListener\('toggle'/);
  assert.match(admin, /setAttribute\('aria-expanded', String\(createFormOpen\)\)/);
  assert.match(css, /\.create-box-summary\s*\{[^}]*display:\s*flex;[^}]*min-height:\s*44px;/);
  assert.match(css, /\.create-box-summary:focus-visible\s*\{/);
  assert.match(activity, /DEFAULT_MIN_CAPACITY\s*=\s*10/);
  assert.match(activity, /DEFAULT_CUTOFF_TIME\s*=\s*'15:30'/);
  assert.match(admin, /startTime:\s*'19:00'/);
  assert.match(admin, /endTime:\s*'21:00'/);
  assert.match(admin, /draft\.date\)} 18:30/);
  assert.match(admin, /id="btnCreate"[\s\S]*?addEventListener\('click'/);
});

test('special-day chips visually hide native checkboxes and show keyboard focus', () => {
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../assets/style.css', import.meta.url), 'utf8');
  const inputStyle = css.match(/\.admin-page \.special-chip input\s*\{([^}]*)\}/)?.[1] || '';
  for (const day of ['halloween', 'christmas', 'basketball_birthday']) {
    assert.match(admin, new RegExp(`<input type="checkbox" class="special-day-cb" value="${day}">`));
  }
  assert.match(inputStyle, /position:\s*absolute;/);
  assert.match(inputStyle, /clip-path:\s*inset\(50%\);/);
  assert.doesNotMatch(inputStyle, /display:\s*none|visibility:\s*hidden/);
  assert.match(css, /\.admin-page \.special-chip:has\(input:focus-visible\)\s*\{[^}]*outline:/);
  assert.match(css, /\.admin-page \.special-chip\.is-checked\s*\{[^}]*background:[^}]*border-color:/);
  assert.doesNotMatch(css, /\.admin-page \.special-chip input:checked::after/);
});

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
function extract(start, end) {
  const first = page.indexOf(start);
  const last = page.indexOf(end, first);
  assert.ok(first >= 0 && last > first, `${start} must be present`);
  return page.slice(first, last);
}

const context = { CONFIG, state, t, escapeHtml, waitlistPosition, sortParticipants, renderRosterPanel };

test('summary cards show localized stamps only for the current user’s active registration', () => {
  const render = vm.runInNewContext(
    `${extract('function renderActivitySummary(', '\nfunction renderActivityDetails(')}\nrenderActivitySummary`,
    {
      ...context, isEmergencyAct: () => true, isPastCutoff: () => false, isActivityInProgress: () => false,
      getActivityMinCapacity: () => 10, occupied: () => 2, formatCardTitleHtml: () => 'Long title'
    }
  );
  const previousRegs = state.db.regs;
  const previousUser = state.currentUser;
  state.currentUser = 'me';
  try {
    for (const [lang, labels] of Object.entries({
      ja: ['参加確定', '候補中', '確認待ち', '予約枠'],
      zh: ['确定参加', '候补中', '待确认', '已预留'],
      en: ['CONFIRMED', 'WAITLIST', 'PENDING', 'RESERVED']
    })) {
      localStorage.setItem(LANG_KEY, lang);
      for (const [index, status] of ['CONFIRMED', 'WAITLIST', 'PENDING_CONTACT', 'RESERVED'].entries()) {
        state.db.regs = [
          { activityId: 1, userId: 'me', status: 'CANCELLED' },
          { activityId: 1, userId: 'me', status }
        ];
        const html = render({ id: 1 }, 'OPEN');
        assert.ok(html.includes(`data-stamp-status="${status}" aria-hidden="true">${labels[index]}</span>`));
        assert.ok(html.includes(`aria-label="${escapeHtml(t('detail.open'))} · ${labels[index]}"`));
        assert.ok(html.indexOf('summary-title') < html.indexOf('summary-stamp-area'));
        assert.ok(html.indexOf('summary-stamp-area') < html.indexOf('summary-footer'));
        assert.match(html, /emergency-sticker/);
      }
      state.db.regs = [
        { activityId: 1, userId: 'me', status: 'CANCELLED' },
        { activityId: 1, userId: 'other', status: 'CONFIRMED' }
      ];
      assert.doesNotMatch(render({ id: 1 }, 'OPEN'), /summary-stamp/);
    }
  } finally {
    state.db.regs = previousRegs;
    state.currentUser = previousUser;
  }
});

test('stamp layout and colors distinguish the four registration states', () => {
  const css = readFileSync(new URL('../assets/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.summary-stamp-area\s*\{[^}]*position:\s*relative;[^}]*height:\s*50px;/);
  assert.match(css, /\.summary-card \.summary-stamp\s*\{[^}]*position:\s*absolute;[^}]*rotate\([^)]*\)[^}]*border:\s*4px double currentColor;/);
  assert.match(css, /\.summary-stamp\[data-stamp-status="PENDING_CONTACT"\]\s*\{[^}]*border-style:\s*dashed;/);
  const colors = ['CONFIRMED', 'WAITLIST', 'PENDING_CONTACT', 'RESERVED'].map(status => {
    const rule = css.match(new RegExp(`\\.summary-stamp\\[data-stamp-status="${status}"\\]\\s*\\{([^}]*)\\}`));
    assert.ok(rule, `${status} stamp style must exist`);
    return rule[1].match(/color:\s*([^;]+);/)?.[1];
  });
  assert.ok(colors.every(Boolean));
  assert.equal(new Set(colors).size, 4);
});

test('entry points share the stylesheet cache version and user translations match it', () => {
  const entries = ['index.html', 'admin.html', 'settings.html'].map(file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
  const versions = entries.map(html => html.match(/assets\/style\.css\?v=([^"]+)/)?.[1]);
  assert.ok(versions.every(Boolean));
  assert.equal(new Set(versions).size, 1);
  assert.equal(entries[0].match(/assets\/i18n\.js\?v=([^']+)/)?.[1], versions[0]);
});

const translations = {
  ja: {
    wait: '候補', reserved: '予約枠', confirmed: '確定', pending: '確認待ち', placeholder: '管理者枠', me: '自分',
    join: '参加', cancel: 'キャンセル', closed: '締切', live: '開催中', title: '参加者一覧（3）',
    seatedTitle: '参加者一覧（2）', emptyTitle: '参加者一覧（0）'
  },
  zh: {
    wait: '候补', reserved: '预留', confirmed: '确定', pending: '待确认', placeholder: '管理员预留', me: '我',
    join: '参加', cancel: '取消', closed: '已截止', live: '进行中', title: '参加者一览（3）',
    seatedTitle: '参加者一览（2）', emptyTitle: '参加者一览（0）'
  },
  en: {
    wait: 'WL', reserved: 'SLOT', confirmed: 'IN', pending: 'TBC', placeholder: 'ADMIN', me: 'YOU',
    join: 'JOIN', cancel: 'CANCEL', closed: 'CLOSED', live: 'LIVE', title: 'PARTICIPANTS (3)',
    seatedTitle: 'PARTICIPANTS (2)', emptyTitle: 'PARTICIPANTS (0)'
  }
};

function fixture() {
  return [
    { activityId: 1, userId: 'U14', userName: 'U14', status: 'CONFIRMED' },
    { activityId: 1, userId: 'U15', userName: 'U15', status: 'CONFIRMED' },
    { activityId: 1, userId: 'U20', userName: 'U20', status: 'RESERVED' },
    { activityId: 1, userId: 'R', status: 'RESERVED' },
    { activityId: 1, userId: 'P', status: 'PENDING_CONTACT' },
    { activityId: 1, userId: 'W1', userName: 'W1', status: 'WAITLIST', queueSeq: 4 },
    { activityId: 1, userId: 'W2', userName: 'Long username', status: 'WAITLIST', queueSeq: 8 },
    { activityId: 1, userId: 'C', status: 'CANCELLED' }
  ];
}

function render(lang, rows = fixture()) {
  localStorage.setItem(LANG_KEY, lang);
  state.currentUser = 'W2';
  state.db.regs = rows;
  const active = sortParticipants(rows.filter(row => CONFIG.ACTIVE.includes(row.status)));
  return renderRosterPanel({ id: 1 }, active, { singleGrid: true });
}

for (const [lang, labels] of Object.entries(translations)) {
  test(`detail roster uses one ranked badge and short reserved labels (${lang})`, () => {
    const html = render(lang);
    assert.equal((html.match(/class="roster-badge /g) || []).length, 7);
    assert.equal((html.match(/class="roster-identity"/g) || []).length, 7);
    assert.ok(html.includes(`>${labels.wait} #1</span>`));
    assert.ok(html.includes(`>${labels.wait} #2</span>`));
    assert.equal((html.match(new RegExp(`>${labels.reserved}</span>`, 'g')) || []).length, 2);
    assert.ok(html.includes(`class="roster-badge is-confirmed">${labels.confirmed}</span>`));
    assert.ok(html.includes(`class="roster-badge is-pending">${labels.pending}</span>`));
    assert.ok(html.includes(`<span class="roster-name">${labels.placeholder}</span>`));
    assert.ok(html.includes(`<span class="roster-name">Long username</span><span class="me-tag">${labels.me}</span></span>`));
    assert.ok(html.indexOf('>U20</span>') < html.indexOf('>U14</span>'));
    assert.ok(html.indexOf('>U14</span>') < html.indexOf('>P</span>'));
    assert.ok(html.indexOf('>P</span>') < html.indexOf('>W1</span>'));
    assert.doesNotMatch(html, /roster-section-title|class="wait-no"|>C<\/span>/);
    assert.equal(t('user.btnJoin'), labels.join);
    assert.equal(t('user.btnCancel'), labels.cancel);
    assert.equal(statusBadge('WAITLIST', 1), `<span class="roster-badge is-wait">${labels.wait} #1</span>`);
  });
}

test('waitlist ranks follow the displayed queue even with missing or duplicate sequence values', () => {
  const rows = [
    { activityId: 1, userId: 'W3', status: 'WAITLIST', queueSeq: 7 },
    { activityId: 1, userId: 'W1', status: 'WAITLIST', queueSeq: null },
    { activityId: 1, userId: 'W2', status: 'WAITLIST', queueSeq: 7 }
  ];
  const html = render('en', rows);
  assert.equal(waitlistPosition(1, rows[1].queueSeq, rows[1]), 1);
  assert.equal(waitlistPosition(1, rows[0].queueSeq, rows[0]), 2);
  assert.equal(waitlistPosition(1, rows[2].queueSeq, rows[2]), 3);
  assert.equal(waitlistPosition(1, 7), 2);
  assert.ok(html.includes('>WL #1</span>'));
  assert.ok(html.includes('>WL #2</span>'));
  assert.ok(html.includes('>WL #3</span>'));
});

test('only the user detail participant grid has a five-row scrolling limit', () => {
  const css = readFileSync(new URL('../assets/style.css', import.meta.url), 'utf8');
  const rule = css.match(/\.detail-sheet-body \.roster-panel--unified > \.roster-grid\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(rule, /max-height:\s*220px/);
  assert.match(rule, /overflow-y:\s*auto/);
  assert.match(rule, /-webkit-overflow-scrolling:\s*touch/);
  assert.match(rule, /padding:\s*2px/);
  assert.match(css, /\.detail-sheet-body \.detail-roster > \.roster-section-title\s*\{\s*margin-bottom:\s*6px;/);
  const html = renderRosterPanel({ id: 1 }, []);
  assert.match(html, /class="roster-panel roster-panel--unified detail-roster"><div class="roster-grid"/);
  assert.match(css, /\.detail-roster \.roster-grid\s*\{\s*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
});

for (const [lang, labels] of Object.entries(translations)) {
  test(`full and waitlisted detail actions retain the short labels (${lang})`, () => {
    localStorage.setItem(LANG_KEY, lang);
    assert.equal(t('phase.LIVE'), labels.live);
    const rows = fixture().filter(row => ['U14', 'U15', 'W1', 'C'].includes(row.userId));
    state.db.regs = rows;
    const detailContext = {
      ...context, occupied, statusBadge, getCapacityBand,
      isEmergencyAct: () => false,
      hasActivityStarted: () => false,
      isActivityInProgress: () => false,
      getActivityMinCapacity: () => 2,
      isPastCutoff: () => false,
      localizePresetNote: value => value,
      getActivityNote: () => '',
      getActivityDatePart: () => '',
      getActivityCutoffDate: () => ({ cutoffTime: '15:30' }),
      formatCardTitleWithoutMinCap: () => '',
      quotaHtml: () => ''
    };
    detailContext.getActivityState = (act, { userId }) => ({
      phase: detailContext.isEmergencyAct(act) ? 'EMERGENCY' : 'OPEN',
      deadlinePassed: detailContext.isPastCutoff(act),
      registered: state.db.regs.some(r => r.activityId === act.id && r.userId === userId && CONFIG.ACTIVE.includes(r.status)),
      canJoin: !state.db.regs.some(r => r.activityId === act.id && r.userId === userId && CONFIG.ACTIVE.includes(r.status))
    });
    const renderDetail = vm.runInNewContext(
      `${extract('function renderActivityDetails(', '\nfunction openCancelSheet(')}\nrenderActivityDetails`,
      detailContext
    );
    const summaryContext = { ...detailContext, formatCardTitleHtml: () => '' };
    const renderSummary = vm.runInNewContext(
      `${extract('function renderActivitySummary(', '\nfunction renderActivityDetails(')}\nrenderActivitySummary`,
      summaryContext
    );
    const assertNoHeaderStatus = html => {
      const header = html.match(/<div class="card-title-row">([\s\S]*?)\n      <\/div>/);
      assert.ok(header);
      assert.doesNotMatch(header[1], /class="(?:pill|summary-status)(?:\s|")/);
    };
    const act = { id: 1, capacity: 2, cutoffResult: 'FORMED' };
    const fullHtml = renderDetail(act, 'new', {}, 'OPEN', false);
    const waitingHtml = renderDetail(act, 'W1', {}, 'OPEN', false);
    assert.ok(!fullHtml.includes(t('phase.FORMED')));
    assertNoHeaderStatus(fullHtml);
    assert.match(fullHtml, /class="index-sticker">#01<\/span>/);
    assert.match(fullHtml, /class="phase-code">OPEN<\/span>/);
    assert.match(fullHtml, /class="pill pill-danger"/);
    assert.match(fullHtml, /class="card-footer-actions actions"/);
    assert.ok(renderSummary(act, 'OPEN').includes(`class="summary-status is-live">${t('phase.OPEN')}</span>`));
    assert.ok(fullHtml.includes(`data-join="1" type="button">${labels.join}</button>`));
    assert.ok(waitingHtml.includes(`data-open-cancel="1" type="button">${labels.cancel}</button>`));
    assert.ok(waitingHtml.includes(`>${labels.wait} #1</span>`));
    assert.ok(waitingHtml.includes(`<div class="roster-section-title">${labels.title}</div>`));
    assert.doesNotMatch(waitingHtml, /detail-roster-summary/);
    assert.ok(!waitingHtml.includes(`<span class="pill pill-warn">${t('user.waitCountPill', { count: 1 })}</span>`));
    detailContext.isEmergencyAct = () => true;
    const emergencyHtml = renderDetail(act, 'W1', {}, 'OPEN', false);
    assertNoHeaderStatus(emergencyHtml);
    assert.match(emergencyHtml, /class="emergency-label">EMERGENCY<\/span>/);
    assert.match(emergencyHtml, /class="pill pill-danger"/);
    assert.match(emergencyHtml, /class="card-footer-actions actions"/);
    summaryContext.isEmergencyAct = () => true;
    assert.ok(renderSummary(act, 'EMERGENCY').includes(`class="summary-status is-emergency is-live">${t('user.recruitingStatus')}</span>`));
    summaryContext.isEmergencyAct = () => false;
    for (const [phase, cssClass, code] of [['ENDED', 'is-ended', 'CLOSED'], ['ABORTED', 'is-aborted', 'CANCEL']]) {
      const summary = renderSummary(act, phase);
      assert.match(summary, new RegExp(`class="summary-card ${cssClass}"`));
      assert.match(summary, new RegExp(`class="summary-status ${cssClass}">${t(`phase.${phase}`)}`));
      assert.match(summary, new RegExp(`class="phase-code">${code}</span>`));
      assert.doesNotMatch(summary, /is-live/);
    }
    assert.match(renderSummary(act, 'DEADLINE'), /class="summary-status"/);
    summaryContext.isPastCutoff = () => true;
    assert.match(renderSummary(act, 'OPEN'), /class="summary-status"/);
    assert.ok(!emergencyHtml.includes(`<span class="pill pill-warn">${t('user.waitCountPill', { count: 1 })}</span>`));
    assert.doesNotMatch(emergencyHtml, /detail-roster-summary/);
    detailContext.isEmergencyAct = () => false;
    detailContext.hasActivityStarted = () => true;
    detailContext.isActivityInProgress = () => true;
    summaryContext.isActivityInProgress = () => true;
    const previousState = detailContext.getActivityState;
    detailContext.getActivityState = (act, options) => ({ ...previousState(act, options), phase: 'EMERGENCY' });
    const startedHtml = renderDetail(act, 'new', {}, 'OPEN', false);
    assertNoHeaderStatus(startedHtml);
    assert.doesNotMatch(startedHtml, /is-emergency|is-past|emergency-label|formation-status-panel/);
    assert.match(startedHtml, /class="pill pill-danger"/);
    assert.ok(renderSummary(act, 'DEADLINE').includes(`class="summary-status is-in-progress">${labels.live}</span>`));
    assert.ok(startedHtml.includes(`class="btn primary btn-join is-unavailable" data-join="1" type="button" disabled aria-disabled="true">${labels.closed}</button>`));
    assert.match(startedHtml, /class="unreachable-toggle btn-unreach" type="button" aria-pressed="false" disabled aria-disabled="true"/);
    detailContext.getActivityState = previousState;
    detailContext.hasActivityStarted = () => false;
    detailContext.isActivityInProgress = () => false;
    const abortedHtml = renderDetail(act, 'new', {}, 'ABORTED', false);
    const endedHtml = renderDetail(act, 'new', {}, 'ENDED', false);
    assertNoHeaderStatus(abortedHtml);
    assertNoHeaderStatus(endedHtml);
    assert.match(abortedHtml, /class="phase-code">CANCEL<\/span>/);
    assert.match(endedHtml, /class="phase-code">CLOSED<\/span>/);
    for (const html of [abortedHtml, endedHtml]) {
      assert.match(html, /class="pill pill-danger"/);
      assert.ok(html.includes(`class="btn primary btn-join is-unavailable" data-join="1" type="button" disabled aria-disabled="true">${labels.closed}</button>`));
      assert.match(html, /class="unreachable-toggle btn-unreach" type="button" aria-pressed="false" disabled aria-disabled="true"/);
    }
    detailContext.isPastCutoff = () => true;
    const deadlineHtml = renderDetail(act, 'new', {}, 'OPEN', false);
    assertNoHeaderStatus(deadlineHtml);
    assert.ok(deadlineHtml.includes(`class="btn primary btn-join is-unavailable" data-join="1" type="button" disabled aria-disabled="true">${labels.closed}</button>`));
    assert.match(deadlineHtml, /class="unreachable-toggle btn-unreach" type="button" aria-pressed="false" disabled aria-disabled="true"/);
    state.db.regs = rows.filter(row => row.status !== 'WAITLIST');
    const seatedHtml = renderDetail(act, 'new', {}, 'OPEN', false);
    assert.ok(seatedHtml.includes(`<div class="roster-section-title">${labels.seatedTitle}</div>`));
    assert.doesNotMatch(seatedHtml, /detail-roster-summary/);
    state.db.regs = [];
    const emptyHtml = renderDetail(act, 'new', {}, 'OPEN', false);
    assert.ok(emptyHtml.includes(`<div class="roster-section-title">${labels.emptyTitle}</div>`));
    assert.doesNotMatch(emptyHtml, /detail-roster-summary/);
    assert.ok(emptyHtml.includes(`<div class="sub">${t('roster.detailEmpty')}</div>`));
  });
}

test('full pre-start signup stays enabled, but starting disables it without changing the adjacent control', () => {
  const previous = state.db;
  const act = {
    id: 1, startTime: '2027-01-15 17:00:00', endTime: '2027-01-15 19:00:00',
    capacity: 2, minCapacity: 2, cutoffResult: 'FORMED'
  };
  state.db = {
    now: '2027-01-15 16:59:59', acts: [act], classes: [],
    regs: [
      { activityId: 1, userId: 'A', status: 'CONFIRMED' },
      { activityId: 1, userId: 'B', status: 'CONFIRMED' }
    ]
  };
  const detailContext = {
    ...context, occupied, statusBadge, getCapacityBand, getActivityState, getActivityCutoffDate,
    getActivityMinCapacity, getActivityDatePart, hasActivityStarted, isActivityInProgress,
    isEmergencyAct: () => false, localizePresetNote: value => value, getActivityNote: () => '',
    formatCardTitleWithoutMinCap: () => '', quotaHtml: () => ''
  };
  const renderDetail = vm.runInNewContext(
    `${extract('function renderActivityDetails(', '\nfunction openCancelSheet(')}\nrenderActivityDetails`,
    detailContext
  );
  try {
    const before = renderDetail(act, 'new', {}, getActivityPhase(act), false);
    assert.equal(getActivityState(act, { userId: 'new' }).joinsWaitlist, true);
    assert.match(before, /class="btn primary btn-join" data-join="1" type="button">/);
    state.db.now = '2027-01-15 17:00:00';
    const during = renderDetail(act, 'new', {}, getActivityPhase(act), false);
    assert.equal(getActivityState(act, { userId: 'new' }).canJoin, true);
    assert.match(during, /class="btn primary btn-join is-unavailable" data-join="1" type="button" disabled aria-disabled="true"/);
    assert.match(before, /<button class="unreachable-toggle btn-unreach" type="button" aria-pressed="false">/);
    assert.match(during, /<button class="unreachable-toggle btn-unreach" type="button" aria-pressed="false" disabled aria-disabled="true">/);
    assert.doesNotMatch(before, /<input[^>]*type="checkbox"/);
    const css = readFileSync(new URL('../assets/style.css', import.meta.url), 'utf8');
    const lockedStyle = css.match(/\.btn\.primary\.btn-join\.is-unavailable:disabled\s*\{([^}]*)\}/)?.[1] || '';
    assert.match(lockedStyle, /background:\s*#E5E7EB/);
    assert.match(lockedStyle, /color:\s*#4B5563\s*!important/);
    assert.match(lockedStyle, /cursor:\s*not-allowed/);
    assert.doesNotMatch(lockedStyle, /padding:|width:|height:|border-radius:/);
    assert.match(css, /\.summary-status\.is-in-progress\s*\{[^}]*border-color:\s*#4338CA;[^}]*background:\s*#E0E7FF/);
    assert.match(css, /\.unreachable-toggle\[aria-pressed="true"\]:not\(:disabled\)\s*\{[^}]*background:\s*#E0E7FF;[^}]*border-color:\s*#4338CA;[^}]*box-shadow:/);
    assert.match(css, /\.unreachable-toggle:disabled\s*\{[^}]*background:\s*#F3F4F6;[^}]*cursor:\s*not-allowed/);
  } finally {
    state.db = previous;
  }
});

test('a stale join button cannot submit once the activity starts', async () => {
  const act = { id: 1 };
  let submitted = false;
  let message = '';
  const button = {
    disabled: false, dataset: { join: '1' },
    setAttribute: (name, value) => { button[name] = value; },
    classList: { add: value => { button.styleClass = value; } },
    closest: () => ({ querySelector: () => toggle })
  };
  const toggle = { disabled: false, setAttribute: (name, value) => { toggle[name] = value; } };
  const handle = vm.runInNewContext(
    `${extract('async function handleJoinButton(', '\nasync function handleConfirmButton(')}\nhandleJoinButton`,
    {
      state: { db: { acts: [act] } }, getActivityPhase: () => 'OPEN',
      hasActivityStarted: () => true, getActivityState: () => ({ deadlinePassed: false }),
      toast: text => { message = text; }, t, api: () => { submitted = true; }
    }
  );
  await handle(button);
  assert.equal(submitted, false);
  assert.equal(button.disabled, true);
  assert.equal(button['aria-disabled'], 'true');
  assert.equal(button.styleClass, 'is-unavailable');
  assert.equal(button.textContent, t('phase.DEADLINE'));
  assert.equal(toggle.disabled, true);
  assert.equal(toggle['aria-disabled'], 'true');
  assert.equal(toggle['aria-pressed'], 'false');
  assert.equal(message, t('user.signupClosedToast'));
});

test('unreachable button toggles its pressed state and submits the corresponding signup kind', async () => {
  let pressed = 'false';
  let click;
  const toggle = {
    disabled: false,
    addEventListener: (event, handler) => { if (event === 'click') click = handler; },
    getAttribute: name => name === 'aria-pressed' ? pressed : null,
    setAttribute: (name, value) => { if (name === 'aria-pressed') pressed = value; }
  };
  const root = { querySelectorAll: selector => selector === '.unreachable-toggle' ? [toggle] : [] };
  const bind = vm.runInNewContext(
    `${extract('function bindActivityActionEvents(', '\nfunction renderActivitySummary(')}\nbindActivityActionEvents`,
    {}
  );
  bind(root);
  const kinds = [];
  const button = {
    disabled: false, dataset: { join: '1' },
    closest: () => ({ querySelector: () => toggle })
  };
  const handle = vm.runInNewContext(
    `${extract('async function handleJoinButton(', '\nasync function handleConfirmButton(')}\nhandleJoinButton`,
    {
      state: { db: { acts: [{ id: 1 }] }, currentUser: 'U1' },
      getActivityPhase: () => 'OPEN', hasActivityStarted: () => false,
      getActivityState: () => ({ deadlinePassed: false }), t,
      toast: () => {}, withLoading: fn => fn(),
      api: async (action, data) => { kinds.push(data.kind); return { ok: false, msg: '' }; }
    }
  );
  await handle(button);
  click();
  assert.equal(pressed, 'true');
  await handle(button);
  click();
  assert.equal(pressed, 'false');
  toggle.disabled = true;
  click();
  assert.equal(pressed, 'false');
  assert.deepEqual(kinds, ['NORMAL', 'UNREACHABLE']);
});
