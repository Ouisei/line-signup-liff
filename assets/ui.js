import { CONFIG, state } from './config.js';
import { escapeHtml, nowDate, parse } from './format.js';
import { isDemoEnabled, createOrSwitchDemoUser } from './demo.js';
import { getLang, setLang, t } from './i18n.js';

const LANG_CYCLE = ['ja', 'en', 'zh'];

function getNextLang(current) {
  const idx = LANG_CYCLE.indexOf(current);
  return LANG_CYCLE[(idx + 1) % LANG_CYCLE.length];
}

function triggerLangBallSpin(btn) {
  if (!btn) return;
  btn.classList.remove('is-spinning');
  void btn.offsetWidth;
  btn.classList.add('is-spinning');
  const ball = btn.querySelector('.lang-ball');
  if (ball) {
    ball.addEventListener('animationend', () => {
      btn.classList.remove('is-spinning');
    }, { once: true });
  }
}

let toastTimer = null;
let globalLoadingCount = 0;

export function toast(msg, isError = false) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const el = document.createElement('div');
  el.className = 'toast' + (isError ? ' error' : '');
  el.textContent = msg;
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 3200);
}

export function showLoading(on) {
  let el = document.getElementById('loadingBar');
  if (on && !el) {
    el = document.createElement('div');
    el.id = 'loadingBar';
    el.className = 'loading';
    document.body.appendChild(el);
  } else if (!on && el) {
    el.remove();
  }
}

function ensureGlobalLoadingEl() {
  let el = document.getElementById('globalLoading');
  if (!el) {
    el = document.createElement('div');
    el.id = 'globalLoading';
    el.className = 'global-loading-backdrop';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<div class="global-loading-box" role="status" aria-live="polite">
      <div class="global-loading-spinner"></div>
      <div id="globalLoadingText">${escapeHtml(t('common.processing'))}</div>
    </div>`;
    document.body.appendChild(el);
  }
  return el;
}

export function showGlobalLoading(text = null) {
  globalLoadingCount += 1;
  const el = ensureGlobalLoadingEl();
  const textEl = document.getElementById('globalLoadingText');
  if (textEl) textEl.textContent = text ?? t('common.processing');
  el.classList.add('is-open');
  el.setAttribute('aria-hidden', 'false');
}

export function hideGlobalLoading() {
  globalLoadingCount = Math.max(0, globalLoadingCount - 1);
  if (globalLoadingCount === 0) {
    const el = document.getElementById('globalLoading');
    if (el) {
      el.classList.remove('is-open');
      el.setAttribute('aria-hidden', 'true');
    }
  }
}

export async function withLoading(fn, text = null) {
  showGlobalLoading(text ?? t('common.processing'));
  try {
    return await fn();
  } finally {
    hideGlobalLoading();
  }
}

export function statusBadge(status, pos) {
  if (!status) return '';
  if (status === 'WAITLIST') {
    const label = pos ? t('status.WAITLIST_POS', { pos }) : t('status.WAITLIST');
    return `<span class="badge b-waitlist">${escapeHtml(label)}</span>`;
  }
  const cls = {
    RESERVED: 'b-reserved', CONFIRMED: 'b-confirmed',
    PENDING_CONTACT: 'b-pending', CANCELLED: 'b-cancelled'
  }[status] || '';
  return `<span class="badge ${cls}">${escapeHtml(t(`status.${status}`) || CONFIG.STATUS_CN[status] || status)}</span>`;
}

export function occupied(actId) {
  return state.db.regs.filter(r => r.activityId === actId && CONFIG.SEATED.includes(r.status)).length;
}

export function waitlistCount(actId) {
  return state.db.regs.filter(r => r.activityId === actId && r.status === 'WAITLIST').length;
}

export function waitlistPosition(actId, seq) {
  if (seq == null) return 0;
  return state.db.regs.filter(r => r.activityId === actId && r.status === 'WAITLIST' && r.queueSeq <= seq).length;
}

export function blacklistActive(uid) {
  const b = state.db.bl.find(x => x.userId === uid);
  return b && nowDate() < parse(b.until);
}

export function quotaHtml(act) {
  const occ = occupied(act.id);
  const wl = waitlistCount(act.id);
  const cap = Number(act.capacity) || 0;
  const full = cap > 0 && occ >= cap;
  const over = cap > 0 && occ > cap;
  const pct = cap > 0 ? Math.min(100, Math.round((occ / cap) * 100)) : 0;
  return `
    <div class="quota-head">
      <span>${escapeHtml(t('quota.label'))} <b class="${full ? 'full' : ''}">${occ}/${cap}</b>${over ? ` <span class="pill pill-danger">${escapeHtml(t('quota.over'))}</span>` : ''}</span>
      ${full ? `<span class="wait-badge">${escapeHtml(t('quota.waitlist', { count: wl }))}</span>` : ''}
    </div>
    <div class="quota-track" aria-hidden="true">
      <div class="quota-fill ${full ? 'is-full' : ''}" style="width:${pct}%;"></div>
    </div>
  `;
}

export function renderHeader(activePage, options = {}) {
  const showUserBar = Boolean(options.showUserBar);
  const showDemoSwitcher = Boolean(options.showDemoSwitcher && isDemoEnabled());
  const host =
    document.getElementById('siteHeader') ||
    document.getElementById('header');
  if (!host) return;

  const currentLang = getLang();
  const nextLang = getNextLang(currentLang);
  const langAriaLabel = `${t('lang.label')}: ${t(`lang.${currentLang}`)} → ${t(`lang.${nextLang}`)}`;

  host.innerHTML = `
    <div class="top-bar">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;width:100%;">
        <div>
          <h1>${escapeHtml(t('nav.brand'))}</h1>
          <nav class="nav" style="margin-top:6px;">
            <a href="index.html" class="${activePage === 'user' ? 'active' : ''}">${escapeHtml(t('nav.user'))}</a>
            <a href="admin.html" class="${activePage === 'admin' ? 'active' : ''}">${escapeHtml(t('nav.admin'))}</a>
          </nav>
        </div>
        <div class="header-controls">
          <button id="btnLangToggle" type="button" aria-label="${escapeHtml(langAriaLabel)}" title="${escapeHtml(langAriaLabel)}">
            <span class="lang-ball" aria-hidden="true">🏀</span>
            <span class="lang-code">${escapeHtml(currentLang.toUpperCase())}</span>
          </button>
          ${showDemoSwitcher ? `
          <div class="demo-bar">
            <span class="hint" style="color:#cbd5e1;">${escapeHtml(t('header.demoSwitch'))}</span>
            <input id="demoUserInput" value="${escapeHtml(state.currentUser)}" placeholder="${escapeHtml(t('header.demoUserPlaceholder'))}" style="width:128px;padding:6px 8px;border:1px solid var(--line);border-radius:8px;font-size:13px;">
            <button id="btnDemoSwitch" class="btn" type="button">${escapeHtml(t('header.demoSwitchBtn'))}</button>
          </div>` : ''}
        </div>
      </div>
      ${showUserBar ? `
      <div class="bar">
        <div class="user-input">${escapeHtml(t('header.currentUser'))} <input id="currentUser" value="${escapeHtml(state.currentUser)}"></div>
      </div>` : ''}
      <div class="time-bar" style="width:100%;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;border-top:1px solid rgba(255,255,255,0.12);padding-top:8px;">
        <span>${escapeHtml(t('header.serverTime'))}<b id="nowLabel">${escapeHtml(state.db.now || '—')}</b></span>
        <span class="link" id="btnRefresh" style="cursor:pointer;">${escapeHtml(t('common.refresh'))}</span>
      </div>
    </div>
  `;

  const btnLangToggle = document.getElementById('btnLangToggle');
  btnLangToggle?.addEventListener('click', () => {
    const targetLang = getNextLang(getLang());
    const appliedLang = setLang(targetLang);
    renderHeader(activePage, options);
    const nextBtn = document.getElementById('btnLangToggle');
    const codeEl = nextBtn?.querySelector('.lang-code');
    if (codeEl) codeEl.textContent = appliedLang.toUpperCase();
    triggerLangBallSpin(nextBtn);
    nextBtn?.focus({ preventScroll: true });
  });

  if (showDemoSwitcher) {
    const input = document.getElementById('demoUserInput');
    const btn = document.getElementById('btnDemoSwitch');
    const applySwitch = () => {
      const r = createOrSwitchDemoUser(input?.value);
      toast(r.msg, !r.ok);
    };
    btn?.addEventListener('click', applySwitch);
    input?.addEventListener('keydown', e => {
      if (e.key === 'Enter') applySwitch();
    });
  }

  if (!showUserBar) return;

  const input = document.getElementById('currentUser');
  if (!input) return;
  if (state.authMode === 'liff') {
    input.value = state.currentName || state.currentUser;
    input.disabled = true;
    input.title = `LINE ID: ${state.currentUser}`;
  } else {
    input.disabled = false;
    input.addEventListener('change', () => {
      state.currentUser = input.value.trim() || 'U1';
      localStorage.setItem(CONFIG.USER_KEY, state.currentUser);
      document.dispatchEvent(new CustomEvent('bot:userchange'));
    });
  }
}

export function skeletonHtml(variant = 'user') {
  if (variant === 'admin') {
    return `
      <div class="card skeleton-card" aria-hidden="true">
        <div class="skel-line skel-title" style="width:45%;"></div>
        <div class="skel-block" style="height:38px;margin-bottom:10px;"></div>
        <div class="skel-block" style="height:38px;"></div>
      </div>
      <div class="card skeleton-card" aria-hidden="true">
        <div class="skel-line skel-title" style="width:65%;"></div>
        <div class="skel-line" style="width:45%;"></div>
        <div class="skel-bar"></div>
        <div class="skel-block" style="height:38px;"></div>
      </div>
    `;
  }

  return `
    <div class="card skeleton-card" aria-hidden="true">
      <div class="skel-line skel-title" style="width:65%;"></div>
      <div class="skel-line" style="width:45%;"></div>
      <div class="skel-bar"></div>
      <div class="skel-block" style="height:38px;"></div>
    </div>
    <div class="card skeleton-card" aria-hidden="true">
      <div class="skel-line skel-title" style="width:58%;"></div>
      <div class="skel-line" style="width:40%;"></div>
      <div class="skel-bar"></div>
      <div class="skel-block" style="height:38px;"></div>
    </div>
  `;
}