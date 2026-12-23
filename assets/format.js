export function parse(str) {
  if (!str) return new Date(NaN);
  const normalized = String(str).trim().replace(/\//g, '-').replace(' ', 'T');
  return new Date(normalized);
}

export function nowDate() {
  return new Date();
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function displayUserName(userId, nameMap) {
  if (!userId) return '未知用户';
  return (nameMap && nameMap[userId]) || userId;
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

  let capText = '';
  const minN = capMin ? Number(capMin) : 0;
  const maxN = capMax ? Number(capMax) : 0;
  if (minN && maxN && minN !== maxN) capText = ` 定員${minN}〜${maxN}名`;
  else if (maxN) capText = ` 定員${maxN}名`;
  else if (minN) capText = ` 定員${minN}名`;

  return `${mm}/${dd}(${wd}) ${sTime}〜${eTime}${loc ? ' ' + loc : ''}${capText}`;
}