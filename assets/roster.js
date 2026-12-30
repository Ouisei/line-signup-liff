import { state } from './config.js?v=20261227p';
import { escapeHtml } from './format.js?v=20261230clock2';
import { t } from './i18n.js?v=20261230clock2';
import { waitlistPosition } from './ui.js?v=20261230clock2';

export function sortParticipants(rows) {
  const order = { RESERVED: 0, CONFIRMED: 1, PENDING_CONTACT: 2, WAITLIST: 3 };
  return [...rows].sort((a, b) => {
    const diff = (order[a.status] ?? 9) - (order[b.status] ?? 9);
    if (diff) return diff;
    if (a.status === 'WAITLIST') return (Number(a.queueSeq) || 0) - (Number(b.queueSeq) || 0);
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });
}

export function renderRosterCell(act, row) {
  const classes = {
    RESERVED: 'is-reserved', CONFIRMED: 'is-confirmed',
    PENDING_CONTACT: 'is-pending', WAITLIST: 'is-wait'
  };
  const cls = classes[row.status] || '';
  const isMe = row.userId === state.currentUser;
  const name = row.status === 'RESERVED' && !String(row.userName || '').trim()
    ? t('roster.reservedPlaceholder') : row.userName || row.userId;
  const label = row.status === 'WAITLIST'
    ? t('status.short.WAITLIST_POS', { pos: waitlistPosition(act.id, row.queueSeq, row) })
    : t(`roster.badge.${row.status}`);
  return `<div class="roster-cell ${cls} ${isMe ? 'is-me' : ''}" title="${escapeHtml(name)}">
    <span class="roster-identity"><span class="roster-name">${escapeHtml(name)}</span>${isMe ? `<span class="me-tag">${escapeHtml(t('user.meTag'))}</span>` : ''}</span>
    <span class="roster-badge ${cls}">${escapeHtml(label)}</span>
  </div>`;
}

export function renderRosterPanel(act, rows) {
  return `<div class="roster-panel roster-panel--unified detail-roster"><div class="roster-grid">${rows.map(row => renderRosterCell(act, row)).join('')}</div></div>`;
}
