import { CONFIG, state } from './config.js';
import { escapeHtml, nowDate, parse } from './format.js';
import { isDemoEnabled, createOrSwitchDemoUser } from './demo.js';
import { getLang, setLang, t } from './i18n.js';

const LANG_CYCLE = ['ja', 'en', 'zh'];
let langSwapTimer = null;
let pendingLangTarget = null;

function getNextLang(current) {
  const idx = LANG_CYCLE.indexOf(current);
  return LANG_CYCLE[(idx + 1) % LANG_CYCLE.length];
}

function prefersReducedMotion() {
  try {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function buildLangBallSvg() {
  return `<svg class="ball-lang-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="langBallGrad" cx="35%" cy="30%" r="68%">
        <stop offset="0%" stop-color="#fdba74"/>
        <stop offset="32%" stop-color="#fb923c"/>
        <stop offset="72%" stop-color="#ea580c"/>
        <stop offset="100%" stop-color="#9a3412"/>
      </radialGradient>
      <radialGradient id="langBallShade" cx="50%" cy="50%" r="52%">
        <stop offset="70%" stop-color="rgba(15,23,42,0)"/>
        <stop offset="100%" stop-color="rgba(15,23,42,0.42)"/>
      </radialGradient>
    </defs>
    <circle cx="50" cy="50" r="46" fill="url(#langBallGrad)" stroke="#431407" stroke-width="2.5"/>
    <path d="M50 4 L50 96" stroke="#431407" stroke-width="2.8" fill="none" stroke-linecap="round"/>
    <path d="M4 50 L96 50" stroke="#431407" stroke-width="2.8" fill="none" stroke-linecap="round"/>
    <path d="M16 19 C34 36, 34 64, 16 81" stroke="#431407" stroke-width="2.8" fill="none" stroke-linecap="round"/>
    <path d="M84 19 C66 36, 66 64, 84 81" stroke="#431407" stroke-width="2.8" fill="none" stroke-linecap="round"/>
    <circle cx="50" cy="50" r="46" fill="url(#langBallShade)"/>
    <ellipse cx="36" cy="24" rx="14" ry="7" fill="rgba(255,255,255,0.22)" transform="rotate(-22 36 24)"/>
  </svg>`;
}

function updateHeaderTextsInPlace(host, activePage) {
  if (!host) return;
  const currentLang = getLang();
  const nextLang = getNextLang(currentLang);
  const ariaLabel = `${t('lang.label')}: ${t(`lang.${currentLang}`)} → ${t(`lang.${nextLang}`)}`;

  const brandEl = host.querySelector('.top-bar-title h1');
  if (brandEl) brandEl.textContent = t('nav.brand');
  const userLink = host.querySelector('.nav a[href="index.html"]');
  if (userLink) userLink.textContent = t('nav.user');
  const adminLink = host.querySelector('.nav a[href="admin.html"]');
  if (adminLink) adminLink.textContent = t('nav.admin');

  const demoLabel = host.querySelector('.demo-bar .hint');
  if (demoLabel) demoLabel.textContent = t('header.demoSwitch');
  const demoInput = host.querySelector('#demoUserInput');
  if (demoInput) demoInput.placeholder = t('header.demoUserPlaceholder');
  const demoBtn = host.querySelector('#btnDemoSwitch');
  if (demoBtn) demoBtn.textContent = t('header.demoSwitchBtn');

  const userBarLabel = host.querySelector('.user-input-label');
  if (userBarLabel) userBarLabel.textContent = t('header.currentUser');

  const timeLabel = host.querySelector('.server-time-label');
  if (timeLabel) timeLabel.textContent = t('header.serverTime');
  const nowEl = host.querySelector('#nowLabel');
  if (nowEl) nowEl.textContent = state.db.now || '—';
  const refreshEl = host.querySelector('#btnRefresh');
  if (refreshEl) refreshEl.textContent = t('common.refresh');

  const btn = host.querySelector('#btnLangToggle');
  if (btn) {
    btn.setAttribute('aria-label', ariaLabel);
    btn.setAttribute('title', ariaLabel);
    const codeEl = btn.querySelector('.ball-lang-code');
    if (codeEl) codeEl.textContent = currentLang.toUpperCase();
  }
}

function triggerLangBallSpin(btn) {
  if (!btn) return;
  btn.classList.remove('is-spinning');
  void btn.offsetWidth;
  btn.classList.add('is-spinning');
  const inner = btn.querySelector('.ball-lang-inner');
  if (inner) {
    inner.onanimationend = () => {
      btn.classList.remove('is-spinning');
    };
  }
}

let toastTimer = null;
let globalLoadingCount = 0;

export function toast(msg, isError = false) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const el = document.createElement('div');
  el.className = 'toast is-show' + (isError ? ' error' : '');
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

  if (langSwapTimer) {
    clearTimeout(langSwapTimer);
    langSwapTimer = null;
  }
  pendingLangTarget = null;

  const currentLang = getLang();
  const nextLang = getNextLang(currentLang);
  const langAriaLabel = `${t('lang.label')}: ${t(`lang.${currentLang}`)} → ${t(`lang.${nextLang}`)}`;

  host.innerHTML = `
    <div class="top-bar">
      <div class="top-bar-head">
        <div class="top-bar-title">
          <h1>${escapeHtml(t('nav.brand'))}</h1>
          <nav class="nav" style="margin-top:6px;">
            <a href="index.html" class="${activePage === 'user' ? 'active' : ''}">${escapeHtml(t('nav.user'))}</a>
            <a href="admin.html" class="${activePage === 'admin' ? 'active' : ''}">${escapeHtml(t('nav.admin'))}</a>
          </nav>
        </div>
        <button id="btnLangToggle" class="ball-lang-btn" type="button" aria-label="${escapeHtml(langAriaLabel)}" title="${escapeHtml(langAriaLabel)}">
          <span class="ball-lang-inner">
            ${buildLangBallSvg()}
            <span class="ball-lang-code">${escapeHtml(currentLang.toUpperCase())}</span>
          </span>
        </button>
      </div>
      ${showDemoSwitcher ? `
      <div class="demo-bar">
        <span class="hint" style="color:#cbd5e1;">${escapeHtml(t('header.demoSwitch'))}</span>
        <input id="demoUserInput" value="${escapeHtml(state.currentUser)}" placeholder="${escapeHtml(t('header.demoUserPlaceholder'))}" style="width:128px;padding:6px 8px;border:1px solid var(--line);border-radius:8px;font-size:13px;">
        <button id="btnDemoSwitch" class="btn" type="button">${escapeHtml(t('header.demoSwitchBtn'))}</button>
      </div>` : ''}
      ${showUserBar ? `
      <div class="bar">
        <div class="user-input"><span class="user-input-label">${escapeHtml(t('header.currentUser'))}</span> <input id="currentUser" value="${escapeHtml(state.currentUser)}"></div>
      </div>` : ''}
      <div class="time-bar" style="width:100%;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;border-top:1px solid rgba(255,255,255,0.12);padding-top:8px;">
        <span><span class="server-time-label">${escapeHtml(t('header.serverTime'))}</span><b id="nowLabel">${escapeHtml(state.db.now || '—')}</b></span>
        <span class="link" id="btnRefresh" style="cursor:pointer;">${escapeHtml(t('common.refresh'))}</span>
      </div>
    </div>
  `;

  const btnLangToggle = document.getElementById('btnLangToggle');
  btnLangToggle?.addEventListener('click', () => {
    const baseLang = pendingLangTarget || getLang();
    const targetLang = getNextLang(baseLang);
    pendingLangTarget = targetLang;

    if (langSwapTimer) {
      clearTimeout(langSwapTimer);
      langSwapTimer = null;
    }

    const applySwitch = () => {
      const next = pendingLangTarget;
      pendingLangTarget = null;
      if (!next) return;
      setLang(next);
      updateHeaderTextsInPlace(host, activePage);
    };

    if (prefersReducedMotion()) {
      applySwitch();
      return;
    }

    triggerLangBallSpin(btnLangToggle);
    langSwapTimer = setTimeout(() => {
      langSwapTimer = null;
      applySwitch();
    }, 150);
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