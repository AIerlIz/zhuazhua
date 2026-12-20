import { all, get, run, insert, tx } from '../db/db.js';
import { conflict, notFound, validationError } from '../lib/errors.js';
import { int, str } from '../lib/validate.js';
import { randomCode } from '../lib/auth.js';
import { addHours } from '../lib/time.js';
import { getRules } from './settings.js';
import { pointsChange } from './points.js';
import { audit } from './audit.js';
import { notify } from './notifications.js';

function generateUniqueCode(ctx) {
  for (let i = 0; i < 20; i++) {
    const code = randomCode(8);
    if (!get(ctx, 'SELECT id FROM redemptions WHERE code = ?', code)) return code;
  }
  throw new Error('生成核销码失败');
}

function decorate(ctx, r) {
  const now = ctx.now();
  let state = r.status;
  if (r.status === 'pending' && r.expires_at && r.expires_at <= now) state = 'expired';
  return { ...r, state };
}

function getDetail(ctx, id) {
  const r = get(
    ctx,
    `SELECT r.*, c.name AS customer_name, c.phone AS customer_phone, u.name AS verifier_name
       FROM redemptions r JOIN customers c ON c.id = r.customer_id LEFT JOIN users u ON u.id = r.redeemed_by WHERE r.id = ?`,
    id
  );
  if (!r) throw notFound('兑换记录不存在');
  return decorate(ctx, r);
}

// ---- 线上兑换（客户 PWA）：立即扣积分、扣库存，生成核销码，待门店核销 ----
export function redeemOnline(ctx, req, body = {}) {
  const customerId = req.customer.id;
  const rewardId = int(body.reward_id, { name: '兑换项目', required: true, min: 1 });
  const rules = getRules(ctx);

  const id = tx(ctx, () => {
    const reward = get(ctx, 'SELECT * FROM rewards WHERE id = ?', rewardId);
    if (!reward || !reward.active) throw conflict('该兑换项目不存在或已下架', 'ITEM_UNAVAILABLE');
    const c = get(ctx, 'SELECT * FROM customers WHERE id = ?', customerId);
    if (Number(c.points_balance) < Number(reward.points_cost)) {
      throw conflict(`积分不足（当前 ${c.points_balance} 分，需要 ${reward.points_cost} 分）`, 'INSUFFICIENT_POINTS');
    }
    if (reward.stock !== null) {
      const r = run(ctx, 'UPDATE rewards SET stock = stock - 1 WHERE id = ? AND stock IS NOT NULL AND stock >= 1', rewardId);
      if (Number(r.changes) === 0) throw conflict('该礼品已兑完，库存不足', 'REWARD_OUT_OF_STOCK');
    }
    const now = ctx.now();
    const code = generateUniqueCode(ctx);
    const expiresAt = addHours(now, 24 * rules.redeem_code_valid_days);
    const newId = insert(
      ctx,
      `INSERT INTO redemptions(customer_id, reward_id, reward_name, reward_type, points_cost, qty, code, status, source, expires_at, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      customerId,
      reward.id,
      reward.name,
      reward.type,
      reward.points_cost,
      1,
      code,
      'pending',
      'pwa',
      expiresAt,
      now
    );
    pointsChange(ctx, customerId, -Number(reward.points_cost), {
      type: 'redeem',
      refType: 'redemption',
      refId: newId,
      note: `线上兑换「${reward.name}」`,
    });
    audit(ctx, req, 'redemption.create', 'redemption', newId, { reward: reward.name, points_cost: reward.points_cost, code });
    return newId;
  });
  return getDetail(ctx, id);
}

export function listCustomerRedemptions(ctx, customerId) {
  return all(ctx, 'SELECT * FROM redemptions WHERE customer_id = ? ORDER BY id DESC LIMIT 100', customerId).map((r) => decorate(ctx, r));
}

export function listStaffRedemptions(ctx, { status = '', q = '' } = {}) {
  const where = [];
  const params = [];
  if (status) {
    where.push('r.status = ?');
    params.push(status);
  }
  if (q) {
    where.push('(r.code LIKE ? OR r.reward_name LIKE ? OR c.name LIKE ? OR c.phone LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = all(
    ctx,
    `SELECT r.*, c.name AS customer_name, c.phone AS customer_phone, u.name AS verifier_name
       FROM redemptions r JOIN customers c ON c.id = r.customer_id LEFT JOIN users u ON u.id = r.redeemed_by
       ${clause} ORDER BY r.id DESC LIMIT 300`,
    ...params
  );
  return rows.map((r) => decorate(ctx, r));
}

// 退回积分与库存（取消 / 过期共用）。须在事务内调用。
function refundRedemption(ctx, redemption, opts) {
  const now = ctx.now();
  run(ctx, 'UPDATE redemptions SET status = ?, cancelled_at = ? WHERE id = ? AND status = ?', opts.status, now, redemption.id, 'pending');
  if (redemption.reward_id) {
    run(ctx, 'UPDATE rewards SET stock = stock + ? WHERE id = ? AND stock IS NOT NULL', redemption.qty, redemption.reward_id);
  }
  pointsChange(ctx, redemption.customer_id, Number(redemption.points_cost), {
    type: opts.pointsType,
    refType: 'redemption',
    refId: redemption.id,
    note: opts.pointsNote,
  });
  if (opts.notifyCustomer !== false) {
    notify(ctx, redemption.customer_id, {
      type: 'redemption',
      title: opts.title,
      body: `${opts.body}（${redemption.reward_name}，已退回 ${redemption.points_cost} 积分）`,
      refType: 'redemption',
      refId: redemption.id,
      dedupeKey: opts.dedupeKey ? opts.dedupeKey(redemption) : null,
    });
  }
}

function autoExpireIfNeeded(ctx, r) {
  const now = ctx.now();
  if (r.status === 'pending' && r.expires_at && r.expires_at <= now) {
    tx(ctx, () => {
      refundRedemption(ctx, r, {
        status: 'expired',
        pointsType: 'redeem_expire',
        pointsNote: `核销码过期退回积分（${r.reward_name}）`,
        title: '兑换核销码已过期',
        body: `您的兑换「${r.reward_name}」核销码已过期，积分已自动退回。`,
        dedupeKey: (x) => `redeem-expire:${x.id}`,
      });
    });
    return true;
  }
  return false;
}

// 门店核销（凭核销码）
export function verifyRedemption(ctx, req, body = {}) {
  const rawCode = str(body.code, { name: '核销码', required: true, max: 20 }).toUpperCase();
  const r = get(ctx, 'SELECT * FROM redemptions WHERE code = ?', rawCode);
  if (!r) throw notFound('核销码不存在，请核对后重试');
  if (r.status === 'pending' && r.expires_at && r.expires_at <= ctx.now()) {
    autoExpireIfNeeded(ctx, r);
    throw conflict('核销码已过期，积分与库存已自动退回', 'CODE_EXPIRED');
  }
  if (r.status === 'completed') throw conflict('该核销码已核销，请勿重复操作', 'ALREADY_VERIFIED');
  if (r.status === 'cancelled') throw conflict('该核销码已取消', 'CODE_CANCELLED');
  if (r.status === 'expired') throw conflict('核销码已过期', 'CODE_EXPIRED');
  tx(ctx, () => {
    const now = ctx.now();
    const res = run(ctx, "UPDATE redemptions SET status = 'completed', redeemed_at = ?, redeemed_by = ? WHERE id = ? AND status = 'pending'", now, req.staff ? req.staff.id : null, r.id);
    if (Number(res.changes) === 0) throw conflict('核销码状态已变化，请刷新后重试', 'INVALID_STATUS');
    audit(ctx, req, 'redemption.verify', 'redemption', r.id, { code: rawCode, reward: r.reward_name, points_cost: r.points_cost });
    notify(ctx, r.customer_id, {
      type: 'redemption',
      title: '兑换已核销',
      body: `您的兑换「${r.reward_name}」已在门店核销完成。`,
      refType: 'redemption',
      refId: r.id,
    });
  });
  return getDetail(ctx, r.id);
}

// 取消兑换：客户取消自己的待核销记录，或门店取消
export function cancelRedemption(ctx, req, id, { customerId = null, reason } = {}) {
  const r = get(ctx, 'SELECT * FROM redemptions WHERE id = ?', id);
  if (!r) throw notFound('兑换记录不存在');
  if (customerId !== null && r.customer_id !== customerId) throw notFound('兑换记录不存在');
  if (r.status !== 'pending') throw conflict('只有待核销的兑换可以取消', 'INVALID_STATUS');
  if (autoExpireIfNeeded(ctx, r)) throw conflict('核销码已过期，积分与库存已自动退回', 'CODE_EXPIRED');
  const byStaff = customerId === null;
  tx(ctx, () => {
    refundRedemption(ctx, r, {
      status: 'cancelled',
      pointsType: 'redeem_cancel',
      pointsNote: byStaff ? `门店取消兑换退回积分（${r.reward_name}）` : `取消兑换退回积分（${r.reward_name}）`,
      title: byStaff ? '兑换已取消' : '兑换已取消',
      body: byStaff ? `门店已取消您的兑换「${r.reward_name}」，积分已退回。` : `您已取消兑换「${r.reward_name}」，积分已退回。`,
      notifyCustomer: byStaff,
    });
    audit(ctx, req, 'redemption.cancel', 'redemption', r.id, { reward: r.reward_name, by: byStaff ? 'staff' : 'customer', reason: reason || null });
  });
  return getDetail(ctx, r.id);
}

// 定时任务：过期核销码自动退回
export function expireRedemptions(ctx) {
  const now = ctx.now();
  const rows = all(ctx, "SELECT * FROM redemptions WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at <= ?", now);
  let count = 0;
  for (const r of rows) {
    tx(ctx, () => {
      const cur = get(ctx, 'SELECT * FROM redemptions WHERE id = ?', r.id);
      if (!cur || cur.status !== 'pending') return;
      refundRedemption(ctx, cur, {
        status: 'expired',
        pointsType: 'redeem_expire',
        pointsNote: `核销码过期退回积分（${cur.reward_name}）`,
        title: '兑换核销码已过期',
        body: `您的兑换「${cur.reward_name}」核销码已过期，积分已自动退回。`,
        dedupeKey: (x) => `redeem-expire:${x.id}`,
      });
      count += 1;
    });
  }
  return { expired: count };
}

export { validationError };
