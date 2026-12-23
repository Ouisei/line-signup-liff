import { state } from './config.js';

export function parse(s) {
  if (!s) return new Date(NaN);
  const t = String(s).trim().replace(' ', 'T');
  return new Date(t.length === 16 ? t + ':00' : t);
}

export function nowDate() {
  return state.db.now ? parse(state.db.now) : new Date();
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

export function displayUserName(uid) {
  if (!uid) return '';
  const hit = [...state.db.regs].reverse().find(r => r.userId === uid && r.userName);
  return hit ? hit.userName : uid;
}

export function formatOpenChatTitle(startStr, endStr, location, capacity) {
  if (!startStr) return '';
  const d = parse(startStr);
  if (isNaN(d)) return '';
  const wdays = ['日', '月', '火', '水', '木', '金', '土'];
  const mm = d.getMonth() + 1;
  const dd = d.getDate();
  const wd = wdays[d.getDay()];
  const startHHMM = String(startStr).trim().slice(11, 16) || '19:00';
  const endHHMM = (endStr || '21:00').trim();
  const loc = (location || '').trim();
  const cap = capacity ? ` 定員${capacity}名` : '';
  return `${mm}/${dd}(${wd}) ${startHHMM}〜${endHHMM}${loc ? ' ' + loc : ''}${cap}`;
}