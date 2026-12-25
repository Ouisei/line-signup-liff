import { getActivityDatePart, nowDate, parse } from './format.js';
import { occupied } from './ui.js';

export const DEFAULT_MIN_CAPACITY = 10;
export const DEFAULT_CUTOFF_TIME = '15:30';

export function normalizeTimeStr(val, fallback = DEFAULT_CUTOFF_TIME) {
  const s = String(val || '').trim();
  const m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  return `${String(Number(m[1])).padStart(2, '0')}:${m[2]}`;
}

export function getActivityMinCapacity(act) {
  const raw = act?.minCapacity ?? act?.capacityMin;
  if (raw !== undefined && raw !== null && raw !== '') {
    const n = Number(raw);
    if (!isNaN(n) && n >= 0) return n;
  }
  return DEFAULT_MIN_CAPACITY;
}

export function getActivityCutoffDate(act) {
  const datePart = getActivityDatePart(act);
  const cutoffTime = normalizeTimeStr(act?.cutoffTime || act?.checkTime, DEFAULT_CUTOFF_TIME);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return { cutoffTime, date: new Date(NaN) };
  return { cutoffTime, date: parse(`${datePart} ${cutoffTime}:00`) };
}

export function getActivityRange(act) {
  const startRaw = act?.startTime || act?.start || '';
  const start = parse(startRaw);
  let end = parse(act?.endTime || act?.end || '');

  if (isNaN(end) && !isNaN(start)) {
    const title = String(act?.title || '');
    const m = title.match(/(\d{1,2}:\d{2})\s*[〜~-]\s*(\d{1,2}:\d{2})/);
    if (m) {
      const datePart = getActivityDatePart(act);
      const candidate = parse(`${datePart} ${m[2]}`);
      if (!isNaN(candidate)) {
        end = candidate <= start ? new Date(candidate.getTime() + 86400000) : candidate;
      }
    }
    if (isNaN(end)) {
      end = new Date(start.getTime() + 2 * 3600 * 1000);
    }
  }
  return { start, end };
}

export function getCutoffResult(act) {
  const v = String(act?.cutoffResult || '').trim().toUpperCase();
  if (v === 'FORMED' || v === 'ABORTED') return v;
  return '';
}

export function getActivityPhase(act) {
  const now = nowDate();
  const { start, end } = getActivityRange(act);
  if (!isNaN(end) && now >= end) return 'ENDED';

  const result = getCutoffResult(act);
  if (result === 'ABORTED') return 'ABORTED';
  if (result === 'FORMED') {
    if (!isNaN(start) && now >= start) return 'DEADLINE';
    return 'OPEN';
  }

  // Fallback only when backend tick has not persisted cutoffResult yet
  const { date: cutoffDate } = getActivityCutoffDate(act);
  const minCap = getActivityMinCapacity(act);
  if (!isNaN(cutoffDate) && now >= cutoffDate && occupied(act.id) < minCap) {
    return 'ABORTED';
  }

  if (!isNaN(start) && now >= start) return 'DEADLINE';
  return 'OPEN';
}

export function isFormedUnderMin(act) {
  if (!act) return false;
  if (getCutoffResult(act) !== 'FORMED') return false;
  const { end } = getActivityRange(act);
  if (!isNaN(end) && nowDate() >= end) return false;
  return occupied(act.id) < getActivityMinCapacity(act);
}
