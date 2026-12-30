import { getActivityDatePart, nowDate, parse } from './format.js?v=20261230clock2';
import { CONFIG, state } from './config.js?v=20261227p';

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

export function isMinimumEnabled(act, classes = state.db?.classes || []) {
  if (!act?.classId) return true;
  return Boolean(classes.find(item => item.classId === act.classId)?.minHeadcountEnabled);
}

export function getActivityState(act, { now = nowDate(), registrations = state.db?.regs || [], classes = state.db?.classes || [], userId = null } = {}) {
  const rows = registrations.filter(r => r.activityId === act.id);
  const current = rows.filter(r => CONFIG.SEATED.includes(r.status)).length;
  const waiting = rows.filter(r => r.status === 'WAITLIST').length;
  const registered = userId != null && rows.some(r => r.userId === userId && CONFIG.ACTIVE.includes(r.status));
  const { end } = getActivityRange(act);
  const { date: checkDate } = getActivityCutoffDate(act);
  const datePart = getActivityDatePart(act);
  const deadline = /^\d{4}-\d{2}-\d{2}$/.test(datePart) ? parse(`${datePart} 18:30:00`) : new Date(NaN);
  const deadlinePassed = !isNaN(deadline) && now >= deadline;
  const emergency = isMinimumEnabled(act, classes) && !isNaN(checkDate) && now >= checkDate && current < getActivityMinCapacity(act);
  const phase = getCutoffResult(act) === 'ABORTED' ? 'ABORTED'
    : !isNaN(end) && now >= end ? 'ENDED'
      : emergency ? 'EMERGENCY' : 'OPEN';
  return {
    phase, deadlinePassed, current, waiting, registered,
    canJoin: phase !== 'ABORTED' && phase !== 'ENDED' && !deadlinePassed && !registered,
    joinsWaitlist: current >= Number(act.capacity || 0) || waiting > 0
  };
}

export function getActivityPhase(act) {
  const { phase, deadlinePassed } = getActivityState(act);
  return phase === 'OPEN' || phase === 'EMERGENCY'
    ? (deadlinePassed ? 'DEADLINE' : phase) : phase;
}

export function hasActivityStarted(act, now = nowDate()) {
  const { start } = getActivityRange(act);
  return !isNaN(start) && now >= start;
}

export function isActivityInProgress(act, now = nowDate()) {
  const { start, end } = getActivityRange(act);
  return getCutoffResult(act) !== 'ABORTED'
    && !isNaN(start) && !isNaN(end) && now >= start && now < end;
}

export function isFormedUnderMin(act, now = nowDate()) {
  return Boolean(act) && !hasActivityStarted(act, now) && getActivityState(act, { now }).phase === 'EMERGENCY';
}
