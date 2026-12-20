import { get, run } from '../db/db.js';
import { validationError } from '../lib/errors.js';
import { str, int, bool, hhmmStr, arr } from '../lib/validate.js';
import { hhmmToMinutes } from '../lib/time.js';

export const DEFAULT_SETTINGS = {
  store: {
    name: '爪爪宠物',
    phone: '',
    address: '',
    open_time: '09:00',
    close_time: '20:00',
    receipt_footer: '感谢惠顾，欢迎再次光临！',
    announcement: '',
    map_keyword: '',
  },
  rules: {
    points_per_yuan: 1,
    member_expiry_remind_days: 30,
    vaccine_remind_days: 30,
    appointment_slot_minutes: 30,
    appointment_lead_minutes: 30,
    customer_cancel_hours: 2,
    redeem_code_valid_days: 30,
    member_order_expire_hours: 24,
    default_expiry_remind_days: 30,
    default_low_stock_threshold: 5,
    weekly_closed_days: [],
    appointment_reminders_enabled: true,
    member_order_auto_cancel: true,
    default_groomer_id: null,
    pickup_fee_cents: 1500,
    dropoff_fee_cents: 1500,
    delivery_fee_cents: 800,
    home_boarding_daily_rate_cents: 8000,
    home_boarding_member_discount: true,
  },
  ics: {
    url: 'https://ical.live/api/feed/china-holidays',
    auto_sync: true,
    last_sync_at: null,
    last_status: null,
    last_message: null,
    last_count: 0,
  },
  r2: {
    enabled: false,
    account_id: '',
    bucket: '',
    access_key_id: '',
    secret_access_key: '',
    prefix: 'zhuazhua-backups/',
    last_upload_at: null,
    last_status: null,
    last_error: null,
  },
};

function clone(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

function mergeDefaults(defaults, stored) {
  if (defaults && typeof defaults === 'object' && !Array.isArray(defaults)) {
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) return { ...defaults, ...stored };
    return clone(defaults);
  }
  return stored === undefined || stored === null ? clone(defaults) : stored;
}

export function getSetting(ctx, key) {
  const row = get(ctx, 'SELECT value FROM settings WHERE key = ?', key);
  let stored = null;
  if (row) {
    try {
      stored = JSON.parse(row.value);
    } catch {
      stored = null;
    }
  }
  return mergeDefaults(DEFAULT_SETTINGS[key], stored);
}

export function setSetting(ctx, key, value) {
  run(
    ctx,
    'INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    JSON.stringify(value)
  );
  return value;
}

export function getStore(ctx) {
  return getSetting(ctx, 'store');
}

export function getRules(ctx) {
  return getSetting(ctx, 'rules');
}

export function getIcs(ctx) {
  return getSetting(ctx, 'ics');
}

export function getR2Config(ctx) {
  return getSetting(ctx, 'r2');
}

export function updateStore(ctx, patch = {}) {
  const cur = getStore(ctx);
  const next = { ...cur };
  if (patch.name !== undefined) next.name = str(patch.name, { name: '门店名称', required: true, max: 40 });
  if (patch.phone !== undefined) next.phone = str(patch.phone, { name: '门店电话', max: 30 }) || '';
  if (patch.address !== undefined) next.address = str(patch.address, { name: '门店地址', max: 200 }) || '';
  if (patch.open_time !== undefined) next.open_time = hhmmStr(patch.open_time, { name: '开始营业时间' });
  if (patch.close_time !== undefined) next.close_time = hhmmStr(patch.close_time, { name: '结束营业时间' });
  if (hhmmToMinutes(next.close_time) <= hhmmToMinutes(next.open_time)) {
    throw validationError('结束营业时间必须晚于开始营业时间');
  }
  if (patch.receipt_footer !== undefined) next.receipt_footer = str(patch.receipt_footer, { name: '小票页脚', max: 200 }) || '';
  if (patch.announcement !== undefined) next.announcement = str(patch.announcement, { name: '门店公告', max: 500 }) || '';
  if (patch.map_keyword !== undefined) next.map_keyword = str(patch.map_keyword, { name: '地图搜索关键词', max: 100 }) || '';
  return setSetting(ctx, 'store', next);
}

const RULE_SPECS = {
  points_per_yuan: { name: '每元积分', min: 0, max: 100 },
  member_expiry_remind_days: { name: '会员到期提醒天数', min: 0, max: 365 },
  vaccine_remind_days: { name: '疫苗到期提醒天数', min: 0, max: 365 },
  appointment_slot_minutes: { name: '预约时段粒度（分钟）', min: 10, max: 240 },
  appointment_lead_minutes: { name: '预约提前时间（分钟）', min: 0, max: 1440 },
  customer_cancel_hours: { name: '客户取消预约需提前（小时）', min: 0, max: 168 },
  redeem_code_valid_days: { name: '兑换核销码有效期（天）', min: 1, max: 365 },
  member_order_expire_hours: { name: '会员卡订单自动取消时长（小时）', min: 1, max: 720 },
  default_expiry_remind_days: { name: '默认临期提醒天数', min: 1, max: 365 },
  default_low_stock_threshold: { name: '默认低库存预警值', min: 0, max: 1000 },
  pickup_fee_cents: { name: '上门接宠费（分）', min: 0, max: 1000000 },
  dropoff_fee_cents: { name: '上门送宠费（分）', min: 0, max: 1000000 },
  delivery_fee_cents: { name: '商品配送费（分）', min: 0, max: 1000000 },
  home_boarding_daily_rate_cents: { name: '上门寄养日价（分）', min: 0, max: 10000000 },
};

export function updateRules(ctx, patch = {}) {
  const cur = getRules(ctx);
  const next = { ...cur };
  for (const [key, spec] of Object.entries(RULE_SPECS)) {
    if (patch[key] !== undefined) next[key] = int(patch[key], { name: spec.name, required: true, min: spec.min, max: spec.max });
  }
  if (patch.weekly_closed_days !== undefined) {
    const list = arr(patch.weekly_closed_days, { name: '每周休息日', required: true, max: 7 });
    const cleaned = [...new Set(list.map((d) => int(d, { name: '星期', min: 1, max: 7 })))].sort((a, b) => a - b);
    next.weekly_closed_days = cleaned;
  }
  if (patch.appointment_reminders_enabled !== undefined) next.appointment_reminders_enabled = bool(patch.appointment_reminders_enabled);
  if (patch.member_order_auto_cancel !== undefined) next.member_order_auto_cancel = bool(patch.member_order_auto_cancel);
  if (patch.home_boarding_member_discount !== undefined) next.home_boarding_member_discount = bool(patch.home_boarding_member_discount);
  if (patch.default_groomer_id !== undefined) {
    if (patch.default_groomer_id === null || patch.default_groomer_id === '' || patch.default_groomer_id === 0) {
      next.default_groomer_id = null;
    } else {
      const gid = int(patch.default_groomer_id, { name: '默认美容师', required: true, min: 1 });
      const g = get(ctx, 'SELECT id, active, is_groomer FROM users WHERE id = ?', gid);
      if (!g || !g.active || !g.is_groomer) throw validationError('所选默认美容师不可用');
      next.default_groomer_id = gid;
    }
  }
  return setSetting(ctx, 'rules', next);
}

export function updateIcsSettings(ctx, patch = {}) {
  const cur = getIcs(ctx);
  const next = { ...cur };
  if (patch.url !== undefined) {
    const url = str(patch.url, { name: 'ICS 订阅地址', required: true, max: 500 });
    if (!/^https?:\/\//i.test(url)) throw validationError('ICS 订阅地址需以 http:// 或 https:// 开头');
    next.url = url;
  }
  if (patch.auto_sync !== undefined) next.auto_sync = bool(patch.auto_sync);
  return setSetting(ctx, 'ics', next);
}

export function updateR2Settings(ctx, patch = {}) {
  const cur = getR2Config(ctx);
  const next = { ...cur };
  if (patch.enabled !== undefined) next.enabled = bool(patch.enabled);
  if (patch.account_id !== undefined) next.account_id = str(patch.account_id, { name: 'Account ID', max: 64 }) || '';
  if (patch.bucket !== undefined) next.bucket = str(patch.bucket, { name: 'Bucket 名称', max: 64 }) || '';
  if (patch.access_key_id !== undefined) next.access_key_id = str(patch.access_key_id, { name: 'Access Key ID', max: 128 }) || '';
  if (patch.secret_access_key !== undefined) {
    const s = str(patch.secret_access_key, { name: 'Secret Access Key', max: 256 });
    // 前端回显为掩码时表示不修改
    if (s && s !== '********') next.secret_access_key = s;
  }
  if (patch.prefix !== undefined) {
    let p = str(patch.prefix, { name: '对象前缀', max: 100 }) || '';
    p = p.replace(/^\/+/, '');
    if (p && !p.endsWith('/')) p += '/';
    next.prefix = p;
  }
  return setSetting(ctx, 'r2', next);
}

export function r2PublicView(cfg) {
  return {
    enabled: Boolean(cfg.enabled),
    account_id: cfg.account_id || '',
    bucket: cfg.bucket || '',
    access_key_id: cfg.access_key_id || '',
    has_secret: Boolean(cfg.secret_access_key),
    secret_access_key: cfg.secret_access_key ? '********' : '',
    prefix: cfg.prefix || '',
    last_upload_at: cfg.last_upload_at || null,
    last_status: cfg.last_status || null,
    last_error: cfg.last_error || null,
  };
}
