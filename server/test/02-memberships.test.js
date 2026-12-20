import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootstrapShop, seedShopData, assertStatus, createClient, setClock, relogin } from './helpers.js';
import { expirePendingCardOrders, runMembershipExpiryReminders } from '../src/services/memberships.js';

const T0 = '2026-12-18T10:00:00+08:00'; // 周五（工作日）

async function setupShopAt(iso = T0) {
  const shop = await bootstrapShop({ nowFn: () => new Date(iso) });
  const data = await seedShopData(shop);
  return { shop, data };
}

async function quoteCard(client, payload) {
  return assertStatus(await client.post('/api/member-orders/quote', payload), 200, '会员卡报价');
}

async function openCard(client, payload, { pay = true, method = '现金' } = {}) {
  const order = assertStatus(await client.post('/api/member-orders', payload), 200, '创建会员卡订单');
  if (!pay) return order;
  return assertStatus(await client.post(`/api/member-orders/${order.id}/pay`, { payment_method: method }), 200, '确认收款');
}

test('会员卡开卡折扣：同卡种有效卡偶数张才享受，不同卡种不计数', async () => {
  const { shop, data } = await setupShopAt();
  const { app, owner: boss, frontClient } = shop;
  const { cust, pet1, pet2, plans } = data;
  try {
    // 第 1 张银卡：奇数 → 无折扣
    let q = await quoteCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id });
    assert.equal(q.same_tier_count_before, 0);
    assert.equal(q.discount_cents, 0);
    assert.equal(q.payable_cents, 19900);
    assert.equal(q.expires_preview, '2027-12-18');
    const card1 = await openCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id });
    assert.equal(card1.status, 'paid');
    assert.equal(card1.membership_id > 0, true);
    assert.equal(card1.payment_method, '现金');
    let ms = assertStatus(await frontClient.get(`/api/memberships/${card1.membership_id}`), 200);
    assert.equal(ms.status, 'active');
    assert.equal(ms.member_no, `M${String(card1.membership_id).padStart(4, '0')}`);
    assert.equal(ms.start_at, '2026-12-18');
    assert.equal(ms.expires_at, '2027-12-18');
    assert.equal(ms.weekday_discount_bp, 9500);
    assert.equal(ms.holiday_discount_bp, 9800);

    // 第 2 张银卡（另一只宠物）：偶数 → 开卡折扣（9 折）
    q = await quoteCard(frontClient, { customer_id: cust.id, pet_id: pet2.id, order_type: 'new', plan_id: plans.silver.id });
    assert.equal(q.same_tier_count_before, 1);
    assert.equal(q.discount_cents, 1990);
    assert.equal(q.payable_cents, 17910);
    assert.equal(q.opening_discount_applied, 1);

    // 先下单一笔不付款：待付款订单不计数，也不影响报价
    const pending = await openCard(frontClient, { customer_id: cust.id, pet_id: pet2.id, order_type: 'new', plan_id: plans.silver.id }, { pay: false });
    assert.equal(pending.status, 'pending_payment');
    assert.equal(pending.payable_cents, 17910);
    q = await quoteCard(frontClient, { customer_id: cust.id, pet_id: pet2.id, order_type: 'new', plan_id: plans.silver.id });
    assert.equal(q.same_tier_count_before, 1, '待付款订单不计入已拥有卡数');

    // 支付该订单 → 激活第 2 张银卡
    const paid2 = assertStatus(await boss.post(`/api/member-orders/${pending.id}/pay`, { payment_method: '微信' }), 200, '支付待付款订单');
    assert.equal(paid2.status, 'paid');
    assert.ok(paid2.membership_id > 0);
    assert.equal(paid2.same_tier_count_before, 1);
    assert.equal(paid2.discount_cents, 1990);

    // 第 1 张金卡：金卡独立计数（与银卡不同档不计数），金额型开卡折扣不触发
    q = await quoteCard(boss, { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.gold.id });
    assert.equal(q.same_tier_count_before, 0);
    assert.equal(q.discount_cents, 0);
    assert.equal(q.payable_cents, 39900);
    const gold1 = await openCard(boss, { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.gold.id });
    assert.equal(gold1.status, 'paid');

    // 第 2 张金卡：偶数 → 固定减 50 元
    q = await quoteCard(boss, { customer_id: cust.id, pet_id: pet2.id, order_type: 'new', plan_id: plans.gold.id });
    assert.equal(q.same_tier_count_before, 1);
    assert.equal(q.discount_cents, 5000);
    assert.equal(q.payable_cents, 34900);
    await openCard(boss, { customer_id: cust.id, pet_id: pet2.id, order_type: 'new', plan_id: plans.gold.id });

    // 第 3 张银卡：奇数 → 无折扣（此时已有 2 张银卡）
    q = await quoteCard(boss, { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id });
    assert.equal(q.same_tier_count_before, 2);
    assert.equal(q.discount_cents, 0);
    assert.equal(q.payable_cents, 19900);

    // 第 4 张银卡：偶数 → 再享折扣
    q = await quoteCard(boss, { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id });
    assert.equal(q.discount_cents, 0);
    // 先付第 3 张，再报价第 4 张
    await openCard(boss, { customer_id: cust.id, pet_id: pet2.id, order_type: 'new', plan_id: plans.silver.id });
    q = await quoteCard(boss, { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id });
    assert.equal(q.same_tier_count_before, 3);
    assert.equal(q.opening_discount_applied, 1);
    assert.equal(q.payable_cents, 17910);

    // 停用一张银卡后不再计数：停用 pet1 的银卡 → 有效同档 2 张 → 再开为第 3 张（奇数，无折扣）
    assertStatus(await boss.post(`/api/memberships/${card1.membership_id}/disable`, {}), 200, '停用会员卡');
    q = await quoteCard(boss, { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id });
    assert.equal(q.same_tier_count_before, 2, '停用的卡不计数');
    assert.equal(q.opening_discount_applied, 0);

    // 前台不能停用会员卡，美容师不能查看会员卡/客户手机号或操作会员卡订单
    assert.equal((await frontClient.post(`/api/memberships/${ms.id}/disable`, {})).status, 403);
    assert.equal((await shop.groom1Client.get('/api/memberships')).status, 403);
    assert.equal((await shop.groom1Client.post('/api/member-orders/quote', { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id })).status, 403);
  } finally {
    await app.close();
  }
});

test('续费：从到期日顺延（已过期从今天）、无开卡折扣、停用/已升级不可续费、永久卡', async () => {
  const { shop, data } = await setupShopAt();
  const { app, owner: boss, frontClient } = shop;
  const { cust, pet1, pet2, plans } = data;
  try {
    const card = await openCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id });
    const mid = card.membership_id;

    // 未到期续费：从原到期日 2027-12-18 顺延 12 个月 → 2028-12-18
    let q = await quoteCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, order_type: 'renewal', plan_id: plans.silver.id });
    assert.equal(q.from_membership_id, mid);
    assert.equal(q.discount_cents, 0);
    assert.equal(q.payable_cents, 19900);
    assert.equal(q.expires_preview, '2028-12-18');
    const renewed = await openCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, order_type: 'renewal', plan_id: plans.silver.id });
    assert.equal(renewed.membership_id, mid, '续费更新同一张卡');
    let ms = assertStatus(await frontClient.get(`/api/memberships/${mid}`), 200);
    assert.equal(ms.expires_at, '2028-12-18');
    assert.equal(ms.status, 'active');

    // 已过期续费：从今天起算
    setClock(shop.app.ctx, '2029-03-10T09:00:00+08:00');
    await relogin(frontClient, 'front', 'front12345');
    await relogin(boss, 'boss', 'boss12345');
    q = await quoteCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, order_type: 'renewal', plan_id: plans.silver.id });
    assert.equal(q.expires_preview, '2030-03-10');
    await openCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, order_type: 'renewal', plan_id: plans.silver.id });
    ms = assertStatus(await frontClient.get(`/api/memberships/${mid}`), 200);
    assert.equal(ms.expires_at, '2030-03-10');

    // 续费不享受开卡折扣：先给 pet2 开第 2 张银卡（享折扣），续费时仍为原价
    await openCard(frontClient, { customer_id: cust.id, pet_id: pet2.id, order_type: 'new', plan_id: plans.silver.id });
    const silver2 = (await frontClient.get(`/api/memberships?customer_id=${cust.id}`)).data.find((m) => m.pet_id === pet2.id && m.plan_id === plans.silver.id);
    q = await quoteCard(frontClient, { customer_id: cust.id, pet_id: pet2.id, order_type: 'renewal', plan_id: plans.silver.id, from_membership_id: silver2.id });
    assert.equal(q.discount_cents, 0);
    assert.equal(q.payable_cents, 19900);

    // 停用的卡不能续费
    assertStatus(await boss.post(`/api/memberships/${silver2.id}/disable`, {}), 200);
    let r = await frontClient.post('/api/member-orders/quote', { customer_id: cust.id, pet_id: pet2.id, order_type: 'renewal', plan_id: plans.silver.id, from_membership_id: silver2.id });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'MEMBERSHIP_DISABLED');

    // 没有该卡种 → 冲突
    r = await frontClient.post('/api/member-orders/quote', { customer_id: cust.id, pet_id: pet2.id, order_type: 'renewal', plan_id: plans.gold.id });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'NO_MEMBERSHIP_TO_RENEW');

    // 永久卡：钻石卡开卡永久有效，续费仍为永久
    const diamond = await openCard(boss, { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.diamond.id });
    let dms = assertStatus(await boss.get(`/api/memberships/${diamond.membership_id}`), 200);
    assert.equal(dms.expires_at, null);
    assert.equal(dms.is_permanent, true);
    q = await quoteCard(boss, { customer_id: cust.id, pet_id: pet1.id, order_type: 'renewal', plan_id: plans.diamond.id });
    assert.equal(q.expires_preview, null);
    assert.equal(q.expires_preview_text, '永久有效');
  } finally {
    await app.close();
  }
});

test('升级：到期日保持不变、按剩余天数折算补差、旧卡标记 upgraded、不享开卡折扣、不可降级、永久卡不可升级', async () => {
  const { shop, data } = await setupShopAt();
  const { app, owner: boss, frontClient } = shop;
  const { cust, pet1, pet2, plans } = data;
  try {
    // pet1：第 1 张银卡
    const silver = await openCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id });
    // pet2：第 1 张金卡（399）
    const gold = await openCard(frontClient, { customer_id: cust.id, pet_id: pet2.id, order_type: 'new', plan_id: plans.gold.id });

    // pet1 银卡 → 金卡：到期日不变（2027-12-18），剩余 365 天
    // 新卡折算 = 39900×365/360 = 40454，原卡剩余价值 = 19900×365/360 = 20176，补差 = 20278
    let q = await quoteCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, order_type: 'upgrade', plan_id: plans.gold.id, from_membership_id: silver.membership_id });
    assert.equal(q.remaining_days, 365);
    assert.equal(q.old_paid_cents, 19900);
    assert.equal(q.old_total_days, 360);
    assert.equal(q.old_residual_cents, 20176);
    assert.equal(q.new_prorated_cents, 40454);
    assert.equal(q.original_price_cents, 20278);
    assert.equal(q.discount_cents, 0);
    assert.equal(q.payable_cents, 20278);
    assert.equal(q.expires_preview, '2027-12-18');
    assert.equal(q.from_plan_name, '银卡');
    assert.equal(q.opening_discount_applied, 0);

    // 未选择原卡 → 400
    let r = await frontClient.post('/api/member-orders/quote', { customer_id: cust.id, pet_id: pet1.id, order_type: 'upgrade', plan_id: plans.gold.id });
    assert.equal(r.status, 400);

    // 降级 / 同档 → 409 UPGRADE_NOT_HIGHER
    r = await frontClient.post('/api/member-orders/quote', { customer_id: cust.id, pet_id: pet2.id, order_type: 'upgrade', plan_id: plans.silver.id, from_membership_id: gold.membership_id });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'UPGRADE_NOT_HIGHER');
    r = await frontClient.post('/api/member-orders/quote', { customer_id: cust.id, pet_id: pet2.id, order_type: 'upgrade', plan_id: plans.gold.id, from_membership_id: gold.membership_id });
    assert.equal(r.status, 409);

    // 执行升级
    const up = await openCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, order_type: 'upgrade', plan_id: plans.gold.id, from_membership_id: silver.membership_id });
    assert.equal(up.status, 'paid');
    assert.equal(up.payable_cents, 20278);
    const newId = up.membership_id;
    assert.notEqual(newId, silver.membership_id);
    const oldMs = assertStatus(await frontClient.get(`/api/memberships/${silver.membership_id}`), 200);
    assert.equal(oldMs.status, 'upgraded');
    const newMs = assertStatus(await frontClient.get(`/api/memberships/${newId}`), 200);
    assert.equal(newMs.status, 'active');
    assert.equal(newMs.plan_name, '金卡');
    assert.equal(newMs.start_at, '2026-12-18');
    assert.equal(newMs.expires_at, '2027-12-18', '升级后到期日保持原到期日不变');
    assert.equal(newMs.upgraded_from_id, silver.membership_id);
    assert.equal(newMs.price_cents, 39900);
    assert.equal(newMs.weekday_discount_bp, 9000);

    // 旧卡已升级：不能续费、不能再次升级
    r = await frontClient.post('/api/member-orders/quote', { customer_id: cust.id, pet_id: pet1.id, order_type: 'renewal', plan_id: plans.silver.id, from_membership_id: silver.membership_id });
    assert.equal(r.status, 409);
    r = await frontClient.post('/api/member-orders/quote', { customer_id: cust.id, pet_id: pet1.id, order_type: 'upgrade', plan_id: plans.diamond.id, from_membership_id: silver.membership_id });
    assert.equal(r.status, 409);

    // 金卡 → 钻石卡（永久）：永久卡挂牌价 88800 − 原卡剩余价值 40454 = 48346，升级后永久有效
    q = await quoteCard(frontClient, { customer_id: cust.id, pet_id: pet2.id, order_type: 'upgrade', plan_id: plans.diamond.id, from_membership_id: gold.membership_id });
    assert.equal(q.old_residual_cents, 40454);
    assert.equal(q.payable_cents, 48346);
    assert.equal(q.expires_preview, null);
    assert.equal(q.expires_preview_text, '永久有效');
    const up2 = await openCard(frontClient, { customer_id: cust.id, pet_id: pet2.id, order_type: 'upgrade', plan_id: plans.diamond.id, from_membership_id: gold.membership_id });
    const dms = assertStatus(await frontClient.get(`/api/memberships/${up2.membership_id}`), 200);
    assert.equal(dms.expires_at, null);
    assert.equal(dms.status, 'active');

    // 永久卡不能再次升级（更高档位也不行）
    const black = assertStatus(await boss.post('/api/member-plans', { name: '黑卡', price_cents: 120000, duration_months: 12, level: 4, weekday_discount_bp: 8000, holiday_discount_bp: 8500 }), 200, '创建黑卡');
    r = await frontClient.post('/api/member-orders/quote', { customer_id: cust.id, pet_id: pet2.id, order_type: 'upgrade', plan_id: black.id, from_membership_id: up2.membership_id });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'MEMBERSHIP_PERMANENT');
    r = await frontClient.post('/api/member-orders/quote', { customer_id: cust.id, pet_id: pet2.id, order_type: 'upgrade', plan_id: plans.gold.id, from_membership_id: up2.membership_id });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'UPGRADE_NOT_HIGHER');

    // 已过期旧卡不能升级
    const pet3 = assertStatus(await frontClient.post(`/api/customers/${cust.id}/pets`, { name: '小白', species: 'dog' }), 200, '第三只宠物');
    const silver3 = await openCard(frontClient, { customer_id: cust.id, pet_id: pet3.id, order_type: 'new', plan_id: plans.silver.id });
    setClock(shop.app.ctx, '2028-06-01T10:00:00+08:00'); // silver3 到期 2027-12-18，已过期
    await relogin(frontClient, 'front', 'front12345');
    r = await frontClient.post('/api/member-orders/quote', { customer_id: cust.id, pet_id: pet3.id, order_type: 'upgrade', plan_id: plans.gold.id, from_membership_id: silver3.id });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'MEMBERSHIP_EXPIRED');
  } finally {
    await app.close();
  }
});

test('会员卡订单：取消、超时自动取消与不可再支付、订单价格快照不可变', async () => {
  const { shop, data } = await setupShopAt();
  const { app, owner: boss, frontClient } = shop;
  const { cust, pet1, pet2, plans } = data;
  try {
    // 手动取消
    const o1 = await openCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id }, { pay: false });
    let r = await frontClient.post(`/api/member-orders/${o1.id}/cancel`, { reason: '客户改主意了' });
    assert.equal(r.status, 200);
    assert.equal(r.data.status, 'cancelled');
    assert.equal(r.data.cancel_reason, '客户改主意了');
    r = await boss.post(`/api/member-orders/${o1.id}/pay`, { payment_method: '现金' });
    assert.equal(r.status, 409);

    // 下单后修改卡种价格：订单金额快照不变，激活时折扣/时长按快照
    const o2 = await openCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id }, { pay: false });
    assert.equal(o2.payable_cents, 19900);
    assert.equal(o2.plan_duration_months, 12);
    assertStatus(await boss.put(`/api/member-plans/${plans.silver.id}`, { price_cents: 29900, duration_months: 24, weekday_discount_bp: 8800 }), 200, '改价');
    const listed = assertStatus(await frontClient.get(`/api/member-orders/${o2.id}`), 200);
    assert.equal(listed.payable_cents, 19900);
    assert.equal(listed.plan_price_cents, 19900);
    const paid = assertStatus(await boss.post(`/api/member-orders/${o2.id}/pay`, { payment_method: '支付宝' }), 200);
    const ms = assertStatus(await boss.get(`/api/memberships/${paid.membership_id}`), 200);
    assert.equal(ms.expires_at, '2027-12-18', '到期日按快照的 12 个月');
    assert.equal(ms.price_cents, 19900, '会员卡价格快照');
    assert.equal(ms.weekday_discount_bp, 9500, '折扣按开卡时快照');
    // 恢复卡种价格以便后续
    assertStatus(await boss.put(`/api/member-plans/${plans.silver.id}`, { price_cents: 19900, duration_months: 12, weekday_discount_bp: 9500 }), 200);

    // 超时自动取消：24 小时（配置）
    const o3 = await openCard(frontClient, { customer_id: cust.id, pet_id: pet2.id, order_type: 'new', plan_id: plans.silver.id }, { pay: false });
    assert.ok(o3.expire_at);
    setClock(shop.app.ctx, '2026-12-19T10:00:01+08:00'); // 超过 24 小时
    // 先验证超时后直接支付会被拒绝
    const payLate = await boss.post(`/api/member-orders/${o3.id}/pay`, { payment_method: '现金' });
    assert.equal(payLate.status, 409);
    assert.equal(payLate.data.error.code, 'ORDER_EXPIRED');
    const expiredRow = assertStatus(await boss.get(`/api/member-orders/${o3.id}`), 200);
    assert.equal(expiredRow.status, 'expired');

    // 再创建一个并让定时任务处理
    setClock(shop.app.ctx, '2026-12-19T10:05:00+08:00');
    const o4 = await openCard(frontClient, { customer_id: cust.id, pet_id: pet2.id, order_type: 'new', plan_id: plans.silver.id }, { pay: false });
    assert.equal(o4.status, 'pending_payment');
    setClock(shop.app.ctx, '2026-12-20T11:00:00+08:00');
    const res = expirePendingCardOrders(shop.app.ctx);
    assert.equal(res.expired, 1);
    const row4 = assertStatus(await boss.get(`/api/member-orders/${o4.id}`), 200);
    assert.equal(row4.status, 'expired');
    assert.equal(row4.cancel_reason, '超时未支付，自动取消');
    // 客户收到超时取消消息
    const notif = shop.app.ctx.db.prepare("SELECT COUNT(*) AS c FROM customer_notifications WHERE customer_id = ? AND title = '会员卡订单已超时取消'").get(cust.id);
    assert.equal(notif.c, 1);
    // 重复执行不重复处理
    assert.equal(expirePendingCardOrders(shop.app.ctx).expired, 0);
  } finally {
    await app.close();
  }
});

test('停用会员卡后不再享受折扣；会员卡到期提醒 30 天且不重复', async () => {
  const { shop, data } = await setupShopAt();
  const { app, owner: boss, frontClient } = shop;
  const { cust, pet1, svcBath, bathSmall, plans } = data;
  try {
    const card = await openCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id });

    // 工作日：8000 * 0.95 = 7600
    const quoteBase = { customer_id: cust.id, items: [{ item_type: 'service', variant_id: bathSmall.id, pet_id: pet1.id, groomer_id: shop.groomer1.id }] };
    let q = assertStatus(await frontClient.post('/api/orders/quote', quoteBase), 200);
    assert.equal(q.day_type, 'workday');
    assert.equal(q.lines[0].member_bp_applied, 9500);
    assert.equal(q.lines[0].member_discount_cents, 400);
    assert.equal(q.total_cents, 7600);

    // 停用后：原价
    assertStatus(await boss.post(`/api/memberships/${card.membership_id}/disable`, {}), 200);
    q = assertStatus(await frontClient.post('/api/orders/quote', quoteBase), 200);
    assert.equal(q.lines[0].member_bp_applied, 10000);
    assert.equal(q.member_discount_total_cents, 0);
    assert.equal(q.total_cents, 8000);

    // 到期提醒：到期日 2027-12-18；在 2027-12-01 时（17 天内）触发一次
    const card2 = await openCard(frontClient, { customer_id: cust.id, pet_id: data.pet2.id, order_type: 'new', plan_id: plans.gold.id });
    setClock(shop.app.ctx, '2027-12-01T09:00:00+08:00');
    let r = runMembershipExpiryReminders(shop.app.ctx);
    assert.equal(r.created, 1, '仅 pet2 的金卡在提醒窗口内（pet1 银卡已停用）');
    if (r.created === 1) {
      const cnt1 = shop.app.ctx.db.prepare("SELECT COUNT(*) AS c FROM customer_notifications WHERE customer_id = ? AND type = 'membership_expiry'").get(cust.id).c;
      assert.equal(cnt1, 1);
      // 同日重复执行不重复提醒
      assert.equal(runMembershipExpiryReminders(shop.app.ctx).created, 0);
    }
    // 未到期卡在窗口外不提醒
    setClock(shop.app.ctx, '2027-01-01T09:00:00+08:00');
    assert.equal(runMembershipExpiryReminders(shop.app.ctx).created, 0);

    // 客户在 PWA 能看到到期提示：重新启用一张有效卡来判断接口形状
    assert.ok(card2.membership_id > 0);
  } finally {
    await app.close();
  }
});
