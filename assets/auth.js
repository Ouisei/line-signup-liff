import { CONFIG } from './config.js?v=20261227p';
import { toast } from './ui.js?v=20261230clock3';
import { t } from './i18n.js?v=20261230clock3';

export async function liffAutoLogin() {
  if (!CONFIG.LIFF_ID || !window.liff) return { mode: 'fallback' };
  try {
    await liff.init({ liffId: CONFIG.LIFF_ID });
    if (!liff.isLoggedIn()) {
      liff.login({ redirectUri: window.location.href });
      return { mode: 'redirecting' };
    }
    const profile = await liff.getProfile();
    return {
      mode: 'liff',
      userId: profile.userId,
      displayName: profile.displayName || ''
    };
  } catch {
    return { mode: 'fallback' };
  }
}

export function ensureAdminAuth() {
  if (sessionStorage.getItem(CONFIG.ADMIN_AUTH_KEY) === '1') return true;
  const pwd = prompt(t('admin.auth.prompt'));
  if (pwd !== CONFIG.ADMIN_PASSWORD) {
    toast(t('admin.auth.failedToast'), true);
    return false;
  }
  sessionStorage.setItem(CONFIG.ADMIN_AUTH_KEY, '1');
  return true;
}