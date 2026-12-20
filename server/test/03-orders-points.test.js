import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootstrapShop, seedShopData, assertStatus, setClock, relogin, openCard } from './helpers.js';

const T0 = '2026-12-18T10:00:00+08:00'; // 周五（工作日）

async function setupShop() {
  const shop = await bootstrapShop({ nowFn: () => new Date(T0) });
  const data = await seedShopData(shop);
  return { shop, data };
}

test('收银：多宠物订单的会员折扣、手动优惠分摊、积分、兑换、提成与收款', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient, owner: boss, groomer1, groomer2, front } = shop;
  const { cust, pet1, pet2, bathSmall, cutFull, skuFood2kg, skuSnack, rewardUnlimited, rewardGift, plans } = data;
  try {
    // 给 pet1 开银卡（工作日 95 折），给 pet2 开金卡（工作日 90 折）
    await openCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, plan_id: plans.silver.id });
    await openCard(frontClient, { customer_id: cust.id, pet_id: pet2.id, plan_id: plans.gold.id });

    // ---- 1. 先做一单零食（无折扣）攒 60 积分 ----
    const order0 = assertStatus(
      await frontClient.post('/api/orders', {
        customer_id: cust.id,
        items: [{ item_type: 'product', sku_id: skuSnack.id, qty: 4 }],
        payments: [{ method_name: '微信', amount_cents: 6000 }],
      }),
      200,
      '零食订单'
    );
    assert.equal(order0.total_cents, 6000);
    assert.equal(order0.points_earned, 60);
    assert.equal(order0.day_type, 'workday');
    // 商品提成默认归属开单人（前台），比例取商品默认（零食 500）
    assert.equal(order0.items[0].commission_user_id, front.id);
    assert.equal(order0.items[0].commission_bp, 500);
    assert.equal(order0.items[0].commission_cents, 300);
    let custRow = assertStatus(await frontClient.get(`/api/customers/${cust.id}`), 200);
    assert.equal(custRow.points_balance, 60);

    // ---- 2. 多宠物复杂订单报价 ----
    const items = [
      { item_type: 'service', variant_id: bathSmall.id, pet_id: pet1.id, groomer_id: groomer1.id },
      { item_type: 'service', variant_id: cutFull.id, pet_id: pet2.id, groomer_id: groomer2.id },
      { item_type: 'product', sku_id: skuFood2kg.id, qty: 2, pet_id: pet2.id },
      { item_type: 'product', sku_id: skuSnack.id, qty: 1 },
      { item_type: 'reward', reward_id: rewardUnlimited.id, qty: 1 },
    ];
    const quotePayload = { customer_id: cust.id, items, manual_discount_cents: 1000 };
    const q = assertStatus(await frontClient.post('/api/orders/quote', quotePayload), 200, '报价');
    assert.equal(q.day_type, 'workday');
    assert.equal(q.subtotal_cents, 44300);
    assert.equal(q.member_discount_total_cents, 2380);
    assert.equal(q.manual_discount_cents, 1000);
    assert.equal(q.total_cents, 40920);
    assert.equal(q.points_earned, 409);
    assert.equal(q.redeem_points_total, 50);
    const [l1, l2, l3, l4, l5] = q.lines;
    // 服务1：pet1 银卡 95 折，美容师阿杰有个人提成 1000 覆盖服务默认 1500
    assert.equal(l1.member_bp_applied, 9500);
    assert.equal(l1.member_discount_cents, 400);
    assert.equal(l1.line_after_member_cents, 7600);
    assert.equal(l1.order_discount_alloc_cents, 181);
    assert.equal(l1.net_amount_cents, 7419);
    assert.equal(l1.commission_bp, 1000);
    assert.equal(l1.commission_cents, 742);
    // 服务2：不参与会员折扣；默认提成 2000
    assert.equal(l2.discount_eligible, 0);
    assert.equal(l2.member_discount_cents, 0);
    assert.equal(l2.order_discount_alloc_cents, 358);
    assert.equal(l2.net_amount_cents, 14642);
    assert.equal(l2.commission_bp, 2000);
    assert.equal(l2.commission_cents, 2928);
    // 商品1：关联 pet2（金卡 90 折），数量 2
    assert.equal(l3.member_bp_applied, 9000);
    assert.equal(l3.member_discount_cents, 1980);
    assert.equal(l3.line_after_member_cents, 17820);
    assert.equal(l3.order_discount_alloc_cents, 425);
    assert.equal(l3.net_amount_cents, 17395);
    assert.equal(l3.commission_bp, 800);
    assert.equal(l3.commission_cents, 1392);
    // 商品2：不关联宠物，不参与折扣（且商品本身不可折扣）；零食提成比例 500
    assert.equal(l4.member_bp_applied, 10000);
    assert.equal(l4.order_discount_alloc_cents, 36);
    assert.equal(l4.net_amount_cents, 1464);
    assert.equal(l4.commission_bp, 500);
    assert.equal(l4.commission_cents, 73);
    // 礼品行：0 元、不参与优惠分摊、无提成
    assert.equal(l5.unit_price_cents, 0);
    assert.equal(l5.order_discount_alloc_cents, 0);
    assert.equal(l5.net_amount_cents, 0);
    assert.equal(l5.points_cost, 50);
    assert.equal(l5.commission_user_id, null);
    // 分摊总和严格等于手动优惠
    assert.equal(q.lines.reduce((a, l) => a + l.order_discount_alloc_cents, 0), 1000);

    // ---- 3. 收款校验 ----
    let r = await frontClient.post('/api/orders', { ...quotePayload, payments: [{ method_name: '现金', amount_cents: 40000 }] });
    assert.equal(r.status, 400, '收款合计不一致应被拒');
    r = await frontClient.post('/api/orders', { ...quotePayload, payments: [{ method_name: '花呗', amount_cents: 40920 }] });
    assert.equal(r.status, 400, '不可用收款方式应被拒');
    r = await frontClient.post('/api/orders', { ...quotePayload, manual_discount_cents: 50000, payments: [] });
    assert.equal(r.status, 400, '优惠超过折后金额应被拒');

    // ---- 4. 正式开单（分笔收款）----
    const order = assertStatus(
      await frontClient.post('/api/orders', {
        ...quotePayload,
        payments: [
          { method_name: '现金', amount_cents: 20000 },
          { method_name: '微信', amount_cents: 20920 },
        ],
        remark: '两只一起做',
      }),
      200,
      '开单'
    );
    assert.equal(order.order_no.startsWith('S' + '20261218-'), true);
    assert.equal(order.status, 'paid');
    assert.equal(order.total_cents, 40920);
    assert.equal(order.points_earned, 409);
    assert.equal(order.manual_discount_cents, 1000);
    assert.equal(order.member_discount_total_cents, 2380);
    assert.equal(order.payments.length, 2);
    assert.deepEqual(order.payments.map((p) => [p.method_name, p.amount_cents]), [['现金', 20000], ['微信', 20920]]);
    assert.equal(order.items.length, 5);
    assert.equal(order.items[0].pet_name, '豆豆');
    assert.equal(order.items[2].pet_name, '咪咪');
    assert.equal(order.items[2].commission_user_name, '前台小美');
    assert.equal(order.items[2].commission_cents, 1392);

    // 积分：60 - 50 + 409 = 419
    custRow = assertStatus(await frontClient.get(`/api/customers/${cust.id}`), 200);
    assert.equal(custRow.points_balance, 419);
    const ledger = assertStatus(await frontClient.get(`/api/customers/${cust.id}/points`), 200);
    assert.equal(ledger.balance, 419);
    assert.deepEqual(ledger.items.map((x) => [x.type, x.delta, x.balance_after]), [
      ['earn', 409, 419],
      ['redeem', -50, 10],
      ['earn', 60, 60],
    ]);

    // 库存：狗粮 20-2=18，零食 50-4-1=45；FEFO 批次记录成本
    let prod = assertStatus(await frontClient.get('/api/products'), 200).find((p) => p.id === data.prodFood.id);
    assert.equal(prod.skus.find((s) => s.id === skuFood2kg.id).stock, 18);
    prod = assertStatus(await frontClient.get('/api/products'), 200).find((p) => p.id === data.prodSnack.id);
    assert.equal(prod.skus.find((s) => s.id === skuSnack.id).stock, 45);
    const batchesUsed = app.ctx.db.prepare('SELECT * FROM order_item_batches WHERE order_item_id = ?').all(order.items[2].id);
    assert.equal(batchesUsed.length, 1);
    assert.equal(batchesUsed[0].qty, 2);
    assert.equal(batchesUsed[0].cost_cents, 6000);

    // 无限库存礼品：核销后库存仍为无限（null）；核销记录已完成并关联订单
    const rewards = assertStatus(await owner_get_products(shop), 200);
    assert.equal(rewards.find((x) => x.id === rewardUnlimited.id).stock, null);
    const redemptions = assertStatus(await frontClient.get('/api/redemptions'), 200);
    assert.equal(redemptions.length, 1);
    assert.equal(redemptions[0].status, 'completed');
    assert.equal(redemptions[0].source, 'pos');
    assert.equal(redemptions[0].order_id, order.id);
    assert.equal(redemptions[0].points_cost, 50);
    assert.equal(redemptions[0].code, null);

    // ---- 5. 指定商品提成归属人（覆盖默认）----
    const order2 = assertStatus(
      await frontClient.post('/api/orders', {
        customer_id: cust.id,
        items: [{ item_type: 'product', sku_id: skuSnack.id, qty: 2, commission_user_id: groomer1.id }],
        payments: [{ method_name: '现金', amount_cents: 3000 }],
      }),
      200,
      '指定提成归属'
    );
    assert.equal(order2.items[0].commission_user_id, groomer1.id);
    assert.equal(order2.items[0].commission_bp, 1000);
    assert.equal(order2.items[0].commission_cents, 300);

    // 积分不足时不能兑换（新客户 0 分）
    const cust2 = assertStatus(await frontClient.post('/api/customers', { name: '赵先生', phone: '13800000009' }), 200);
    const pet3 = assertStatus(await frontClient.post(`/api/customers/${cust2.id}/pets`, { name: '球球', species: 'dog' }), 200);
    r = await frontClient.post('/api/orders/quote', { customer_id: cust2.id, items: [{ item_type: 'reward', reward_id: rewardGift.id, qty: 1 }] });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'INSUFFICIENT_POINTS');

    // 库存不足
    r = await frontClient.post('/api/orders/quote', { customer_id: cust.id, items: [{ item_type: 'product', sku_id: skuFood2kg.id, qty: 999 }] });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'INSUFFICIENT_STOCK');

    // 服务必须关联宠物且美容师必须可接单
    r = await frontClient.post('/api/orders/quote', { customer_id: cust.id, items: [{ item_type: 'service', variant_id: bathSmall.id, groomer_id: groomer1.id }] });
    assert.equal(r.status, 400);
    r = await frontClient.post('/api/orders/quote', { customer_id: cust.id, items: [{ item_type: 'service', variant_id: bathSmall.id, pet_id: pet1.id, groomer_id: front.id }] });
    assert.equal(r.status, 400);

    // 挂单 / 取单
    const parked = assertStatus(await frontClient.post('/api/parked-orders', { label: '王女士的豆豆', payload: { customer_id: cust.id, items: [] } }), 200);
    const list = assertStatus(await frontClient.get('/api/parked-orders'), 200);
    assert.equal(list.length, 1);
    assert.equal(list[0].label, '王女士的豆豆');
    assert.equal(list[0].creator_name, '前台小美');
    assertStatus(await frontClient.del(`/api/parked-orders/${parked.id}`), 200);
    assert.equal((await frontClient.get('/api/parked-orders')).data.length, 0);
  } finally {
    await app.close();
  }
});

async function owner_get_products(shop) {
  return shop.frontClient.get('/api/rewards?include_inactive=1');
}

test('周末/节假日折扣、手动节假日覆盖；结账当天口径', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient, owner: boss } = shop;
  const { cust, pet1, bathSmall, plans } = data;
  try {
    await openCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, plan_id: plans.silver.id }); // 工作日 95 / 节假日 98
    const q = { customer_id: cust.id, items: [{ item_type: 'service', variant_id: bathSmall.id, pet_id: pet1.id, groomer_id: shop.groomer1.id }] };

    // 周五：工作日 95 折 → 7600
    let r = assertStatus(await frontClient.post('/api/orders/quote', q), 200);
    assert.equal(r.day_type, 'workday');
    assert.equal(r.total_cents, 7600);

    // 周六：节假日 98 折 → 7840
    setClock(shop.app.ctx, '2026-12-19T10:00:00+08:00');
    r = assertStatus(await frontClient.post('/api/orders/quote', q), 200);
    assert.equal(r.day_type, 'holiday');
    assert.equal(r.lines[0].member_bp_applied, 9800);
    assert.equal(r.total_cents, 7840);

    // 2026-12-21 周一：手动设置为节假日 → 按节假日 98 折
    assertStatus(await boss.post('/api/calendar/overrides', { date: '2026-12-21', day_type: 'holiday', name: '店庆' }), 200);
    setClock(shop.app.ctx, '2026-12-21T10:00:00+08:00');
    r = assertStatus(await frontClient.post('/api/orders/quote', q), 200);
    assert.equal(r.day_type, 'holiday');
    assert.equal(r.total_cents, 7840);

    // 手动把周六改为工作日 → 按工作日 95 折
    assertStatus(await boss.post('/api/calendar/overrides', { date: '2026-12-19', day_type: 'workday', name: '调休上班' }), 200);
    setClock(shop.app.ctx, '2026-12-19T10:00:00+08:00');
    r = assertStatus(await frontClient.post('/api/orders/quote', q), 200);
    assert.equal(r.day_type, 'workday');
    assert.equal(r.total_cents, 7600);

    // 删除手动覆盖 → 恢复默认（周六节假日）
    assertStatus(await boss.del('/api/calendar/overrides/2026-12-19'), 200);
    r = assertStatus(await frontClient.post('/api/orders/quote', q), 200);
    assert.equal(r.day_type, 'holiday');

    // 日历接口返回手动覆盖与 ICS 状态
    const cal = assertStatus(await boss.get('/api/calendar?year=2026&month=12'), 200);
    assert.equal(cal.overrides.length, 1);
    assert.equal(cal.overrides[0].date, '2026-12-21');
  } finally {
    await app.close();
  }
});

test('整单退单：库存批次恢复、礼品与积分回滚、负积分允许、权限仅店长', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient, owner: boss, groom1Client } = shop;
  const { cust, pet1, bathSmall, skuFood2kg, rewardGift } = data;
  try {
    // 先攒积分：买零食 10 袋 → 150 元 → 150 积分
    assertStatus(
      await frontClient.post('/api/orders', {
        customer_id: cust.id,
        items: [{ item_type: 'product', sku_id: data.skuSnack.id, qty: 10 }],
        payments: [{ method_name: '现金', amount_cents: 15000 }],
      }),
      200
    );
    // 开一单：洗护 + 狗粮 1 袋 + 礼品（100 分）
    const order = assertStatus(
      await frontClient.post('/api/orders', {
        customer_id: cust.id,
        items: [
          { item_type: 'service', variant_id: bathSmall.id, pet_id: pet1.id, groomer_id: shop.groomer1.id },
          { item_type: 'product', sku_id: skuFood2kg.id, qty: 1 },
          { item_type: 'reward', reward_id: rewardGift.id, qty: 1 },
        ],
        payments: [{ method_name: '微信', amount_cents: 8000 + 9900 }],
      }),
      200,
      '混合订单'
    );
    assert.equal(order.total_cents, 17900);
    assert.equal(order.points_earned, 179);
    // 积分：150 - 100 + 179 = 229
    let c = assertStatus(await frontClient.get(`/api/customers/${cust.id}`), 200);
    assert.equal(c.points_balance, 229);
    // 库存：狗粮 19，礼品 9
    let prod = (await frontClient.get('/api/products')).data.find((p) => p.id === data.prodFood.id);
    assert.equal(prod.skus.find((s) => s.id === skuFood2kg.id).stock, 19);
    assert.equal((await frontClient.get('/api/rewards?include_inactive=1')).data.find((r) => r.id === rewardGift.id).stock, 9);

    // 前台不能退单
    let r = await frontClient.post(`/api/orders/${order.id}/refund`, { reason: 'x' });
    assert.equal(r.status, 403);
    // 美容师不能退单
    r = await groom1Client.post(`/api/orders/${order.id}/refund`, { reason: 'x' });
    assert.equal(r.status, 403);

    // 店长退单
    const refunded = assertStatus(await boss.post(`/api/orders/${order.id}/refund`, { reason: '客户不满意' }), 200, '退单');
    assert.equal(refunded.status, 'refunded');
    assert.equal(refunded.refund_reason, '客户不满意');
    assert.equal(refunded.refunded_by, 1);
    // 积分：229 + 100 - 179 = 150
    c = assertStatus(await frontClient.get(`/api/customers/${cust.id}`), 200);
    assert.equal(c.points_balance, 150);
    // 库存恢复
    prod = (await frontClient.get('/api/products')).data.find((p) => p.id === data.prodFood.id);
    assert.equal(prod.skus.find((s) => s.id === skuFood2kg.id).stock, 20);
    assert.equal((await frontClient.get('/api/rewards?include_inactive=1')).data.find((r) => r.id === rewardGift.id).stock, 10);
    // 兑换记录被取消
    const reds = assertStatus(await frontClient.get('/api/redemptions'), 200);
    assert.equal(reds[0].status, 'cancelled');
    // 流水包含退单返还/扣回
    const ledger = assertStatus(await frontClient.get(`/api/customers/${cust.id}/points`), 200);
    assert.deepEqual(ledger.items.slice(0, 2).map((x) => [x.type, x.delta, x.balance_after]), [
      ['refund_clawback', -179, 150],
      ['refund_restore', 100, 329],
    ]);
    // 不能重复退单
    r = await boss.post(`/api/orders/${order.id}/refund`, { reason: '再退一次' });
    assert.equal(r.status, 409);

    // ---- 负积分场景 ----
    // 新客户：消费 200 元得 200 分 → 线上兑换 100 分礼品 → 退掉原消费单 → 积分 -100（允许为负）
    const cust2 = assertStatus(await frontClient.post('/api/customers', { name: '负分客户', phone: '13800000077' }), 200);
    const created = assertStatus(await frontClient.post(`/api/customers/${cust2.id}/app-account`, { action: 'enable' }), 200);
    const pwa = (await import('./helpers.js')).createClient(app.base);
    assertStatus(await pwa.post('/api/pwa/auth/login', { phone: '13800000077', password: created.generated_password }), 200, '客户登录');
    const bigOrder = assertStatus(
      await frontClient.post('/api/orders', {
        customer_id: cust2.id,
        items: [{ item_type: 'product', sku_id: data.skuFood2kg.id, qty: 2 }],
        payments: [{ method_name: '银行卡', amount_cents: 19800 }],
      }),
      200,
      '大单'
    );
    assert.equal(bigOrder.points_earned, 198);
    // 线上兑换 100 分礼品
    const red = assertStatus(await pwa.post('/api/pwa/redemptions', { reward_id: rewardGift.id }), 200, '线上兑换');
    assert.equal(red.status, 'pending');
    assert.ok(red.code && red.code.length === 8);
    c = assertStatus(await frontClient.get(`/api/customers/${cust2.id}`), 200);
    assert.equal(c.points_balance, 98);
    // 退掉大单 → 98 - 198 = -100
    assertStatus(await boss.post(`/api/orders/${bigOrder.id}/refund`, { reason: '退货' }), 200);
    c = assertStatus(await frontClient.get(`/api/customers/${cust2.id}`), 200);
    assert.equal(c.points_balance, -100);
    // 负积分客户不能继续兑换
    r = await pwa.post('/api/pwa/redemptions', { reward_id: rewardGift.id });
    assert.equal(r.status, 409);
  } finally {
    await app.close();
  }
});

test('预约转开单：预约状态变为已完成并关联订单，不可重复转单', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient } = shop;
  const { cust, pet1, bathSmall, plans } = data;
  try {
    await openCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, plan_id: plans.silver.id });
    // 创建明日周五+1? 用 2026-12-19 周六 10:30 指定美容师 → booked
    const appt = assertStatus(
      await frontClient.post('/api/appointments', {
        customer_id: cust.id,
        pet_id: pet1.id,
        items: [{ variant_id: bathSmall.id }],
        start_at: '2026-12-19 10:30',
        groomer_id: shop.groomer1.id,
        notes: '怕吹风',
      }),
      200,
      '创建预约'
    );
    assert.equal(appt.status, 'booked');
    assert.equal(appt.duration_minutes, 60);
    assert.equal(appt.estimated_price_cents, 8000);

    // 到店 → 服务中
    assertStatus(await frontClient.post(`/api/appointments/${appt.id}/status`, { action: 'arrived' }), 200);
    assertStatus(await frontClient.post(`/api/appointments/${appt.id}/status`, { action: 'in_service' }), 200);

    // 开单关联预约（结账当天为周五 → 工作日，银卡 95 折 → 7600，与预约日期是周六无关）
    const order = assertStatus(
      await frontClient.post('/api/orders', {
        customer_id: cust.id,
        appointment_id: appt.id,
        items: [{ item_type: 'service', variant_id: bathSmall.id, pet_id: pet1.id, groomer_id: shop.groomer1.id }],
        payments: [{ method_name: '现金', amount_cents: 7600 }],
      }),
      200,
      '预约开单'
    );
    assert.equal(order.source, 'appointment');
    assert.equal(order.appointment_id, appt.id);
    assert.equal(order.total_cents, 7600);
    const apptAfter = assertStatus(await frontClient.get(`/api/appointments/${appt.id}`), 200);
    assert.equal(apptAfter.status, 'completed');
    assert.equal(apptAfter.converted_order_id, order.id);

    // 同一预约不能再次开单
    let r = await frontClient.post('/api/orders', {
      customer_id: cust.id,
      appointment_id: appt.id,
      items: [{ item_type: 'service', variant_id: bathSmall.id, pet_id: pet1.id, groomer_id: shop.groomer1.id }],
      payments: [{ method_name: '现金', amount_cents: 7600 }],
    });
    assert.equal(r.status, 409);
  } finally {
    await app.close();
  }
});
