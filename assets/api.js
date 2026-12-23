import { state } from './config.js';
import { showLoading, toast } from './ui.js';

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
      return { ok: false, msg: '未配置 API URL' };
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
      return { ok: false, msg: `响应非 JSON（HTTP ${res.status}）` };
    }
  } catch (err) {
    return { ok: false, msg: '网络错误：' + err.message };
  } finally {
    showLoading(false);
  }
}

export async function loadState() {
  if (!customTransport && !state.apiUrl) return state.db;
  const res = await api('state');
  if (res.ok && res.data) {
    state.db = res.data;
  } else if (!res.ok) {
    toast(res.msg || '加载失败', true);
  }
  const nowEl = document.getElementById('nowLabel');
  if (nowEl) nowEl.textContent = state.db.now || '—';
  return state.db;
}

export async function copyOpenChatSummary(actId) {
  const r = await api('openchatSummary', { actId });
  if (!r.ok || !r.data?.text) {
    toast(r.msg || '生成摘要失败', true);
    return;
  }
  try {
    await navigator.clipboard.writeText(r.data.text);
    toast('已复制 OpenChat 摘要');
  } catch {
    prompt('请手动复制以下摘要：', r.data.text);
  }
}