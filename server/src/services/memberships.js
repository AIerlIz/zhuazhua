import { all, get, run, insert, tx } from '../db/db.js';
import { conflict, notFound, validationError } from '../lib/errors.js';
import { str, int, oneOf, optionalStr, flag, bool } from '../lib/validate.js';
import { applyBp } from '../lib/money.js';
import { addMonths, addHours, addDays, dateOf } from '../lib/time.js';
import { nextDailyNo, memberNo } from '../lib/ids.js';
import { getRules } from './settings.js';
import { audit } from './audit.js';
import { notify } from './notifications.js';
import { requireCustomer } from './customers.js';
import { requirePet } from './pets.js';

// ============ 会员卡种（方案） ============

function parsePlanData(data, existing = null) {
  const src = { ...(existing || {}), ...data };
  const out = {};
  out.name = str(src.name, { name: '卡种名称', required: true, max: 40 });
  out.price_cents = int(src.price_cents, { name: '售价（分）', required: true, min: 0, max: 100000000 });
  out.duration_months = src.duration_months === null || src.duration_months === '' || src.duration_months === undefined ? null : int(src.duration_months, { name: '有效期（月）', min: 1, max: 600 });
  out.level = int(src.level, { name: '等级', required: true, min: 1, max: 20 });
  out.weekday_discount_bp = int(src.weekday_discount_bp, { name: '工作日折扣（基点）', required: true, min: 0, max: 10000 });
  out.holiday_discount_bp = int(src.holiday_discount_bp, { name: '节假日折扣（基点）', required: true, min: 0, max: 10000 });
  out.opening_discount_type = oneOf(src.opening_discount_type || 'none', ['none', 'rate', 'amount'], { name: '开卡折扣类型' });
  let v = src.opening_discount_value === undefined || src.opening_discount_value === null || src.opening_discount_value === '' ? 0 : int(src.opening_discount_value, { name: '开卡折扣力度', min: 0, max: 100000000 });
  if (out.opening_discount_type === 'none') {
    v = 0;
  } else if (out.opening_discount_type === 'rate') {
    if (v <= 0 || v > 10000) throw validationError('开卡折扣率（基点）需在 1~10000 之间');
  } else if (out.opening_discount_type === 'amount') {
    if (v > out.price_cents) v = out.price_cents;
  }
  out.opening_discount_value = v;
  out.description = optionalStr(src.description, { name: '说明', max: 500 });
  out.active = src.active === undefined ? 1 : flag(src.active, 1);
  out.sort_order = src.sort_order === undefined || src.sort_order === null ? 0 : int(src.sort_order, { name: '排序', min: 0, max: 9999 });
  return out;
}

export function listPlans(ctx, { includeInactive = false, forCustomer = false } = {}) {
  const where = includeInactive ? '' : 'WHERE active = 1';
  const rows = all(ctx, `SELECT * FROM member_plans ${where} ORDER BY sort_order, level, id`);
  if (!forCustomer) return rows;
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    price_cents: p.price_cents,
    duration_months: p.duration_months,
    level: p.level,
    weekday_discount_bp: p.weekday_discount_bp,
    holiday_discount_bp: p.holiday_discount_bp,
    opening_discount_type: p.opening_discount_type,
    description: p.description,
  }));
}

export function createPlan(ctx, req, data = {}) {
  const v = parsePlanData(data);
  return tx(ctx, () => {
    const now = ctx.now();
    const id = insert(
      ctx,
      `INSERT INTO member_plans(name, price_cents, duration_months, level, weekday_discount_bp, holiday_discount_bp, opening_discount_type, opening_discount_value, description, active, sort_order, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      v.name,
      v.price_cents,
      v.duration_months,
      v.level,
      v.weekday_discount_bp,
      v.holiday_discount_bp,
      v.opening_discount_type,
      v.opening_discount_value,
      v.description,
      v.active,
      v.sort_order,
      now,
      now
    );
    audit(ctx, req, 'member_plan.create', 'member_plan', id, { name: v.name, price_cents: v.price_cents });
    return get(ctx, 'SELECT * FROM member_plans WHERE id = ?', id);
  });
}

export function updatePlan(ctx, req, id, data = {}) {
  const cur = get(ctx, 'SELECT * FROM member_plans WHERE id = ?', id);
  if (!cur) throw notFound('会员卡种不存在');
  const v = parsePlanData(data, cur);
  return tx(ctx, () => {
    run(
      ctx,
      `UPDATE member_plans SET name=?, price_cents=?, duration_months=?, level=?, weekday_discount_bp=?, holiday_discount_bp=?,
        opening_discount_type=?, opening_discount_value=?, description=?, active=?, sort_order=?, updated_at=? WHERE id=?`,
      v.name,
      v.price_cents,
      v.duration_months,
      v.level,
      v.weekday_discount_bp,
      v.holiday_discount_bp,
      v.opening_discount_type,
      v.opening_discount_value,
      v.description,
      v.active,
      v.sort_order,
      ctx.now(),
      id
    );
    audit(ctx, req, 'member_plan.update', 'member_plan', id, { name: v.name, price_cents: v.price_cents });
    return get(ctx, 'SELECT * FROM member_plans WHERE id = ?', id);
  });
}

export function deletePlan(ctx, req, id) {
  const cur = get(ctx, 'SELECT * FROM member_plans WHERE id = ?', id);
  if (!cur) throw notFound('会员卡种不存在');
  const used = get(ctx, 'SELECT COUNT(*) AS c FROM memberships WHERE plan_id = ?', id).c + get(ctx, 'SELECT COUNT(*) AS c FROM member_card_orders WHERE plan_id = ?', id).c;
  if (used > 0) throw conflict('该卡种已有会员卡或订单记录，不能删除，可改为停用', 'PLAN_IN_USE');
  tx(ctx, () => {
    run(ctx, 'DELETE FROM member_plans WHERE id = ?', id);
    audit(ctx, req, 'member_plan.delete', 'member_plan', id, { name: cur.name });
  });
  return { ok: true };
}

// ============ 会员卡（实例）查询 ============

// 某宠物在指定日期的有效会员卡（按等级高→低、工作日折扣低→高、新→旧排序；取第一张）
export function activeMembershipForPet(ctx, petId, date = ctx.today()) {
  const rows = all(
    ctx,
    `SELECT * FROM memberships
      WHERE pet_id = ? AND status = 'active' AND start_at <= ? AND (expires_at IS NULL OR expires_at >= ?)
      ORDER BY plan_level DESC, weekday_discount_bp ASC, holiday_discount_bp ASC, id DESC`,
    petId,
    date,
    date
  );
  return rows[0] || null;
}

// 某宠物在某日期适用的折扣力度（bp）；cache 用于同一次计算内复用
export function discountBpForPet(ctx, petId, dayType, date = ctx.today(), cache = null) {
  if (!petId) return 10000;
  const key = `${petId}|${dayType}|${date}`;
  if (cache && cache.has(key)) return cache.get(key);
  const m = activeMembershipForPet(ctx, petId, date);
  const bp = m ? (dayType === 'holiday' ? m.holiday_discount_bp : m.weekday_discount_bp) : 10000;
  if (cache) cache.set(key, bp);
  return bp;
}

export function listMemberships(ctx, { q = '', status = '', customerId = null } = {}) {
  const where = [];
  const params = [];
  if (status) {
    where.push('m.status = ?');
    params.push(status);
  }
  if (customerId) {
    where.push('p.customer_id = ?');
    params.push(customerId);
  }
  if (q) {
    where.push('(m.member_no LIKE ? OR m.plan_name LIKE ? OR p.name LIKE ? OR c.name LIKE ? OR c.phone LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = all(
    ctx,
    `SELECT m.*, p.name AS pet_name, p.species AS pet_species, p.customer_id, c.name AS customer_name, c.phone AS customer_phone
       FROM memberships m JOIN pets p ON p.id = m.pet_id JOIN customers c ON c.id = p.customer_id
       ${clause} ORDER BY m.id DESC LIMIT 500`,
    ...params
  );
  const today = ctx.today();
  return rows.map((m) => describeMembership(m, today));
}

export function describeMembership(m, today) {
  let state = 'active';
  if (m.status !== 'active') state = m.status;
  else if (m.expires_at && m.expires_at < today) state = 'expired';
  let daysLeft = null;
  if (m.expires_at) daysLeft = Math.max(0, Math.round((Date.parse(`${m.expires_at}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000));
  return { ...m, state, days_left: daysLeft, is_permanent: !m.expires_at };
}

export function getMembershipDetail(ctx, id) {
  const m = get(
    ctx,
    `SELECT m.*, p.name AS pet_name, p.species AS pet_species, p.customer_id, c.name AS customer_name, c.phone AS customer_phone
       FROM memberships m JOIN pets p ON p.id = m.pet_id JOIN customers c ON c.id = p.customer_id WHERE m.id = ?`,
    id
  );
  if (!m) throw notFound('会员卡不存在');
  const orders = all(ctx, 'SELECT * FROM member_card_orders WHERE membership_id = ? OR from_membership_id = ? ORDER BY id DESC', id, id);
  return { ...describeMembership(m, ctx.today()), orders };
}

export function disableMembership(ctx, req, id, { note } = {}) {
  const m = get(ctx, 'SELECT * FROM memberships WHERE id = ?', id);
  if (!m) throw notFound('会员卡不存在');
  if (m.status !== 'active') throw conflict('只有生效中的会员卡可以停用', 'INVALID_STATUS');
  return tx(ctx, () => {
    run(ctx, "UPDATE memberships SET status = 'disabled', note = COALESCE(?, note), updated_at = ? WHERE id = ?", optionalStr(note, { name: '备注', max: 200 }), ctx.now(), id);
    audit(ctx, req, 'membership.disable', 'membership', id, { member_no: m.member_no, note: note || null });
    const pet = get(ctx, 'SELECT customer_id, name FROM pets WHERE id = ?', m.pet_id);
    if (pet) {
      notify(ctx, pet.customer_id, {
        type: 'membership',
        title: '会员卡已停用',
        body: `宠物「${pet.name}」的${m.plan_name}（${m.member_no}）已被停用，消费时不再享受会员折扣。`,
        refType: 'membership',
        refId: id,
      });
    }
    return describeMembership(get(ctx, 'SELECT * FROM memberships WHERE id = ?', id), ctx.today());
  });
}

// ============ 开卡 / 续费 / 升级 计算 ============

function countActiveSamePlan(ctx, customerId, planId, today) {
  return get(
    ctx,
    `SELECT COUNT(*) AS c FROM memberships m JOIN pets p ON p.id = m.pet_id
      WHERE p.customer_id = ? AND m.plan_id = ? AND m.status = 'active' AND (m.expires_at IS NULL OR m.expires_at >= ?)`,
    customerId,
    planId,
    today
  ).c;
}

function calculateOpeningDiscount(plan, price, index) {
  // index 为 1 基（新开的这张是第 index 张同档有效卡）；偶数张且卡种配置了开卡折扣时享受
  if (index % 2 !== 0 || plan.opening_discount_type === 'none') return 0;
  if (plan.opening_discount_type === 'rate') {
    const payable = applyBp(price, plan.opening_discount_value);
    return Math.max(0, Math.min(price, price - payable));
  }
  if (plan.opening_discount_type === 'amount') {
    return Math.max(0, Math.min(price, plan.opening_discount_value));
  }
  return 0;
}

export function quoteCardOrder(ctx, data = {}) {
  const customerId = int(data.customer_id, { name: '客户', required: true, min: 1 });
  const petId = int(data.pet_id, { name: '宠物', required: true, min: 1 });
  const orderType = oneOf(data.order_type || 'new', ['new', 'renewal', 'upgrade'], { name: '业务类型' });
  const planId = int(data.plan_id, { name: '卡种', required: true, min: 1 });

  requireCustomer(ctx, customerId);
  requirePet(ctx, petId, customerId);
  const plan = get(ctx, 'SELECT * FROM member_plans WHERE id = ?', planId);
  if (!plan) throw notFound('会员卡种不存在');
  if (!plan.active) throw conflict('该会员卡种已停用', 'PLAN_INACTIVE');

  const today = ctx.today();
  const base = {
    customer_id: customerId,
    pet_id: petId,
    order_type: orderType,
    plan_id: planId,
    plan_name: plan.name,
    plan_price_cents: plan.price_cents,
    plan_duration_months: plan.duration_months,
    plan_level: plan.level,
    weekday_discount_bp: plan.weekday_discount_bp,
    holiday_discount_bp: plan.holiday_discount_bp,
    weekday_discount_label: plan.weekday_discount_bp,
    original_price_cents: plan.price_cents,
    discount_cents: 0,
    payable_cents: plan.price_cents,
    from_plan_id: null,
    from_plan_name: null,
    from_membership_id: null,
    same_tier_count_before: null,
    opening_discount_applied: 0,
    opening_discount_type: plan.opening_discount_type,
    opening_discount_value: plan.opening_discount_value,
    expires_preview: plan.duration_months === null ? null : addMonths(today, plan.duration_months),
    expires_preview_text: plan.duration_months === null ? '永久有效' : addMonths(today, plan.duration_months),
    plan,
    note: null,
    warnings: [],
  };

  if (orderType === 'new') {
    const countBefore = countActiveSamePlan(ctx, customerId, planId, today);
    const index = countBefore + 1;
    const discount = calculateOpeningDiscount(plan, plan.price_cents, index);
    base.same_tier_count_before = countBefore;
    base.discount_cents = discount;
    base.payable_cents = plan.price_cents - discount;
    base.opening_discount_applied = discount > 0 ? 1 : 0;
    base.is_even_same_tier = index % 2 === 0;
    return base;
  }

  if (orderType === 'renewal') {
    let m = null;
    if (data.from_membership_id) {
      m = get(ctx, 'SELECT * FROM memberships WHERE id = ? AND pet_id = ?', int(data.from_membership_id, { name: '原会员卡', min: 1 }), petId);
    } else {
      m = get(
        ctx,
        "SELECT * FROM memberships WHERE pet_id = ? AND plan_id = ? AND status = 'active' ORDER BY (expires_at IS NULL) DESC, expires_at DESC, id DESC",
        petId,
        planId
      );
    }
    if (!m) throw conflict('该宠物没有可续费的该卡种会员卡', 'NO_MEMBERSHIP_TO_RENEW');
    if (m.plan_id !== planId) throw validationError('续费只能针对同一卡种');
    if (m.status === 'disabled') throw conflict('已停用的会员卡不能续费', 'MEMBERSHIP_DISABLED');
    if (m.status !== 'active') throw conflict('该会员卡已升级为新卡，不能续费', 'MEMBERSHIP_INACTIVE');
    let newExpires;
    if (plan.duration_months === null || m.expires_at === null) {
      newExpires = null;
    } else {
      const baseDate = m.expires_at >= today ? m.expires_at : today;
      newExpires = addMonths(baseDate, plan.duration_months);
    }
    base.from_plan_id = m.plan_id;
    base.from_plan_name = m.plan_name;
    base.from_membership_id = m.id;
    base.original_price_cents = plan.price_cents;
    base.discount_cents = 0;
    base.payable_cents = plan.price_cents;
    base.expires_preview = newExpires;
    base.expires_preview_text = newExpires ? newExpires : '永久有效';
    base.current_expires_at = m.expires_at;
    base.from_membership = m;
    return base;
  }

  // upgrade（升级：到期日保持原到期日不变，按双方剩余天数折算补差）
  if (!data.from_membership_id) throw validationError('请选择要升级的原会员卡');
  const old = get(ctx, 'SELECT * FROM memberships WHERE id = ? AND pet_id = ?', int(data.from_membership_id, { name: '原会员卡', min: 1 }), petId);
  if (!old) throw notFound('原会员卡不存在');
  if (old.status === 'disabled') throw conflict('已停用的会员卡不能升级', 'MEMBERSHIP_DISABLED');
  if (old.status !== 'active') throw conflict('只有生效中的会员卡可以升级', 'MEMBERSHIP_INACTIVE');
  if (old.expires_at && old.expires_at < today) throw conflict('原会员卡已过期，不能升级', 'MEMBERSHIP_EXPIRED');
  if (plan.level <= old.plan_level) throw conflict('只能升级到更高档位的会员卡', 'UPGRADE_NOT_HIGHER');
  if (old.expires_at === null) throw conflict('永久会员卡不能升级', 'MEMBERSHIP_PERMANENT');
  const remainingDays = daysBetween(today, old.expires_at);
  if (remainingDays <= 0) throw conflict('原会员卡已到期，不能升级', 'MEMBERSHIP_EXPIRED');
  const oldPlan = get(ctx, 'SELECT * FROM member_plans WHERE id = ?', old.plan_id);
  const oldOrder = get(ctx, "SELECT * FROM member_card_orders WHERE membership_id = ? AND status = 'paid' ORDER BY id DESC LIMIT 1", old.id);
  const oldPaid = oldOrder ? Number(oldOrder.payable_cents) : Number(old.price_cents);
  let oldTotalDays = null;
  if (oldOrder && oldOrder.plan_duration_months) oldTotalDays = Number(oldOrder.plan_duration_months) * 30;
  else if (oldPlan && oldPlan.duration_months) oldTotalDays = Number(oldPlan.duration_months) * 30;
  if (!oldTotalDays || oldTotalDays <= 0) oldTotalDays = Math.max(remainingDays, daysBetween(old.start_at, old.expires_at));
  const oldResidual = Math.round((oldPaid * remainingDays) / oldTotalDays);
  let newTotalDays = null;
  let newProrated;
  if (plan.duration_months === null) {
    // 升为永久卡：永久卡挂牌价 − 原卡剩余价值
    newProrated = plan.price_cents;
  } else {
    newTotalDays = Number(plan.duration_months) * 30;
    newProrated = Math.round((plan.price_cents * remainingDays) / newTotalDays);
  }
  const diff = Math.max(0, newProrated - oldResidual);
  const newExpires = plan.duration_months === null ? null : old.expires_at;
  base.from_plan_id = old.plan_id;
  base.from_plan_name = old.plan_name;
  base.from_membership_id = old.id;
  base.original_price_cents = diff;
  base.discount_cents = 0;
  base.payable_cents = diff;
  base.old_plan_price_cents = oldPlan ? oldPlan.price_cents : old.price_cents;
  base.old_paid_cents = oldPaid;
  base.old_total_days = oldTotalDays;
  base.remaining_days = remainingDays;
  base.old_residual_cents = oldResidual;
  base.new_total_days = newTotalDays;
  base.new_prorated_cents = newProrated;
  base.upgrade_diff_cents = diff;
  base.expires_preview = newExpires;
  base.expires_preview_text = newExpires ? newExpires : '永久有效';
  base.current_expires_at = old.expires_at;
  base.from_membership = old;
  return base;
}

function daysBetween(fromDate, toDate) {
  return Math.round((Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / 86400000);
}

function publicQuote(q) {
  const { plan, from_membership, ...rest } = q;
  return rest;
}

export function quoteCardOrderPublic(ctx, data) {
  const q = quoteCardOrder(ctx, data);
  const out = publicQuote(q);
  if (out.from_membership) {
    out.from_membership = {
      id: out.from_membership.id,
      member_no: out.from_membership.member_no,
      plan_name: out.from_membership.plan_name,
      expires_at: out.from_membership.expires_at,
    };
  }
  return out;
}

// ============ 会员卡订单 ============

export function createCardOrder(ctx, req, data = {}, { source = 'store', customerId = null } = {}) {
  const custId = customerId !== null ? customerId : int(data.customer_id, { name: '客户', required: true, min: 1 });
  const q = quoteCardOrder(ctx, { ...data, customer_id: custId });
  const rules = getRules(ctx);
  const note = optionalStr(data.note, { name: '备注', max: 200 });
  const orderId = tx(ctx, () => {
    const now = ctx.now();
    const today = ctx.today();
    const orderNo = nextDailyNo(ctx, 'M', today);
    // 关闭“超时自动取消”时不设置过期时间，订单保持待付款直至人工取消
    const expireAt = rules.member_order_auto_cancel ? addHours(now, rules.member_order_expire_hours) : null;
    const id = insert(
      ctx,
      `INSERT INTO member_card_orders(order_no, customer_id, pet_id, order_type, plan_id, plan_name, plan_price_cents, plan_duration_months, plan_level,
        weekday_discount_bp, holiday_discount_bp, original_price_cents, discount_cents, payable_cents, from_plan_id, from_plan_name, from_membership_id,
        same_tier_count_before, opening_discount_applied, status, source, expire_at, note, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      orderNo,
      custId,
      q.pet_id,
      q.order_type,
      q.plan_id,
      q.plan_name,
      q.plan_price_cents,
      q.plan_duration_months,
      q.plan_level,
      q.weekday_discount_bp,
      q.holiday_discount_bp,
      q.original_price_cents,
      q.discount_cents,
      q.payable_cents,
      q.from_plan_id,
      q.from_plan_name,
      q.from_membership_id,
      q.same_tier_count_before,
      q.opening_discount_applied,
      'pending_payment',
      source,
      expireAt,
      note,
      now
    );
    audit(ctx, req, 'member_order.create', 'member_card_order', id, {
      order_no: orderNo,
      order_type: q.order_type,
      plan_name: q.plan_name,
      payable_cents: q.payable_cents,
      source,
    });
    return id;
  });
  return getCardOrderDetail(ctx, orderId);
}

export function getCardOrderDetail(ctx, id) {
  const o = get(
    ctx,
    `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, p.name AS pet_name
       FROM member_card_orders o JOIN customers c ON c.id = o.customer_id JOIN pets p ON p.id = o.pet_id WHERE o.id = ?`,
    id
  );
  if (!o) throw notFound('会员卡订单不存在');
  return decorateCardOrder(o, ctx.today(), ctx.now(), Boolean(getRules(ctx).member_order_auto_cancel));
}

function decorateCardOrder(o, today, now, autoCancel = true) {
  let state = o.status;
  if (autoCancel && o.status === 'pending_payment' && o.expire_at && o.expire_at <= now) state = 'expired';
  const typeLabel = o.order_type === 'new' ? '开卡' : o.order_type === 'renewal' ? '续费' : '升级';
  return { ...o, state, type_label: typeLabel, is_expired: state === 'expired' };
}

export function listCardOrders(ctx, { status = '', customerId = null, q = '' } = {}) {
  const where = [];
  const params = [];
  if (status) {
    where.push('o.status = ?');
    params.push(status);
  }
  if (customerId) {
    where.push('o.customer_id = ?');
    params.push(customerId);
  }
  if (q) {
    where.push('(o.order_no LIKE ? OR c.name LIKE ? OR c.phone LIKE ? OR p.name LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = all(
    ctx,
    `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, p.name AS pet_name
       FROM member_card_orders o JOIN customers c ON c.id = o.customer_id JOIN pets p ON p.id = o.pet_id
       ${clause} ORDER BY o.id DESC LIMIT 300`,
    ...params
  );
  // 先惰性处理过期状态（仅列表展示；定时任务负责落库与通知）
  const today = ctx.today();
  const now = ctx.now();
  const autoCancel = Boolean(getRules(ctx).member_order_auto_cancel);
  return rows.map((o) => decorateCardOrder(o, today, now, autoCancel));
}

function insertMembershipFromOrder(ctx, order, { startAt, expiresAt, upgradedFromId = null }) {
  const now = ctx.now();
  const id = insert(
    ctx,
    `INSERT INTO memberships(member_no, pet_id, plan_id, plan_name, plan_level, weekday_discount_bp, holiday_discount_bp, price_cents,
       start_at, expires_at, status, upgraded_from_id, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    null,
    order.pet_id,
    order.plan_id,
    order.plan_name,
    order.plan_level,
    order.weekday_discount_bp,
    order.holiday_discount_bp,
    order.plan_price_cents,
    startAt,
    expiresAt,
    'active',
    upgradedFromId,
    order.created_by || null,
    now,
    now
  );
  run(ctx, 'UPDATE memberships SET member_no = ? WHERE id = ?', memberNo(id), id);
  return id;
}

// 确认收款 → 激活/续期/升级会员卡
export function payCardOrder(ctx, req, id, { payment_method } = {}) {
  const order = get(ctx, 'SELECT * FROM member_card_orders WHERE id = ?', id);
  if (!order) throw notFound('会员卡订单不存在');
  if (order.status !== 'pending_payment') throw conflict('该订单当前状态不能确认收款', 'INVALID_STATUS');
  const now = ctx.now();
  const rules = getRules(ctx);
  if (rules.member_order_auto_cancel && order.expire_at && order.expire_at <= now) {
    run(ctx, "UPDATE member_card_orders SET status = 'expired', cancelled_at = ?, cancel_reason = '超时未支付，自动取消' WHERE id = ? AND status = 'pending_payment'", now, id);
    throw conflict('订单已超时取消，请重新下单', 'ORDER_EXPIRED');
  }
  const method = str(payment_method, { name: '收款方式', required: true, max: 30 });
  if (!get(ctx, 'SELECT id FROM payment_methods WHERE name = ? AND active = 1', method)) {
    throw validationError(`收款方式「${method}」不可用`);
  }
  const today = ctx.today();

  tx(ctx, () => {
    let membershipId = null;
    let expiresAt = null;
    if (order.order_type === 'new') {
      const countNow = countActiveSamePlan(ctx, order.customer_id, order.plan_id, today);
      const lockedCount = order.same_tier_count_before === null ? 0 : Number(order.same_tier_count_before);
      if (countNow !== lockedCount) {
        // 下单后同档有效卡数量发生变化：开卡折扣按锁定值执行，仅记录提示（不阻断）
        order._tier_changed = true;
      }
      expiresAt = order.plan_duration_months === null ? null : addMonths(today, Number(order.plan_duration_months));
      membershipId = insertMembershipFromOrder(ctx, order, { startAt: today, expiresAt });
    } else if (order.order_type === 'renewal') {
      const old = get(ctx, 'SELECT * FROM memberships WHERE id = ?', order.from_membership_id);
      if (!old) throw conflict('原会员卡不存在，无法续费', 'MEMBERSHIP_MISSING');
      if (old.status === 'disabled') throw conflict('会员卡已停用，无法续费', 'MEMBERSHIP_DISABLED');
      if (old.status !== 'active') throw conflict('会员卡状态已变更，无法续费', 'MEMBERSHIP_INACTIVE');
      if (order.plan_duration_months === null || old.expires_at === null) {
        expiresAt = null;
      } else {
        const baseDate = old.expires_at >= today ? old.expires_at : today;
        expiresAt = addMonths(baseDate, Number(order.plan_duration_months));
      }
      run(ctx, 'UPDATE memberships SET expires_at = ?, updated_at = ? WHERE id = ?', expiresAt, now, old.id);
      membershipId = old.id;
    } else if (order.order_type === 'upgrade') {
      const old = get(ctx, 'SELECT * FROM memberships WHERE id = ?', order.from_membership_id);
      if (!old) throw conflict('原会员卡不存在，无法升级', 'MEMBERSHIP_MISSING');
      if (old.status === 'disabled') throw conflict('原会员卡已停用，无法升级', 'MEMBERSHIP_DISABLED');
      if (old.status !== 'active') throw conflict('原会员卡状态已变更，无法升级', 'MEMBERSHIP_INACTIVE');
      if (old.expires_at && old.expires_at < today) throw conflict('原会员卡已过期，无法升级', 'MEMBERSHIP_EXPIRED');
      if (order.plan_level <= old.plan_level) throw conflict('只能升级到更高档位的会员卡', 'UPGRADE_NOT_HIGHER');
      if (old.expires_at === null) throw conflict('永久会员卡不能升级', 'MEMBERSHIP_PERMANENT');
      // 升级后到期日保持原到期日不变；升为永久卡则变为永久
      expiresAt = order.plan_duration_months === null ? null : old.expires_at;
      run(ctx, "UPDATE memberships SET status = 'upgraded', updated_at = ? WHERE id = ?", now, old.id);
      membershipId = insertMembershipFromOrder(ctx, order, { startAt: today, expiresAt, upgradedFromId: old.id });
    }

    run(
      ctx,
      "UPDATE member_card_orders SET status = 'paid', payment_method = ?, membership_id = ?, paid_at = ?, created_by = COALESCE(created_by, ?) WHERE id = ? AND status = 'pending_payment'",
      method,
      membershipId,
      now,
      req && req.staff ? req.staff.id : null,
      id
    );

    const pet = get(ctx, 'SELECT name FROM pets WHERE id = ?', order.pet_id);
    const actionText = order.order_type === 'new' ? '开卡成功' : order.order_type === 'renewal' ? '续费成功' : '升级成功';
    const expiryText = expiresAt ? `有效期至 ${expiresAt}` : '永久有效';
    notify(ctx, order.customer_id, {
      type: 'membership',
      title: `会员卡${actionText}`,
      body: `宠物「${pet ? pet.name : ''}」的${order.plan_name}已${actionText}，${expiryText}。`,
      refType: 'membership',
      refId: membershipId,
    });
    audit(ctx, req, 'member_order.pay', 'member_card_order', id, {
      order_no: order.order_no,
      order_type: order.order_type,
      payment_method: method,
      membership_id: membershipId,
      expires_at: expiresAt,
    });
  });

  const result = getCardOrderDetail(ctx, id);
  if (order._tier_changed) result.warning = '下单后同档有效会员卡数量发生变化，开卡折扣按您下单时锁定的金额执行';
  return result;
}

export function cancelCardOrder(ctx, req, id, { reason } = {}, { customerId = null } = {}) {
  const order = get(ctx, 'SELECT * FROM member_card_orders WHERE id = ?', id);
  if (!order) throw notFound('会员卡订单不存在');
  if (customerId !== null && order.customer_id !== customerId) throw notFound('会员卡订单不存在');
  if (order.status !== 'pending_payment') throw conflict('只有待付款的订单可以取消', 'INVALID_STATUS');
  const cancelReason = optionalStr(reason, { name: '取消原因', max: 200 }) || (customerId !== null ? '客户取消' : '门店取消');
  tx(ctx, () => {
    const now = ctx.now();
    run(
      ctx,
      "UPDATE member_card_orders SET status = 'cancelled', cancelled_at = ?, cancel_reason = ? WHERE id = ? AND status = 'pending_payment'",
      now,
      cancelReason,
      id
    );
    audit(ctx, req, 'member_order.cancel', 'member_card_order', id, { order_no: order.order_no, reason: cancelReason });
    if (customerId === null) {
      notify(ctx, order.customer_id, {
        type: 'membership',
        title: '会员卡订单已取消',
        body: `订单 ${order.order_no}（${order.plan_name}）已取消。${cancelReason}`,
        refType: 'member_card_order',
        refId: id,
      });
    }
  });
  return getCardOrderDetail(ctx, id);
}

// 定时任务：超时未支付订单自动取消
export function expirePendingCardOrders(ctx) {
  const rules = getRules(ctx);
  if (!rules.member_order_auto_cancel) return { expired: 0 };
  const now = ctx.now();
  const rows = all(ctx, "SELECT * FROM member_card_orders WHERE status = 'pending_payment' AND expire_at IS NOT NULL AND expire_at <= ?", now);
  let count = 0;
  for (const o of rows) {
    tx(ctx, () => {
      const r = run(
        ctx,
        "UPDATE member_card_orders SET status = 'expired', cancelled_at = ?, cancel_reason = '超时未支付，自动取消' WHERE id = ? AND status = 'pending_payment'",
        now,
        o.id
      );
      if (Number(r.changes) > 0) {
        count += 1;
        notify(ctx, o.customer_id, {
          type: 'membership',
          title: '会员卡订单已超时取消',
          body: `订单 ${o.order_no}（${o.plan_name}）超过 ${rules.member_order_expire_hours} 小时未支付，已自动取消。`,
          refType: 'member_card_order',
          refId: o.id,
          dedupeKey: `card-order-expire:${o.id}`,
        });
      }
    });
  }
  return { expired: count };
}

// 定时任务：会员卡到期提醒（30 天前，按配置）
export function runMembershipExpiryReminders(ctx) {
  const rules = getRules(ctx);
  const today = ctx.today();
  const limit = addDays(today, rules.member_expiry_remind_days);
  const rows = all(
    ctx,
    `SELECT m.*, p.name AS pet_name, p.customer_id FROM memberships m JOIN pets p ON p.id = m.pet_id
      WHERE m.status = 'active' AND m.expires_at IS NOT NULL AND m.expires_at >= ? AND m.expires_at <= ?`,
    today,
    limit
  );
  let created = 0;
  for (const m of rows) {
    const days = Math.max(0, Math.round((Date.parse(`${m.expires_at}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000));
    const id = notify(ctx, m.customer_id, {
      type: 'membership_expiry',
      title: '会员卡即将到期',
      body: `宠物「${m.pet_name}」的${m.plan_name}（${m.member_no}）将于 ${m.expires_at} 到期（还剩 ${days} 天），到期后消费不再享受会员折扣，可及时续费。`,
      refType: 'membership',
      refId: m.id,
      dedupeKey: `member-expiry:${m.id}:${m.expires_at}`,
    });
    if (id) created += 1;
  }
  return { created };
}

// 首页/客户端的即将到期提示
export function expiringMemberships(ctx, customerId = null) {
  const rules = getRules(ctx);
  const today = ctx.today();
  const limit = addDays(today, rules.member_expiry_remind_days);
  const params = [today, limit];
  let extra = '';
  if (customerId !== null) {
    extra = 'AND p.customer_id = ?';
    params.push(customerId);
  }
  return all(
    ctx,
    `SELECT m.*, p.name AS pet_name, p.customer_id, c.name AS customer_name, c.phone AS customer_phone
       FROM memberships m JOIN pets p ON p.id = m.pet_id JOIN customers c ON c.id = p.customer_id
      WHERE m.status = 'active' AND m.expires_at IS NOT NULL AND m.expires_at >= ? AND m.expires_at <= ? ${extra}
      ORDER BY m.expires_at`,
    ...params
  );
}

export { dateOf, bool };
