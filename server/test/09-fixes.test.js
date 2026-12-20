import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootstrapShop, seedShopData, assertStatus, createClient, openCard, setClock, relogin } from './helpers.js';
import { clientIp } from '../src/lib/http.js';

const T0 = '2026-12-18T10:00:00+08:00';
const PNG_1PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function setup() {
  return bootstrapShop({ nowFn: () => new Date(T0) }).then(async (shop) => ({ shop, data: await seedShopData(shop) }));
}

test('clientIp 在信任代理时取 X-Forwarded-For 最右侧地址（不采信客户端伪造的首个值）', () => {
  const mk = (headers) => ({ headers, socket: { remoteAddress: '127.0.0.1' } });
  assert.equal(clientIp(mk({ 'x-forwarded-for': '1.2.3.4, 10.0.0.9' }), true), '10.0.0.9');
  assert.equal(clientIp(mk({ 'x-forwarded-for': '10.0.0.9' }), true), '10.0.0.9');
  assert.equal(clientIp(mk({ 'x-real-ip': '10.1.1.1' }), true), '10.1.1.1');
  assert.equal(clientIp(mk({ 'x-forwarded-for': '1.2.3.4, 10.0.0.9' }), false), '127.0.0.1');
  assert.equal(clientIp(mk({}), true), '127.0.0.1');
});

test('评审修复：外部订单拒绝寄养明细；核销/库存/会员卡权限收紧；客户侧隐藏提成；寄养结算与护理记录', async () => {
  const { shop, data } = await setup();
  const { app, frontClient, groom1Client, owner: boss, base } = shop;
  const { cust, pet1, pet2, bathSmall, rtSmall, cageA1, plans } = data;
  try {
    // ---- 1) 外部报价/开单不能携带 boarding 明细（防止伪造寄养价格与积分）----
    const forgedItems = [{ item_type: 'boarding', pet_id: pet1.id, qty: 2, unit_price_cents: 123456, member_discount_cents: 0, ref_id: 999, name: '伪造寄养' }];
    let r = await frontClient.post('/api/orders/quote', { customer_id: cust.id, items: forgedItems });
    assert.equal(r.status, 400);
    assert.equal(r.data.error.code, 'VALIDATION_ERROR');
    r = await frontClient.post('/api/orders', { customer_id: cust.id, items: forgedItems, payments: [] });
    assert.equal(r.status, 400);
    // 正常服务行仍可报价
    const q = assertStatus(await frontClient.post('/api/orders/quote', { customer_id: cust.id, items: [{ item_type: 'service', variant_id: bathSmall.id, pet_id: pet1.id, groomer_id: shop.groomer1.id }] }), 200);
    assert.equal(q.total_cents, 8000);

    // ---- 2) 兑换核销接口仅店长/前台可访问 ----
    assert.equal((await groom1Client.get('/api/redemptions')).status, 403);
    assert.equal((await groom1Client.post('/api/redemptions/verify', { code: 'ABCDEFGH' })).status, 403);
    assertStatus(await frontClient.get('/api/redemptions'), 200, '前台可查看核销列表');

    // ---- 3) 美容师不能读取库存成本/商品/会员卡等经营数据 ----
    assert.equal((await groom1Client.get('/api/products')).status, 403);
    assert.equal((await groom1Client.get('/api/stock/moves')).status, 403);
    assert.equal((await groom1Client.get('/api/stock/alerts')).status, 403);
    assert.equal((await groom1Client.get(`/api/skus/${data.skuSnack.id}/batches`)).status, 403);
    assert.equal((await groom1Client.get('/api/batches')).status, 403);
    assert.equal((await groom1Client.get('/api/memberships')).status, 403);

    // ---- 4) 客户 PWA：服务列表与预约明细不泄露 commission_bp ----
    const pwa = createClient(base);
    const reg = assertStatus(await pwa.post('/api/pwa/auth/register', { phone: '13900001111', password: 'pass12345', name: '客户甲' }), 200);
    const pwaPet = assertStatus(await pwa.post('/api/pwa/pets', { name: '团子', species: 'cat', breed: '布偶' }), 200);
    const svcList = assertStatus(await pwa.get('/api/pwa/services'), 200);
    assert.ok(svcList.length > 0);
    for (const s of svcList) {
      assert.equal('commission_bp' in s, false, '服务不应返回提成比例');
      for (const v of s.variants) {
        assert.equal('commission_bp' in v, false);
        assert.deepEqual(Object.keys(v).sort(), ['duration_minutes', 'id', 'name', 'price_cents', 'species', 'weight_max_kg', 'weight_min_kg']);
      }
    }
    const appt = assertStatus(await pwa.post('/api/pwa/appointments', { pet_id: pwaPet.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-18 16:00' }), 200, '客户预约');
    assert.ok(appt.items.length === 1);
    assert.equal('commission_bp' in appt.items[0], false, '预约明细不应返回提成比例');
    const appts = assertStatus(await pwa.get('/api/pwa/appointments'), 200);
    assert.equal('commission_bp' in appts[0].items[0], false);

    // ---- 5) 寄养：门店创建 → 入住 → 护理记录（客户可见记录带记录人姓名）→ 美容师范围 → 结算校验 ----
    const b = assertStatus(
      await frontClient.post('/api/boardings', {
        customer_id: reg.customer.id,
        pet_id: pwaPet.id,
        room_type_id: rtSmall.id,
        cage_id: cageA1.id,
        checkin_date: '2026-12-18',
        expected_checkout_date: '2026-12-20',
      }),
      200,
      '门店创建寄养'
    );
    // 未入住前退房日期早于入住日期 → 400（入住后才可结算，这里先校验结算接口）
    assertStatus(await frontClient.post(`/api/boardings/${b.id}/checkin`, {}), 200, '办理入住');
    r = await frontClient.post(`/api/boardings/${b.id}/checkout-quote`, { checkout_date: '2026-12-17' });
    assert.equal(r.status, 400);
    assert.match(r.data.error.message, /退房日期不能早于入住日期/);
    r = await frontClient.post(`/api/boardings/${b.id}/settle`, { checkout_date: '2026-12-17' });
    assert.equal(r.status, 400);
    // 正常退房结算仍可用（内部 boarding 行允许生成订单）
    const settle = assertStatus(
      await frontClient.post(`/api/boardings/${b.id}/settle`, { checkout_date: '2026-12-18', payments: [{ method_name: '现金', amount_cents: 6000 }] }),
      200,
      '正常结算'
    );
    assert.equal(settle.order.total_cents, 6000);
    assert.equal(settle.boarding.status, 'checked_out');

    // 另建一单在住并写护理记录（含照片），验证记录人姓名与美容师可见范围
    const b2 = assertStatus(
      await frontClient.post('/api/boardings', {
        customer_id: reg.customer.id,
        pet_id: pwaPet.id,
        room_type_id: rtSmall.id,
        cage_id: cageA1.id,
        checkin_date: '2026-12-18',
        expected_checkout_date: '2026-12-20',
      }),
      200
    );
    assertStatus(await frontClient.post(`/api/boardings/${b2.id}/checkin`, {}), 200);
    const log = assertStatus(await frontClient.post(`/api/boardings/${b2.id}/logs`, { food: '吃完了', visible_to_customer: true, photos: [PNG_1PX] }), 200, '写护理记录');
    assert.equal(log.creator_name, '前台小美');
    assert.equal(log.photo_ids.length, 1);
    const photoId = log.photo_ids[0];

    // 客户侧护理记录同样带 creator_name
    const custLogs = assertStatus(await pwa.get(`/api/pwa/boardings/${b2.id}/logs`), 200);
    assert.equal(custLogs.length, 1);
    assert.equal(custLogs[0].creator_name, '前台小美');

    // 美容师：仅能看到在住寄养单及其日志/照片
    const gList = assertStatus(await groom1Client.get('/api/boardings'), 200);
    assert.ok(gList.length >= 1);
    assert.ok(gList.every((x) => x.status === 'in_house'), '美容师列表只含在住寄养单');
    assertStatus(await groom1Client.get(`/api/boardings/${b2.id}`), 200);
    assertStatus(await groom1Client.get(`/api/boardings/${b2.id}/logs`), 200);
    r = await groom1Client.get(`/api/boarding-logs/photos/${photoId}`);
    assert.equal(r.status, 200);
    // 已退房的历史单对美容师不可见
    assert.equal((await groom1Client.get(`/api/boardings/${b.id}`)).status, 403);
    assert.equal((await groom1Client.get(`/api/boardings/${b.id}/logs`)).status, 403);
    const settledLogs = app.ctx.db.prepare('SELECT id FROM boarding_care_logs WHERE boarding_id = ?').all(b.id);
    assert.equal(settledLogs.length, 0);
    // 结算 b2 后，其日志与照片对美容师也不再可见
    assertStatus(await frontClient.post(`/api/boardings/${b2.id}/settle`, { checkout_date: '2026-12-18', payments: [{ method_name: '现金', amount_cents: 6000 }] }), 200);
    assert.equal((await groom1Client.get(`/api/boardings/${b2.id}/logs`)).status, 403);
    assert.equal((await groom1Client.get(`/api/boarding-logs/photos/${photoId}`)).status, 403);

    // ---- 6) 开卡折扣报价包含 opening_discount_type/value（公开报价已剥离 plan 对象）----
    await openCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, plan_id: plans.silver.id });
    const oq = assertStatus(await frontClient.post('/api/member-orders/quote', { customer_id: cust.id, pet_id: pet2.id, order_type: 'new', plan_id: plans.silver.id }), 200);
    assert.equal(oq.plan, undefined, '公开报价不返回 plan 对象');
    assert.equal(oq.opening_discount_type, 'rate');
    assert.equal(oq.opening_discount_value, 9000);
    assert.equal(oq.discount_cents, 1990);
    assert.equal(oq.payable_cents, 17910);

    // ---- 7) 会员卡 CSV：已过期显示“已过期”而不是“已升级”----
    const paid = assertStatus(await frontClient.post('/api/member-orders', { customer_id: cust.id, pet_id: pet2.id, order_type: 'new', plan_id: plans.silver.id }), 200);
    const paidOrder = assertStatus(await frontClient.post(`/api/member-orders/${paid.id}/pay`, { payment_method: '现金' }), 200);
    app.ctx.db.prepare("UPDATE memberships SET expires_at = '2026-12-01' WHERE id = ?").run(paidOrder.membership_id);
    const msCard = assertStatus(await frontClient.get(`/api/memberships/${paidOrder.membership_id}`), 200);
    assert.equal(msCard.state, 'expired');
    const csvRes = await boss.get('/api/reports/export/members');
    assert.equal(csvRes.status, 200);
    const csv = Buffer.from(csvRes.data).toString('utf8');
    const rowLine = csv.split(/\r?\n/).find((l) => l.includes(msCard.member_no));
    assert.ok(rowLine, 'CSV 包含该会员卡行');
    assert.ok(rowLine.includes('已过期'), '已过期会员卡状态应为“已过期”');
    assert.ok(!rowLine.includes('已升级'));
  } finally {
    await app.close();
  }
});

test('评审修复：寄养编辑不误报笼位冲突且不重置日价；客户改期排除自身；入住校验笼位冲突', async () => {
  const { shop, data } = await setup();
  const { app, frontClient, owner: boss, base } = shop;
  const { cust, pet1, pet2, rtSmall, rtBig, cageA1, cageA2, cageB1 } = data;
  try {
    // ---- 1) 已确认（有笼位）的寄养单：携带相同 room_type_id 只改备注应成功 ----
    const b1 = assertStatus(
      await frontClient.post('/api/boardings', {
        customer_id: cust.id,
        pet_id: pet1.id,
        room_type_id: rtSmall.id,
        cage_id: cageA1.id,
        checkin_date: '2026-12-19',
        expected_checkout_date: '2026-12-22',
      }),
      200
    );
    let r = await frontClient.put(`/api/boardings/${b1.id}`, { room_type_id: rtSmall.id, notes: '只改备注', expected_checkout_date: '2026-12-21' });
    assert.equal(r.status, 200);
    assert.equal(r.data.notes, '只改备注');
    assert.equal(r.data.expected_checkout_date, '2026-12-21');
    assert.equal(r.data.daily_rate_cents, 6000);
    // 真正更换房型仍被拒绝
    r = await frontClient.put(`/api/boardings/${b1.id}`, { room_type_id: rtBig.id });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'CAGE_ASSIGNED');

    // ---- 2) 未分笼位的待确认单：房型日价调整后编辑同房型不重置日价 ----
    const p = assertStatus(
      await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet2.id, room_type_id: rtSmall.id, checkin_date: '2026-12-19', expected_checkout_date: '2026-12-20' }),
      200
    );
    assert.equal(p.status, 'pending');
    assert.equal(p.daily_rate_cents, 6000);
    assertStatus(await boss.put(`/api/room-types/${rtSmall.id}`, { daily_price_cents: 7000 }), 200);
    r = await frontClient.put(`/api/boardings/${p.id}`, { room_type_id: rtSmall.id, notes: '备注2' });
    assert.equal(r.status, 200);
    assert.equal(r.data.daily_rate_cents, 6000, '同房型编辑不应重置日价');
    // 真正换房型 → 采用新房型日价
    r = await frontClient.put(`/api/boardings/${p.id}`, { room_type_id: rtBig.id });
    assert.equal(r.status, 200);
    assert.equal(r.data.room_type_id, rtBig.id);
    assert.equal(r.data.daily_rate_cents, 10000);

    // ---- 3) 客户在线改期排除自身占用 + room-availability exclude_boarding_id ----
    const pwa = createClient(base);
    assertStatus(await pwa.post('/api/pwa/auth/register', { phone: '13900002222', password: 'pass12345', name: '改期客户' }), 200);
    const pet = assertStatus(await pwa.post('/api/pwa/pets', { name: '团子', species: 'cat' }), 200);
    const other = createClient(base);
    assertStatus(await other.post('/api/pwa/auth/register', { phone: '13900003333', password: 'pass12345', name: '其他客户' }), 200);
    // 豪华间只有 B1 一个笼位：先确认占用 12-20 ~ 12-22（b1 改期后占 A1，p 为 pending 不占笼位）
    const pb = assertStatus(await pwa.post('/api/pwa/boardings', { pet_id: pet.id, room_type_id: rtBig.id, checkin_date: '2026-12-20', expected_checkout_date: '2026-12-22' }), 200);
    assert.equal(pb.status, 'pending');
    assertStatus(await frontClient.post(`/api/boardings/${pb.id}/confirm`, { cage_id: cageB1.id }), 200);
    // 无排除：12-20 ~ 12-23 无可用笼位
    let av = assertStatus(await pwa.get('/api/pwa/room-availability?checkin_date=2026-12-20&expected_checkout_date=2026-12-23'), 200);
    assert.equal(av.find((x) => x.id === rtBig.id).available_cages, 0);
    // 排除自身 → 可用 1
    av = assertStatus(await pwa.get(`/api/pwa/room-availability?checkin_date=2026-12-20&expected_checkout_date=2026-12-23&exclude_boarding_id=${pb.id}`), 200);
    assert.equal(av.find((x) => x.id === rtBig.id).available_cages, 1);
    // 不能排除他人的寄养单 → 404
    assert.equal((await other.get(`/api/pwa/room-availability?checkin_date=2026-12-20&expected_checkout_date=2026-12-23&exclude_boarding_id=${pb.id}`)).status, 404);
    // 顺延改期（与旧日期重叠）应成功并回到待确认
    const rs = assertStatus(await pwa.post(`/api/pwa/boardings/${pb.id}/reschedule`, { checkin_date: '2026-12-20', expected_checkout_date: '2026-12-23' }), 200, '客户改期');
    assert.equal(rs.status, 'pending');
    assert.equal(rs.cage_id, null);
    assert.equal(rs.expected_checkout_date, '2026-12-23');

    // ---- 4) 入住校验笼位冲突：提前/按时/逾期都检查 ----
    const rtSingle = assertStatus(await boss.post('/api/room-types', { name: '单间', daily_price_cents: 8000, discount_eligible: false }), 200);
    const s1 = assertStatus(await boss.post('/api/cages', { code: 'S1', room_type_id: rtSingle.id }), 200);
    const s2 = assertStatus(await boss.post('/api/cages', { code: 'S2', room_type_id: rtSingle.id }), 200);
    // S1：A 单 12-18~12-20，B 单 12-20~12-22（首尾相接，不同宠物）
    const pet3 = assertStatus(await frontClient.post(`/api/customers/${cust.id}/pets`, { name: '球球', species: 'dog' }), 200, '第三只宠物');
    const pet4 = assertStatus(await frontClient.post(`/api/customers/${cust.id}/pets`, { name: '糯米', species: 'cat' }), 200, '第四只宠物');
    const pet5 = assertStatus(await frontClient.post(`/api/customers/${cust.id}/pets`, { name: '年糕', species: 'cat' }), 200, '第五只宠物');
    const pet6 = assertStatus(await frontClient.post(`/api/customers/${cust.id}/pets`, { name: '汤圆', species: 'dog' }), 200, '第六只宠物');
    const A = assertStatus(await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet3.id, room_type_id: rtSingle.id, cage_id: s1.id, checkin_date: '2026-12-18', expected_checkout_date: '2026-12-20' }), 200);
    const B = assertStatus(await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet4.id, room_type_id: rtSingle.id, cage_id: s1.id, checkin_date: '2026-12-20', expected_checkout_date: '2026-12-22' }), 200);
    // 12-18：A 按时入住成功；B 提前入住被拒
    assertStatus(await frontClient.post(`/api/boardings/${A.id}/checkin`, {}), 200, 'A 入住');
    r = await frontClient.post(`/api/boardings/${B.id}/checkin`, {});
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'CAGE_CONFLICT');

    // S2：C 单 12-18~12-20，D 单 12-20~12-22；12-20 时 C 已逾期，入住需与 D 的预订校验
    const C = assertStatus(await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet5.id, room_type_id: rtSingle.id, cage_id: s2.id, checkin_date: '2026-12-18', expected_checkout_date: '2026-12-20' }), 200);
    const D = assertStatus(await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet6.id, room_type_id: rtSingle.id, cage_id: s2.id, checkin_date: '2026-12-20', expected_checkout_date: '2026-12-22' }), 200);

    // 时钟推进到 12-20，重新登录（会话过期）
    setClock(app.ctx, '2026-12-20T10:00:00+08:00');
    await relogin(frontClient, 'front', 'front12345');
    await relogin(boss, 'boss', 'boss12345');
    // 逾期入住 C 与 D 的预订冲突 → 拒绝
    r = await frontClient.post(`/api/boardings/${C.id}/checkin`, {});
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'CAGE_CONFLICT');
    // 按时入住 D 成功（C 仍是 confirmed 且区间在 12-20 结束，不冲突）
    assertStatus(await frontClient.post(`/api/boardings/${D.id}/checkin`, {}), 200, 'D 入住');
    // D 在住后，C 仍无法入住
    r = await frontClient.post(`/api/boardings/${C.id}/checkin`, {});
    assert.equal(r.status, 409);
    // S1：B 按时入住仍被在住的 A 占用 → 拒绝
    r = await frontClient.post(`/api/boardings/${B.id}/checkin`, {});
    assert.equal(r.status, 409);
    // 结算 A（2 天 × ¥80 = ¥160）后 S1 释放，B 可入住
    const st = assertStatus(await frontClient.post(`/api/boardings/${A.id}/settle`, { checkout_date: '2026-12-20', payments: [{ method_name: '现金', amount_cents: 16000 }] }), 200);
    assert.equal(st.order.total_cents, 16000);
    assertStatus(await frontClient.post(`/api/boardings/${B.id}/checkin`, {}), 200, 'B 入住');
  } finally {
    await app.close();
  }
});

test('评审修复：关闭自动取消后订单不过期仍可收款；收款方式校验；重置本人密码撤销其他会话；客户改密撤销旧会话', async () => {
  const { shop, data } = await setup();
  const { app, frontClient, owner: boss, base } = shop;
  const { cust, pet1, plans } = data;
  try {
    // ---- 1) 关闭 member_order_auto_cancel ----
    assertStatus(await boss.put('/api/settings/rules', { member_order_auto_cancel: false }), 200);
    const o1 = assertStatus(await frontClient.post('/api/member-orders', { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id }), 200);
    assert.equal(o1.expire_at, null, '关闭自动取消后不设置过期时间');
    // 即使历史数据带有已过期的 expire_at，也不应判定过期或拒绝收款
    app.ctx.db.prepare("UPDATE member_card_orders SET expire_at = '2020-01-01 00:00:00' WHERE id = ?").run(o1.id);
    let detail = assertStatus(await frontClient.get(`/api/member-orders/${o1.id}`), 200);
    assert.equal(detail.state, 'pending_payment');
    assert.equal(detail.is_expired, false);
    let list = assertStatus(await frontClient.get('/api/member-orders'), 200);
    assert.equal(list.find((o) => o.id === o1.id).state, 'pending_payment');
    // 不存在的收款方式 → 400
    let r = await frontClient.post(`/api/member-orders/${o1.id}/pay`, { payment_method: '不存在的支付方式' });
    assert.equal(r.status, 400);
    assert.match(r.data.error.message, /不可用/);
    // 正常收款成功
    const paid = assertStatus(await frontClient.post(`/api/member-orders/${o1.id}/pay`, { payment_method: '现金' }), 200, '超时历史订单仍可收款');
    assert.equal(paid.status, 'paid');
    assert.equal(paid.payment_method, '现金');
    assert.ok(paid.membership_id);

    // 停用某收款方式后也不可用于会员卡订单
    const methods = assertStatus(await boss.get('/api/payment-methods?include_inactive=1'), 200);
    const cash = methods.find((m) => m.name === '现金');
    assertStatus(await boss.put(`/api/payment-methods/${cash.id}`, { active: false }), 200);
    const o2 = assertStatus(await frontClient.post('/api/member-orders', { customer_id: cust.id, pet_id: data.pet2.id, order_type: 'new', plan_id: plans.silver.id }), 200);
    r = await frontClient.post(`/api/member-orders/${o2.id}/pay`, { payment_method: '现金' });
    assert.equal(r.status, 400);
    assertStatus(await boss.put(`/api/payment-methods/${cash.id}`, { active: true }), 200);

    // ---- 2) 店长重置本人密码：撤销其他会话，保留当前会话 ----
    const boss2 = createClient(base);
    assertStatus(await boss2.post('/api/auth/login', { username: 'boss', password: 'boss12345' }), 200, '第二处登录店长');
    const me1 = assertStatus(await boss.get('/api/auth/me'), 200);
    assertStatus(await boss2.get('/api/auth/me'), 200);
    assertStatus(await boss.post(`/api/staff/${me1.user.id}/reset-password`, { password: 'newboss12345' }), 200, '重置本人密码');
    assert.equal((await boss2.get('/api/auth/me')).status, 401, '其他设备上的旧会话应被撤销');
    assertStatus(await boss.get('/api/auth/me'), 200, '当前会话保留');
    // 用新密码可重新登录
    const boss3 = createClient(base);
    assertStatus(await boss3.post('/api/auth/login', { username: 'boss', password: 'newboss12345' }), 200);

    // ---- 3) 门店为客户设置密码后，客户旧会话立即失效 ----
    const pwaA = createClient(base);
    const reg = assertStatus(await pwaA.post('/api/pwa/auth/register', { phone: '13900004444', password: 'pass12345', name: '客户乙' }), 200);
    const pwaB = createClient(base);
    assertStatus(await pwaB.post('/api/pwa/auth/login', { phone: '13900004444', password: 'pass12345' }), 200);
    assertStatus(await pwaA.get('/api/pwa/auth/me'), 200);
    assertStatus(await frontClient.post(`/api/customers/${reg.customer.id}/app-password`, { password: 'newpass123' }), 200, '门店设置客户密码');
    assert.equal((await pwaA.get('/api/pwa/auth/me')).status, 401, '旧会话 A 应失效');
    assert.equal((await pwaB.get('/api/pwa/auth/me')).status, 401, '旧会话 B 应失效');
    const pwaC = createClient(base);
    assertStatus(await pwaC.post('/api/pwa/auth/login', { phone: '13900004444', password: 'newpass123' }), 200, '新密码可登录');
  } finally {
    await app.close();
  }
});
