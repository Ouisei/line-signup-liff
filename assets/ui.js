import { CONFIG, state } from './config.js';
import { escapeHtml, nowDate, parse } from './format.js';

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

export function renderHeader(activePage) {
  const host =
    document.getElementById('siteHeader') ||
    document.getElementById('header') ||
    document.querySelector('[data-header]');
  if (!host) return;
  host.innerHTML = `
    <h1>🏸 报名 Bot</h1>
    <nav>
      <a href="index.html" class="${activePage === 'user' ? 'active' : ''}">活动报名</a>
      <a href="admin.html" class="${activePage === 'admin' ? 'active' : ''}">管理员后台 🔒</a>
      <a href="settings.html" class="${activePage === 'settings' ? 'active' : ''}">设置</a>
    </nav>
    <div class="bar">
      <div class="user-input">当前用户 <input id="currentUser" value="${escapeHtml(state.currentUser)}"></div>
    </div>
    <div class="time-bar">
      <span>服务器时间：<b id="nowLabel">—</b></span>
      <span class="link" id="btnRefresh">刷新</span>
    </div>
  `;

  const input = document.getElementById('currentUser');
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