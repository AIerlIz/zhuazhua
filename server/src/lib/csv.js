// CSV 生成（UTF-8 BOM，Excel 直接打开不乱码）
export function toCsv(headers, rows) {
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = headers.map((h) => esc(typeof h === 'string' ? h : h.label)).join(',');
  const lines = [head];
  for (const row of rows) {
    lines.push(
      headers
        .map((h) => {
          const key = typeof h === 'string' ? h : h.key;
          return esc(typeof key === 'function' ? key(row) : row[key]);
        })
        .join(',')
    );
  }
  return '﻿' + lines.join('\r\n') + '\r\n';
}
