import { addDays, diffDays, isValidDate } from './time.js';

// ICS 日历解析（中国节假日订阅）：只读取日期、摘要，展开多日事件。

export function unfoldIcs(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  for (const line of lines) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && out.length > 0) {
      out[out.length - 1] += line.slice(1);
    } else {
      out.push(line);
    }
  }
  return out;
}

function unescapeText(v) {
  return String(v)
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

function pickDate(value) {
  const m = /(\d{4})(\d{2})(\d{2})/.exec(value || '');
  if (!m) return null;
  const s = `${m[1]}-${m[2]}-${m[3]}`;
  return isValidDate(s) ? s : null;
}

export function parseIcsEvents(text) {
  const lines = unfoldIcs(text);
  const events = [];
  let cur = null;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === 'BEGIN:VEVENT') {
      cur = {};
      continue;
    }
    if (trimmed === 'END:VEVENT') {
      if (cur && cur.startRaw) events.push(cur);
      cur = null;
      continue;
    }
    if (!cur) continue;
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const keyPart = line.slice(0, idx);
    const key = keyPart.split(';')[0].toUpperCase();
    const value = line.slice(idx + 1).trim();
    if (key === 'DTSTART') cur.startRaw = value;
    else if (key === 'DTEND') cur.endRaw = value;
    else if (key === 'SUMMARY') cur.summary = unescapeText(value);
  }

  const out = [];
  for (const e of events) {
    const start = pickDate(e.startRaw);
    if (!start) continue;
    let end = e.endRaw ? pickDate(e.endRaw) : null;
    // 日期型 DTEND 为“不含”的结束日期；时间型 DTEND 若落在同日则按 1 天处理
    if (!end) end = addDays(start, 1);
    let span = diffDays(start, end);
    if (span <= 0) {
      end = addDays(start, 1);
      span = 1;
    }
    if (span > 60) span = 60;
    out.push({ start, end, span, summary: e.summary || '' });
  }
  return out;
}

export function classifySummary(summary) {
  // 含“补班/上班”视为工作日（调休补班），其余视为节假日
  return /补班|上班/.test(summary || '') ? 'workday' : 'holiday';
}

// 返回 { days: Map<date, {day_type, name}>, eventCount }
export function parseHolidayIcs(text) {
  const events = parseIcsEvents(text);
  const days = new Map();
  for (const e of events) {
    const dayType = classifySummary(e.summary);
    const name = (e.summary || '').split(/[\s（(【\[]/)[0].trim().slice(0, 40) || (dayType === 'workday' ? '补班' : '节假日');
    for (let i = 0; i < e.span; i++) {
      const d = addDays(e.start, i);
      const prev = days.get(d);
      // 同一天既有放假又有补班时，补班优先
      if (!prev || dayType === 'workday') {
        days.set(d, { day_type: dayType, name });
      }
    }
  }
  return { days, eventCount: events.length };
}

export async function fetchIcsText(url, timeoutMs = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'zhuazhua-pet-shop/1.0', Accept: 'text/calendar, */*' },
    });
    if (!resp.ok) throw new Error(`订阅地址返回 HTTP ${resp.status}`);
    const text = await resp.text();
    if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('订阅内容不是有效的 ICS 日历');
    return text;
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error('订阅地址请求超时');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
