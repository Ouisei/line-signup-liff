import { CONFIG, state } from './config.js?v=20261227g';
import { parse, nowDate, escapeHtml } from './format.js?v=20261227g';
import { t, getLang, setLang, SUPPORTED_LANGS } from './i18n.js?v=20261227g';
import { createOrSwitchDemoUser, isDemoEnabled } from './demo.js?v=20261227g';

const ICON = {
  ball: `<svg class="icon" viewBox="0 0 24 24"><path d="M0 12h24M12 0v24M4 0C8 5 8 19 4 24M20 0C16 5 16 19 20 24"/></svg>`,
  lock: `<svg class="icon" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="10"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2"/></svg>`,
  refresh: `<svg class="icon" viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/></svg>`
};

let toastTimer = null;
let activeCategory = 'all';
let countdownTimer = null;

export function getActivityCategory(act) {
  const raw = String(act?.category || act?.specialDay || act?.title || '').trim().toLowerCase();
  if (raw === 'casual' || raw.includes('casual') || raw.includes('娱乐篮球') || raw.includes('娯楽バスケ')) return 'casual';
  if (raw === 'class' || raw.includes('basketball class') || raw.includes('篮球教室') || raw.includes('バスケ教室')) return 'class';
  if (raw === 'game' || raw.includes('practice game') || raw.includes('练习比赛') || raw.includes('練習試合')) return 'game';
  return 'other';
}

export function getActivityCategoryLabel(act) {
  const raw = String(act?.category || '').trim();
  if (['casual', 'class', 'game'].includes(raw)) return t(`category.${raw}`);
  return raw || t('category.other');
}

export function getActivityCategoryFilter() {
  return activeCategory;
}

export function setActivityCategory(category) {
  activeCategory = ['all', 'casual', 'class', 'game', 'other'].includes(category)
    ? category
    : 'all';
  return activeCategory;
}

function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function formatCountdownTarget(act) {
  const d = parse(act?.startTime || act?.start || '');
  if (isNaN(d)) return t('header.noUpcoming');
  const weekday = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][d.getDay()];
  const date = `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}(${t(`weekday.${weekday}`)})`;
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return t('header.target', { date, time, venue: String(act?.location || '').trim() });
}

export function updateHeaderCountdown(category = activeCategory) {
  const valueEl = document.getElementById('countdownValue');
  const targetEl = document.getElementById('countdownTarget');
  const liveEl = document.getElementById('countdownLive');
  if (!valueEl || !targetEl) return;

  const now = nowDate();
  const acts = (state.db?.acts || [])
    .filter(act => String(act.cutoffResult || '').trim().toUpperCase() !== 'ABORTED')
    .filter(act => category === 'all' || getActivityCategory(act) === category)
    .map(act => {
      const start = parse(act.startTime || act.start || '');
      let end = parse(act.endTime || act.end || '');
      if (isNaN(end) && !isNaN(start)) end = new Date(start.getTime() + 2 * 3600000);
      return { act, start, end };
    })
    .filter(({ start, end }) => !isNaN(start) && (isNaN(end) || now < end));

  const live = acts.find(({ start, end }) => now >= start && (isNaN(end) || now < end));
  if (live) {
    valueEl.textContent = t('header.liveNow');
    targetEl.textContent = formatCountdownTarget(live.act);
    liveEl?.classList.add('is-live');
    return;
  }

  const next = acts
    .filter(({ start }) => start > now)
    .sort((a, b) => a.start - b.start)[0];
  if (!next) {
    valueEl.textContent = '--:--:--';
    targetEl.textContent = t('header.noUpcoming');
    liveEl?.classList.remove('is-live');
    return;
  }

  valueEl.textContent = formatCountdown(next.start - now);
  targetEl.textContent = formatCountdownTarget(next.act);
  liveEl?.classList.remove('is-live');
}

export function toast(msg, isError = false){
  let el = document.getElementById('appToast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'appToast';
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg || '';
  el.classList.toggle('is-error', Boolean(isError));
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

export function showLoading(show, text = ''){
  let el = document.getElementById('globalLoading');
  if (!el) {
    el = document.createElement('div');
    el.id = 'globalLoading';
    el.className = 'global-loading';
    document.body.appendChild(el);
  }
  if (show) {
    el.textContent = text || t('common.loading');
    el.classList.add('show');
  } else {
    el.classList.remove('show');
  }
}

export async function withLoading(fn, loadingText = null){
  showLoading(true, loadingText || t('common.processing'));
  try {
    return await fn();
  } finally {
    showLoading(false);
  }
}

export function occupied(actId){
  const regs = state.db?.regs || [];
  return regs.filter(r =>
    r.activityId === actId && CONFIG.SEATED.includes(r.status)
  ).length;
}

export function waitlistCount(actId){
  const regs = state.db?.regs || [];
  return regs.filter(r =>
    r.activityId === actId && r.status === 'WAITLIST'
  ).length;
}

export function waitlistPosition(actId, queueSeq){
  if (queueSeq === null || queueSeq === undefined || queueSeq === '') return 0;
  const regs = (state.db?.regs || [])
    .filter(r => r.activityId === actId && r.status === 'WAITLIST')
    .sort((a, b) => (Number(a.queueSeq) || 0) - (Number(b.queueSeq) || 0));
  const idx = regs.findIndex(r => Number(r.queueSeq) === Number(queueSeq));
  return idx >= 0 ? idx + 1 : 0;
}

export function blacklistActive(uid){
  const bl = state.db?.bl || [];
  const now = nowDate();
  return bl.some(b => b.userId === uid && !isNaN(parse(b.until)) && now < parse(b.until));
}

export function statusBadge(status, pos = 0){
  const map = {
    RESERVED: ['is-reserved', t('status.short.RESERVED')],
    CONFIRMED: ['is-confirmed', t('status.short.CONFIRMED')],
    PENDING_CONTACT: ['is-pending', t('status.short.PENDING_CONTACT')],
    WAITLIST: [
      'is-wait',
      pos ? t('status.short.WAITLIST_POS', { pos }) : t('status.short.WAITLIST')
    ]
  };
  const [cls, label] = map[status] || ['', status || ''];
  return `<span class="roster-badge ${cls}">${escapeHtml(label)}</span>`;
}

export function quotaHtml(act){
  const occ = occupied(act.id);
  const cap = Number(act.capacity || 0);
  const wait = waitlistCount(act.id);
  const pct = cap > 0 ? Math.min(100, Math.round((occ / cap) * 100)) : 0;
  const full = cap > 0 && occ >= cap;
  const cls = full ? 'is-full' : (wait ? 'is-waitlist' : 'is-open');
  const emptyCls = occ === 0 ? ' is-empty' : '';

  return `<div class="quota">
    <div class="quota-head">
      <span>${escapeHtml(t('quota.label'))}</span>
      <strong>${occ} / ${cap}</strong>
    </div>
    <div class="progress">
      <div class="progress-fill ${cls}${emptyCls}" style="width:${pct}%"></div>
    </div>
  </div>`;
}

export function renderHeader(pageName, headerOptions = {}){
  const host = document.getElementById('siteHeader') || document.getElementById('header');
  if (!host) return;

  const opts = headerOptions || {};
  const lang = getLang();
  const nextLang = SUPPORTED_LANGS[(SUPPORTED_LANGS.indexOf(lang) + 1) % SUPPORTED_LANGS.length];

  const demoOn = isDemoEnabled();
  const modeBar = opts.showDemoSwitcher
    ? `<div class="mode-strip">
        <span class="mode-label">${escapeHtml(demoOn ? t('header.demoRoster') : t('header.player'))}</span>
        <input id="${demoOn ? 'demoUserInput' : 'playerInput'}"
               value="${escapeHtml(demoOn ? state.currentUser : (state.currentName || state.currentUser))}"
               placeholder="${escapeHtml(demoOn ? t('header.demoUserPlaceholder') : t('header.playerPlaceholder'))}">
        <button class="btn" id="${demoOn ? 'btnDemoSwitch' : 'btnPlayerChange'}" type="button">
          ${escapeHtml(demoOn ? t('header.demoSwitchBtn') : t('header.change'))}
        </button>
      </div>`
    : '';

  const counts = { all: 0, casual: 0, class: 0, game: 0, other: 0 };
  (state.db?.acts || []).forEach(act => {
    counts.all += 1;
    counts[getActivityCategory(act)] += 1;
  });
  const categoryLabels = [
    ['all', t('category.all'), counts.all],
    ['casual', t('category.casual'), counts.casual],
    ['class', t('category.class'), counts.class],
    ['game', t('category.game'), counts.game],
    ['other', t('category.other'), counts.other]
  ];
  const categoryStrip = opts.showCategoryFilter
    ? `<div class="category-strip" aria-label="${escapeHtml(t('category.label'))}">
        ${categoryLabels.map(([key, label, count]) =>
          `<button type="button" class="category-chip ${activeCategory === key ? 'is-active' : ''}" data-category="${key}">${escapeHtml(label)} <span>${count}</span></button>`
        ).join('')}
      </div>`
    : '';

  const adminEntry = sessionStorage.getItem(CONFIG.ADMIN_AUTH_KEY) === '1'
    ? `<button type="button" class="admin-entry" data-admin-settings>🔒 ${escapeHtml(t('header.adminEntry'))}</button>`
    : '';
  const brandPlain = t('nav.brandPlain');
  const brandName = brandPlain.replace(/\s*Bot$/, '');
  const brandBot = brandPlain.endsWith('Bot') ? '<em>Bot</em>' : '';

  host.innerHTML = `<div class="hero-shell">
    <span class="hero-backplate" aria-hidden="true"></span>
    <header class="top-card">
    <span class="hero-grid" aria-hidden="true"></span>
    <span class="street-tape">STREET // LIVE</span>
    <div class="top-row">
      <div>
        <div class="brand">
          <span class="ball" aria-hidden="true">${ICON.ball}</span>
          <span>${escapeHtml(brandName)} ${brandBot}</span>
        </div>
      </div>
      <div class="top-controls">
        <button class="lang-badge" id="btnLangSwitch" type="button"
                aria-label="${escapeHtml(t('lang.label'))}"
                title="${escapeHtml(t('lang.label'))}">
          ${escapeHtml(lang.toUpperCase())}
        </button>
        ${adminEntry}
      </div>
    </div>

    <div class="countdown-row">
      <span class="countdown-live" id="countdownLive"></span>
      <span class="countdown-label">${escapeHtml(t('header.nextTipOff'))}</span>
      <strong class="countdown-value" id="countdownValue">--:--:--</strong>
      <span class="countdown-target" id="countdownTarget">${escapeHtml(t('header.noUpcoming'))}</span>
      <button class="refresh-btn" id="btnRefresh" type="button">
        ${ICON.refresh}
        <span>${escapeHtml(t('common.refresh'))}</span>
      </button>
    </div>

    ${categoryStrip}
    ${modeBar}
  </header>
  </div>`;

  host.querySelector('#btnLangSwitch')?.addEventListener('click', () => {
    setLang(nextLang);
    renderHeader(pageName, headerOptions);
  });

  host.querySelector('#btnDemoSwitch')?.addEventListener('click', () => {
    const v = host.querySelector('#demoUserInput')?.value.trim() || '';
    const r = createOrSwitchDemoUser(v);
    toast(r.msg, !r.ok);
    if (r.ok) renderHeader(pageName, headerOptions);
  });

  host.querySelector('#btnPlayerChange')?.addEventListener('click', () => {
    const v = host.querySelector('#playerInput')?.value.trim() || '';
    if (!v) return;
    state.currentName = v;
    localStorage.setItem('signup_bot_current_name', v);
    document.dispatchEvent(new CustomEvent('bot:userchange'));
    renderHeader(pageName, headerOptions);
  });

  host.querySelector('[data-admin-settings]')?.addEventListener('click', () => {
    document.dispatchEvent(new CustomEvent('bot:adminsettings'));
  });

  host.querySelectorAll('[data-category]').forEach(btn => {
    btn.addEventListener('click', () => {
      setActivityCategory(btn.dataset.category);
      document.dispatchEvent(new CustomEvent('bot:categorychange', {
        detail: { category: activeCategory }
      }));
      host.querySelectorAll('[data-category]').forEach(chip => {
        chip.classList.toggle('is-active', chip.dataset.category === activeCategory);
      });
      updateHeaderCountdown(activeCategory);
    });
  });

  if (countdownTimer) clearInterval(countdownTimer);
  countdownTimer = setInterval(() => updateHeaderCountdown(activeCategory), 1000);
  updateHeaderCountdown(activeCategory);
}