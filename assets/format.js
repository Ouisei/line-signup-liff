import { state } from './config.js?v=20261227p';

export function parse(s) {
  if (!s) return new Date(NaN);
  const t = String(s).trim().replace(' ', 'T');
  return new Date(t.length === 16 ? t + ':00' : t);
}

export function nowDate() {
  return state.db.now ? parse(state.db.now) : new Date();
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

export function displayUserName(uid) {
  if (!uid) return '';
  const hit = [...state.db.regs].reverse().find(r => r.userId === uid && r.userName);
  return hit ? hit.userName : uid;
}

export function getActivityDatePart(act) {
  const raw = act?.startTime || act?.start || '';
  return String(raw).slice(0, 10);
}

export function normalizeLocationNumbering(raw) {
  return String(raw || '')
    .replace(/(?:#\s*){2,}(?=\d+\s*(?:定員|定员|Capacity))/g, '#')
    .replace(/([^\s\d#])(\d+)(?=\s*(?:定員|定员|Capacity))/g, '$1 #$2');
}

export function normalizeVenueNumbering(raw) {
  return String(raw || '').trim()
    .replace(/(?:#\s*){2,}(?=\d+$)/g, '#')
    .replace(/([^\s\d#])(\d+)$/, '$1 #$2');
}

export function formatOpenChatTitle(dateStr, startHHMM, endHHMM, location, capMin, capMax) {
  if (!dateStr) return '';
  const d = parse(`${dateStr} ${startHHMM || '19:00'}`);
  if (isNaN(d)) return '';
  const wdays = ['日', '月', '火', '水', '木', '金', '土'];
  const mm = d.getMonth() + 1;
  const dd = d.getDate();
  const wd = wdays[d.getDay()];
  const loc = (location || '').trim();
  const sTime = (startHHMM || '19:00').trim();
  const eTime = (endHHMM || '21:00').trim();

  const minN = capMin ? Number(capMin) : 0;
  const maxN = capMax ? Number(capMax) : 0;
  let capText = '';
  if (minN && maxN && minN !== maxN) capText = ` 定員${minN}〜${maxN}名`;
  else if (maxN || minN) capText = ` 定員${maxN || minN}名`;

  return `${mm}/${dd}(${wd}) ${sTime}〜${eTime}${loc ? ' ' + loc : ''}${capText}`;
}