import { CONFIG, state } from './config.js?v=20261227p';
import { parse, nowDate, escapeHtml, normalizeVenueNumbering } from './format.js?v=20261230aa';
import { t, getLang, setLang, SUPPORTED_LANGS } from './i18n.js?v=20261230aa';
import { createOrSwitchDemoUser, isDemoEnabled } from './demo.js?v=20261230aa';

const ICON = {
  ball: `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M0 12h24M12 0v24M4 0C8 5 8 19 4 24M20 0C16 5 16 19 20 24"/></svg>`,
  ticketBall: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10"/><path d="M12 2v20M2 12h20M5 5c4 3 4 11 0 14M19 5c-4 3-4 11 0 14"/></svg>`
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

function setCountdownText(element, text) {
  element.textContent = text;
  element.classList.toggle('is-long', text.length > 9);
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
  const isUser = pageName === 'user';
  const modeTitle = t(isAdmin ? 'header.switchToUser' : 'header.switchToAdmin');

  const demoOn = isDemoEnabled();
  const barClass = isUser ? 'ticket-footer' : 'mode-strip';
  const identityClass = isUser ? 'demo-strip' : 'mode-identity';
  const switchClass = isUser ? 'switch-btn' : 'btn';
  const actionOpen = isUser ? '<div class="footer-actions">' : '';
  const actionClose = isUser ? '</div>' : '';
  const modeBar = opts.showDemoSwitcher
    ? demoOn
      ? `<div class="${barClass}">
          <div class="${identityClass}">
            <label class="mode-label" for="demoUserInput">${escapeHtml(t('header.demoRoster'))}</label>
            <span class="mode-input-wrap"><input id="demoUserInput" value="${escapeHtml(state.currentUser || '')}"
                   placeholder="${escapeHtml(t('header.demoUserPlaceholder'))}"></span>
          </div>
          ${actionOpen}<button class="${switchClass}" id="btnDemoSwitch" type="button">
            ${escapeHtml(t('header.demoSwitchBtn'))}
          </button>${actionClose}
        </div>`
      : `<div class="${barClass}">
          <div class="${identityClass}">
            <label class="mode-label" for="playerInput">${escapeHtml(t('header.player'))}</label>
            <span class="mode-input-wrap"><input id="playerInput" value="${escapeHtml(state.currentName || state.currentUser || '')}"
                   placeholder="${escapeHtml(t('header.playerPlaceholder'))}"></span>
          </div>
          ${actionOpen}<button class="${switchClass}" id="btnPlayerChange" type="button">
            ${escapeHtml(t('header.change'))}
          </button>${actionClose}
        </div>`
    : '';

  const modeButton = `<button class="${isUser ? 'ball-icon' : `ball${isAdmin ? ' is-active' : ''}`}" id="btnModeSwitch" type="button"
                  aria-pressed="${isAdmin}" aria-label="${escapeHtml(t('header.adminMode'))}"
                  title="${escapeHtml(modeTitle)}">${isUser ? ICON.ticketBall : ICON.ball}</button>`;
  const langButton = `<button class="lang-badge" id="btnLangSwitch" type="button"
                aria-label="${escapeHtml(t('lang.label'))}"
                title="${escapeHtml(t('lang.label'))}">
          ${escapeHtml(lang.toUpperCase())}
        </button>`;
  host.innerHTML = isUser ? `<section class="ticket-card">
    <header class="ticket-head">
      <div class="brand">${modeButton}<span class="brand-title">${escapeHtml(t('nav.brandPlain'))}</span></div>
      ${langButton}
    </header>
    <div class="perforation" aria-hidden="true">
      <span class="notch notch-left"></span><span class="dash-line"></span><span class="notch notch-right"></span>
    </div>
    <section class="countdown-area">
      <div class="tip-label"><span class="tip-dot" id="countdownLive"></span><span>${escapeHtml(t('header.nextTipOff'))}</span></div>
      <strong class="countdown" id="countdownValue">--:--:--</strong>
      <div class="event-meta" id="countdownTarget">${escapeHtml(t('header.noUpcoming'))}</div>
    </section>
    ${modeBar}
    <div class="stub-step" aria-hidden="true"></div>
  </section>` : `<header class="top-card">
    <div class="top-row">
      <div>
        <div class="brand">
          ${modeButton}
          <span>${escapeHtml(t('nav.brandPlain'))}</span>
        </div>
      </div>
      <div class="top-controls">
        ${langButton}
      </div>
    </div>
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