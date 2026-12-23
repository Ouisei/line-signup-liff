import { CONFIG, state } from './config.js';
import { parse, nowDate, escapeHtml, displayUserName, formatOpenChatTitle } from './format.js';
import { toast, statusBadge, occupied, waitlistCount, waitlistPosition, blacklistActive, quotaHtml, renderHeader } from './ui.js';
import { liffAutoLogin, ensureAdminAuth } from './auth.js';
import { api, loadState, copyOpenChatSummary } from './api.js';

export const ACTIVE = CONFIG.ACTIVE;

export async function initPage(pageName, onReady, headerOptions = {}) {
  const auth = await liffAutoLogin();
  if (auth.mode === 'redirecting') {
    document.getElementById('app').innerHTML = '<p class="empty">正在跳转到 LINE 登录…</p>';
    return;
  }
  if (auth.mode === 'liff') {
    state.authMode = 'liff';
    state.currentUser = auth.userId;
    state.currentName = auth.displayName;
    localStorage.setItem(CONFIG.USER_KEY, state.currentUser);
  }
  renderHeader(pageName, headerOptions);
  if (!state.apiUrl && pageName !== 'admin') {
    document.getElementById('app').innerHTML =
      '<div class="card"><h3>⚙️ 尚未配置 API URL</h3><p class="hint">请前往 <a class="link" href="admin.html">管理员后台</a> 配置 Apps Script Web App URL。</p></div>';
    return;
  }
  if (state.apiUrl) await loadState();
  document.getElementById('btnRefresh')?.addEventListener('click', async () => {
    await loadState();
    await onReady();
  });
  await onReady();
}

export {
  CONFIG, state, parse, nowDate, escapeHtml, displayUserName, formatOpenChatTitle,
  toast, statusBadge, occupied, waitlistCount, waitlistPosition, blacklistActive, quotaHtml,
  ensureAdminAuth, api, loadState, copyOpenChatSummary
};