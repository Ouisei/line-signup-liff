import { state } from './config.js?v=20261227p';
import { escapeHtml } from './format.js?v=20261230aa';
import { api } from './api.js?v=20261230aa';
import { getActivityPhase } from './activity.js?v=20261230aa';
import { isDemoEnabled } from './demo.js?v=20261230aa';
import { applyServerState } from './sync.js?v=20261230aa';
import { t } from './i18n.js?v=20261230aa';
import { toast, updateHeaderCountdown } from './ui.js?v=20261230aa';

let selectedClassId = '';
let admin = false;
let onChange = () => {};
let pending = false;

function sortedClasses() {
  return [...(state.db.classes || [])].sort((a, b) => a.sortOrder - b.sortOrder);
}

function enableClassTabDrag(container) {
  let gesture = null;
  let suppressClick = false;

  const finish = event => {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    if (event.type === 'pointerup' && gesture.dragging) {
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0);
    }
    gesture = null;
    container.classList.remove('is-dragging');
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
  };
  const move = event => {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const distance = event.clientX - gesture.startX;
    if (!gesture.dragging && Math.abs(distance) > 5) {
      gesture.dragging = true;
      container.classList.add('is-dragging');
      container.setPointerCapture(event.pointerId);
    }
    if (gesture.dragging) {
      event.preventDefault();
      container.scrollLeft = gesture.startScroll - distance;
    }
  };
  container.addEventListener('pointerdown', event => {
    if (gesture || event.pointerType !== 'mouse' || event.button !== 0 ||
        container.scrollWidth <= container.clientWidth) return;
    suppressClick = false;
    gesture = { pointerId: event.pointerId, startX: event.clientX, startScroll: container.scrollLeft, dragging: false };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  });
  container.addEventListener('lostpointercapture', finish);
  container.addEventListener('click', event => {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
}

export function initClassTabs(options) {
  admin = options.admin;
  onChange = options.onChange;
}

export function getSelectedClass() {
  return (state.db.classes || []).find(item => item.classId === selectedClassId) || null;
}

export function getSelectedClassId() {
  return selectedClassId;
}

export function renderClassTabs() {
  const host = document.getElementById('classNav');
  if (!host) return;
  const scrollLeft = host.querySelector('.class-tabs')?.scrollLeft || 0;
  const classes = sortedClasses();
  const previous = selectedClassId;
  if (!classes.some(item => item.classId === selectedClassId)) {
    selectedClassId = classes[0]?.classId || '';
  }
  state.currentClassId = selectedClassId;
  host.innerHTML = `${classes.length ? `<div class="class-tabs${admin ? '' : ' stub-tabs'}" role="tablist" aria-label="${escapeHtml(t('class.tabs'))}">
    ${classes.map(item => `<button type="button" class="class-tab${admin ? '' : ' stub-tab'}" role="tab" data-class-id="${escapeHtml(item.classId)}" aria-selected="${item.classId === selectedClassId}" aria-controls="app" tabindex="${item.classId === selectedClassId ? '0' : '-1'}">${escapeHtml(item.name)}</button>`).join('')}
  </div>` : ''}`;

  if (admin) {
    const addHost = document.getElementById('classAddHost');
    addHost.innerHTML = `<button type="button" class="class-add" aria-label="${escapeHtml(t('class.add'))}">+</button>`;
    addHost.querySelector('.class-add').addEventListener('click', () => openClassDialog(null));
  }

  const tabList = host.querySelector('.class-tabs');
  if (tabList) {
    tabList.scrollLeft = scrollLeft;
    enableClassTabDrag(tabList);
  }
  const tabs = [...host.querySelectorAll('[data-class-id]')];
  const select = async tab => {
    if (pending || tab.dataset.classId === selectedClassId) return;
    selectedClassId = tab.dataset.classId;
    state.currentClassId = selectedClassId;
    await onChange();
    const active = [...host.querySelectorAll('[data-class-id]')].find(item => item.dataset.classId === selectedClassId);
    active?.focus({ preventScroll: true });
    active?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    });
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => {
      if (tab.dataset.classId === selectedClassId) {
        if (admin) openClassDialog(getSelectedClass());
      } else {
        select(tab);
      }
    });
    tab.addEventListener('keydown', event => {
      let next = index;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      else return;
      event.preventDefault();
      select(tabs[next]);
    });
  });
  updateHeaderCountdown();
  return Boolean(previous && previous !== selectedClassId);
}

export function closeClassDialog() {
  const dialog = document.getElementById('classDialog');
  if (dialog && !pending) {
    dialog.close();
    dialog.remove();
  }
}

function openClassDialog(item) {
  if (pending) return;
  closeClassDialog();
  const dialog = document.createElement('dialog');
  dialog.id = 'classDialog';
  dialog.className = 'class-dialog';
  const title = t(item ? 'class.edit' : 'class.create');
  dialog.innerHTML = `<form id="classForm">
    <h3 id="classDialogTitle">${escapeHtml(title)}</h3>
    <div class="edit-field">
      <label for="className">${escapeHtml(t('class.name'))}</label>
      <input id="className" maxlength="30" required value="${escapeHtml(item?.name || '')}">
    </div>
    ${item ? `<div class="edit-field"><label>${escapeHtml(t('class.id'))}</label><div class="edit-readonly class-id">${escapeHtml(item.classId)}</div></div>` : ''}
    <label class="class-switch"><span>${escapeHtml(t('class.minimum'))}</span><input id="classMinimum" type="checkbox" role="switch" ${!item || item.minHeadcountEnabled ? 'checked' : ''}><span class="class-switch-track" aria-hidden="true"></span></label>
    <label class="class-switch"><span>${escapeHtml(t('class.blacklist'))}</span><input id="classBlacklist" type="checkbox" role="switch" ${!item || item.blacklistEnabled ? 'checked' : ''}><span class="class-switch-track" aria-hidden="true"></span></label>
    ${isDemoEnabled() ? '' : `<div class="edit-field"><label for="classPassword">${escapeHtml(t('class.password'))}</label><input id="classPassword" type="password" autocomplete="current-password" required><p class="hint">${escapeHtml(t('class.passwordHint'))}</p></div>`}
    <p id="classError" class="class-error" role="alert" hidden></p>
    <div id="classDeleteConfirm" class="class-delete-confirm" hidden>
      <p id="classDeleteMessage"></p>
      <div class="class-dialog-actions">
        <button type="button" class="btn" id="classDeleteBack">${escapeHtml(t('common.cancel'))}</button>
        <button type="button" class="btn danger" id="classDeleteConfirmButton">${escapeHtml(t('common.delete'))}</button>
      </div>
    </div>
    <div class="class-dialog-actions">
      <button type="button" class="btn" id="classCancel">${escapeHtml(t('common.cancel'))}</button>
      ${item ? `<button type="button" class="btn btn-cancel" id="classDelete">${escapeHtml(t('class.delete'))}</button>` : ''}
      <button type="submit" class="btn primary">${escapeHtml(t('class.save'))}</button>
    </div>
  </form>`;
  dialog.setAttribute('aria-labelledby', 'classDialogTitle');
  document.body.appendChild(dialog);
  dialog.showModal();
  dialog.querySelector('#className').focus();
  dialog.addEventListener('cancel', event => { if (pending) event.preventDefault(); });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.querySelector('#classCancel').addEventListener('click', closeClassDialog);

  const form = dialog.querySelector('#classForm');
  const error = dialog.querySelector('#classError');
  const confirmation = dialog.querySelector('#classDeleteConfirm');
  const setError = text => {
    error.textContent = text;
    error.hidden = !text;
  };
  const submit = async action => {
    if (pending) return;
    const password = dialog.querySelector('#classPassword');
    if (password && !password.reportValidity()) return;
    if (password) {
      try {
        if (new URL(state.apiUrl).protocol !== 'https:') throw new Error('HTTPS required');
      } catch {
        setError(t('class.error.CLASS_HTTPS'));
        return;
      }
    }
    const payload = {
      classId: item?.classId,
      expectedUpdatedAt: item?.updatedAt,
      adminPassword: password?.value || ''
    };
    if (action !== 'deleteClass') {
      const name = dialog.querySelector('#className');
      if (!name.reportValidity()) return;
      payload.name = name.value.trim();
      payload.minHeadcountEnabled = dialog.querySelector('#classMinimum').checked;
      payload.blacklistEnabled = dialog.querySelector('#classBlacklist').checked;
    }
    pending = true;
    document.getElementById('classNav').inert = true;
    document.getElementById('classAddHost').inert = true;
    form.querySelectorAll('button, input').forEach(element => { element.disabled = true; });
    setError('');
    try {
      const result = await api(action, payload);
      if (!result.ok) {
        setError(result.code ? t(`class.error.${result.code}`) : `${t('class.error.GENERIC')}${result.msg ? ` ${result.msg}` : ''}`);
        return;
      }
      const snap = result.data?.state;
      if (!Array.isArray(snap?.classes) || (action !== 'deleteClass' && !snap.classes.some(cls => cls.classId === result.data.classId)) || !applyServerState(result)) {
        setError(t('class.error.CLASS_RESPONSE'));
        return;
      }
      selectedClassId = action === 'deleteClass' ? '' : result.data.classId;
      pending = false;
      closeClassDialog();
      await onChange();
      toast(t(action === 'deleteClass' ? 'class.deleted' : 'class.saved'));
    } finally {
      pending = false;
      document.getElementById('classNav').inert = false;
      document.getElementById('classAddHost').inert = false;
      if (dialog.isConnected) form.querySelectorAll('button, input').forEach(element => { element.disabled = false; });
    }
  };
  form.addEventListener('submit', event => {
    event.preventDefault();
    submit(item ? 'updateClass' : 'createClass');
  });
  dialog.querySelector('#classDelete')?.addEventListener('click', () => {
    const count = state.db.acts.filter(act => act.classId === item.classId && !['ENDED', 'ABORTED'].includes(getActivityPhase(act))).length;
    confirmation.hidden = false;
    confirmation.dataset.blocked = String(count > 0);
    dialog.querySelector('#classDeleteMessage').textContent = count
      ? t('class.deleteBlocked', { count })
      : t('class.deleteConfirm');
    dialog.querySelector('#classDeleteConfirmButton').focus();
  });
  dialog.querySelector('#classDeleteBack').addEventListener('click', () => { confirmation.hidden = true; });
  dialog.querySelector('#classDeleteConfirmButton').addEventListener('click', () => {
    if (confirmation.dataset.blocked === 'true') {
      confirmation.hidden = true;
      setError(t('class.error.CLASS_ACTIVE'));
      return;
    }
    submit('deleteClass');
  });
}
