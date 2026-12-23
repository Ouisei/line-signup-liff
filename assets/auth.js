import { CONFIG, state } from './config.js';
import { toast } from './ui.js';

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
  } catch (_) {
    return { mode: 'fallback' };
  }
}

export function ensureAdminAuth() {
  if (sessionStorage.getItem(CONFIG.ADMIN_AUTH_KEY) === '1') return true;
  const pwd = prompt('请输入管理员密码（演示：admin）');
  if (pwd !== CONFIG.ADMIN_PASSWORD) {
    toast('密码错误或已取消', true);
    return false;
  }
  sessionStorage.setItem(CONFIG.ADMIN_AUTH_KEY, '1');
  return true;
}