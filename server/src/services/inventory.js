import { all, get, run, insert, tx } from '../db/db.js';
import { conflict, notFound, validationError } from '../lib/errors.js';
import { int, str, dateStr, optionalStr } from '../lib/validate.js';
import { addDays, diffDays, isValidDateTime } from '../lib/time.js';
import { getRules } from './settings.js';
import { audit } from './audit.js';
import { createProduct, getSku } from './catalog.js';

export function availableStock(ctx, skuId) {
  const row = get(ctx, 'SELECT COALESCE(SUM(qty_remaining), 0) AS s FROM product_batches WHERE sku_id = ?', skuId);
  return Number(row ? row.s : 0);
}

function requireSku(ctx, skuId) {
  const s = get(
    ctx,
    `SELECT s.*, p.name AS product_name, p.active AS product_active FROM product_skus s JOIN products p ON p.id = s.product_id WHERE s.id = ?`,
    skuId
  );
  if (!s) throw notFound('SKU 不存在');
  return s;
}

// 按效期优先（FEFO）从批次扣减库存；只改批次余量，流水与订单批次关联由调用方写入。须在事务内调用。
export function takeFromBatchesFefo(ctx, skuId, qty) {
  if (qty <= 0) return [];
  const batches = all(
    ctx,
    'SELECT * FROM product_batches WHERE sku_id = ? AND qty_remaining > 0 ORDER BY (expiry_date IS NULL) ASC, expiry_date ASC, id ASC',
    skuId
  );
  const total = batches.reduce((a, b) => a + Number(b.qty_remaining), 0);
  if (total < qty) throw conflict(`库存不足（现有 ${total}，需要 ${qty}）`, 'INSUFFICIENT_STOCK');
  let need = qty;
  const allocations = [];
  for (const b of batches) {
    if (need <= 0) break;
    const take = Math.min(need, Number(b.qty_remaining));
    run(ctx, 'UPDATE product_batches SET qty_remaining = qty_remaining - ? WHERE id = ?', take, b.id);
    allocations.push({ batch_id: b.id, qty: take, cost_cents: Number(b.cost_cents) });
    need -= take;
  }
  return allocations;
}

export function restoreToBatches(ctx, allocations) {
  for (const a of allocations) {
    run(ctx, 'UPDATE product_batches SET qty_remaining = qty_remaining + ? WHERE id = ?', a.qty, a.batch_id);
  }
}

// ---- 入库 ----
export function stockIn(ctx, req, data = {}) {
  const skuId = int(data.sku_id, { name: 'SKU', required: true, min: 1 });
  const sku = requireSku(ctx, skuId);
  const qty = int(data.qty, { name: '入库数量', required: true, min: 1, max: 1000000 });
  const cost_cents = int(data.cost_cents, { name: '进货单价（分）', min: 0, max: 100000000, default: 0 }) ?? 0;
  const expiry_date = data.expiry_date ? dateStr(data.expiry_date, { name: '有效期至', required: false }) : null;
  const note = optionalStr(data.note, { name: '备注', max: 200 });
  const now = ctx.now();
  return tx(ctx, () => {
    const batchId = insert(
      ctx,
      'INSERT INTO product_batches(sku_id, qty_initial, qty_remaining, cost_cents, expiry_date, note, received_at, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      skuId,
      qty,
      qty,
      cost_cents,
      expiry_date,
      note,
      data.received_at && isValidDateTime(data.received_at, true) ? data.received_at : now,
      req && req.staff ? req.staff.id : null,
      now
    );
    insert(
      ctx,
      'INSERT INTO stock_moves(sku_id, type, qty_delta, batch_id, unit_cost_cents, ref_type, ref_id, note, operator_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      skuId,
      'in',
      qty,
      batchId,
      cost_cents,
      'batch',
      batchId,
      note,
      req && req.staff ? req.staff.id : null,
      now
    );
    audit(ctx, req, 'stock.in', 'sku', skuId, { product: sku.product_name, spec: sku.spec, qty, cost_cents, expiry_date });
    return { batch: getBatch(ctx, batchId), stock: availableStock(ctx, skuId) };
  });
}

export function getBatch(ctx, id) {
  const b = get(
    ctx,
    `SELECT b.*, s.spec, s.unit, s.product_id, p.name AS product_name FROM product_batches b
       JOIN product_skus s ON s.id = b.sku_id JOIN products p ON p.id = s.product_id WHERE b.id = ?`,
    id
  );
  if (!b) throw notFound('批次不存在');
  return b;
}

// ---- 出库（报损/领用等非销售出库） ----
export function stockOut(ctx, req, data = {}) {
  const skuId = int(data.sku_id, { name: 'SKU', required: true, min: 1 });
  const sku = requireSku(ctx, skuId);
  const qty = int(data.qty, { name: '出库数量', required: true, min: 1, max: 1000000 });
  const note = optionalStr(data.note, { name: '出库原因', max: 200 }) || '手工出库';
  const now = ctx.now();
  return tx(ctx, () => {
    const allocs = takeFromBatchesFefo(ctx, skuId, qty);
    for (const a of allocs) {
      insert(
        ctx,
        'INSERT INTO stock_moves(sku_id, type, qty_delta, batch_id, unit_cost_cents, ref_type, ref_id, note, operator_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        skuId,
        'out',
        -a.qty,
        a.batch_id,
        a.cost_cents,
        null,
        null,
        note,
        req && req.staff ? req.staff.id : null,
        now
      );
    }
    audit(ctx, req, 'stock.out', 'sku', skuId, { product: sku.product_name, spec: sku.spec, qty, note });
    return { stock: availableStock(ctx, skuId), allocations: allocs };
  });
}

// ---- 盘点：按实盘数量调整（盘盈新增批次，盘亏按 FEFO 扣减） ----
export function stocktake(ctx, req, data = {}) {
  const skuId = int(data.sku_id, { name: 'SKU', required: true, min: 1 });
  const sku = requireSku(ctx, skuId);
  const actual = int(data.actual_qty, { name: '实盘数量', required: true, min: 0, max: 1000000 });
  const note = optionalStr(data.note, { name: '备注', max: 200 });
  const now = ctx.now();
  return tx(ctx, () => {
    const current = availableStock(ctx, skuId);
    const diff = actual - current;
    if (diff === 0) {
      audit(ctx, req, 'stock.stocktake', 'sku', skuId, { product: sku.product_name, spec: sku.spec, before: current, after: actual, diff: 0 });
      return { before: current, after: actual, diff: 0, stock: current };
    }
    if (diff > 0) {
      // 盘盈：以最近一批成本入账（无历史批次则成本记 0）
      const lastBatch = get(ctx, 'SELECT cost_cents FROM product_batches WHERE sku_id = ? ORDER BY id DESC LIMIT 1', skuId);
      const cost = lastBatch ? Number(lastBatch.cost_cents) : 0;
      const batchId = insert(
        ctx,
        'INSERT INTO product_batches(sku_id, qty_initial, qty_remaining, cost_cents, expiry_date, note, received_at, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
        skuId,
        diff,
        diff,
        cost,
        null,
        note || '盘盈',
        now,
        req && req.staff ? req.staff.id : null,
        now
      );
      insert(
        ctx,
        'INSERT INTO stock_moves(sku_id, type, qty_delta, batch_id, unit_cost_cents, ref_type, ref_id, note, operator_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        skuId,
        'adjust_gain',
        diff,
        batchId,
        cost,
        null,
        null,
        note || '盘盈',
        req && req.staff ? req.staff.id : null,
        now
      );
    } else {
      const allocs = takeFromBatchesFefo(ctx, skuId, -diff);
      for (const a of allocs) {
        insert(
          ctx,
          'INSERT INTO stock_moves(sku_id, type, qty_delta, batch_id, unit_cost_cents, ref_type, ref_id, note, operator_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
          skuId,
          'adjust_loss',
          -a.qty,
          a.batch_id,
          a.cost_cents,
          null,
          null,
          note || '盘亏',
          req && req.staff ? req.staff.id : null,
          now
        );
      }
    }
    audit(ctx, req, 'stock.stocktake', 'sku', skuId, { product: sku.product_name, spec: sku.spec, before: current, after: actual, diff });
    return { before: current, after: actual, diff, stock: availableStock(ctx, skuId) };
  });
}

// ---- 扫码入库：按条码找 SKU；未建档时可一并现场新建商品+SKU（条码自动带入） ----
export function stockInByBarcode(ctx, req, data = {}) {
  const barcode = str(data.barcode, { name: '条码', required: true, max: 60 });
  // 先校验入库字段，避免建完商品才发现数量/进价/日期不合法
  int(data.qty, { name: '入库数量', required: true, min: 1, max: 1000000 });
  int(data.cost_cents, { name: '进货单价（分）', min: 0, max: 100000000, default: 0 });
  if (data.expiry_date) dateStr(data.expiry_date, { name: '有效期至', required: false });
  let sku = get(ctx, 'SELECT id FROM product_skus WHERE barcode = ?', barcode);
  let createdProduct = null;
  if (!sku) {
    const np = data.new_product;
    if (!np || typeof np !== 'object') {
      throw conflict('该条码尚未建档，请先填写商品信息再入库', 'BARCODE_NOT_FOUND');
    }
    const skuInput = np.sku && typeof np.sku === 'object' ? np.sku : {};
    createdProduct = createProduct(ctx, req, {
      name: np.name,
      category: np.category,
      discount_eligible: np.discount_eligible,
      commission_bp: np.commission_bp,
      skus: [{ ...skuInput, barcode }],
    });
    sku = { id: createdProduct.skus[0].id };
  }
  const result = stockIn(ctx, req, {
    sku_id: sku.id,
    qty: data.qty,
    cost_cents: data.cost_cents,
    expiry_date: data.expiry_date,
    note: data.note,
  });
  return {
    ...result,
    created_product: createdProduct,
    sku: getSku(ctx, sku.id),
  };
}

export function listBatches(ctx, { sku_id } = {}) {
  const today = ctx.today();
  const rows = sku_id
    ? all(
        ctx,
        `SELECT b.*, s.spec, s.unit, s.product_id, s.expiry_remind_days, p.name AS product_name FROM product_batches b
           JOIN product_skus s ON s.id = b.sku_id JOIN products p ON p.id = s.product_id
          WHERE b.sku_id = ? AND b.qty_remaining > 0 ORDER BY (b.expiry_date IS NULL) ASC, b.expiry_date ASC, b.id ASC`,
        sku_id
      )
    : all(
        ctx,
        `SELECT b.*, s.spec, s.unit, s.product_id, s.expiry_remind_days, p.name AS product_name FROM product_batches b
           JOIN product_skus s ON s.id = b.sku_id JOIN products p ON p.id = s.product_id
          WHERE b.qty_remaining > 0 ORDER BY (b.expiry_date IS NULL) ASC, b.expiry_date ASC, b.id ASC LIMIT 500`
      );
  const rules = getRules(ctx);
  return rows.map((b) => ({
    ...b,
    days_left: b.expiry_date ? diffDays(today, b.expiry_date) : null,
    expired: b.expiry_date ? b.expiry_date < today : false,
    remind_days: b.expiry_remind_days ?? rules.default_expiry_remind_days,
  }));
}

export function listMoves(ctx, { sku_id, type, from, to, limit = 100, offset = 0 } = {}) {
  const where = [];
  const params = [];
  if (sku_id) {
    where.push('m.sku_id = ?');
    params.push(sku_id);
  }
  if (type) {
    where.push('m.type = ?');
    params.push(type);
  }
  if (from) {
    where.push('m.created_at >= ?');
    params.push(`${from} 00:00:00`);
  }
  if (to) {
    where.push('m.created_at <= ?');
    params.push(`${to} 23:59:59`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = get(
    ctx,
    `SELECT COUNT(*) AS c FROM stock_moves m ${clause}`,
    ...params
  ).c;
  const items = all(
    ctx,
    `SELECT m.*, s.spec, s.unit, p.name AS product_name, u.name AS operator_name
       FROM stock_moves m JOIN product_skus s ON s.id = m.sku_id JOIN products p ON p.id = s.product_id LEFT JOIN users u ON u.id = m.operator_id
       ${clause} ORDER BY m.id DESC LIMIT ? OFFSET ?`,
    ...params,
    limit,
    offset
  );
  return { total, items };
}

const MOVE_TYPE_LABELS = {
  in: '入库',
  out: '出库',
  adjust_gain: '盘盈',
  adjust_loss: '盘亏',
  sale: '销售出库',
  sale_refund: '退货入库',
};
export function moveTypeLabel(type) {
  return MOVE_TYPE_LABELS[type] || type;
}
export { MOVE_TYPE_LABELS };

export function lowStockAlerts(ctx) {
  const rows = all(
    ctx,
    `SELECT s.id AS sku_id, s.product_id, s.spec, s.unit, s.low_stock_threshold, s.price_cents, p.name AS product_name,
            COALESCE((SELECT SUM(b.qty_remaining) FROM product_batches b WHERE b.sku_id = s.id), 0) AS stock
       FROM product_skus s JOIN products p ON p.id = s.product_id
      WHERE s.active = 1 AND p.active = 1`
  );
  return rows
    .filter((r) => Number(r.stock) <= Number(r.low_stock_threshold))
    .map((r) => ({ ...r, stock: Number(r.stock) }));
}

export function expiringAlerts(ctx) {
  const today = ctx.today();
  const rules = getRules(ctx);
  const rows = all(
    ctx,
    `SELECT b.id AS batch_id, b.sku_id, b.qty_remaining, b.cost_cents, b.expiry_date, s.spec, s.unit, s.expiry_remind_days, s.product_id, p.name AS product_name
       FROM product_batches b JOIN product_skus s ON s.id = b.sku_id JOIN products p ON p.id = s.product_id
      WHERE b.qty_remaining > 0 AND b.expiry_date IS NOT NULL AND p.active = 1
      ORDER BY b.expiry_date ASC`
  );
  return rows
    .map((r) => {
      const remind = r.expiry_remind_days ?? rules.default_expiry_remind_days;
      const days = diffDays(today, r.expiry_date);
      return { ...r, remind_days: remind, days_left: days, expired: days < 0 };
    })
    .filter((r) => r.expired || r.days_left <= r.remind_days);
}

export { addDays, validationError, str };
