import { state } from './config.js?v=20261227p';
import { loadState } from './api.js?v=20261230clock2';
import { isDemoEnabled } from './demo.js?v=20261230clock2';

function stateCacheKey() {
  return `bot_state_cache_v2_${isDemoEnabled() ? 'demo' : encodeURIComponent(state.apiUrl || 'none')}`;
}

export function saveStateCache(snap) {
  if (!snap || !Array.isArray(snap.acts)) return;
  try {
    localStorage.setItem(stateCacheKey(), JSON.stringify({
      acts: snap.acts,
      classes: Array.isArray(snap.classes) ? snap.classes : [],
      regs: Array.isArray(snap.regs) ? snap.regs : [],
      bl: Array.isArray(snap.bl) ? snap.bl : [],
      now: snap.now || ''
    }));
  } catch (_) {}
}

export function loadStateCache() {
  try {
    const raw = localStorage.getItem(stateCacheKey());
    if (!raw) return null;
    const snap = JSON.parse(raw);
    if (!snap || !Array.isArray(snap.acts)) return null;
    state.db.acts = snap.acts;
    state.db.classes = Array.isArray(snap.classes) ? snap.classes : [];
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
  state.db.classes = Array.isArray(snap.classes) ? snap.classes : [];
  state.db.regs = Array.isArray(snap.regs) ? snap.regs : [];
  state.db.bl = Array.isArray(snap.bl) ? snap.bl : [];
  state.loadFailed = false;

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