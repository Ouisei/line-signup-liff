const KEY = 'OPENCHAT_ACT_NOTES_V1';

export function readNotesCache() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
}

export function writeNoteCache(actId, title, note) {
  try {
    const cache = readNotesCache();
    if (actId != null && actId !== '') cache[`id_${actId}`] = note;
    if (title) cache[`title_${title}`] = note;
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {}
}

export function getActivityNote(act, cache = readNotesCache()) {
  return act?.note || act?.description || cache[`id_${act?.id}`] || cache[`title_${act?.title}`] || '';
}