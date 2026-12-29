import { state } from './config.js?v=20261227p';
import { loadState } from './api.js?v=20261229a';

const STATE_CACHE_KEY = 'bot_state_cache_v1';

export function saveStateCache(snap) {
  if (!snap || !Array.isArray(snap.acts)) return;
  try {
    localStorage.setItem(STATE_CACHE_KEY, JSON.stringify({
      acts: snap.acts,
      regs: Array.isArray(snap.regs) ? snap.regs : [],
      bl: Array.isArray(snap.bl) ? snap.bl : [],
      now: snap.now || ''
    }));
  } catch (_) {}
}

export function loadStateCache() {
  try {
    const raw = localStorage.getItem(STATE_CACHE_KEY);
    if (!raw) return null;
    const snap = JSON.parse(raw);
    if (!snap || !Array.isArray(snap.acts)) return null;
    state.db.acts = snap.acts;
    state.db.regs = Array.isArray(snap.regs) ? snap.regs : [];
    state.db.bl = Array.isArray(snap.bl) ? snap.bl : [];
    if (snap.now) {
      state.db.now = snap.now;
      const nowEl = document.getElementById('nowLabel');
      if (nowEl) nowEl.textContent = snap.now;
      const serverNowEl = document.getElementById('adminServerNow');
      if (serverNowEl) serverNowEl.textContent = snap.now;
      const demoNowEl = document.getElementById('adminDemoNow');
      if (demoNowEl) demoNowEl.textContent = snap.now;
    }
    return snap;
  } catch (_) {
    return null;
  }
}

export function applyServerState(res) {
  const snap = res?.data?.state || res?.state;
  if (!snap || !Array.isArray(snap.acts)) return false;

  state.db.acts = snap.acts;
  state.db.regs = Array.isArray(snap.regs) ? snap.regs : [];
  state.db.bl = Array.isArray(snap.bl) ? snap.bl : [];

  if (snap.now) {
    state.db.now = snap.now;
    const nowEl = document.getElementById('nowLabel');
    if (nowEl) nowEl.textContent = snap.now;
    const serverNowEl = document.getElementById('adminServerNow');
    if (serverNowEl) serverNowEl.textContent = snap.now;
    const demoNowEl = document.getElementById('adminDemoNow');
    if (demoNowEl) demoNowEl.textContent = snap.now;
  }
  saveStateCache(snap);
  return true;
}

export async function syncAfterWrite(res) {
  if (!applyServerState(res)) {
    await loadState();
    saveStateCache(state.db);
    return !state.loadFailed;
  }
  return false;
}