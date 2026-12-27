import { CONFIG, state } from './config.js?v=20261227g';
import { parse, nowDate, escapeHtml, displayUserName, formatOpenChatTitle, getActivityDatePart } from './format.js?v=20261227g';
import {
  toast, statusBadge, occupied, waitlistCount, waitlistPosition, blacklistActive, quotaHtml, renderHeader,
  getActivityCategory, getActivityCategoryLabel, getActivityCategoryFilter, updateHeaderCountdown
} from './ui.js?v=20261227g';
import { liffAutoLogin, ensureAdminAuth } from './auth.js?v=20261227g';
import { api, loadState, copyOpenChatSummary, setApiTransport } from './api.js?v=20261227g';
import { isDemoEnabled, demoApi } from './demo.js?v=20261227g';
import { t } from './i18n.js?v=20261227g';

export const ACTIVE = CONFIG.ACTIVE;

export function syncDemoTransport() {
  setApiTransport(isDemoEnabled() ? demoApi : null);
}

export async function initPage(pageName, onReady, headerOptions = {}) {
  syncDemoTransport();
  const demoOn = isDemoEnabled();

  if (!demoOn) {
    const auth = await liffAutoLogin();
    if (auth.mode === 'redirecting') {
      document.getElementById('app').innerHTML = `<p class="empty">${escapeHtml(t('app.redirectingLiff'))}</p>`;
      return;
    }
    if (auth.mode === 'liff') {
      state.authMode = 'liff';
      state.currentUser = auth.userId;
      state.currentName = auth.displayName;
      localStorage.setItem(CONFIG.USER_KEY, state.currentUser);
    }
  }

  renderHeader(pageName, headerOptions);

  if (!demoOn && !state.apiUrl && pageName !== 'admin') {
    const renderNoApi = () => {
      document.getElementById('app').innerHTML =
        `<div class="card"><h3>${escapeHtml(t('app.noApiTitle'))}</h3><p class="hint">${escapeHtml(t('app.noApiDescPrefix'))}<a class="link" href="admin.html">${escapeHtml(t('app.noApiDescLink'))}</a>${escapeHtml(t('app.noApiDescSuffix'))}</p></div>`;
    };
    renderNoApi();
    document.addEventListener('bot:langchange', renderNoApi);
    return;
  }

  if (demoOn || state.apiUrl) await loadState();

  const headerHost = document.getElementById('siteHeader') || document.getElementById('header');
  headerHost?.addEventListener('click', async (e) => {
    if (e.target.closest('#btnRefresh')) {
      await loadState();
      await onReady();
    }
  });

  await onReady();
}

export {
  CONFIG, state, parse, nowDate, escapeHtml, displayUserName, formatOpenChatTitle, getActivityDatePart,
  toast, statusBadge, occupied, waitlistCount, waitlistPosition, blacklistActive, quotaHtml,
  getActivityCategory, getActivityCategoryLabel, getActivityCategoryFilter, updateHeaderCountdown,
  ensureAdminAuth, api, loadState, copyOpenChatSummary
};