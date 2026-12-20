import { all, get, run, insert, tx } from '../db/db.js';
import { conflict, notFound, validationError } from '../lib/errors.js';
import { str, int, num, flag, optionalStr, bool, oneOf } from '../lib/validate.js';
import { getRules } from './settings.js';
import { audit } from './audit.js';

const b01 = (row, keys) => {
  const out = { ...row };
  for (const k of keys) if (out[k] !== undefined && out[k] !== null) out[k] = Boolean(out[k]);
  return out;
};

// ============ 服务项目与规格 ============

export function listServices(ctx, { includeInactive = false, forCustomer = false } = {}) {
  const where = includeInactive ? '' : 'WHERE s.active = 1';
  const services = all(ctx, `SELECT * FROM services s ${where} ORDER BY s.sort_order, s.id`);
  if (forCustomer) {
    // 客户侧字段白名单：不暴露内部提成比例、排序与时间戳
    return services.map((s) => ({
      id: s.id,
      name: s.name,
      category: s.category,
      description: s.description,
      discount_eligible: Boolean(s.discount_eligible),
      variants: all(ctx, 'SELECT * FROM service_variants WHERE service_id = ? AND active = 1 ORDER BY sort_order, id', s.id).map((v) => ({
        id: v.id,
        name: v.name,
        price_cents: v.price_cents,
        duration_minutes: v.duration_minutes,
        species: v.species || 'any',
        weight_min_kg: v.weight_min_kg === null || v.weight_min_kg === undefined ? null : Number(v.weight_min_kg),
        weight_max_kg: v.weight_max_kg === null || v.weight_max_kg === undefined ? null : Number(v.weight_max_kg),
      })),
    }));
  }
  return services.map((s) => {
    const variants = all(
      ctx,
      `SELECT * FROM service_variants WHERE service_id = ? ${includeInactive ? '' : 'AND active = 1'} ORDER BY sort_order, id`,
      s.id
    );
    return { ...b01(s, ['discount_eligible', 'active']), variants: variants.map((v) => b01(v, ['active'])) };
  });
}

const VARIANT_SPECIES = ['dog', 'cat', 'any'];

function optionalKg(v, name) {
  if (v === undefined || v === null || v === '') return null;
  return num(v, { name, min: 0, max: 300 });
}

function parseVariantData(data, existing = null) {
  const src = { ...(existing || {}), ...data };
  const weight_min_kg = optionalKg(src.weight_min_kg, '体重下限(kg)');
  const weight_max_kg = optionalKg(src.weight_max_kg, '体重上限(kg)');
  if (weight_min_kg !== null && weight_max_kg !== null && weight_min_kg > weight_max_kg) {
    throw validationError('体重上限不能小于体重下限');
  }
  return {
    name: str(src.name, { name: '规格名称', required: true, max: 60 }),
    price_cents: int(src.price_cents, { name: '价格（分）', required: true, min: 0, max: 100000000 }),
    duration_minutes: int(src.duration_minutes, { name: '服务时长（分钟）', required: true, min: 5, max: 1440 }),
    species: oneOf(src.species || 'any', VARIANT_SPECIES, { name: '适用种类', default: 'any' }),
    weight_min_kg,
    weight_max_kg,
    active: src.active === undefined ? 1 : flag(src.active, 1),
    sort_order: src.sort_order === undefined || src.sort_order === null ? 0 : int(src.sort_order, { name: '排序', min: 0, max: 9999 }),
  };
}

function parseServiceData(data, existing = null) {
  const src = { ...(existing || {}), ...data };
  return {
    name: str(src.name, { name: '服务名称', required: true, max: 60 }),
    category: optionalStr(src.category, { name: '分类', max: 40 }),
    description: optionalStr(src.description, { name: '说明', max: 500 }),
    discount_eligible: src.discount_eligible === undefined ? 1 : flag(src.discount_eligible, 1),
    commission_bp: src.commission_bp === undefined ? 0 : int(src.commission_bp, { name: '提成比例（基点）', min: 0, max: 10000 }),
    active: src.active === undefined ? 1 : flag(src.active, 1),
    sort_order: src.sort_order === undefined || src.sort_order === null ? 0 : int(src.sort_order, { name: '排序', min: 0, max: 9999 }),
  };
}

export function createService(ctx, req, data = {}) {
  const v = parseServiceData(data);
  const variantsIn = Array.isArray(data.variants) ? data.variants : [];
  const variants = variantsIn.map((x, i) => ({ ...parseVariantData(x), sort_order: i }));
  if (variants.length === 0) throw validationError('请至少添加一个服务规格（价格与时长）');
  return tx(ctx, () => {
    const now = ctx.now();
    const id = insert(
      ctx,
      'INSERT INTO services(name, category, description, discount_eligible, commission_bp, active, sort_order, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
      v.name,
      v.category,
      v.description,
      v.discount_eligible,
      v.commission_bp,
      v.active,
      v.sort_order,
      now,
      now
    );
    for (const vv of variants) {
      insert(
        ctx,
        'INSERT INTO service_variants(service_id, name, price_cents, duration_minutes, species, weight_min_kg, weight_max_kg, active, sort_order, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        id,
        vv.name,
        vv.price_cents,
        vv.duration_minutes,
        vv.species,
        vv.weight_min_kg,
        vv.weight_max_kg,
        vv.active,
        vv.sort_order,
        now,
        now
      );
    }
    audit(ctx, req, 'service.create', 'service', id, { name: v.name });
    return listServices(ctx, { includeInactive: true }).find((s) => s.id === id);
  });
}

export function updateService(ctx, req, id, data = {}) {
  const cur = get(ctx, 'SELECT * FROM services WHERE id = ?', id);
  if (!cur) throw notFound('服务项目不存在');
  const v = parseServiceData(data, cur);
  return tx(ctx, () => {
    run(
      ctx,
      'UPDATE services SET name=?, category=?, description=?, discount_eligible=?, commission_bp=?, active=?, sort_order=?, updated_at=? WHERE id=?',
      v.name,
      v.category,
      v.description,
      v.discount_eligible,
      v.commission_bp,
      v.active,
      v.sort_order,
      ctx.now(),
      id
    );
    audit(ctx, req, 'service.update', 'service', id, { name: v.name });
    return listServices(ctx, { includeInactive: true }).find((s) => s.id === id);
  });
}

export function deleteService(ctx, req, id) {
  const cur = get(ctx, 'SELECT * FROM services WHERE id = ?', id);
  if (!cur) throw notFound('服务项目不存在');
  const used =
    get(ctx, 'SELECT COUNT(*) AS c FROM order_items WHERE item_type = ? AND ref_id = ?', 'service', id).c +
    get(ctx, 'SELECT COUNT(*) AS c FROM appointment_items WHERE service_id = ?', id).c;
  if (used > 0) throw conflict('该服务已有预约或消费记录，不能删除，可改为停用', 'SERVICE_IN_USE');
  tx(ctx, () => {
    run(ctx, 'DELETE FROM service_variants WHERE service_id = ?', id);
    run(ctx, 'DELETE FROM services WHERE id = ?', id);
    audit(ctx, req, 'service.delete', 'service', id, { name: cur.name });
  });
  return { ok: true };
}

export function createVariant(ctx, req, serviceId, data = {}) {
  const svc = get(ctx, 'SELECT * FROM services WHERE id = ?', serviceId);
  if (!svc) throw notFound('服务项目不存在');
  const v = parseVariantData(data);
  return tx(ctx, () => {
    const now = ctx.now();
    const id = insert(
      ctx,
      'INSERT INTO service_variants(service_id, name, price_cents, duration_minutes, species, weight_min_kg, weight_max_kg, active, sort_order, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      serviceId,
      v.name,
      v.price_cents,
      v.duration_minutes,
      v.species,
      v.weight_min_kg,
      v.weight_max_kg,
      v.active,
      v.sort_order,
      now,
      now
    );
    audit(ctx, req, 'service_variant.create', 'service', serviceId, { id, name: v.name, price_cents: v.price_cents });
    return b01(get(ctx, 'SELECT * FROM service_variants WHERE id = ?', id), ['active']);
  });
}

export function updateVariant(ctx, req, id, data = {}) {
  const cur = get(ctx, 'SELECT * FROM service_variants WHERE id = ?', id);
  if (!cur) throw notFound('服务规格不存在');
  const v = parseVariantData(data, cur);
  return tx(ctx, () => {
    run(ctx, 'UPDATE service_variants SET name=?, price_cents=?, duration_minutes=?, species=?, weight_min_kg=?, weight_max_kg=?, active=?, sort_order=?, updated_at=? WHERE id=?', v.name, v.price_cents, v.duration_minutes, v.species, v.weight_min_kg, v.weight_max_kg, v.active, v.sort_order, ctx.now(), id);
    audit(ctx, req, 'service_variant.update', 'service', cur.service_id, { id, name: v.name });
    return b01(get(ctx, 'SELECT * FROM service_variants WHERE id = ?', id), ['active']);
  });
}

export function deleteVariant(ctx, req, id) {
  const cur = get(ctx, 'SELECT * FROM service_variants WHERE id = ?', id);
  if (!cur) throw notFound('服务规格不存在');
  const used =
    get(ctx, 'SELECT COUNT(*) AS c FROM order_items WHERE item_type = ? AND ref_id = ?', 'service', cur.service_id).c +
    get(ctx, 'SELECT COUNT(*) AS c FROM appointment_items WHERE variant_id = ?', id).c;
  if (used > 0) throw conflict('该服务已有预约或消费记录，不能删除，可改为停用', 'SERVICE_IN_USE');
  const left = get(ctx, 'SELECT COUNT(*) AS c FROM service_variants WHERE service_id = ? AND id != ?', cur.service_id, id).c;
  if (left === 0) throw conflict('每个服务项目至少保留一个规格，可直接下架整个服务', 'LAST_VARIANT');
  tx(ctx, () => {
    run(ctx, 'DELETE FROM service_variants WHERE id = ?', id);
    audit(ctx, req, 'service_variant.delete', 'service', cur.service_id, { id, name: cur.name });
  });
  return { ok: true };
}

// ============ 商品、SKU、库存汇总 ============

function skuStock(ctx, skuId) {
  const row = get(ctx, 'SELECT COALESCE(SUM(qty_remaining), 0) AS s FROM product_batches WHERE sku_id = ?', skuId);
  return Number(row ? row.s : 0);
}

export function listProducts(ctx, { includeInactive = false, forCustomer = false } = {}) {
  const where = includeInactive ? '' : 'WHERE p.active = 1';
  const products = all(ctx, `SELECT * FROM products p ${where} ORDER BY p.sort_order, p.id`);
  return products.map((p) => {
    const skus = all(ctx, `SELECT * FROM product_skus WHERE product_id = ? ${includeInactive ? '' : 'AND active = 1'} ORDER BY sort_order, id`, p.id);
    return {
      ...b01(p, ['discount_eligible', 'active']),
      skus: skus.map((s) => {
        const stock = skuStock(ctx, s.id);
        return {
          ...b01(s, ['active']),
          stock,
          low_stock: stock <= Number(s.low_stock_threshold),
        };
      }),
    };
  });
}

function parseProductData(data, existing = null) {
  const src = { ...(existing || {}), ...data };
  return {
    name: str(src.name, { name: '商品名称', required: true, max: 80 }),
    category: optionalStr(src.category, { name: '分类', max: 40 }),
    description: optionalStr(src.description, { name: '说明', max: 500 }),
    discount_eligible: src.discount_eligible === undefined ? 1 : flag(src.discount_eligible, 1),
    commission_bp: src.commission_bp === undefined ? 0 : int(src.commission_bp, { name: '提成比例（基点）', min: 0, max: 10000 }),
    active: src.active === undefined ? 1 : flag(src.active, 1),
    sort_order: src.sort_order === undefined || src.sort_order === null ? 0 : int(src.sort_order, { name: '排序', min: 0, max: 9999 }),
  };
}

function parseSkuData(ctx, data, existing = null) {
  const rules = getRules(ctx);
  const src = { ...(existing || {}), ...data };
  const barcode = optionalStr(src.barcode, { name: '条码', max: 60 });
  return {
    spec: str(src.spec, { name: '规格', required: true, max: 60 }),
    barcode: barcode || null,
    unit: str(src.unit || '件', { name: '单位', required: true, max: 10 }),
    price_cents: int(src.price_cents, { name: '售价（分）', required: true, min: 0, max: 100000000 }),
    low_stock_threshold: src.low_stock_threshold === undefined || src.low_stock_threshold === null || src.low_stock_threshold === '' ? rules.default_low_stock_threshold : int(src.low_stock_threshold, { name: '低库存预警值', min: 0, max: 100000 }),
    expiry_remind_days: src.expiry_remind_days === undefined || src.expiry_remind_days === null || src.expiry_remind_days === '' ? null : int(src.expiry_remind_days, { name: '临期提醒天数', min: 1, max: 3650 }),
    active: src.active === undefined ? 1 : flag(src.active, 1),
    sort_order: src.sort_order === undefined || src.sort_order === null ? 0 : int(src.sort_order, { name: '排序', min: 0, max: 9999 }),
  };
}

function checkBarcodeUnique(ctx, barcode, excludeSkuId = null) {
  if (!barcode) return;
  const row = excludeSkuId
    ? get(ctx, 'SELECT id FROM product_skus WHERE barcode = ? AND id != ?', barcode, excludeSkuId)
    : get(ctx, 'SELECT id FROM product_skus WHERE barcode = ?', barcode);
  if (row) throw conflict('该条码已被其他 SKU 使用', 'BARCODE_EXISTS');
}

export function createProduct(ctx, req, data = {}) {
  const v = parseProductData(data);
  const skusIn = Array.isArray(data.skus) ? data.skus : [];
  const skus = skusIn.map((x, i) => ({ ...parseSkuData(ctx, x), sort_order: x.sort_order !== undefined ? x.sort_order : i }));
  for (const s of skus) checkBarcodeUnique(ctx, s.barcode);
  return tx(ctx, () => {
    const now = ctx.now();
    const id = insert(
      ctx,
      'INSERT INTO products(name, category, description, discount_eligible, commission_bp, active, sort_order, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
      v.name,
      v.category,
      v.description,
      v.discount_eligible,
      v.commission_bp,
      v.active,
      v.sort_order,
      now,
      now
    );
    for (const s of skus) {
      insert(
        ctx,
        `INSERT INTO product_skus(product_id, spec, barcode, unit, price_cents, low_stock_threshold, expiry_remind_days, active, sort_order, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        id,
        s.spec,
        s.barcode,
        s.unit,
        s.price_cents,
        s.low_stock_threshold,
        s.expiry_remind_days,
        s.active,
        s.sort_order,
        now,
        now
      );
    }
    audit(ctx, req, 'product.create', 'product', id, { name: v.name, sku_count: skus.length });
    return listProducts(ctx, { includeInactive: true }).find((p) => p.id === id);
  });
}

export function updateProduct(ctx, req, id, data = {}) {
  const cur = get(ctx, 'SELECT * FROM products WHERE id = ?', id);
  if (!cur) throw notFound('商品不存在');
  const v = parseProductData(data, cur);
  return tx(ctx, () => {
    run(
      ctx,
      'UPDATE products SET name=?, category=?, description=?, discount_eligible=?, commission_bp=?, active=?, sort_order=?, updated_at=? WHERE id=?',
      v.name,
      v.category,
      v.description,
      v.discount_eligible,
      v.commission_bp,
      v.active,
      v.sort_order,
      ctx.now(),
      id
    );
    audit(ctx, req, 'product.update', 'product', id, { name: v.name });
    return listProducts(ctx, { includeInactive: true }).find((p) => p.id === id);
  });
}

export function deleteProduct(ctx, req, id) {
  const cur = get(ctx, 'SELECT * FROM products WHERE id = ?', id);
  if (!cur) throw notFound('商品不存在');
  const used =
    get(ctx, 'SELECT COUNT(*) AS c FROM product_skus WHERE product_id = ? AND (id IN (SELECT sku_id FROM product_batches))', id).c +
    get(ctx, 'SELECT COUNT(*) AS c FROM order_items WHERE product_id = ?', id).c;
  if (used > 0) throw conflict('该商品已有库存或消费记录，不能删除，可改为停用', 'PRODUCT_IN_USE');
  tx(ctx, () => {
    run(ctx, 'DELETE FROM product_skus WHERE product_id = ?', id);
    run(ctx, 'DELETE FROM products WHERE id = ?', id);
    audit(ctx, req, 'product.delete', 'product', id, { name: cur.name });
  });
  return { ok: true };
}

export function createSku(ctx, req, productId, data = {}) {
  const p = get(ctx, 'SELECT * FROM products WHERE id = ?', productId);
  if (!p) throw notFound('商品不存在');
  const s = parseSkuData(ctx, data);
  checkBarcodeUnique(ctx, s.barcode);
  return tx(ctx, () => {
    const now = ctx.now();
    const id = insert(
      ctx,
      `INSERT INTO product_skus(product_id, spec, barcode, unit, price_cents, low_stock_threshold, expiry_remind_days, active, sort_order, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      productId,
      s.spec,
      s.barcode,
      s.unit,
      s.price_cents,
      s.low_stock_threshold,
      s.expiry_remind_days,
      s.active,
      s.sort_order,
      now,
      now
    );
    audit(ctx, req, 'sku.create', 'product', productId, { id, spec: s.spec, price_cents: s.price_cents });
    return getSku(ctx, id);
  });
}

export function getSku(ctx, id) {
  const s = get(ctx, 'SELECT * FROM product_skus WHERE id = ?', id);
  if (!s) throw notFound('SKU 不存在');
  const stock = skuStock(ctx, s.id);
  return { ...b01(s, ['active']), stock, low_stock: stock <= Number(s.low_stock_threshold) };
}

export function updateSku(ctx, req, id, data = {}) {
  const cur = get(ctx, 'SELECT * FROM product_skus WHERE id = ?', id);
  if (!cur) throw notFound('SKU 不存在');
  const s = parseSkuData(ctx, data, cur);
  checkBarcodeUnique(ctx, s.barcode, id);
  return tx(ctx, () => {
    run(
      ctx,
      'UPDATE product_skus SET spec=?, barcode=?, unit=?, price_cents=?, low_stock_threshold=?, expiry_remind_days=?, active=?, sort_order=?, updated_at=? WHERE id=?',
      s.spec,
      s.barcode,
      s.unit,
      s.price_cents,
      s.low_stock_threshold,
      s.expiry_remind_days,
      s.active,
      s.sort_order,
      ctx.now(),
      id
    );
    audit(ctx, req, 'sku.update', 'product', cur.product_id, { id, spec: s.spec });
    return getSku(ctx, id);
  });
}

export function deleteSku(ctx, req, id) {
  const cur = get(ctx, 'SELECT * FROM product_skus WHERE id = ?', id);
  if (!cur) throw notFound('SKU 不存在');
  const used =
    get(ctx, 'SELECT COUNT(*) AS c FROM product_batches WHERE sku_id = ?', id).c +
    get(ctx, 'SELECT COUNT(*) AS c FROM stock_moves WHERE sku_id = ?', id).c +
    get(ctx, 'SELECT COUNT(*) AS c FROM order_items WHERE sku_id = ?', id).c;
  if (used > 0) throw conflict('该 SKU 已有库存、出入库或销售记录，不能删除，可改为停用', 'SKU_IN_USE');
  tx(ctx, () => {
    run(ctx, 'DELETE FROM product_skus WHERE id = ?', id);
    audit(ctx, req, 'sku.delete', 'product', cur.product_id, { id, spec: cur.spec });
  });
  return { ok: true };
}

export { skuStock };

// ============ 寄养房型与笼位 ============

export function listRoomTypes(ctx, { includeInactive = false } = {}) {
  const rows = all(ctx, `SELECT * FROM room_types ${includeInactive ? '' : 'WHERE active = 1'} ORDER BY sort_order, id`);
  return rows.map((r) => ({ ...b01(r, ['discount_eligible', 'active']), cage_count: get(ctx, 'SELECT COUNT(*) AS c FROM cages WHERE room_type_id = ?', r.id).c }));
}

function parseRoomTypeData(data, existing = null) {
  const src = { ...(existing || {}), ...data };
  return {
    name: str(src.name, { name: '房型名称', required: true, max: 40 }),
    daily_price_cents: int(src.daily_price_cents, { name: '每日价格（分）', required: true, min: 0, max: 100000000 }),
    discount_eligible: src.discount_eligible === undefined ? 1 : flag(src.discount_eligible, 1),
    description: optionalStr(src.description, { name: '说明', max: 500 }),
    active: src.active === undefined ? 1 : flag(src.active, 1),
    sort_order: src.sort_order === undefined || src.sort_order === null ? 0 : int(src.sort_order, { name: '排序', min: 0, max: 9999 }),
  };
}

export function createRoomType(ctx, req, data = {}) {
  const v = parseRoomTypeData(data);
  return tx(ctx, () => {
    const now = ctx.now();
    const id = insert(
      ctx,
      'INSERT INTO room_types(name, daily_price_cents, discount_eligible, description, active, sort_order, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)',
      v.name,
      v.daily_price_cents,
      v.discount_eligible,
      v.description,
      v.active,
      v.sort_order,
      now,
      now
    );
    audit(ctx, req, 'room_type.create', 'room_type', id, { name: v.name });
    return listRoomTypes(ctx, { includeInactive: true }).find((r) => r.id === id);
  });
}

export function updateRoomType(ctx, req, id, data = {}) {
  const cur = get(ctx, 'SELECT * FROM room_types WHERE id = ?', id);
  if (!cur) throw notFound('房型不存在');
  const v = parseRoomTypeData(data, cur);
  return tx(ctx, () => {
    run(
      ctx,
      'UPDATE room_types SET name=?, daily_price_cents=?, discount_eligible=?, description=?, active=?, sort_order=?, updated_at=? WHERE id=?',
      v.name,
      v.daily_price_cents,
      v.discount_eligible,
      v.description,
      v.active,
      v.sort_order,
      ctx.now(),
      id
    );
    audit(ctx, req, 'room_type.update', 'room_type', id, { name: v.name });
    return listRoomTypes(ctx, { includeInactive: true }).find((r) => r.id === id);
  });
}

export function deleteRoomType(ctx, req, id) {
  const cur = get(ctx, 'SELECT * FROM room_types WHERE id = ?', id);
  if (!cur) throw notFound('房型不存在');
  const used = get(ctx, 'SELECT COUNT(*) AS c FROM cages WHERE room_type_id = ?', id).c + get(ctx, 'SELECT COUNT(*) AS c FROM boardings WHERE room_type_id = ?', id).c;
  if (used > 0) throw conflict('该房型下已有笼位或寄养记录，不能删除，可改为停用', 'ROOM_TYPE_IN_USE');
  tx(ctx, () => {
    run(ctx, 'DELETE FROM room_types WHERE id = ?', id);
    audit(ctx, req, 'room_type.delete', 'room_type', id, { name: cur.name });
  });
  return { ok: true };
}

export function listCages(ctx) {
  const rows = all(
    ctx,
    `SELECT c.*, r.name AS room_type_name, r.daily_price_cents, r.discount_eligible, r.active AS room_type_active
       FROM cages c JOIN room_types r ON r.id = c.room_type_id ORDER BY r.sort_order, r.id, c.sort_order, c.id`
  );
  return rows.map((c) => b01(c, ['disabled', 'discount_eligible', 'room_type_active']));
}

export function createCage(ctx, req, data = {}) {
  const code = str(data.code, { name: '笼位编号', required: true, max: 30 });
  if (get(ctx, 'SELECT id FROM cages WHERE code = ?', code)) throw conflict('笼位编号已存在', 'CAGE_CODE_EXISTS');
  const roomTypeId = int(data.room_type_id, { name: '房型', required: true, min: 1 });
  if (!get(ctx, 'SELECT id FROM room_types WHERE id = ?', roomTypeId)) throw notFound('房型不存在');
  const disabled = flag(data.disabled, 0);
  const note = optionalStr(data.note, { name: '备注', max: 200 });
  const sort_order = data.sort_order === undefined || data.sort_order === null ? 0 : int(data.sort_order, { name: '排序', min: 0, max: 9999 });
  return tx(ctx, () => {
    const now = ctx.now();
    const id = insert(ctx, 'INSERT INTO cages(code, room_type_id, disabled, sort_order, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?)', code, roomTypeId, disabled, sort_order, note, now, now);
    audit(ctx, req, 'cage.create', 'cage', id, { code, room_type_id: roomTypeId });
    return listCages(ctx).find((c) => c.id === id);
  });
}

export function updateCage(ctx, req, id, data = {}) {
  const cur = get(ctx, 'SELECT * FROM cages WHERE id = ?', id);
  if (!cur) throw notFound('笼位不存在');
  const next = { ...cur };
  if (data.code !== undefined) {
    const code = str(data.code, { name: '笼位编号', required: true, max: 30 });
    const dup = get(ctx, 'SELECT id FROM cages WHERE code = ? AND id != ?', code, id);
    if (dup) throw conflict('笼位编号已存在', 'CAGE_CODE_EXISTS');
    next.code = code;
  }
  if (data.room_type_id !== undefined) {
    const rt = int(data.room_type_id, { name: '房型', required: true, min: 1 });
    if (!get(ctx, 'SELECT id FROM room_types WHERE id = ?', rt)) throw notFound('房型不存在');
    next.room_type_id = rt;
  }
  if (data.disabled !== undefined) next.disabled = flag(data.disabled, 0);
  if (data.note !== undefined) next.note = optionalStr(data.note, { name: '备注', max: 200 });
  if (data.sort_order !== undefined) next.sort_order = int(data.sort_order, { name: '排序', min: 0, max: 9999 });
  return tx(ctx, () => {
    run(ctx, 'UPDATE cages SET code=?, room_type_id=?, disabled=?, sort_order=?, note=?, updated_at=? WHERE id=?', next.code, next.room_type_id, next.disabled, next.sort_order, next.note, ctx.now(), id);
    audit(ctx, req, 'cage.update', 'cage', id, { code: next.code, disabled: Boolean(next.disabled) });
    return listCages(ctx).find((c) => c.id === id);
  });
}

export function deleteCage(ctx, req, id) {
  const cur = get(ctx, 'SELECT * FROM cages WHERE id = ?', id);
  if (!cur) throw notFound('笼位不存在');
  const used = get(ctx, 'SELECT COUNT(*) AS c FROM boardings WHERE cage_id = ?', id).c;
  if (used > 0) throw conflict('该笼位已有寄养记录，不能删除，可改为停用', 'CAGE_IN_USE');
  tx(ctx, () => {
    run(ctx, 'DELETE FROM cages WHERE id = ?', id);
    audit(ctx, req, 'cage.delete', 'cage', id, { code: cur.code });
  });
  return { ok: true };
}

// ============ 收款方式 ============

export function listPaymentMethods(ctx, { includeInactive = false } = {}) {
  const rows = all(ctx, `SELECT * FROM payment_methods ${includeInactive ? '' : 'WHERE active = 1'} ORDER BY sort_order, id`);
  return rows.map((r) => b01(r, ['active', 'builtin']));
}

export function createPaymentMethod(ctx, req, data = {}) {
  const name = str(data.name, { name: '收款方式名称', required: true, max: 20 });
  if (get(ctx, 'SELECT id FROM payment_methods WHERE name = ?', name)) throw conflict('该收款方式已存在', 'PAYMENT_METHOD_EXISTS');
  const active = data.active === undefined ? 1 : flag(data.active, 1);
  const sort_order = data.sort_order === undefined || data.sort_order === null ? 0 : int(data.sort_order, { name: '排序', min: 0, max: 9999 });
  return tx(ctx, () => {
    const now = ctx.now();
    const id = insert(ctx, 'INSERT INTO payment_methods(name, active, builtin, sort_order, created_at, updated_at) VALUES (?,?,?,?,?,?)', name, active, 0, sort_order, now, now);
    audit(ctx, req, 'payment_method.create', 'payment_method', id, { name });
    return b01(get(ctx, 'SELECT * FROM payment_methods WHERE id = ?', id), ['active', 'builtin']);
  });
}

export function updatePaymentMethod(ctx, req, id, data = {}) {
  const cur = get(ctx, 'SELECT * FROM payment_methods WHERE id = ?', id);
  if (!cur) throw notFound('收款方式不存在');
  let name = cur.name;
  if (data.name !== undefined) {
    name = str(data.name, { name: '收款方式名称', required: true, max: 20 });
    const dup = get(ctx, 'SELECT id FROM payment_methods WHERE name = ? AND id != ?', name, id);
    if (dup) throw conflict('该收款方式已存在', 'PAYMENT_METHOD_EXISTS');
  }
  const active = data.active === undefined ? cur.active : flag(data.active, 1);
  if (!active) {
    const remaining = get(ctx, 'SELECT COUNT(*) AS c FROM payment_methods WHERE active = 1 AND id != ?', id).c;
    if (remaining === 0) throw conflict('至少保留一种启用中的收款方式', 'LAST_PAYMENT_METHOD');
  }
  return tx(ctx, () => {
    run(ctx, 'UPDATE payment_methods SET name=?, active=?, updated_at=? WHERE id=?', name, active, ctx.now(), id);
    audit(ctx, req, 'payment_method.update', 'payment_method', id, { name, active: Boolean(active) });
    return b01(get(ctx, 'SELECT * FROM payment_methods WHERE id = ?', id), ['active', 'builtin']);
  });
}

export function deletePaymentMethod(ctx, req, id) {
  const cur = get(ctx, 'SELECT * FROM payment_methods WHERE id = ?', id);
  if (!cur) throw notFound('收款方式不存在');
  if (cur.builtin) throw conflict('系统预置的收款方式不能删除，可停用', 'BUILTIN_METHOD');
  tx(ctx, () => {
    run(ctx, 'DELETE FROM payment_methods WHERE id = ?', id);
    audit(ctx, req, 'payment_method.delete', 'payment_method', id, { name: cur.name });
  });
  return { ok: true };
}

// ============ 积分礼品 / 兑换项目 ============

export function listRewards(ctx, { includeInactive = false, forCustomer = false } = {}) {
  const rows = all(ctx, `SELECT * FROM rewards ${includeInactive ? '' : 'WHERE active = 1'} ORDER BY sort_order, id`);
  return rows.map((r) => {
    const out = b01(r, ['active']);
    if (forCustomer) {
      return { id: r.id, name: r.name, type: r.type, points_cost: r.points_cost, stock: r.stock, description: r.description, unlimited: r.stock === null };
    }
    return { ...out, unlimited: r.stock === null };
  });
}

function parseRewardData(data, existing = null) {
  const src = { ...(existing || {}), ...data };
  const stock = src.stock === null || src.stock === '' || src.stock === undefined ? null : int(src.stock, { name: '库存', min: 0, max: 10000000 });
  return {
    name: str(src.name, { name: '项目名称', required: true, max: 60 }),
    type: oneOf(src.type || 'gift', ['gift', 'product', 'service'], { name: '类型' }),
    points_cost: int(src.points_cost, { name: '所需积分', required: true, min: 1, max: 100000000 }),
    stock,
    description: optionalStr(src.description, { name: '说明', max: 500 }),
    active: src.active === undefined ? 1 : flag(src.active, 1),
    sort_order: src.sort_order === undefined || src.sort_order === null ? 0 : int(src.sort_order, { name: '排序', min: 0, max: 9999 }),
  };
}

export function createReward(ctx, req, data = {}) {
  const v = parseRewardData(data);
  return tx(ctx, () => {
    const now = ctx.now();
    const id = insert(
      ctx,
      'INSERT INTO rewards(name, type, points_cost, stock, description, active, sort_order, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
      v.name,
      v.type,
      v.points_cost,
      v.stock,
      v.description,
      v.active,
      v.sort_order,
      now,
      now
    );
    audit(ctx, req, 'reward.create', 'reward', id, { name: v.name, points_cost: v.points_cost });
    return listRewards(ctx, { includeInactive: true }).find((r) => r.id === id);
  });
}

export function updateReward(ctx, req, id, data = {}) {
  const cur = get(ctx, 'SELECT * FROM rewards WHERE id = ?', id);
  if (!cur) throw notFound('兑换项目不存在');
  const v = parseRewardData(data, cur);
  return tx(ctx, () => {
    run(ctx, 'UPDATE rewards SET name=?, type=?, points_cost=?, stock=?, description=?, active=?, sort_order=?, updated_at=? WHERE id=?', v.name, v.type, v.points_cost, v.stock, v.description, v.active, v.sort_order, ctx.now(), id);
    audit(ctx, req, 'reward.update', 'reward', id, { name: v.name, points_cost: v.points_cost, stock: v.stock });
    return listRewards(ctx, { includeInactive: true }).find((r) => r.id === id);
  });
}

export function deleteReward(ctx, req, id) {
  const cur = get(ctx, 'SELECT * FROM rewards WHERE id = ?', id);
  if (!cur) throw notFound('兑换项目不存在');
  const used = get(ctx, 'SELECT COUNT(*) AS c FROM redemptions WHERE reward_id = ?', id).c;
  if (used > 0) throw conflict('该兑换项目已有兑换记录，不能删除，可改为停用', 'REWARD_IN_USE');
  tx(ctx, () => {
    run(ctx, 'DELETE FROM rewards WHERE id = ?', id);
    audit(ctx, req, 'reward.delete', 'reward', id, { name: cur.name });
  });
  return { ok: true };
}

export { bool };
