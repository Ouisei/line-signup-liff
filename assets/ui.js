import { CONFIG, state } from './config.js?v=20261227p';
import { parse, nowDate, escapeHtml, normalizeVenueNumbering } from './format.js?v=20261230clock3';
import { t, getLang, setLang, SUPPORTED_LANGS } from './i18n.js?v=20261230clock3';
import { createOrSwitchDemoUser, isDemoEnabled } from './demo.js?v=20261230clock3';

const ICON = {
  ball: `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10"/><path d="M12 2v20M2 12h20M5 5c4 3 4 11 0 14M19 5c-4 3-4 11 0 14"/></svg>`,
  userBall: `<svg class="icon" viewBox="0 0 44 44" aria-hidden="true" focusable="false">
    <defs><clipPath id="ballClip"><circle cx="22" cy="22" r="19"/></clipPath></defs>
    <g clip-path="url(#ballClip)">
      <rect width="44" height="44" fill="#d7ff2e" stroke="none"/>
      <path d="M22 0V44M0 22H44" stroke="#0a0a0a" stroke-width="2.6"/>
      <path d="M7.5 6C15 13.5 15 30.5 7.5 38M36.5 6C29 13.5 29 30.5 36.5 38" stroke="#0a0a0a" stroke-width="2.6" fill="none"/>
    </g>
    <circle cx="22" cy="22" r="19" fill="none" stroke="#0a0a0a" stroke-width="2.8"/>
  </svg>`
};

let toastTimer = null;
let countdownTimer = null;
let countdownAnchorDbMs = null;
let countdownAnchorWallMs = null;

function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function countdownMarkup(text) {
  return text.split(':').map(part => `<span class="countdown-unit" aria-hidden="true">${escapeHtml(part)}</span>`)
    .join('<span class="countdown-colon" aria-hidden="true"><i></i><i></i></span>');
}

function setCountdownText(element, text) {
  const isClock = /^(?:\d+|--):(?:\d{2}|--):(?:\d{2}|--)$/.test(text);
  if (isClock) {
    element.innerHTML = countdownMarkup(text);
    element.setAttribute('aria-label', text);
  } else {
    element.textContent = text;
    element.removeAttribute('aria-label');
  }
  element.classList.toggle('is-empty', text === '--:--:--');
  element.classList.toggle('is-long', text.length > 8);
  element.classList.toggle('is-live-text', !isClock);
  element.style.fontSize = '';
  if (element.clientWidth && element.scrollWidth > element.clientWidth) {
    const fontSize = parseFloat(getComputedStyle(element).fontSize);
    element.style.fontSize = `${fontSize * (element.clientWidth - 1) / element.scrollWidth}px`;
  }
}

function formatCountdownTarget(act) {
  const d = parse(act?.startTime || act?.start || '');
  if (isNaN(d)) return t('header.noUpcoming');
  const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const date = `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}(${t(`weekday.${weekdays[d.getDay()]}`)})`;
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const venue = normalizeVenueNumbering(act?.location);
  return t('header.target', { date, time, venue });
}

function getCountdownNowMs() {
  const dbMs = nowDate().getTime();
  if (!isNaN(dbMs) && dbMs !== countdownAnchorDbMs) {
    countdownAnchorDbMs = dbMs;
    countdownAnchorWallMs = Date.now();
  }
  return countdownAnchorDbMs + (Date.now() - countdownAnchorWallMs);
}

export function updateHeaderCountdown() {
  const valueEl = document.getElementById('countdownValue');
  const targetEl = document.getElementById('countdownTarget');
  const liveEl = document.getElementById('countdownLive');
  if (!valueEl || !targetEl) return;

  const nowMs = getCountdownNowMs();
  const acts = (state.db?.acts || [])
    .filter(act => state.currentClassId && act.classId === state.currentClassId)
    .filter(act => String(act.cutoffResult || '').trim().toUpperCase() !== 'ABORTED')
    .map(act => {
      const start = parse(act.startTime || act.start || '');
      let end = parse(act.endTime || act.end || '');
      if (isNaN(end) && !isNaN(start)) end = new Date(start.getTime() + 2 * 3600000);
      return { act, start, end };
    })
    .filter(({ start, end }) => !isNaN(start) && (isNaN(end) || nowMs < end.getTime()));

  const live = acts.find(({ start, end }) =>
    nowMs >= start.getTime() && (isNaN(end) || nowMs < end.getTime())
  );
  if (live) {
    setCountdownText(valueEl, t('header.liveNow'));
    targetEl.textContent = formatCountdownTarget(live.act);
    liveEl?.classList.add('is-live');
    return;
  }

  const next = acts
    .filter(({ start }) => start.getTime() > nowMs)
    .sort((a, b) => a.start - b.start)[0];
  if (!next) {
    setCountdownText(valueEl, '--:--:--');
    targetEl.textContent = t('header.noUpcoming');
    liveEl?.classList.remove('is-live');
    return;
  }

  setCountdownText(valueEl, formatCountdown(next.start.getTime() - nowMs));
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

export function getCapacityBand(current, capacity) {
  if (current <= 0 || capacity <= 0) return 'empty';
  const ratio = current / capacity;
  return ratio < 0.5 ? 'low' : ratio < 0.85 ? 'medium' : ratio < 1 ? 'high' : 'full';
}

export function waitlistCount(actId){
  const regs = state.db?.regs || [];
  return regs.filter(r =>
    r.activityId === actId && r.status === 'WAITLIST'
  ).length;
}

export function waitlistPosition(actId, queueSeq, registration = null){
  const regs = (state.db?.regs || [])
    .filter(r => r.activityId === actId && r.status === 'WAITLIST')
    .sort((a, b) => (Number(a.queueSeq) || 0) - (Number(b.queueSeq) || 0));
  let idx = registration ? regs.indexOf(registration) : -1;
  if (idx < 0 && queueSeq !== null && queueSeq !== undefined && queueSeq !== '') {
    idx = regs.findIndex(r => Number(r.queueSeq) === Number(queueSeq));
  }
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
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang;
  const nextLang = SUPPORTED_LANGS[(SUPPORTED_LANGS.indexOf(lang) + 1) % SUPPORTED_LANGS.length];

  const isAdmin = pageName === 'admin';
  const modeTitle = t(isAdmin ? 'header.switchToUser' : 'header.switchToAdmin');

  const demoOn = isDemoEnabled();
  const modeBar = opts.showDemoSwitcher
    ? demoOn
      ? `<div class="mode-strip">
          <div class="mode-identity">
            <label class="mode-label" for="demoUserInput">${escapeHtml(t('header.demoRoster'))}</label>
            <span class="mode-input-wrap"><input id="demoUserInput" value="${escapeHtml(state.currentUser || '')}"
                   placeholder="${escapeHtml(t('header.demoUserPlaceholder'))}"></span>
          </div>
          <button class="btn" id="btnDemoSwitch" type="button">
            ${escapeHtml(t('header.demoSwitchBtn'))}
          </button>
        </div>`
      : `<div class="mode-strip">
          <div class="mode-identity">
            <label class="mode-label" for="playerInput">${escapeHtml(t('header.player'))}</label>
            <span class="mode-input-wrap"><input id="playerInput" value="${escapeHtml(state.currentName || state.currentUser || '')}"
                   placeholder="${escapeHtml(t('header.playerPlaceholder'))}"></span>
          </div>
          <button class="btn" id="btnPlayerChange" type="button">
            ${escapeHtml(t('header.change'))}
          </button>
        </div>`
    : '';

  const countdownHtml = pageName === 'user'
    ? `<div class="countdown-row">
        <div class="countdown-group">
          <div class="countdown-tip">
            <span class="countdown-live" id="countdownLive"></span>
            <span class="countdown-label">${escapeHtml(t('header.nextTipOff'))}</span>
          </div>
          <strong class="countdown-value is-empty" id="countdownValue" role="timer" aria-label="--:--:--">${countdownMarkup('--:--:--')}</strong>
          <span class="countdown-target" id="countdownTarget">${escapeHtml(t('header.noUpcoming'))}</span>
        </div>
      </div>`
    : '';

  host.innerHTML = `<header class="top-card">
    <div class="top-row">
      <div>
        <div class="brand">
          <button class="ball${isAdmin ? ' is-active' : ''}" id="btnModeSwitch" type="button"
                  aria-pressed="${isAdmin}" aria-label="${escapeHtml(t('header.adminMode'))}"
                  title="${escapeHtml(modeTitle)}">${isAdmin ? ICON.ball : ICON.userBall}</button>
          <span>${escapeHtml(t('nav.brandPlain'))}</span>
        </div>
      </div>
      <div class="top-controls">
        <button class="lang-badge" id="btnLangSwitch" type="button"
                aria-label="${escapeHtml(t('lang.label'))}"
                title="${escapeHtml(t('lang.label'))}">
          ${escapeHtml(lang.toUpperCase())}
        </button>
      </div>
    </div>

    ${countdownHtml}

    ${modeBar}
  </header>`;

  host.querySelector('#btnLangSwitch')?.addEventListener('click', (event) => {
    event.stopPropagation();
    setLang(nextLang);
    renderHeader(pageName, headerOptions);
  });

  host.querySelector('#btnModeSwitch')?.addEventListener('click', (event) => {
    event.stopPropagation();
    window.location.assign(isAdmin ? 'index.html' : 'admin.html');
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
    localStorage.setItem(CONFIG.NAME_KEY, v);
    document.dispatchEvent(new CustomEvent('bot:userchange'));
    renderHeader(pageName, headerOptions);
  });

  if (countdownTimer) clearInterval(countdownTimer);
  if (pageName === 'user') {
    countdownTimer = setInterval(updateHeaderCountdown, 1000);
    updateHeaderCountdown();
  }
}