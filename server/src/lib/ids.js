import { get, run } from '../db/db.js';

// 每日流水号：前缀 + YYYYMMDD + '-' + 3 位序号。必须在事务内调用。
export function nextDailyNo(ctx, prefix, dateStr) {
  const d = String(dateStr).slice(0, 10).replace(/-/g, '');
  const name = `no:${prefix}:${d}`;
  const row = get(ctx, 'SELECT value FROM counters WHERE name = ?', name);
  let n;
  if (row) {
    n = Number(row.value) + 1;
    run(ctx, 'UPDATE counters SET value = ? WHERE name = ?', n, name);
  } else {
    n = 1;
    run(ctx, 'INSERT INTO counters(name, value) VALUES (?, ?)', name, 1);
  }
  return `${prefix}${d}-${String(n).padStart(3, '0')}`;
}

export function memberNo(id) {
  return `M${String(id).padStart(4, '0')}`;
}
