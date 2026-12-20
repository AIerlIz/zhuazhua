import { all, get, run, insert } from '../db/db.js';
import { int, str, bool } from '../lib/validate.js';

export function notify(ctx, customerId, { type, title, body, refType = null, refId = null, dedupeKey = null }) {
  const now = ctx.now();
  if (dedupeKey) {
    const r = run(
      ctx,
      `INSERT OR IGNORE INTO customer_notifications(customer_id, type, title, body, ref_type, ref_id, dedupe_key, created_at)
       VALUES (?,?,?,?,?,?,?,?)`,
      customerId,
      type,
      title,
      body,
      refType,
      refId,
      dedupeKey,
      now
    );
    if (Number(r.changes) === 0) return null;
    return Number(r.lastInsertRowid);
  }
  return insert(
    ctx,
    `INSERT INTO customer_notifications(customer_id, type, title, body, ref_type, ref_id, dedupe_key, created_at)
     VALUES (?,?,?,?,?,?,?,?)`,
    customerId,
    type,
    title,
    body,
    refType,
    refId,
    null,
    now
  );
}

export function listNotifications(ctx, customerId, { limit = 50, offset = 0, unreadOnly = false } = {}) {
  const lim = int(limit, { name: 'limit', default: 50, min: 1, max: 200 });
  const off = int(offset, { name: 'offset', default: 0, min: 0, max: 100000 });
  const where = unreadOnly ? 'AND read_at IS NULL' : '';
  const total = get(ctx, `SELECT COUNT(*) AS c FROM customer_notifications WHERE customer_id = ? ${where}`, customerId).c;
  const items = all(
    ctx,
    `SELECT * FROM customer_notifications WHERE customer_id = ? ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
    customerId,
    lim,
    off
  );
  const unread = get(ctx, 'SELECT COUNT(*) AS c FROM customer_notifications WHERE customer_id = ? AND read_at IS NULL', customerId).c;
  return { total, unread, items };
}

export function unreadCount(ctx, customerId) {
  return get(ctx, 'SELECT COUNT(*) AS c FROM customer_notifications WHERE customer_id = ? AND read_at IS NULL', customerId).c;
}

export function markRead(ctx, customerId, id) {
  const row = get(ctx, 'SELECT id FROM customer_notifications WHERE id = ? AND customer_id = ?', id, customerId);
  if (!row) return { ok: false };
  run(ctx, 'UPDATE customer_notifications SET read_at = COALESCE(read_at, ?) WHERE id = ?', ctx.now(), id);
  return { ok: true };
}

export function markAllRead(ctx, customerId) {
  run(ctx, 'UPDATE customer_notifications SET read_at = ? WHERE customer_id = ? AND read_at IS NULL', ctx.now(), customerId);
  return { ok: true };
}
