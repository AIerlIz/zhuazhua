import { all, get, run, tx } from '../db/db.js';
import { AppError, validationError } from '../lib/errors.js';
import { str, oneOf, hhmmStr, flag, dateStr } from '../lib/validate.js';
import { isWeekend, isoWeekday, hhmmToMinutes, addDays, isValidDate } from '../lib/time.js';
import { fetchIcsText, parseHolidayIcs } from '../lib/holidays.js';
import { getIcs, setSetting, updateIcsSettings, getStore, getRules } from './settings.js';
import { audit } from './audit.js';

// ---- 判定某天是工作日还是节假日：手动覆盖 > ICS 覆盖 > 默认（周六日为节假日） ----
export function dayInfo(ctx, date) {
  const row = get(ctx, 'SELECT * FROM calendar_overrides WHERE date = ?', date);
  if (row) return { date, day_type: row.day_type, name: row.name || '', source: row.source };
  return { date, day_type: isWeekend(date) ? 'holiday' : 'workday', name: isWeekend(date) ? '周末' : '', source: 'default' };
}

export function dayTypeForDate(ctx, date) {
  return dayInfo(ctx, date).day_type;
}

export function listCalendarMonth(ctx, year, month) {
  const y = String(year);
  const m = String(month).padStart(2, '0');
  const from = `${y}-${m}-01`;
  const lastDay = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
  const to = `${y}-${m}-${String(lastDay).padStart(2, '0')}`;
  const overrides = all(ctx, 'SELECT * FROM calendar_overrides WHERE date >= ? AND date <= ? ORDER BY date', from, to);
  const specials = all(ctx, 'SELECT * FROM special_hours WHERE date >= ? AND date <= ? ORDER BY date', from, to);
  const days = [];
  for (let d = 1; d <= lastDay; d++) {
    const date = `${y}-${m}-${String(d).padStart(2, '0')}`;
    const info = dayInfo(ctx, date);
    days.push({ ...info, weekday: isoWeekday(date) });
  }
  return { year: Number(year), month: Number(month), days, overrides, special_hours: specials, rules: getRules(ctx), ics: getIcs(ctx) };
}

export function listOverrides(ctx, { from, to } = {}) {
  if (from && to) {
    return all(ctx, 'SELECT * FROM calendar_overrides WHERE date >= ? AND date <= ? ORDER BY date', from, to);
  }
  return all(ctx, 'SELECT * FROM calendar_overrides ORDER BY date');
}

export function setOverride(ctx, req, data = {}) {
  const date = dateStr(data.date, { name: '日期' });
  const day_type = oneOf(data.day_type, ['holiday', 'workday'], { name: '日期类型' });
  const name = str(data.name, { name: '名称', max: 40 }) || (day_type === 'holiday' ? '节假日' : '工作日');
  tx(ctx, () => {
    run(
      ctx,
      `INSERT INTO calendar_overrides(date, day_type, name, source, updated_at) VALUES (?,?,?,?,?)
       ON CONFLICT(date) DO UPDATE SET day_type = excluded.day_type, name = excluded.name, source = 'manual', updated_at = excluded.updated_at`,
      date,
      day_type,
      name,
      'manual',
      ctx.now()
    );
    audit(ctx, req, 'calendar.override_set', 'calendar', null, { date, day_type, name });
  });
  return get(ctx, 'SELECT * FROM calendar_overrides WHERE date = ?', date);
}

export function deleteOverride(ctx, req, date) {
  if (!isValidDate(String(date))) throw validationError('日期格式不正确');
  const row = get(ctx, 'SELECT * FROM calendar_overrides WHERE date = ?', date);
  if (!row) return { ok: true };
  tx(ctx, () => {
    run(ctx, 'DELETE FROM calendar_overrides WHERE date = ?', date);
    audit(ctx, req, 'calendar.override_delete', 'calendar', null, { date, source: row.source });
  });
  return { ok: true };
}

// 同步 ICS 订阅：替换所有 source='ics' 的行，手动覆盖（manual）保留且优先
export async function syncIcs(ctx, req, { url } = {}) {
  if (url !== undefined && url !== '') {
    updateIcsSettings(ctx, { url });
  }
  const ics = getIcs(ctx);
  const attemptedAt = ctx.now();
  try {
    const text = await fetchIcsText(ics.url);
    const { days, eventCount } = parseHolidayIcs(text);
    if (eventCount === 0 || days.size === 0) throw new Error('订阅内容中没有可识别的节假日事件');
    const now = ctx.now();
    tx(ctx, () => {
      run(ctx, "DELETE FROM calendar_overrides WHERE source = 'ics'");
      for (const [date, info] of days) {
        run(
          ctx,
          "INSERT OR IGNORE INTO calendar_overrides(date, day_type, name, source, updated_at) VALUES (?,?,?,?,?)",
          date,
          info.day_type,
          info.name,
          'ics',
          now
        );
      }
      audit(ctx, req, 'calendar.ics_sync', 'calendar', null, { events: eventCount, days: days.size });
    });
    const fresh = getIcs(ctx);
    setSetting(ctx, 'ics', {
      ...fresh,
      last_sync_at: now,
      last_status: 'ok',
      last_message: `同步成功：${eventCount} 个事件，覆盖 ${days.size} 天`,
      last_count: days.size,
    });
    return { ok: true, event_count: eventCount, day_count: days.size, synced_at: now };
  } catch (err) {
    const fresh = getIcs(ctx);
    setSetting(ctx, 'ics', {
      ...fresh,
      last_sync_at: attemptedAt,
      last_status: 'error',
      last_message: err.message || '同步失败',
    });
    audit(ctx, req, 'calendar.ics_sync_failed', 'calendar', null, { message: err.message });
    throw new AppError(502, 'ICS_SYNC_FAILED', `节假日订阅同步失败：${err.message || '未知错误'}`);
  }
}

// ---- 特殊营业时间 ----
export function listSpecialHours(ctx, { from, to } = {}) {
  if (from && to) return all(ctx, 'SELECT * FROM special_hours WHERE date >= ? AND date <= ? ORDER BY date', from, to);
  return all(ctx, 'SELECT * FROM special_hours ORDER BY date');
}

export function setSpecialHours(ctx, req, data = {}) {
  const date = dateStr(data.date, { name: '日期' });
  const closed = flag(data.closed, 0);
  let open_time = null;
  let close_time = null;
  if (!closed) {
    open_time = hhmmStr(data.open_time, { name: '开始营业时间' });
    close_time = hhmmStr(data.close_time, { name: '结束营业时间' });
    if (hhmmToMinutes(close_time) <= hhmmToMinutes(open_time)) throw validationError('结束营业时间必须晚于开始营业时间');
  }
  const note = str(data.note, { name: '说明', max: 100 }) || null;
  tx(ctx, () => {
    run(
      ctx,
      `INSERT INTO special_hours(date, closed, open_time, close_time, note, updated_at) VALUES (?,?,?,?,?,?)
       ON CONFLICT(date) DO UPDATE SET closed = excluded.closed, open_time = excluded.open_time, close_time = excluded.close_time, note = excluded.note, updated_at = excluded.updated_at`,
      date,
      closed,
      open_time,
      close_time,
      note,
      ctx.now()
    );
    audit(ctx, req, 'calendar.special_hours_set', 'calendar', null, { date, closed, open_time, close_time, note });
  });
  return get(ctx, 'SELECT * FROM special_hours WHERE date = ?', date);
}

export function deleteSpecialHours(ctx, req, date) {
  if (!isValidDate(String(date))) throw validationError('日期格式不正确');
  tx(ctx, () => {
    run(ctx, 'DELETE FROM special_hours WHERE date = ?', date);
    audit(ctx, req, 'calendar.special_hours_delete', 'calendar', null, { date });
  });
  return { ok: true };
}

// 某天的营业时间：特殊营业时间 > 每周休息日 > 门店默认
export function businessHoursForDate(ctx, date) {
  const store = getStore(ctx);
  const rules = getRules(ctx);
  const special = get(ctx, 'SELECT * FROM special_hours WHERE date = ?', date);
  const defaultHours = { open_time: store.open_time, close_time: store.close_time };
  if (special) {
    if (special.closed) return { date, closed: true, reason: special.note || '特殊休业', note: special.note || '', open_time: null, close_time: null, source: 'special' };
    return { date, closed: false, open_time: special.open_time, close_time: special.close_time, note: special.note || '', source: 'special', default_open_time: defaultHours.open_time, default_close_time: defaultHours.close_time };
  }
  const wd = isoWeekday(date);
  if ((rules.weekly_closed_days || []).includes(wd)) {
    return { date, closed: true, reason: '每周休息日', note: '', open_time: null, close_time: null, source: 'weekly' };
  }
  return { date, closed: false, ...defaultHours, note: '', source: 'default' };
}

export { addDays };
