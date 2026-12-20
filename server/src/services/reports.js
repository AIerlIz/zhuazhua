import { all, get } from '../db/db.js';
import { validationError } from '../lib/errors.js';
import { isValidDate, addDays, diffDays, nowStr } from '../lib/time.js';
import { centsToYuan } from '../lib/money.js';
import { toCsv } from '../lib/csv.js';
import { getStore } from './settings.js';
import { describeMembership } from './memberships.js';
import { parseMeta } from './orders.js';

const SOURCE_LABELS = { pos: '收银台', appointment: '预约开单', boarding: '寄养结算' };
const ITEM_TYPE_LABELS = { service: '服务', product: '商品', reward: '积分兑换', boarding: '寄养', fee: '上门/配送费' };
const ORDER_STATUS_LABELS = { paid: '已完成', refunded: '已退单' };

function normalizeRange(from, to) {
  const today = nowStr().slice(0, 10);
  const f = from ? String(from) : to ? String(to) : today;
  const t = to ? String(to) : from ? String(from) : today;
  if (!isValidDate(f) || !isValidDate(t)) throw validationError('日期格式不正确（应为 YYYY-MM-DD）');
  if (f > t) throw validationError('开始日期不能晚于结束日期');
  if (diffDays(f, t) > 366) throw validationError('时间范围不能超过 366 天');
  return { from: f, to: t, start: `${f} 00:00:00`, end: `${t} 23:59:59` };
}

export function revenueSummary(ctx, params = {}) {
  const { from, to, start, end } = normalizeRange(params.from, params.to);

  const orderAgg = get(
    ctx,
    `SELECT COUNT(*) AS order_count, COALESCE(SUM(total_cents),0) AS order_total_cents, COALESCE(SUM(subtotal_cents),0) AS subtotal_cents,
            COALESCE(SUM(member_discount_total_cents),0) AS member_discount_cents, COALESCE(SUM(manual_discount_cents),0) AS manual_discount_cents,
            COALESCE(SUM(points_earned),0) AS points_earned
       FROM orders WHERE status = 'paid' AND created_at >= ? AND created_at <= ?`,
    start,
    end
  );

  const byType = { service: 0, product: 0, boarding: 0, reward: 0, fee: 0 };
  const qtyByType = { service: 0, product: 0, boarding: 0, reward: 0, fee: 0 };
  const rows = all(
    ctx,
    `SELECT i.item_type, COALESCE(SUM(i.qty),0) AS qty, COALESCE(SUM(i.net_amount_cents),0) AS net_cents
       FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE o.status = 'paid' AND o.created_at >= ? AND o.created_at <= ? GROUP BY i.item_type`,
    start,
    end
  );
  for (const r of rows) {
    byType[r.item_type] = Number(r.net_cents);
    qtyByType[r.item_type] = Number(r.qty);
  }

  const memberAgg = get(
    ctx,
    `SELECT COUNT(*) AS count, COALESCE(SUM(payable_cents),0) AS fee_cents, COALESCE(SUM(discount_cents),0) AS discount_cents
       FROM member_card_orders WHERE status = 'paid' AND paid_at >= ? AND paid_at <= ?`,
    start,
    end
  );

  const refundAgg = get(
    ctx,
    `SELECT COUNT(*) AS count, COALESCE(SUM(total_cents),0) AS amount_cents FROM orders WHERE status = 'refunded' AND refunded_at >= ? AND refunded_at <= ?`,
    start,
    end
  );

  const orderTotal = Number(orderAgg.order_total_cents);
  const memberFee = Number(memberAgg.fee_cents);
  return {
    from,
    to,
    order_count: Number(orderAgg.order_count),
    subtotal_cents: Number(orderAgg.subtotal_cents),
    member_discount_cents: Number(orderAgg.member_discount_cents),
    manual_discount_cents: Number(orderAgg.manual_discount_cents),
    order_total_cents: orderTotal,
    member_order_count: Number(memberAgg.count),
    member_fee_cents: memberFee,
    member_opening_discount_cents: Number(memberAgg.discount_cents),
    total_revenue_cents: orderTotal + memberFee,
    points_earned: Number(orderAgg.points_earned),
    by_type: {
      service: { label: '洗护美容', amount_cents: byType.service, qty: qtyByType.service },
      product: { label: '用品零售', amount_cents: byType.product, qty: qtyByType.product },
      boarding: { label: '宠物寄养', amount_cents: byType.boarding, qty: qtyByType.boarding },
      reward: { label: '积分兑换', amount_cents: byType.reward, qty: qtyByType.reward },
      fee: { label: '上门/配送费', amount_cents: byType.fee, qty: qtyByType.fee },
      member_fee: { label: '会员卡费', amount_cents: memberFee, qty: Number(memberAgg.count) },
    },
    refund_count: Number(refundAgg.count),
    refund_amount_cents: Number(refundAgg.amount_cents),
  };
}

export function revenueTrend(ctx, params = {}) {
  const { from, to, start, end } = normalizeRange(params.from, params.to);
  const days = diffDays(from, to) + 1;
  const map = new Map();
  for (let i = 0; i < days; i++) {
    const d = addDays(from, i);
    map.set(d, { date: d, service_cents: 0, product_cents: 0, boarding_cents: 0, fee_cents: 0, member_fee_cents: 0, order_revenue_cents: 0, refund_cents: 0, total_cents: 0 });
  }
  const orderRows = all(
    ctx,
    `SELECT substr(created_at, 1, 10) AS d, COALESCE(SUM(total_cents),0) AS total FROM orders WHERE status = 'paid' AND created_at >= ? AND created_at <= ? GROUP BY d`,
    start,
    end
  );
  for (const r of orderRows) {
    const row = map.get(r.d);
    if (row) row.order_revenue_cents = Number(r.total);
  }
  const typeRows = all(
    ctx,
    `SELECT substr(o.created_at, 1, 10) AS d, i.item_type, COALESCE(SUM(i.net_amount_cents),0) AS net
       FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE o.status = 'paid' AND o.created_at >= ? AND o.created_at <= ? GROUP BY d, i.item_type`,
    start,
    end
  );
  for (const r of typeRows) {
    const row = map.get(r.d);
    if (!row) continue;
    if (r.item_type === 'service') row.service_cents = Number(r.net);
    else if (r.item_type === 'product') row.product_cents = Number(r.net);
    else if (r.item_type === 'boarding') row.boarding_cents = Number(r.net);
    else if (r.item_type === 'fee') row.fee_cents = Number(r.net);
  }
  const feeRows = all(
    ctx,
    `SELECT substr(paid_at, 1, 10) AS d, COALESCE(SUM(payable_cents),0) AS fee FROM member_card_orders WHERE status = 'paid' AND paid_at >= ? AND paid_at <= ? GROUP BY d`,
    start,
    end
  );
  for (const r of feeRows) {
    const row = map.get(r.d);
    if (row) row.member_fee_cents = Number(r.fee);
  }
  const refundRows = all(
    ctx,
    `SELECT substr(refunded_at, 1, 10) AS d, COALESCE(SUM(total_cents),0) AS amt FROM orders WHERE status = 'refunded' AND refunded_at >= ? AND refunded_at <= ? GROUP BY d`,
    start,
    end
  );
  for (const r of refundRows) {
    const row = map.get(r.d);
    if (row) row.refund_cents = Number(r.amt);
  }
  const items = [...map.values()].map((r) => ({ ...r, total_cents: r.order_revenue_cents + r.member_fee_cents }));
  return { from, to, days: items };
}

export function rankings(ctx, params = {}) {
  const { from, to, start, end } = normalizeRange(params.from, params.to);
  const limit = Math.min(50, Math.max(1, Number(params.limit) || 10));
  const services = all(
    ctx,
    `SELECT i.ref_id AS service_id, i.name, i.spec, SUM(i.qty) AS qty, SUM(i.net_amount_cents) AS amount_cents
       FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE i.item_type = 'service' AND o.status = 'paid' AND o.created_at >= ? AND o.created_at <= ?
      GROUP BY i.ref_id, i.spec ORDER BY amount_cents DESC LIMIT ?`,
    start,
    end,
    limit
  );
  const products = all(
    ctx,
    `SELECT i.product_id, i.sku_id, i.name, i.spec, SUM(i.qty) AS qty, SUM(i.net_amount_cents) AS amount_cents
       FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE i.item_type = 'product' AND o.status = 'paid' AND o.created_at >= ? AND o.created_at <= ?
      GROUP BY i.sku_id ORDER BY amount_cents DESC LIMIT ?`,
    start,
    end,
    limit
  );
  const customers = all(
    ctx,
    `SELECT o.customer_id, c.name, c.phone, COUNT(*) AS order_count, SUM(o.total_cents) AS amount_cents
       FROM orders o JOIN customers c ON c.id = o.customer_id
      WHERE o.status = 'paid' AND o.created_at >= ? AND o.created_at <= ?
      GROUP BY o.customer_id ORDER BY amount_cents DESC LIMIT ?`,
    start,
    end,
    limit
  );
  return { from, to, services, products, customers };
}

export function commissionReport(ctx, params = {}) {
  const { from, to, start, end } = normalizeRange(params.from, params.to);
  const rows = all(
    ctx,
    `SELECT i.commission_user_id AS user_id, COALESCE(u.name, '（未知员工）') AS name, COALESCE(u.role, '') AS role,
            SUM(CASE WHEN i.item_type = 'service' THEN 1 ELSE 0 END) AS service_count,
            COALESCE(SUM(CASE WHEN i.item_type = 'service' THEN i.net_amount_cents ELSE 0 END), 0) AS service_net_cents,
            COALESCE(SUM(CASE WHEN i.item_type = 'service' THEN i.commission_cents ELSE 0 END), 0) AS service_commission_cents,
            COALESCE(SUM(CASE WHEN i.item_type = 'product' THEN i.qty ELSE 0 END), 0) AS product_qty,
            COALESCE(SUM(CASE WHEN i.item_type = 'product' THEN i.net_amount_cents ELSE 0 END), 0) AS product_net_cents,
            COALESCE(SUM(CASE WHEN i.item_type = 'product' THEN i.commission_cents ELSE 0 END), 0) AS product_commission_cents,
            COALESCE(SUM(i.commission_cents), 0) AS total_commission_cents
       FROM order_items i JOIN orders o ON o.id = i.order_id LEFT JOIN users u ON u.id = i.commission_user_id
      WHERE o.status = 'paid' AND o.created_at >= ? AND o.created_at <= ? AND i.commission_user_id IS NOT NULL AND i.item_type IN ('service','product')
      GROUP BY i.commission_user_id ORDER BY total_commission_cents DESC`,
    start,
    end
  );
  const total = rows.reduce((a, r) => a + Number(r.total_commission_cents), 0);
  return { from, to, rows, total_commission_cents: total };
}

export function commissionDetail(ctx, params = {}) {
  const { from, to, start, end } = normalizeRange(params.from, params.to);
  return all(
    ctx,
    `SELECT o.order_no, o.created_at, c.name AS customer_name, i.item_type, i.name, i.spec, i.qty, i.net_amount_cents,
            COALESCE(u.name, '') AS commission_user_name, i.commission_bp, i.commission_cents
       FROM order_items i JOIN orders o ON o.id = i.order_id JOIN customers c ON c.id = o.customer_id LEFT JOIN users u ON u.id = i.commission_user_id
      WHERE o.status = 'paid' AND o.created_at >= ? AND o.created_at <= ? AND i.commission_user_id IS NOT NULL AND i.item_type IN ('service','product')
      ORDER BY o.created_at DESC, i.id`,
    start,
    end
  );
}

export function productProfitReport(ctx, params = {}) {
  const { from, to, start, end } = normalizeRange(params.from, params.to);
  const rows = all(
    ctx,
    `SELECT i.product_id, i.sku_id, i.name, i.spec,
            COALESCE(SUM(i.qty), 0) AS qty_sold,
            COALESCE(SUM(i.net_amount_cents), 0) AS revenue_cents,
            COALESCE(SUM((SELECT COALESCE(SUM(ob.qty * ob.cost_cents), 0) FROM order_item_batches ob WHERE ob.order_item_id = i.id)), 0) AS cost_cents
       FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE i.item_type = 'product' AND o.status = 'paid' AND o.created_at >= ? AND o.created_at <= ?
      GROUP BY i.sku_id ORDER BY revenue_cents DESC`,
    start,
    end
  );
  const items = rows.map((r) => {
    const revenue = Number(r.revenue_cents);
    const cost = Number(r.cost_cents);
    const profit = revenue - cost;
    return {
      product_id: r.product_id,
      sku_id: r.sku_id,
      name: r.name,
      spec: r.spec,
      qty_sold: Number(r.qty_sold),
      revenue_cents: revenue,
      cost_cents: cost,
      profit_cents: profit,
      margin_bp: revenue > 0 ? Math.round((profit * 10000) / revenue) : 0,
    };
  });
  const totals = items.reduce((a, r) => ({ revenue: a.revenue + r.revenue_cents, cost: a.cost + r.cost_cents, profit: a.profit + r.profit_cents, qty: a.qty + r.qty_sold }), { revenue: 0, cost: 0, profit: 0, qty: 0 });
  return { from, to, items, totals: { revenue_cents: totals.revenue, cost_cents: totals.cost, profit_cents: totals.profit, qty_sold: totals.qty, margin_bp: totals.revenue > 0 ? Math.round((totals.profit * 10000) / totals.revenue) : 0 } };
}

// ============ CSV 导出 ============
function y(cents) {
  return centsToYuan(Number(cents || 0));
}

export function exportOrdersCsv(ctx, params = {}) {
  const from = params.from ? String(params.from) : null;
  const to = params.to ? String(params.to) : null;
  if ((from && !isValidDate(from)) || (to && !isValidDate(to))) throw validationError('日期格式不正确');
  const where = [];
  const args = [];
  if (from) {
    where.push('o.created_at >= ?');
    args.push(`${from} 00:00:00`);
  }
  if (to) {
    where.push('o.created_at <= ?');
    args.push(`${to} 23:59:59`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const orders = all(
    ctx,
    `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, u.name AS cashier_name
       FROM orders o JOIN customers c ON c.id = o.customer_id LEFT JOIN users u ON u.id = o.created_by
       ${clause} ORDER BY o.id DESC LIMIT 20000`,
    ...args
  );
  const rows = orders.map((o) => {
    const items = all(ctx, 'SELECT * FROM order_items WHERE order_id = ? ORDER BY id', o.id);
    const payments = all(ctx, 'SELECT * FROM payments WHERE order_id = ? ORDER BY id', o.id);
    return {
      order_no: o.order_no,
      created_at: o.created_at,
      customer_name: o.customer_name,
      customer_phone: o.customer_phone,
      source: SOURCE_LABELS[o.source] || o.source,
      status: ORDER_STATUS_LABELS[o.status] || o.status,
      items: items.map((i) => `${i.name}${i.spec ? `(${i.spec})` : ''}×${i.qty}`).join('；'),
      subtotal: y(o.subtotal_cents),
      member_discount: y(o.member_discount_total_cents),
      manual_discount: y(o.manual_discount_cents),
      total: y(o.total_cents),
      points_earned: o.points_earned,
      payments: payments.map((p) => `${p.method_name}:${y(p.amount_cents)}`).join('；'),
      cashier_name: o.cashier_name || '',
      remark: o.remark || '',
      refunded_at: o.refunded_at || '',
      refund_reason: o.refund_reason || '',
    };
  });
  const csv = toCsv(
    [
      { key: 'order_no', label: '订单号' },
      { key: 'created_at', label: '下单时间' },
      { key: 'customer_name', label: '客户' },
      { key: 'customer_phone', label: '手机号' },
      { key: 'source', label: '来源' },
      { key: 'status', label: '状态' },
      { key: 'items', label: '明细' },
      { key: 'subtotal', label: '原价合计(元)' },
      { key: 'member_discount', label: '会员优惠(元)' },
      { key: 'manual_discount', label: '手动优惠(元)' },
      { key: 'total', label: '实收(元)' },
      { key: 'points_earned', label: '获得积分' },
      { key: 'payments', label: '收款方式' },
      { key: 'cashier_name', label: '收银员' },
      { key: 'remark', label: '备注' },
      { key: 'refunded_at', label: '退单时间' },
      { key: 'refund_reason', label: '退单原因' },
    ],
    rows
  );
  return { csv, filename: `订单明细_${from || '全部'}_${to || '至今'}.csv` };
}

export function exportCommissionCsv(ctx, params = {}) {
  const { from, to, start, end } = normalizeRange(params.from, params.to);
  const summary = commissionReport(ctx, { from, to });
  const detail = commissionDetail(ctx, { from, to });
  const rows = [];
  for (const r of summary.rows) {
    rows.push({
      kind: '汇总',
      user: r.name,
      order_no: '',
      time: '',
      customer: '',
      item: `服务 ${r.service_count} 项 / 商品 ${r.product_qty} 件`,
      qty: '',
      net: y(Number(r.service_net_cents) + Number(r.product_net_cents)),
      bp: '',
      commission: y(r.total_commission_cents),
      note: `服务提成 ${y(r.service_commission_cents)} + 商品提成 ${y(r.product_commission_cents)}`,
    });
  }
  for (const d of detail) {
    rows.push({
      kind: '明细',
      user: d.commission_user_name,
      order_no: d.order_no,
      time: d.created_at,
      customer: d.customer_name,
      item: `${ITEM_TYPE_LABELS[d.item_type] || d.item_type}·${d.name}${d.spec ? `(${d.spec})` : ''}`,
      qty: d.qty,
      net: y(d.net_amount_cents),
      bp: d.commission_bp,
      commission: y(d.commission_cents),
      note: '',
    });
  }
  const csv = toCsv(
    [
      { key: 'kind', label: '类型' },
      { key: 'user', label: '员工' },
      { key: 'order_no', label: '订单号' },
      { key: 'time', label: '时间' },
      { key: 'customer', label: '客户' },
      { key: 'item', label: '项目' },
      { key: 'qty', label: '数量' },
      { key: 'net', label: '折后实收(元)' },
      { key: 'bp', label: '提成比例(基点)' },
      { key: 'commission', label: '提成(元)' },
      { key: 'note', label: '说明' },
    ],
    rows
  );
  return { csv, filename: `提成报表_${from}_${to}.csv` };
}

export function exportProductProfitCsv(ctx, params = {}) {
  const { from, to } = normalizeRange(params.from, params.to);
  const report = productProfitReport(ctx, { from, to });
  const rows = report.items.map((r) => ({
    name: r.name,
    spec: r.spec,
    qty_sold: r.qty_sold,
    revenue: y(r.revenue_cents),
    cost: y(r.cost_cents),
    profit: y(r.profit_cents),
    margin: `${(r.margin_bp / 100).toFixed(2)}%`,
  }));
  const csv = toCsv(
    [
      { key: 'name', label: '商品' },
      { key: 'spec', label: '规格' },
      { key: 'qty_sold', label: '销量' },
      { key: 'revenue', label: '销售收入(元)' },
      { key: 'cost', label: '批次成本(元)' },
      { key: 'profit', label: '毛利(元)' },
      { key: 'margin', label: '毛利率' },
    ],
    rows
  );
  return { csv, filename: `商品毛利_${from}_${to}.csv` };
}

export function exportRevenueCsv(ctx, params = {}) {
  const { from, to } = normalizeRange(params.from, params.to);
  const trend = revenueTrend(ctx, { from, to });
  const rows = trend.days.map((d) => ({
    date: d.date,
    service: y(d.service_cents),
    product: y(d.product_cents),
    boarding: y(d.boarding_cents),
    member_fee: y(d.member_fee_cents),
    order_revenue: y(d.order_revenue_cents),
    refund: y(d.refund_cents),
    total: y(d.total_cents),
  }));
  const csv = toCsv(
    [
      { key: 'date', label: '日期' },
      { key: 'service', label: '洗护美容(元)' },
      { key: 'product', label: '用品零售(元)' },
      { key: 'boarding', label: '宠物寄养(元)' },
      { key: 'member_fee', label: '会员卡费(元)' },
      { key: 'order_revenue', label: '订单收入(元)' },
      { key: 'refund', label: '当日退单(元)' },
      { key: 'total', label: '当日合计(元)' },
    ],
    rows
  );
  return { csv, filename: `营收日报_${from}_${to}.csv` };
}

export function exportMembersCsv(ctx) {
  const today = nowStr().slice(0, 10);
  const rows = all(
    ctx,
    `SELECT m.*, p.name AS pet_name, c.name AS customer_name, c.phone AS customer_phone
       FROM memberships m JOIN pets p ON p.id = m.pet_id JOIN customers c ON c.id = p.customer_id ORDER BY m.id`,
  ).map((m) => {
    const d = describeMembership(m, today);
    const stateLabel = d.state === 'expired' ? '已过期' : d.state === 'active' ? '生效中' : d.state === 'disabled' ? '已停用' : '已升级';
    return {
      member_no: m.member_no,
      plan_name: m.plan_name,
      pet_name: m.pet_name,
      customer_name: m.customer_name,
      customer_phone: m.customer_phone,
      start_at: m.start_at,
      expires_at: m.expires_at || '永久',
      state: stateLabel,
      weekday_bp: m.weekday_discount_bp,
      holiday_bp: m.holiday_discount_bp,
      price: y(m.price_cents),
    };
  });
  const csv = toCsv(
    [
      { key: 'member_no', label: '会员卡号' },
      { key: 'plan_name', label: '卡种' },
      { key: 'pet_name', label: '宠物' },
      { key: 'customer_name', label: '主人' },
      { key: 'customer_phone', label: '手机号' },
      { key: 'start_at', label: '生效日期' },
      { key: 'expires_at', label: '到期日期' },
      { key: 'state', label: '状态' },
      { key: 'weekday_bp', label: '工作日折扣(基点)' },
      { key: 'holiday_bp', label: '节假日折扣(基点)' },
      { key: 'price', label: '开卡金额(元)' },
    ],
    rows
  );
  return { csv, filename: `会员卡列表_${today}.csv` };
}

export { getStore, parseMeta };
