import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootstrapShop, seedShopData, assertStatus, setClock, createClient, openCard, relogin, reloginCustomer, addDaysStr } from './helpers.js';
import { expireRedemptions } from '../src/services/redemptions.js';

const T0 = '2026-12-18T10:00:00+08:00'; // 周五（工作日）

async function setupShop() {
  const shop = await bootstrapShop({ nowFn: () => new Date(T0) });
  const data = await seedShopData(shop);
  return { shop, data };
}

test('库存：FEFO 扣减、出库、盘点盈亏、批次与流水、低库存与临期预警', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient, owner: boss, groom1Client } = shop;
  const { skuFood2kg, cust, pet1 } = data;
  try {
    const today = '2026-12-18';
    // 追加两批：+5 袋 5 天后到期（成本 6200）、+10 袋无到期日（成本 5800）
    const in2 = assertStatus(await frontClient.post(`/api/skus/${skuFood2kg.id}/stock-in`, { qty: 5, cost_cents: 6200, expiry_date: addDaysStr(today, 5) }), 200, '入库批2');
    const in3 = assertStatus(await frontClient.post(`/api/skus/${skuFood2kg.id}/stock-in`, { qty: 10, cost_cents: 5800 }), 200, '入库批3');
    assert.equal(in2.stock, 25);
    assert.equal(in3.stock, 35);

    // 卖 7 袋：FEFO 先扣 5 天后到期的 5 袋，再扣 20 天后到期的 2 袋
    const order = assertStatus(
      await frontClient.post('/api/orders', {
        customer_id: cust.id,
        items: [{ item_type: 'product', sku_id: skuFood2kg.id, qty: 7 }],
        payments: [{ method_name: '现金', amount_cents: 7 * 9900 }],
      }),
      200,
      '销售扣库存'
    );
    const used = app.ctx.db.prepare('SELECT ob.qty, ob.cost_cents, b.expiry_date FROM order_item_batches ob JOIN product_batches b ON b.id = ob.batch_id WHERE ob.order_item_id = ? ORDER BY b.expiry_date').all(order.items[0].id);
    assert.equal(used.length, 2);
    assert.equal(used[0].qty, 5);
    assert.equal(used[0].cost_cents, 6200);
    assert.equal(used[0].expiry_date, addDaysStr(today, 5));
    assert.equal(used[1].qty, 2);
    assert.equal(used[1].cost_cents, 6000);
    assert.equal(used[1].expiry_date, addDaysStr(today, 20));

    let batches = assertStatus(await frontClient.get(`/api/skus/${skuFood2kg.id}/batches`), 200);
    assert.equal(batches.length, 2, '5 天后到期批次已扣完不显示');
    assert.equal(batches[0].qty_remaining, 18);
    assert.equal(batches[1].qty_remaining, 10);

    // 普通出库 3 袋（报损）：从最早到期批次扣
    const out = assertStatus(await frontClient.post(`/api/skus/${skuFood2kg.id}/stock-out`, { qty: 3, note: '包装破损' }), 200);
    assert.equal(out.stock, 25);
    batches = assertStatus(await frontClient.get(`/api/skus/${skuFood2kg.id}/batches`), 200);
    assert.equal(batches[0].qty_remaining, 15);

    // 盘点盘盈：实盘 30 → 盈 5，成本取最近一批 5800
    const st1 = assertStatus(await frontClient.post(`/api/skus/${skuFood2kg.id}/stocktake`, { actual_qty: 30, note: '月末盘点' }), 200);
    assert.equal(st1.diff, 5);
    assert.equal(st1.stock, 30);
    // 盘点盘亏：实盘 20 → 亏 10，FEFO 先扣完 15（18元? no 剩余 15 → 扣 10 → 5 剩）
    const st2 = assertStatus(await frontClient.post(`/api/skus/${skuFood2kg.id}/stocktake`, { actual_qty: 20 }), 200);
    assert.equal(st2.diff, -10);
    assert.equal(st2.stock, 20);
    batches = assertStatus(await frontClient.get(`/api/skus/${skuFood2kg.id}/batches`), 200);
    assert.equal(batches.find((b) => b.expiry_date === addDaysStr(today, 20)).qty_remaining, 5);
    assert.equal(batches.find((b) => b.expiry_date === null && b.cost_cents === 5800).qty_remaining, 10);
    // 盘盈批次成本 5800 的 5 袋也在（共 5+10+5=20）
    assert.equal(batches.reduce((a, b) => a + b.qty_remaining, 0), 20);

    // 流水类型齐全且带操作人
    const moves = assertStatus(await frontClient.get(`/api/stock/moves?sku_id=${skuFood2kg.id}`), 200);
    assert.equal(moves.total, 8); // 初始入库 1 + 追加入库 2 + 销售(跨两批) 2 + 出库 1 + 盘盈 1 + 盘亏 1
    const types = moves.items.map((m) => m.type).sort();
    assert.ok(types.includes('sale') && types.includes('out') && types.includes('adjust_gain') && types.includes('adjust_loss') && types.includes('in'));
    assert.equal(moves.items[0].operator_name, '前台小美');
    const saleMoves = moves.items.filter((m) => m.type === 'sale');
    assert.equal(saleMoves.length, 2, '销售 7 袋跨两个批次 → 两条销售流水');
    assert.equal(saleMoves.reduce((a, m) => a + m.qty_delta, 0), -7);

    // 权限：美容师不能入库/盘点；前台可以
    assert.equal((await groom1Client.post(`/api/skus/${skuFood2kg.id}/stock-in`, { qty: 1, cost_cents: 1 })).status, 403);
    assert.equal((await frontClient.post(`/api/skus/${skuFood2kg.id}/stock-in`, { qty: 0, cost_cents: 100 })).status, 400);
    assert.equal((await frontClient.post(`/api/skus/${skuFood2kg.id}/stock-in`, { qty: 1, cost_cents: -1 })).status, 400);
    assert.equal((await frontClient.post(`/api/skus/${skuFood2kg.id}/stock-out`, { qty: 9999 })).status, 409);

    // ---- 预警 ----
    // 低库存：新建 SKU 门槛 2，入库 2 → 触发
    const lowProd = assertStatus(await boss.post('/api/products', { name: '猫条', skus: [{ spec: '10 支', price_cents: 2500, low_stock_threshold: 2 }] }), 200);
    const lowSku = lowProd.skus[0];
    // 临期：该 SKU 临期提醒 60 天；一批 3 天后到期（4 件），一批已过期（2 件），一批 40 天后到期（4 件）
    assertStatus(await boss.put(`/api/skus/${lowSku.id}`, { expiry_remind_days: 60 }), 200);
    assertStatus(await frontClient.post(`/api/skus/${lowSku.id}/stock-in`, { qty: 4, cost_cents: 1000, expiry_date: addDaysStr(today, 3) }), 200);
    assertStatus(await frontClient.post(`/api/skus/${lowSku.id}/stock-in`, { qty: 2, cost_cents: 1000, expiry_date: addDaysStr(today, -1) }), 200);
    assertStatus(await frontClient.post(`/api/skus/${lowSku.id}/stock-in`, { qty: 4, cost_cents: 1000, expiry_date: addDaysStr(today, 40) }), 200);
    // 默认 30 天提醒的 SKU：40 天后到期不提示；60 天提醒的 lowSku 提示
    const alerts = assertStatus(await frontClient.get('/api/stock/alerts'), 200);
    assert.ok(!alerts.low_stock.some((a) => a.sku_id === lowSku.id), '库存 10 不低于门槛 2');
    const exp = alerts.expiring_batches.filter((b) => b.sku_id === lowSku.id);
    assert.equal(exp.length, 3, '已过期 + 3 天后到期 + 40 天后到期（临期提醒 60 天）');
    const b3 = alerts.expiring_batches.find((b) => b.sku_id === lowSku.id && b.days_left === 3);
    assert.equal(b3.expired, false);
    assert.equal(b3.remind_days, 60);
    const bExpired = alerts.expiring_batches.find((b) => b.sku_id === lowSku.id && b.days_left === -1);
    assert.equal(bExpired.expired, true);

    // 出库 9 件使低库存触发（10 - 9 = 1 ≤ 2）——FEFO 会先扣已过期批次（不计较效期策略，仅测试预警）
    assertStatus(await frontClient.post(`/api/skus/${lowSku.id}/stock-out`, { qty: 9, note: '报损' }), 200);
    const alerts2 = assertStatus(await frontClient.get('/api/stock/alerts'), 200);
    assert.ok(alerts2.low_stock.some((a) => a.sku_id === lowSku.id && a.stock === 1));
  } finally {
    await app.close();
  }
});

test('积分兑换（PWA）：兑换生成核销码、门店核销、取消/过期退回积分与库存', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient } = shop;
  const { cust, skuFood5kg, rewardGift, plans } = data;
  try {
    // 客户 App 账号 + 438 积分（2 袋 5kg 狗粮 438 元）
    const acc = assertStatus(await frontClient.post(`/api/customers/${cust.id}/app-account`, { action: 'enable' }), 200);
    const pwa = createClient(app.base);
    assertStatus(await pwa.post('/api/pwa/auth/login', { phone: '13800000001', password: acc.generated_password }), 200, '客户登录');
    assertStatus(await pwa.post('/api/pwa/auth/password', { old_password: acc.generated_password, new_password: 'mypassword1' }), 200, '改密');
    assertStatus(
      await frontClient.post('/api/orders', {
        customer_id: cust.id,
        items: [{ item_type: 'product', sku_id: skuFood5kg.id, qty: 2 }],
        payments: [{ method_name: '微信', amount_cents: 43800 }],
      }),
      200,
      '攒积分'
    );
    const points = async () => assertStatus(await pwa.get('/api/pwa/points'), 200).balance;
    const stock = async () => assertStatus(await frontClient.get('/api/rewards?include_inactive=1'), 200).find((r) => r.id === rewardGift.id).stock;
    assert.equal(await points(), 438);
    assert.equal(await stock(), 10);

    // ---- 兑换 #1：核销完成 ----
    const r1 = assertStatus(await pwa.post('/api/pwa/redemptions', { reward_id: rewardGift.id }), 200, '线上兑换');
    assert.equal(r1.status, 'pending');
    assert.equal(r1.source, 'pwa');
    assert.equal(r1.points_cost, 100);
    assert.equal(r1.code.length, 8);
    assert.ok(r1.expires_at.startsWith('2027-01-17'), '默认 30 天有效');
    assert.equal(await points(), 338);
    assert.equal(await stock(), 9);
    // 核销码不存在
    let r = await frontClient.post('/api/redemptions/verify', { code: 'ZZZZZZZZ' });
    assert.equal(r.status, 404);
    // 小写核销码也能核销
    const verified = assertStatus(await frontClient.post('/api/redemptions/verify', { code: r1.code.toLowerCase() }), 200, '核销');
    assert.equal(verified.status, 'completed');
    assert.equal(verified.redeemed_by, 2); // 前台小美
    assert.equal(verified.verifier_name, '前台小美');
    assert.ok(verified.redeemed_at);
    // 重复核销 → 409；取消已核销 → 409
    r = await frontClient.post('/api/redemptions/verify', { code: r1.code });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'ALREADY_VERIFIED');
    r = await pwa.post(`/api/pwa/redemptions/${r1.id}/cancel`, {});
    assert.equal(r.status, 409);

    // ---- 兑换 #2：客户取消 → 退回积分与库存 ----
    const r2 = assertStatus(await pwa.post('/api/pwa/redemptions', { reward_id: rewardGift.id }), 200);
    assert.equal(await points(), 238);
    assert.equal(await stock(), 8);
    const c2 = assertStatus(await pwa.post(`/api/pwa/redemptions/${r2.id}/cancel`, {}), 200, '客户取消');
    assert.equal(c2.status, 'cancelled');
    assert.equal(await points(), 338);
    assert.equal(await stock(), 9);

    // ---- 兑换 #3：门店取消 → 通知客户 ----
    const r3 = assertStatus(await pwa.post('/api/pwa/redemptions', { reward_id: rewardGift.id }), 200);
    const c3 = assertStatus(await frontClient.post(`/api/redemptions/${r3.id}/cancel`, { reason: '门店缺货' }), 200, '门店取消');
    assert.equal(c3.status, 'cancelled');
    assert.equal(await points(), 338);
    assert.equal(await stock(), 9);
    const notifCancel = app.ctx.db.prepare("SELECT title, body FROM customer_notifications WHERE customer_id = ? AND title = '兑换已取消' ORDER BY id DESC LIMIT 1").get(cust.id);
    assert.ok(notifCancel.body.includes('宠物玩具球'));

    // ---- 兑换 #4：过期自动退回 ----
    const r4 = assertStatus(await pwa.post('/api/pwa/redemptions', { reward_id: rewardGift.id }), 200);
    assert.equal(await points(), 238);
    assert.equal(await stock(), 8);
    // 跨月后执行过期任务（会话过期，重新登录）
    setClock(shop.app.ctx, '2027-02-01T09:00:00+08:00');
    await relogin(frontClient, 'front', 'front12345');
    await relogin(shop.owner, 'boss', 'boss12345');
    await reloginCustomer(pwa, '13800000001', 'mypassword1');
    const exp = expireRedemptions(shop.app.ctx);
    assert.equal(exp.expired, 1);
    assert.equal(await points(), 338);
    assert.equal(await stock(), 9);
    const row4 = assertStatus(await pwa.get('/api/pwa/redemptions'), 200).find((x) => x.id === r4.id);
    assert.equal(row4.status, 'expired');
    assert.equal(row4.state, 'expired');
    // 过期核销码再核销 → 409 CODE_EXPIRED
    r = await frontClient.post('/api/redemptions/verify', { code: r4.code });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'CODE_EXPIRED');
    // 通知：过期退回
    const notifExp = app.ctx.db.prepare("SELECT COUNT(*) AS c FROM customer_notifications WHERE customer_id = ? AND title = '兑换核销码已过期'").get(cust.id).c;
    assert.equal(notifExp, 1);

    // ---- 库存不足 ----
    const lastOne = assertStatus(await shop.owner.post('/api/rewards', { name: '限量抱枕', type: 'gift', points_cost: 10, stock: 1 }), 200);
    assertStatus(await pwa.post('/api/pwa/redemptions', { reward_id: lastOne.id }), 200);
    r = await pwa.post('/api/pwa/redemptions', { reward_id: lastOne.id });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'REWARD_OUT_OF_STOCK');

    // ---- 积分不足 ----
    const expensive = assertStatus(await shop.owner.post('/api/rewards', { name: '豪华礼包', type: 'gift', points_cost: 99999 }), 200);
    r = await pwa.post('/api/pwa/redemptions', { reward_id: expensive.id });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'INSUFFICIENT_POINTS');

    // 下架项目不可兑换；线上礼品列表仅返回启用中的
    assertStatus(await shop.owner.put(`/api/rewards/${expensive.id}`, { active: false }), 200);
    const list = assertStatus(await pwa.get('/api/pwa/rewards'), 200);
    assert.ok(!list.some((x) => x.id === expensive.id));
    assert.ok(list.every((x) => x.active === undefined && typeof x.unlimited === 'boolean'));
    r = await pwa.post('/api/pwa/redemptions', { reward_id: expensive.id });
    assert.equal(r.status, 409);
  } finally {
    await app.close();
  }
});

test('报表：营收汇总与趋势、排行、提成、商品毛利、CSV 导出（UTF-8 BOM）与权限', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient, owner: boss } = shop;
  const { cust, pet1, pet2, bathSmall, skuFood2kg, skuSnack, rtSmall, cageA1, plans } = data;
  try {
    const today = '2026-12-18';
    // 会员卡费：银卡 199 + 金卡 399
    await openCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, plan_id: plans.silver.id });
    await openCard(frontClient, { customer_id: cust.id, pet_id: pet2.id, plan_id: plans.gold.id });
    // 订单 A：洗护（pet1 银卡 95 折 → 7600，美容师1 提成 10% → 760）+ 狗粮 2kg ×2 关联 pet2（金卡 90 折 → 17820，提成归属前台 8% → 1426）
    // 合计 25420
    const orderA = assertStatus(
      await frontClient.post('/api/orders', {
        customer_id: cust.id,
        items: [
          { item_type: 'service', variant_id: bathSmall.id, pet_id: pet1.id, groomer_id: shop.groomer1.id },
          { item_type: 'product', sku_id: skuFood2kg.id, qty: 2, pet_id: pet2.id },
        ],
        payments: [{ method_name: '微信', amount_cents: 25420 }],
      }),
      200,
      '订单A'
    );
    // 订单 B：零食 ×2 = 3000，随后退单
    const orderB = assertStatus(
      await frontClient.post('/api/orders', {
        customer_id: cust.id,
        items: [{ item_type: 'product', sku_id: skuSnack.id, qty: 2 }],
        payments: [{ method_name: '现金', amount_cents: 3000 }],
      }),
      200,
      '订单B'
    );
    assertStatus(await boss.post(`/api/orders/${orderB.id}/refund`, { reason: '测试退单' }), 200);
    // 寄养：pet2 金卡，标准间 1 天 6000 → 90 折 5400；当天入住当天结算
    const bd = assertStatus(await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet2.id, room_type_id: rtSmall.id, cage_id: cageA1.id, checkin_date: today, expected_checkout_date: addDaysStr(today, 1) }), 200);
    assertStatus(await frontClient.post(`/api/boardings/${bd.id}/checkin`, {}), 200);
    assertStatus(await frontClient.post(`/api/boardings/${bd.id}/settle`, { payments: [{ method_name: '现金', amount_cents: 5400 }] }), 200, '寄养结算');

    // ---- 汇总 ----
    const sum = assertStatus(await boss.get(`/api/reports/summary?from=${today}&to=${today}`), 200);
    assert.equal(sum.order_count, 2);
    assert.equal(sum.order_total_cents, 25420 + 5400);
    assert.equal(sum.subtotal_cents, (8000 + 19800) + 6000);
    assert.equal(sum.member_discount_cents, 400 + 1980 + 600);
    assert.equal(sum.manual_discount_cents, 0);
    assert.equal(sum.member_order_count, 2);
    assert.equal(sum.member_fee_cents, 19900 + 39900);
    assert.equal(sum.total_revenue_cents, 30820 + 59800);
    assert.equal(sum.by_type.service.amount_cents, 7600);
    assert.equal(sum.by_type.product.amount_cents, 17820);
    assert.equal(sum.by_type.boarding.amount_cents, 5400);
    assert.equal(sum.by_type.member_fee.amount_cents, 59800);
    assert.equal(sum.refund_count, 1);
    assert.equal(sum.refund_amount_cents, 3000);
    assert.equal(sum.points_earned, orderA.points_earned + 54);
    // 时间范围校验
    assert.equal((await boss.get('/api/reports/summary?from=2026-12-19&to=2026-12-18')).status, 400);
    assert.equal((await boss.get('/api/reports/summary?from=2025-01-01&to=2026-12-18')).status, 400);
    // 前台/美容师无权访问报表
    assert.equal((await frontClient.get(`/api/reports/summary?from=${today}&to=${today}`)).status, 403);
    assert.equal((await shop.groom1Client.get('/api/reports/commission')).status, 403);

    // ---- 趋势 ----
    const trend = assertStatus(await boss.get(`/api/reports/trend?from=${today}&to=${addDaysStr(today, 2)}`), 200);
    assert.equal(trend.days.length, 3);
    const d0 = trend.days[0];
    assert.equal(d0.date, today);
    assert.equal(d0.service_cents, 7600);
    assert.equal(d0.product_cents, 17820);
    assert.equal(d0.boarding_cents, 5400);
    assert.equal(d0.member_fee_cents, 59800);
    assert.equal(d0.order_revenue_cents, 30820);
    assert.equal(d0.refund_cents, 3000);
    assert.equal(d0.total_cents, 90620);
    assert.equal(trend.days[1].total_cents, 0);

    // ---- 排行 ----
    const rank = assertStatus(await boss.get(`/api/reports/rankings?from=${today}&to=${today}`), 200);
    assert.equal(rank.services[0].qty, 1);
    assert.equal(rank.services[0].amount_cents, 7600);
    assert.equal(rank.services[0].spec, '小型犬');
    assert.equal(rank.products[0].name, '全价狗粮');
    assert.equal(rank.products[0].spec, '2kg');
    assert.equal(rank.products[0].amount_cents, 17820);
    assert.equal(rank.customers[0].name, '王女士');
    assert.equal(rank.customers[0].order_count, 2);
    assert.equal(rank.customers[0].amount_cents, 30820);

    // ---- 提成 ----
    const comm = assertStatus(await boss.get(`/api/reports/commission?from=${today}&to=${today}`), 200);
    const rowG1 = comm.rows.find((r) => r.user_id === shop.groomer1.id);
    const rowFront = comm.rows.find((r) => r.user_id === shop.front.id);
    assert.equal(rowG1.service_count, 1);
    assert.equal(rowG1.service_net_cents, 7600);
    assert.equal(rowG1.service_commission_cents, 760);
    assert.equal(rowG1.product_commission_cents, 0);
    assert.equal(rowFront.product_qty, 2);
    assert.equal(rowFront.product_net_cents, 17820);
    assert.equal(rowFront.product_commission_cents, 1426); // 17820 * 800bp = 1425.6 → 1426
    assert.equal(rowFront.service_commission_cents, 0);
    assert.equal(comm.total_commission_cents, 760 + 1426);
    // 退单的商品不参加提成统计
    assert.equal(comm.rows.some((r) => r.user_id === shop.groomer2.id), false);

    // ---- 商品毛利 ----
    const pp = assertStatus(await boss.get(`/api/reports/product-profit?from=${today}&to=${today}`), 200);
    assert.equal(pp.items.length, 1);
    const f = pp.items[0];
    assert.equal(f.name, '全价狗粮');
    assert.equal(f.qty_sold, 2);
    assert.equal(f.revenue_cents, 17820);
    assert.equal(f.cost_cents, 12000);
    assert.equal(f.profit_cents, 5820);
    assert.equal(f.margin_bp, 3266);
    assert.equal(pp.totals.profit_cents, 5820);

    // ---- CSV 导出 ----
    async function exportCsv(type, query = '') {
      const res = await boss.req('GET', `/api/reports/export/${type}${query}`);
      assert.equal(res.status, 200, `导出 ${type}`);
      assert.ok((res.headers.get('content-type') || '').includes('text/csv'));
      assert.ok(res.data.length > 3 && res.data[0] === 0xef && res.data[1] === 0xbb && res.data[2] === 0xbf, 'UTF-8 BOM');
      return res.data.toString('utf8');
    }
    const ordersCsv = await exportCsv('orders', `?from=${today}&to=${today}`);
    assert.ok(ordersCsv.includes('订单号'));
    assert.ok(ordersCsv.includes(orderA.order_no));
    assert.ok(ordersCsv.includes('已退单'));
    assert.ok(ordersCsv.includes('收银台'));
    const commCsv = await exportCsv('commission', `?from=${today}&to=${today}`);
    assert.ok(commCsv.includes('汇总') && commCsv.includes('明细') && commCsv.includes('美容师阿杰'));
    const ppCsv = await exportCsv('product-profit', `?from=${today}&to=${today}`);
    assert.ok(ppCsv.includes('全价狗粮') && ppCsv.includes('58.20'));
    const revCsv = await exportCsv('revenue', `?from=${today}&to=${today}`);
    assert.ok(revCsv.includes('906.20'));
    const membersCsv = await exportCsv('members');
    assert.ok(membersCsv.includes('银卡') && membersCsv.includes('生效中'));
    assert.equal((await frontClient.req('GET', '/api/reports/export/orders')).status, 403);
    assert.equal((await boss.req('GET', '/api/reports/export/unknown')).status, 400);

    // ---- 仪表盘 ----
    // 造一些待办与预警：待付款会员卡订单、待核销兑换（先让客户有积分）、疫苗、会员临期、低库存
    assertStatus(await frontClient.post('/api/member-orders', { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.diamond.id }), 200);
    assertStatus(await frontClient.post(`/api/pets/${pet1.id}/vaccines`, { type: 'rabies', name: '狂犬疫苗', record_date: today, next_due_date: addDaysStr(today, 5) }), 200);
    app.ctx.db.prepare("UPDATE memberships SET expires_at = ? WHERE pet_id = ? AND plan_id = ?").run(addDaysStr(today, 10), pet1.id, plans.silver.id);
    const lowProd = assertStatus(await boss.post('/api/products', { name: '试吃包', skus: [{ spec: '50g', price_cents: 900, low_stock_threshold: 2 }] }), 200);
    assertStatus(await frontClient.post(`/api/skus/${lowProd.skus[0].id}/stock-in`, { qty: 2, cost_cents: 400, expiry_date: addDaysStr(today, 2) }), 200);
    // 今日预约：一个待确认、一个已预约
    assertStatus(await frontClient.post('/api/appointments', { customer_id: cust.id, pet_id: pet1.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-18 15:00' }), 200);
    assertStatus(await frontClient.post('/api/appointments', { customer_id: cust.id, pet_id: pet2.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-18 16:00', groomer_id: shop.groomer1.id }), 200);

    const dash = assertStatus(await frontClient.get('/api/dashboard'), 200);
    assert.equal(dash.date, today);
    assert.equal(dash.today_revenue.total_cents, 30820 + 59800);
    assert.equal(dash.today_revenue.order_count, 2);
    assert.equal(dash.today_revenue.member_fee_cents, 59800);
    assert.equal(dash.appointments.total, 2);
    assert.equal(dash.appointments.pending, 1);
    assert.equal(dash.appointments.counts.booked, 1);
    assert.equal(dash.todos.pending_card_orders, 1);
    assert.equal(dash.alerts.low_stock.some((a) => a.sku_id === lowProd.skus[0].id), true);
    assert.equal(dash.alerts.expiring_batches.some((b) => b.sku_id === lowProd.skus[0].id && b.days_left === 2), true);
    assert.equal(dash.alerts.expiring_memberships.length, 1);
    assert.equal(dash.alerts.expiring_memberships[0].pet_name, '豆豆');
    assert.equal(dash.alerts.vaccine_due.length, 1);
    assert.equal(dash.alerts.vaccine_due[0].name, '狂犬疫苗');
    // 美容师不能访问工作台
    assert.equal((await shop.groom1Client.get('/api/dashboard')).status, 403);
  } finally {
    await app.close();
  }
});
