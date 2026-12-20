import { all, insert } from '../db/db.js';

export function audit(ctx, req, action, targetType, targetId, detail) {
  try {
    let actorType = 'system';
    let actorId = null;
    let actorName = null;
    if (req && req.staff) {
      actorType = 'staff';
      actorId = req.staff.id;
      actorName = req.staff.name;
    } else if (req && req.customer) {
      actorType = 'customer';
      actorId = req.customer.id;
      actorName = req.customer.name;
    }
    insert(
      ctx,
      'INSERT INTO audit_logs(actor_type, actor_id, actor_name, action, target_type, target_id, detail, ip, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      actorType,
      actorId,
      actorName,
      action,
      targetType || null,
      targetId || null,
      detail === undefined || detail === null ? null : typeof detail === 'string' ? detail : JSON.stringify(detail),
      req && req.ip ? req.ip : null,
      ctx.now()
    );
  } catch (err) {
    console.error('写审计日志失败:', err);
  }
}

export function listAudit(ctx, { limit = 100, offset = 0, action, from, to } = {}) {
  const where = [];
  const params = [];
  if (action) {
    where.push('action LIKE ?');
    params.push(`${action}%`);
  }
  if (from) {
    where.push('created_at >= ?');
    params.push(`${from} 00:00:00`);
  }
  if (to) {
    where.push('created_at <= ?');
    params.push(`${to} 23:59:59`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = all(ctx, `SELECT COUNT(*) AS c FROM audit_logs ${clause}`, ...params)[0].c;
  const items = all(ctx, `SELECT * FROM audit_logs ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`, ...params, limit, offset);
  return { total, items };
}
