export const CONFIG = {
  ADMIN_PASSWORD: 'admin',
  API_KEY: 'signup_bot_api_url',
  USER_KEY: 'signup_bot_current_user',
  NAME_KEY: 'signup_bot_current_name',
  ADMIN_AUTH_KEY: 'adminAuth',
  LIFF_ID: '2013327202-nWirKp67',
  SEATED: ['RESERVED', 'CONFIRMED', 'PENDING_CONTACT'],
  ACTIVE: ['RESERVED', 'CONFIRMED', 'PENDING_CONTACT', 'WAITLIST'],
  STATUS_CN: {
    RESERVED: '管理员预留',
    CONFIRMED: '已确认参加',
    PENDING_CONTACT: '无法联系待确认',
    WAITLIST: '候补',
    CANCELLED: '已取消'
  }
};

export const state = {
  apiUrl: localStorage.getItem(CONFIG.API_KEY) || '',
  currentUser: localStorage.getItem(CONFIG.USER_KEY) || 'U1',
  currentName: localStorage.getItem('signup_bot_current_name') || '',
  authMode: 'manual',
  loadFailed: false,
  db: { acts: [], regs: [], bl: [], now: '' }
};