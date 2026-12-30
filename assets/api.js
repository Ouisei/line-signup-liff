import { state } from './config.js?v=20261227p';
import { showLoading, toast } from './ui.js?v=20261230clock2';
import { t } from './i18n.js?v=20261230clock2';

let customTransport = null;

export function setApiTransport(fn) {
  customTransport = typeof fn === 'function' ? fn : null;
}

export function hasApiTransport() {
  return Boolean(customTransport);
}

export async function api(action, payload = {}) {
  showLoading(true);
  try {
    if (customTransport) {
      return await customTransport(action, payload);
    }
    if (!state.apiUrl) {
      return { ok: false, msg: t('api.noUrl') };
    }
    const res = await fetch(state.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, ...payload })
    });
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      return { ok: false, msg: t('api.nonJson', { status: res.status }) };
    }
  } catch (err) {
    return { ok: false, msg: t('api.networkError', { msg: err.message }) };
  } finally {
    showLoading(false);
  }
}

export async function loadState() {
  if (!customTransport && !state.apiUrl) return state.db;
  const res = await api('state');
  if (res.ok && res.data) {
    state.db = res.data;
    state.loadFailed = false;
  } else if (!res.ok) {
    state.loadFailed = true;
    toast(res.msg || t('api.loadFailed'), true);
  }
  const nowEl = document.getElementById('nowLabel');
  if (nowEl) nowEl.textContent = state.db.now || '—';
  const serverNowEl = document.getElementById('adminServerNow');
  if (serverNowEl) serverNowEl.textContent = state.db.now || '—';
  return state.db;
}

export async function copyOpenChatSummary(actId) {
  const r = await api('openchatSummary', { actId });
  if (!r.ok || !r.data?.text) {
    toast(r.msg || t('api.summaryFailed'), true);
    return;
  }
  try {
    await navigator.clipboard.writeText(r.data.text);
    toast(t('api.summaryCopied'));
  } catch {
    prompt(t('api.summaryManualPrompt'), r.data.text);
  }
}