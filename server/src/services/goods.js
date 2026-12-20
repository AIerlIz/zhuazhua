import { all, get, insert, run, tx } from '../db/db.js';
import { conflict, forbidden, notFound, validationError } from '../lib/errors.js';
import { str, int, arr, oneOf, dateTimeStr, optionalStr } from '../lib/validate.js';
import { applyBp, centsToYuan } from '../lib/money.js';
import { hhmmToMinutes } from '../lib/time.js';
import { nextDailyNo } from '../lib/ids.js';
import { getRules } from './settings.js';
import { businessHoursForDate, dayTypeForDate } from './calendar.js';
import { discountBpForPet } from './memberships.js';
import { availableStock } from './inventory.js';
import { requireOwnedAddress, addressSnapshot } from './addresses.js';
import { createOrder, getOrderDetail } from './orders.js';
import { audit } from './audit.js';
import { notify } from './notifications.js';

export const GOODS_STATUS_LABELS = {
  pending_payment: '待付款',
  paid: '已付款',
  cancelled: '已取消',
};

export const DELIVERY_TYPE_LABELS = {
  delivery: '送货上门',
  pickup: '到店自提',
};

export const DELIVERY_STATUS_LABELS = {
  none: '无需配送',
  pending: '待送货',
  done: '已送达',
};

function yuan(cents) {
  return `¥${centsToYuan(cents)}`;
}

// 客户 PWA：可下单商品（剔除佣金、条码等内部字段）
export function listPublicProducts(ctx) {
  const products = all(ctx, 'SELECT * FROM products WHERE active = 1 ORDER BY sort_order, id');
  return products.map((p) => {
    const skus = all(ctx, 'SELECT * FROM product_skus WHERE product_id = ? AND active = 1 ORDER BY sort_order, id', p.id);
    return {
      id: p.id,
      name: p.name,
      category: p.category,
      description: p.description,
      discount_eligible: Boolean(p.discount_eligible),
      skus: skus.map((s) => ({
        id: s.id,
        spec: s.spec,
        price_cents: Number(s.price_cents),
        unit: s.unit,
        stock: availableStock(ctx, s.id),
      })),
    };
  });
}

// 客户 PWA：可指派的上门员工（在职员工）
export function listErrandStaff(ctx) {
  return all(ctx, 'SELECT id, name, role FROM users WHERE active = 1 ORDER BY id');
}

function requireOwnedPet(ctx, customerId, petIdRaw) {
  if (petIdRaw === undefined || petIdRaw === null || petIdRaw === '') return null;
  const petId = int(petIdRaw, { name: '关联宠物', min: 1 });
  const pet = get(ctx, 'SELECT * FROM pets WHERE id = ?', petId);
  if (!pet || pet.customer_id !== customerId) throw validationError('所选宠物不属于当前客户');
  return pet;
}

// 汇总并按当前价、今日会员档重算商品明细（qc 校验库存）
function priceGoodsItems(ctx, customerId, petId, rawItems, { checkStock = true } = {}) {
  const list = arr(rawItems, { name: '商品明细', required: true, max: 50 });
  if (list.length === 0) throw validationError('请至少选择一件商品');
  const rules = getRules(ctx);
  const today = ctx.today();
  const dayType = dayTypeForDate(ctx, today);
  const qtyBySku = new Map();
  for (const raw of list) {
    const skuId = int(raw.sku_id, { name: '商品规格', required: true, min: 1 });
    const qty = int(raw.qty === undefined ? 1 : raw.qty, { name: '数量', required: true, min: 1, max: 999 });
    qtyBySku.set(skuId, (qtyBySku.get(skuId) || 0) + qty);
  }
  const bpCache = new Map();
  const lines = [];
  let itemsTotal = 0;
  let memberDiscount = 0;
  let pointsCost = 0;
  for (const [skuId, qty] of qtyBySku) {
    const sku = get(
      ctx,
      `SELECT s.*, p.name AS product_name, p.discount_eligible AS product_discount_eligible, p.active AS product_active
         FROM product_skus s JOIN products p ON p.id = s.product_id WHERE s.id = ?`,
      skuId
    );
    if (!sku || !sku.active || !sku.product_active) throw conflict('所选商品不存在或已下架', 'ITEM_UNAVAILABLE');
    if (checkStock) {
      const avail = availableStock(ctx, skuId);
      if (avail < qty) throw conflict(`「${sku.product_name}（${sku.spec}）」库存不足（现有 ${avail}，需要 ${qty}）`, 'INSUFFICIENT_STOCK');
    }
    const gross = Number(sku.price_cents) * qty;
    const eligible = Boolean(sku.product_discount_eligible);
    const bp = eligible && petId ? discountBpForPet(ctx, petId, dayType, today, bpCache) : 10000;
    const after = eligible && petId ? applyBp(gross, bp) : gross;
    const disc = gross - after;
    itemsTotal += gross;
    memberDiscount += disc;
    lines.push({
      product_id: sku.product_id,
      sku_id: skuId,
      name: sku.product_name,
      spec: sku.spec,
      unit: sku.unit,
      qty,
      unit_price_cents: Number(sku.price_cents),
      discount_eligible: eligible ? 1 : 0,
      member_bp_applied: bp,
      member_discount_cents: disc,
      line_after_member_cents: after,
      stock: availableStock(ctx, skuId),
    });
  }
  return { lines, itemsTotal, memberDiscount, pointsCost, dayType };
}

function requireCustomerExists(ctx, custId) {
  const c = get(ctx, 'SELECT id, name, phone FROM customers WHERE id = ?', custId);
  if (!c) throw notFound('客户不存在');
  return c;
}

// 线上商品订单报价（客户 PWA 下单与门店端查看共用逻辑）
export function quoteGoodsOrder(ctx, data = {}, { customerId = null } = {}) {
  const custId = customerId !== null ? customerId : int(data.customer_id, { name: '客户', required: true, min: 1 });
  if (customerId === null) requireCustomerExists(ctx, custId);
  const pet = requireOwnedPet(ctx, custId, data.pet_id);
  const priced = priceGoodsItems(ctx, custId, pet ? pet.id : null, data.items);
  const rawType = data.delivery_type === undefined || data.delivery_type === null || data.delivery_type === '' ? 'pickup' : data.delivery_type;
  const deliveryType = oneOf(rawType, ['delivery', 'pickup'], { name: '收货方式' });
  const isCustomer = customerId !== null;
  const label = deliveryType === 'delivery' ? '送货' : '自提';
  let address = null;
  let deliveryAt = null;
  if (deliveryType === 'delivery') {
    address = requireOwnedAddress(ctx, custId, data.address_id, '收货地址');
    deliveryAt = dateTimeStr(data.delivery_at, { name: '送货时间' });
  } else if (data.delivery_at !== undefined && data.delivery_at !== null && data.delivery_at !== '') {
    deliveryAt = dateTimeStr(data.delivery_at, { name: '自提时间' });
  }
  if (deliveryAt) {
    const date = deliveryAt.slice(0, 10);
    const hours = businessHoursForDate(ctx, date);
    if (hours.closed) throw validationError(`${date} 为${hours.reason || '休息日'}，无法安排${label}`);
    const mins = hhmmToMinutes(deliveryAt.slice(11, 16));
    if (mins < hhmmToMinutes(hours.open_time) || mins > hhmmToMinutes(hours.close_time)) {
      throw validationError(`${label}时间需在营业时间（${hours.open_time}–${hours.close_time}）内`);
    }
    if (isCustomer && deliveryAt <= ctx.now().slice(0, 16)) throw validationError(`${label}时间需晚于当前时间`);
  }
  const rules = getRules(ctx);
  const deliveryFee = deliveryType === 'delivery' ? Number(rules.delivery_fee_cents) || 0 : 0;
  const customer = isCustomer ? null : requireCustomerExists(ctx, custId);
  const out = {
    customer_id: custId,
    customer_name: customer ? customer.name : null,
    pet_id: pet ? pet.id : null,
    pet_name: pet ? pet.name : null,
    day_type: priced.dayType,
    delivery_type: deliveryType,
    address_id: address ? address.id : null,
    address_text: address ? addressSnapshot(address) : null,
    delivery_at: deliveryAt,
    items: priced.lines,
    items_total_cents: priced.itemsTotal,
    member_discount_cents: priced.memberDiscount,
    subtotal_cents: priced.itemsTotal - priced.memberDiscount,
    delivery_fee_cents: deliveryFee,
    total_cents: priced.itemsTotal - priced.memberDiscount + deliveryFee,
    points_earned: Math.floor((priced.itemsTotal - priced.memberDiscount + deliveryFee) / 100) * rules.points_per_yuan,
    quoted_at: ctx.now(),
  };
  return out;
}

// ============ 客户线上下单（不锁库存，门店收款时再校验扣减） ============
export function createGoodsOrder(ctx, req, data = {}, { customerId = null } = {}) {
  const isCustomer = customerId !== null;
  const custId = isCustomer ? customerId : int(data.customer_id, { name: '客户', required: true, min: 1 });
  const q = quoteGoodsOrder(ctx, data, { customerId: isCustomer ? customerId : null });
  const note = optionalStr(data.note !== undefined ? data.note : data.notes, { name: '备注', max: 200 });
  const id = tx(ctx, () => {
    const now = ctx.now();
    const orderNo = nextDailyNo(ctx, 'G', ctx.today());
    const newId = insert(
      ctx,
      `INSERT INTO goods_orders(order_no, customer_id, pet_id, delivery_type, address_id, address_text, delivery_at,
         delivery_status, items_total_cents, member_discount_cents, subtotal_cents, delivery_fee_cents, total_cents, points_earned,
         status, source, note, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      orderNo, custId, q.pet_id, q.delivery_type, q.address_id, q.address_text, q.delivery_at,
      'none', q.items_total_cents, q.member_discount_cents, q.subtotal_cents, q.delivery_fee_cents, q.total_cents, q.points_earned,
      'pending_payment', isCustomer ? 'pwa' : 'store', note, isCustomer ? null : req && req.staff ? req.staff.id : null, now, now
    );
    for (const it of q.items) {
      insert(
        ctx,
        `INSERT INTO goods_order_items(goods_order_id, product_id, sku_id, name, spec, unit, qty, unit_price_cents, discount_eligible,
           member_bp_applied, member_discount_cents, line_after_member_cents)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        newId, it.product_id, it.sku_id, it.name, it.spec, it.unit, it.qty, it.unit_price_cents, it.discount_eligible,
        it.member_bp_applied, it.member_discount_cents, it.line_after_member_cents
      );
    }
    if (isCustomer) {
      const addrPart = q.delivery_type === 'delivery' ? `，送货上门：${q.address_text}${q.delivery_at ? `（${q.delivery_at}）` : ''}` : '，到店自提';
      notify(ctx, custId, {
        type: 'goods_order',
        title: '商品订单已提交',
        body: `您的商品订单 ${orderNo} 已提交，应付 ${yuan(q.total_cents)}${addrPart}。请到店或在结算时完成付款，门店确认收款后会通知您。`,
        refType: 'goods_order',
        refId: newId,
      });
    }
    return newId;
  });
  audit(ctx, req, 'goods_order.create', 'goods_order', id, { customer_id: custId, delivery_type: q.delivery_type, total_cents: q.total_cents, source: isCustomer ? 'pwa' : 'store' });
  return getGoodsOrderDetail(ctx, id, { customerId: isCustomer ? custId : null });
}

function goodsOrderRow(ctx, id) {
  return get(
    ctx,
    `SELECT g.*, c.name AS customer_name, c.phone AS customer_phone, p.name AS pet_name,
            e.name AS errand_staff_name, o.order_no AS pos_order_no, o.total_cents AS order_total_cents
       FROM goods_orders g JOIN customers c ON c.id = g.customer_id
       LEFT JOIN pets p ON p.id = g.pet_id LEFT JOIN users e ON e.id = g.errand_staff_id LEFT JOIN orders o ON o.id = g.order_id
      WHERE g.id = ?`,
    id
  );
}

function decorateGoodsOrders(row) {
  return {
    ...row,
    status_label: GOODS_STATUS_LABELS[row.status] || row.status,
    delivery_type_label: DELIVERY_TYPE_LABELS[row.delivery_type] || row.delivery_type,
    delivery_status_label: DELIVERY_STATUS_LABELS[row.delivery_status] || row.delivery_status,
  };
}

// 按当前商品价、今日会员折扣档重新计价（pay 时校验库存；详情仅展示参考应付）
function currentGoodsPricing(ctx, row, { checkStock = false } = {}) {
  const items = all(ctx, 'SELECT * FROM goods_order_items WHERE goods_order_id = ? ORDER BY id', row.id);
  const priced = priceGoodsItems(ctx, row.customer_id, row.pet_id, items.map((i) => ({ sku_id: i.sku_id, qty: i.qty })), { checkStock });
  const subtotal = priced.itemsTotal - priced.memberDiscount;
  const deliveryFee = Number(row.delivery_fee_cents) || 0;
  const total = subtotal + deliveryFee;
  const rules = getRules(ctx);
  return {
    items,
    lines: priced.lines,
    items_total_cents: priced.itemsTotal,
    member_discount_cents: priced.memberDiscount,
    subtotal_cents: subtotal,
    delivery_fee_cents: deliveryFee,
    total_cents: total,
    points_earned: Math.floor(total / 100) * rules.points_per_yuan,
    day_type: priced.dayType,
  };
}

// 订单详情：customerId 传入时校验归属（客户 PWA）；items 为下单快照，current_quote 为按今日会员档重算的参考应付
export function getGoodsOrderDetail(ctx, id, { customerId = null } = {}) {
  const row = goodsOrderRow(ctx, id);
  if (!row) throw notFound('商品订单不存在');
  if (customerId !== null && row.customer_id !== customerId) throw notFound('商品订单不存在');
  const out = decorateGoodsOrders(row);
  out.items = all(ctx, 'SELECT * FROM goods_order_items WHERE goods_order_id = ? ORDER BY id', id);
  let current_quote = null;
  if (row.status === 'pending_payment') {
    try {
      const cur = currentGoodsPricing(ctx, row, { checkStock: true });
      current_quote = {
        items: cur.lines,
        items_total_cents: cur.items_total_cents,
        member_discount_cents: cur.member_discount_cents,
        subtotal_cents: cur.subtotal_cents,
        delivery_fee_cents: cur.delivery_fee_cents,
        total_cents: cur.total_cents,
        points_earned: cur.points_earned,
        day_type: cur.day_type,
        stock_ok: true,
      };
    } catch (err) {
      current_quote = { total_cents: row.total_cents, stock_ok: false, error: err && err.message ? err.message : '当前价格无法计算' };
    }
  }
  out.current_quote = current_quote;
  return out;
}

// 门店端列表：status/q/customer_id 过滤，分页
export function listGoodsOrders(ctx, { status, delivery_type, q, customer_id, page = 1, pageSize = 20 } = {}) {
  const where = [];
  const params = [];
  if (status) {
    where.push('g.status = ?');
    params.push(status);
  }
  if (delivery_type) {
    where.push('g.delivery_type = ?');
    params.push(delivery_type);
  }
  if (customer_id) {
    where.push('g.customer_id = ?');
    params.push(int(customer_id, { name: '客户', min: 1 }));
  }
  if (q) {
    where.push('(g.order_no LIKE ? OR c.name LIKE ? OR c.phone LIKE ? OR p.name LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const lim = int(pageSize, { name: 'pageSize', default: 20, min: 1, max: 100 });
  const pg = int(page, { name: 'page', default: 1, min: 1, max: 100000 });
  const total = get(
    ctx,
    `SELECT COUNT(*) AS c FROM goods_orders g JOIN customers c ON c.id = g.customer_id LEFT JOIN pets p ON p.id = g.pet_id ${clause}`,
    ...params
  ).c;
  const rows = all(
    ctx,
    `SELECT g.*, c.name AS customer_name, c.phone AS customer_phone, p.name AS pet_name,
            e.name AS errand_staff_name, o.order_no AS pos_order_no,
            (SELECT COUNT(*) FROM goods_order_items i WHERE i.goods_order_id = g.id) AS item_count,
            (SELECT GROUP_CONCAT(i.name || '×' || i.qty, '，') FROM goods_order_items i WHERE i.goods_order_id = g.id) AS items_summary
       FROM goods_orders g JOIN customers c ON c.id = g.customer_id LEFT JOIN pets p ON p.id = g.pet_id
       LEFT JOIN users e ON e.id = g.errand_staff_id LEFT JOIN orders o ON o.id = g.order_id
       ${clause} ORDER BY g.id DESC LIMIT ? OFFSET ?`,
    ...params,
    lim,
    (pg - 1) * lim
  );
  return { total, page: pg, page_size: lim, items: rows.map(decorateGoodsOrders) };
}

export function listCustomerGoodsOrders(ctx, customerId) {
  const rows = all(
    ctx,
    `SELECT g.*, p.name AS pet_name, e.name AS errand_staff_name, o.order_no AS pos_order_no
       FROM goods_orders g LEFT JOIN pets p ON p.id = g.pet_id LEFT JOIN users e ON e.id = g.errand_staff_id LEFT JOIN orders o ON o.id = g.order_id
      WHERE g.customer_id = ? ORDER BY g.id DESC LIMIT 100`,
    customerId
  );
  return rows.map((r) => {
    const out = decorateGoodsOrders(r);
    out.items = all(ctx, 'SELECT * FROM goods_order_items WHERE goods_order_id = ? ORDER BY id', r.id);
    return out;
  });
}

// ============ 门店收款（前台/店长）：按当前价重算 → 生成收银订单（扣库存、积分、提成） ============
export function payGoodsOrder(ctx, req, goodsOrderId, params = {}) {
  const row = goodsOrderRow(ctx, goodsOrderId);
  if (!row) throw notFound('商品订单不存在');
  if (row.status !== 'pending_payment') throw conflict('该商品订单当前状态不能收款', 'INVALID_STATUS');
  const result = tx(ctx, () => {
    const cur = currentGoodsPricing(ctx, row, { checkStock: true });
    const items = cur.items.map((it) => ({
      item_type: 'product',
      sku_id: it.sku_id,
      qty: it.qty,
      ...(row.pet_id ? { pet_id: row.pet_id } : {}),
    }));
    if (row.delivery_type === 'delivery') items.push({ item_type: 'fee', fee_type: 'goods_delivery', ref_id: row.id });
    const remark = optionalStr(params.remark, { name: '备注', max: 200 }) || `线上商品订单 ${row.order_no}`;
    const order = createOrder(
      ctx,
      req,
      {
        customer_id: row.customer_id,
        items,
        manual_discount_cents: 0,
        payments: params.payments === undefined ? [] : params.payments,
        remark,
      },
      { source: 'pos', goodsOrderId: row.id, allowFeeLines: true }
    );
    const now = ctx.now();
    const methods = Array.isArray(params.payments)
      ? [...new Set(params.payments.map((p) => p && p.method_name).filter(Boolean))].join('+')
      : null;
    const deliveryStatus = row.delivery_type === 'delivery' ? 'pending' : 'none';
    run(
      ctx,
      "UPDATE goods_orders SET status = 'paid', payment_method = ?, order_id = ?, paid_at = ?, delivery_status = ?, updated_at = ? WHERE id = ? AND status = 'pending_payment'",
      methods || null,
      order.id,
      now,
      deliveryStatus,
      now,
      row.id
    );
    audit(ctx, req, 'goods_order.pay', 'goods_order', row.id, {
      goods_order_no: row.order_no,
      order_id: order.id,
      order_no: order.order_no,
      total_cents: order.total_cents,
      payment_method: methods || null,
    });
    const deliveryText = row.delivery_type === 'delivery' ? `，将安排送货上门（${row.address_text || ''}）` : '，请到店自提';
    notify(ctx, row.customer_id, {
      type: 'goods_order',
      title: '商品订单已付款',
      body: `您的商品订单 ${row.order_no} 已确认收款，实付 ${yuan(order.total_cents)}${deliveryText}。`,
      refType: 'goods_order',
      refId: row.id,
    });
    return { orderId: order.id };
  });
  return {
    order: getOrderDetail(ctx, result.orderId),
    goods_order: getGoodsOrderDetail(ctx, goodsOrderId),
  };
}

// 取消未付款的商品订单（客户仅能取消自己的；门店可取消）
export function cancelGoodsOrder(ctx, req, goodsOrderId, params = {}, { customerId = null } = {}) {
  const row = goodsOrderRow(ctx, goodsOrderId);
  if (!row) throw notFound('商品订单不存在');
  if (customerId !== null && row.customer_id !== customerId) throw notFound('商品订单不存在');
  if (row.status !== 'pending_payment') throw conflict('只有待付款的商品订单可以取消', 'INVALID_STATUS');
  const reason = optionalStr(params.reason, { name: '取消原因', max: 200 }) || (customerId !== null ? '客户取消' : '门店取消');
  tx(ctx, () => {
    const now = ctx.now();
    run(
      ctx,
      "UPDATE goods_orders SET status = 'cancelled', cancelled_reason = ?, cancelled_at = ?, updated_at = ? WHERE id = ? AND status = 'pending_payment'",
      reason,
      now,
      now,
      goodsOrderId
    );
    audit(ctx, req, 'goods_order.cancel', 'goods_order', goodsOrderId, { goods_order_no: row.order_no, reason, by: customerId !== null ? 'customer' : 'staff' });
    if (customerId === null) {
      notify(ctx, row.customer_id, {
        type: 'goods_order',
        title: '商品订单已取消',
        body: `您的商品订单 ${row.order_no} 已被门店取消。原因：${reason}`,
        refType: 'goods_order',
        refId: goodsOrderId,
      });
    }
  });
  return getGoodsOrderDetail(ctx, goodsOrderId, { customerId });
}
