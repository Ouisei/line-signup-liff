import { CONFIG, state } from './config.js';
import { escapeHtml, nowDate, parse } from './format.js';
import { isDemoEnabled, createOrSwitchDemoUser } from './demo.js';

let toastTimer = null;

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

export function statusBadge(status, pos) {
  if (!status) return '';
  if (status === 'WAITLIST') return `<span class="badge b-waitlist">候补第${pos}位</span>`;
  const cls = {
    RESERVED: 'b-reserved', CONFIRMED: 'b-confirmed',
    PENDING_CONTACT: 'b-pending', CANCELLED: 'b-cancelled'
  }[status] || '';
  return `<span class="badge ${cls}">${CONFIG.STATUS_CN[status]}</span>`;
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
  const full = occ >= act.capacity;
  return `名额 <b class="${full ? 'full' : ''}">${occ}/${act.capacity}</b>${full ? `<span class="wait-badge">候补 ${wl} 人</span>` : ''}`;
}

export function renderHeader(activePage, options = {}) {
  const showUserBar = Boolean(options.showUserBar);
  const showDemoSwitcher = Boolean(options.showDemoSwitcher && isDemoEnabled());
  const host =
    document.getElementById('siteHeader') ||
    document.getElementById('header');
  if (!host) return;

  host.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
      <div>
        <h1>🏸 报名 Bot</h1>
        <nav>
          <a href="index.html" class="${activePage === 'user' ? 'active' : ''}">活动报名</a>
          <a href="admin.html" class="${activePage === 'admin' ? 'active' : ''}">管理员后台 🔒</a>
        </nav>
      </div>
      ${showDemoSwitcher ? `
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        <span class="hint">Demo 切换：</span>
        <input id="demoUserInput" value="${escapeHtml(state.currentUser)}" placeholder="输入用户ID" style="width:120px;padding:5px 8px;border:1px solid var(--line);border-radius:6px;font-size:13px;">
        <button id="btnDemoSwitch" class="btn" type="button">切换/生成</button>
      </div>` : ''}
    </div>
    ${showUserBar ? `
    <div class="bar">
      <div class="user-input">当前用户 <input id="currentUser" value="${escapeHtml(state.currentUser)}"></div>
    </div>` : ''}
    <div class="time-bar">
      <span>服务器时间：<b id="nowLabel">—</b></span>
      <span class="link" id="btnRefresh">刷新</span>
    </div>
  `;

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