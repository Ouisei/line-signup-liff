import { state } from './config.js';
import { showLoading, toast } from './ui.js';

export async function api(action, payload = {}) {
  if (!state.apiUrl) throw new Error('未配置 API URL');
  showLoading(true);
  try {
    const res = await fetch(state.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, ...payload })
    });
    return await res.json();
  } catch (err) {
    return { ok: false, msg: '网络错误：' + err.message };
  } finally {
    showLoading(false);
  }
}

export async function loadState() {
  if (!state.apiUrl) return state.db;
  const res = await api('state');
  if (res.ok) state.db = res.data;
  else toast(res.msg || '加载失败', true);
  const nowEl = document.getElementById('nowLabel');
  if (nowEl) nowEl.textContent = state.db.now || '—';
  return state.db;
}

export async function copyOpenChatSummary(actId) {
  const r = await api('openchatSummary', { actId });
  if (!r.ok || !r.data?.text) { toast(r.msg || '生成摘要失败', true); return; }
  try {
    await navigator.clipboard.writeText(r.data.text);
    toast('已复制 OpenChat 摘要');
  } catch {
    prompt('请手动复制以下摘要：', r.data.text);
  }
}