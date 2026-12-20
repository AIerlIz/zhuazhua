import { all, get, run, insert } from '../db/db.js';
import { notFound } from '../lib/errors.js';

// 积分变动统一入口：余额允许为负；流水记录变动后余额。调用方负责事务。
export function pointsChange(ctx, customerId, delta, { type, refType = null, refId = null, note = null, createdBy = null }) {
  const c = get(ctx, 'SELECT id, points_balance FROM customers WHERE id = ?', customerId);
  if (!c) throw notFound('客户不存在');
  const balance = Number(c.points_balance) + delta;
  run(ctx, 'UPDATE customers SET points_balance = ?, updated_at = ? WHERE id = ?', balance, ctx.now(), customerId);
  const id = insert(
    ctx,
    'INSERT INTO points_ledger(customer_id, delta, balance_after, type, ref_type, ref_id, note, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    customerId,
    delta,
    balance,
    type,
    refType,
    refId,
    note,
    createdBy,
    ctx.now()
  );
  return { id, balance };
}

export function listLedger(ctx, customerId, { limit = 50, offset = 0 } = {}) {
  const total = get(ctx, 'SELECT COUNT(*) AS c FROM points_ledger WHERE customer_id = ?', customerId).c;
  const items = all(ctx, 'SELECT * FROM points_ledger WHERE customer_id = ? ORDER BY id DESC LIMIT ? OFFSET ?', customerId, limit, offset);
  return { total, items };
}
