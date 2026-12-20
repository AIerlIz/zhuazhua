// 时间工具：全部按 Asia/Shanghai 墙钟字符串处理，不依赖进程时区。
// 日期：YYYY-MM-DD，日期时间：YYYY-MM-DD HH:mm(:ss)

const TZ = 'Asia/Shanghai';

const partsFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function nowParts(d = new Date()) {
  const out = {};
  for (const p of partsFmt.formatToParts(d)) {
    if (p.type !== 'literal') out[p.type] = p.value;
  }
  return out;
}

export function nowStr(d = new Date()) {
  const p = nowParts(d);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

export function todayStr(d = new Date()) {
  return nowStr(d).slice(0, 10);
}

export function dateOf(ts) {
  return (ts || '').slice(0, 10);
}

export function isValidDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (y < 1900 || y > 2999 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidDateTime(s, withSeconds = false) {
  if (typeof s !== 'string') return false;
  const re = withSeconds ? /^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2}):(\d{2})$/ : /^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})$/;
  const m = re.exec(s);
  if (!m) return false;
  if (!isValidDate(m[1])) return false;
  const hh = Number(m[2]);
  const mm = Number(m[3]);
  const ss = withSeconds ? Number(m[4]) : 0;
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59 && ss >= 0 && ss <= 59;
}

function parseYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fmtUtcDate(dt) {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr, n) {
  const dt = parseYmd(dateStr);
  dt.setUTCDate(dt.getUTCDate() + n);
  return fmtUtcDate(dt);
}

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addMonths(dateStr, months) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const nd = Math.min(d, daysInMonth(ny, nm));
  return `${ny}-${String(nm).padStart(2, '0')}-${String(nd).padStart(2, '0')}`;
}

// b - a，单位：天
export function diffDays(a, b) {
  const da = parseYmd(a);
  const db = parseYmd(b);
  return Math.round((db.getTime() - da.getTime()) / 86400000);
}

// ISO 星期：周一=1 … 周日=7
export function isoWeekday(dateStr) {
  const wd = parseYmd(dateStr).getUTCDay(); // 0=Sun..6=Sat
  return wd === 0 ? 7 : wd;
}

const WEEKDAY_NAMES = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
export function weekdayName(dateStr) {
  return WEEKDAY_NAMES[isoWeekday(dateStr)];
}

export function isWeekend(dateStr) {
  const w = isoWeekday(dateStr);
  return w === 6 || w === 7;
}

function dtToUtcMillis(dtStr) {
  const norm = dtStr.length === 16 ? `${dtStr}:00` : dtStr;
  const [datePart, timePart] = norm.split(' ');
  const [y, m, d] = datePart.split('-').map(Number);
  const [hh, mm, ss] = timePart.split(':').map(Number);
  return Date.UTC(y, m - 1, d, hh, mm, ss);
}

function utcMillisToDt(ms, withSeconds = true) {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  const hh = String(dt.getUTCHours()).padStart(2, '0');
  const mi = String(dt.getUTCMinutes()).padStart(2, '0');
  const ss = String(dt.getUTCSeconds()).padStart(2, '0');
  return withSeconds ? `${y}-${mo}-${d} ${hh}:${mi}:${ss}` : `${y}-${mo}-${d} ${hh}:${mi}`;
}

export function addMinutes(dtStr, minutes) {
  const withSeconds = (dtStr || '').length > 16;
  return utcMillisToDt(dtToUtcMillis(dtStr) + minutes * 60000, withSeconds);
}

export function addHours(dtStr, hours) {
  return addMinutes(dtStr, hours * 60);
}

export function addDaysToDateTime(dtStr, days) {
  return addMinutes(dtStr, days * 1440);
}

// 分钟差：b - a
export function diffMinutes(a, b) {
  return Math.round((dtToUtcMillis(b) - dtToUtcMillis(a)) / 60000);
}

// "HH:mm" -> 分钟数
export function hhmmToMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToHhmm(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function startOfDay(dateStr) {
  return `${dateStr} 00:00:00`;
}

export function endOfDay(dateStr) {
  return `${dateStr} 23:59:59`;
}

export function timeOf(dtStr) {
  return (dtStr || '').slice(11, 16);
}
