import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootstrapShop, seedShopData, assertStatus, createClient } from './helpers.js';

const T0 = '2026-12-18T10:00:00+08:00';

async function setup() {
  const shop = await bootstrapShop({ nowFn: () => new Date(T0) });
  const data = await seedShopData(shop);
  return { shop, data };
}

test('v2.1 App 扫码入库：进价/到期日可留空、已建档直接入库、未建档现场建品建档、权限与校验', async () => {
  const { shop, data } = await setup();
  const { app, frontClient, groom1Client, base } = shop;
  const { skuFood2kg } = data;
  try {
    // 1. 进价留空默认 0；到期日留空
    const inNoCost = assertStatus(await frontClient.post(`/api/skus/${skuFood2kg.id}/stock-in`, { qty: 3 }), 200, '进价留空入库');
    assert.equal(inNoCost.batch.cost_cents, 0);
    assert.equal(inNoCost.batch.expiry_date, null);
    assert.equal(inNoCost.batch.qty_initial, 3);
    assert.equal((await frontClient.post(`/api/skus/${skuFood2kg.id}/stock-in`, { qty: 1, cost_cents: -5 })).status, 400);

    // 2. 已建档条码扫码入库（进价留空）
    const barcode = skuFood2kg.barcode;
    assert.ok(barcode, '种子 SKU 应有条码');
    const before = assertStatus(await frontClient.get(`/api/skus/${skuFood2kg.id}/batches`), 200);
    const existing = assertStatus(await frontClient.post('/api/app/barcode/stock-in', { barcode, qty: 7 }), 200, '扫码入库已建档');
    assert.equal(existing.created_product, null);
    assert.equal(existing.sku.id, skuFood2kg.id);
    assert.equal(existing.batch.qty_initial, 7);
    assert.equal(existing.batch.cost_cents, 0);
    assert.equal(existing.stock, before.reduce((a, x) => a + Number(x.qty_remaining), 0) + 7);
    assert.equal(existing.batch.expiry_date, null);

    // 3. 未建档条码且未带商品信息 → 409 BARCODE_NOT_FOUND
    let r = await frontClient.post('/api/app/barcode/stock-in', { barcode: '9990001112223', qty: 5 });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'BARCODE_NOT_FOUND');

    // 4. 现场新建商品+SKU 并入库（条码自动带入、进价/到期日可留空）
    r = assertStatus(
      await frontClient.post('/api/app/barcode/stock-in', {
        barcode: '9990001112223',
        qty: 12,
        cost_cents: 350,
        expiry_date: '2027-06-30',
        note: '扫码建档',
        new_product: { name: '冻干鸡肉粒', category: '零食', sku: { spec: '100g', unit: '袋', price_cents: 1990 } },
      }),
      200,
      '扫码现场建品入库'
    );
    assert.equal(r.created_product.name, '冻干鸡肉粒');
    assert.equal(r.created_product.skus.length, 1);
    assert.equal(r.created_product.skus[0].barcode, '9990001112223');
    assert.equal(r.sku.id, r.created_product.skus[0].id);
    assert.equal(r.batch.sku_id, r.sku.id);
    assert.equal(r.batch.qty_initial, 12);
    assert.equal(r.batch.cost_cents, 350);
    assert.equal(r.batch.expiry_date, '2027-06-30');
    assert.equal(r.stock, 12);
    const prods = assertStatus(await frontClient.get('/api/products'), 200);
    assert.ok(prods.some((p) => p.name === '冻干鸡肉粒' && p.skus[0].barcode === '9990001112223'));

    // 5. 再扫同一条码走已建档入库
    r = assertStatus(await frontClient.post('/api/app/barcode/stock-in', { barcode: '9990001112223', qty: 3, cost_cents: 300 }), 200);
    assert.equal(r.created_product, null);
    assert.equal(r.stock, 15);

    // 6. 校验：缺条码/数量非法/日期非法 → 400；新建商品缺名称/规格/售价 → 400
    assert.equal((await frontClient.post('/api/app/barcode/stock-in', { qty: 1 })).status, 400);
    assert.equal((await frontClient.post('/api/app/barcode/stock-in', { barcode: 'abc', qty: 0 })).status, 400);
    assert.equal((await frontClient.post('/api/app/barcode/stock-in', { barcode: 'abc', qty: 1, expiry_date: '2027-13-01' })).status, 400);
    r = await frontClient.post('/api/app/barcode/stock-in', { barcode: '9990001112224', qty: 1, new_product: { name: '', sku: { spec: '1个', price_cents: 100 } } });
    assert.equal(r.status, 400);
    r = await frontClient.post('/api/app/barcode/stock-in', { barcode: '9990001112224', qty: 1, new_product: { name: '缺规格', sku: { price_cents: 100 } } });
    assert.equal(r.status, 400);
    // 校验失败不会留下半成品商品
    const after = assertStatus(await frontClient.get('/api/products'), 200);
    assert.ok(!after.some((p) => p.name === '缺规格'));

    // 7. 权限：美容师 403；老板可用；未登录 401
    assert.equal((await groom1Client.post('/api/app/barcode/stock-in', { barcode, qty: 1 })).status, 403);
    assertStatus(await shop.owner.post('/api/app/barcode/stock-in', { barcode, qty: 1, cost_cents: 100 }), 200, '老板扫码入库');
    assert.equal((await createClient(base).post('/api/app/barcode/stock-in', { barcode, qty: 1 })).status, 401);
  } finally {
    await app.close();
  }
});
