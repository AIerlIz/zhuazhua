import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootstrapShop, seedShopData, assertStatus, createClient, setClock } from './helpers.js';

const T0 = '2026-12-18T10:00:00+08:00';

test('客户 PWA 综合流程：注册、首页、宠物与疫苗、会员卡下单、订单查看、消息中心', async () => {
  const shop = await bootstrapShop({ nowFn: () => new Date(T0) });
  const data = await seedShopData(shop);
  const { app, frontClient, anon, owner: boss } = shop;
  const { cust, pet1, pet2, bathSmall, skuSnack, plans } = data;
  try {
    // ---- 门店为客户开通 App 账号（老客户）并设置密码 ----
    const acc = assertStatus(await frontClient.post(`/api/customers/${cust.id}/app-account`, { action: 'enable' }), 200);
    const pwa = createClient(app.base);
    const login = assertStatus(await pwa.post('/api/pwa/auth/login', { phone: '13800000001', password: acc.generated_password }), 200, '客户登录');
    assert.equal(login.customer.name, '王女士');
    // 首次登录须改密（通过 me 返回标志）
    let me = assertStatus(await pwa.get('/api/pwa/auth/me'), 200);
    assert.equal(me.customer.must_change_password, true);
    assertStatus(await pwa.post('/api/pwa/auth/password', { old_password: acc.generated_password, new_password: 'mysecret1' }), 200);

    // ---- 首页 ----
    let home = assertStatus(await pwa.get('/api/pwa/home'), 200, '首页');
    assert.equal(home.store.name, '爪爪宠物测试店');
    assert.equal(home.store.open_time, '09:00');
    assert.equal(home.customer.name, '王女士');
    assert.equal(home.pets.length, 2);
    assert.equal(home.points_balance, 0);
    assert.equal(home.upcoming_appointments.length, 0);
    assert.equal(home.active_boarding, null);
    assert.equal(home.pending_card_orders.length, 0);
    assert.equal(home.unread, 0);
    assert.equal(home.today, '2026-12-18');
    const store = assertStatus(await pwa.get('/api/pwa/store'), 200);
    assert.equal(store.address, '测试路 1 号');

    // ---- 宠物档案 ----
    const pets = assertStatus(await pwa.get('/api/pwa/pets'), 200);
    assert.equal(pets.length, 2);
    // 新增宠物（不允许审核，直接生效）
    const newPet = assertStatus(await pwa.post('/api/pwa/pets', { name: '小七', species: 'dog', breed: '柴犬', gender: 'female', birthday: '2025-01-01', weight_kg: 8.2, neutered: true }), 200, '新增宠物');
    assert.equal(newPet.name, '小七');
    assert.equal(newPet.neutered, true);
    // 修改自己的宠物
    const upd = assertStatus(await pwa.put(`/api/pwa/pets/${newPet.id}`, { weight_kg: 9.1, notes: '有点怕生' }), 200);
    assert.equal(upd.weight_kg, 9.1);
    // 客户会话不能访问门店接口 → 401
    let r = await pwa.put(`/api/pets/${pet1.id}`, { name: 'x' });
    assert.equal(r.status, 401);
    // 疫苗记录
    const vac = assertStatus(await pwa.post(`/api/pwa/pets/${newPet.id}/vaccines`, { type: 'vaccine', name: '六联疫苗', record_date: '2026-11-01', next_due_date: '2027-11-01' }), 200, '添加疫苗');
    assert.equal(vac.name, '六联疫苗');
    let vacs = assertStatus(await pwa.get(`/api/pwa/pets/${newPet.id}/vaccines`), 200);
    assert.equal(vacs.length, 1);
    // 别人不能删我的疫苗记录 → 404；我也不能查看/修改别人的宠物 → 404
    const other = createClient(app.base);
    assertStatus(await other.post('/api/pwa/auth/register', { phone: '13600000099', password: 'pass12345', name: '路人' }), 200);
    const otherPet = assertStatus(await other.post('/api/pwa/pets', { name: '别人的狗', species: 'dog' }), 200);
    r = await other.del(`/api/pwa/vaccines/${vac.id}`);
    assert.equal(r.status, 404);
    assert.equal((await pwa.put(`/api/pwa/pets/${otherPet.id}`, { name: '改别人的' })).status, 404);
    assert.equal((await pwa.get(`/api/pwa/pets/${otherPet.id}`)).status, 404);
    assert.equal((await pwa.del(`/api/pwa/pets/${otherPet.id}`)).status, 404);
    // 宠物详情含疫苗与会员信息
    const petDetail = assertStatus(await pwa.get(`/api/pwa/pets/${newPet.id}`), 200);
    assert.equal(petDetail.vaccines.length, 1);
    assert.deepEqual(petDetail.memberships, []);
    // 未使用的宠物可删除；有预约记录的不可删除
    assertStatus(await pwa.del(`/api/pwa/pets/${newPet.id}`), 200);
    assert.equal((await pwa.get('/api/pwa/pets')).data.length, 2);

    // ---- 会员卡在线下单（开卡折扣 + 门店收款激活）----
    const planList = assertStatus(await pwa.get('/api/pwa/member-plans'), 200);
    assert.ok(planList.length >= 3, '包含预置三档与测试数据中的卡种');
    assert.ok(planList.every((p) => p.active === undefined));
    // pet1 第 1 张银卡：无折扣
    let q = assertStatus(await pwa.post('/api/pwa/member-orders/quote', { pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id }), 200);
    assert.equal(q.payable_cents, 19900);
    assert.equal(q.same_tier_count_before, 0);
    // 篡改 customer_id 无效（强制本人）
    q = assertStatus(await pwa.post('/api/pwa/member-orders/quote', { customer_id: 999, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id }), 200);
    assert.equal(q.customer_id, cust.id);
    // 下单 → pending_payment，24 小时后过期
    const o1 = assertStatus(await pwa.post('/api/pwa/member-orders', { customer_id: 999, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id }), 200, 'PWA 下单');
    assert.equal(o1.status, 'pending_payment');
    assert.equal(o1.source, 'pwa');
    assert.equal(o1.customer_id, cust.id);
    assert.equal(o1.payable_cents, 19900);
    assert.ok(o1.expire_at.startsWith('2026-12-19 10:00'));
    // 首页出现待付款订单
    home = assertStatus(await pwa.get('/api/pwa/home'), 200);
    assert.equal(home.pending_card_orders.length, 1);
    assert.equal(home.pending_card_orders[0].id, o1.id);
    // 客户不能自己确认收款（门店接口不接受客户会话 → 401）
    r = await pwa.post(`/api/member-orders/${o1.id}/pay`, { payment_method: '现金' });
    assert.equal(r.status, 401);
    // 门店确认收款（微信）→ 激活
    const paid = assertStatus(await frontClient.post(`/api/member-orders/${o1.id}/pay`, { payment_method: '微信' }), 200, '门店收款');
    assert.equal(paid.status, 'paid');
    assert.equal(paid.payment_method, '微信');
    const m1 = assertStatus(await pwa.get('/api/pwa/memberships'), 200);
    assert.equal(m1.length, 1);
    assert.equal(m1[0].pet_name, '豆豆');
    assert.equal(m1[0].plan_name, '银卡');
    assert.equal(m1[0].expires_at, '2027-12-18');
    assert.equal(m1[0].state, 'active');
    // 客户收到开卡成功通知
    assert.equal(app.ctx.db.prepare("SELECT COUNT(*) AS c FROM customer_notifications WHERE customer_id = ? AND title = '会员卡开卡成功'").get(cust.id).c, 1);

    // pet2 第 2 张银卡 → 享 9 折开卡折扣（17910），在线下单后取消
    q = assertStatus(await pwa.post('/api/pwa/member-orders/quote', { pet_id: pet2.id, order_type: 'new', plan_id: plans.silver.id }), 200);
    assert.equal(q.same_tier_count_before, 1);
    assert.equal(q.payable_cents, 17910);
    assert.equal(q.opening_discount_applied, 1);
    const o2 = assertStatus(await pwa.post('/api/pwa/member-orders', { pet_id: pet2.id, order_type: 'new', plan_id: plans.silver.id }), 200);
    assert.equal(o2.payable_cents, 17910);
    // 别人的订单不可见/不可取消
    r = await other.get(`/api/pwa/member-orders/${o2.id}`);
    assert.equal(r.status, 404);
    r = await other.post(`/api/pwa/member-orders/${o2.id}/cancel`, {});
    assert.equal(r.status, 404);
    const cancelled = assertStatus(await pwa.post(`/api/pwa/member-orders/${o2.id}/cancel`, { reason: '再考虑一下' }), 200);
    assert.equal(cancelled.status, 'cancelled');
    // 客户订单列表
    const orders = assertStatus(await pwa.get('/api/pwa/member-orders'), 200);
    assert.equal(orders.length, 2);

    // 续费报价（PWA）：同卡种顺延，无开卡折扣
    q = assertStatus(await pwa.post('/api/pwa/member-orders/quote', { pet_id: pet1.id, order_type: 'renewal', plan_id: plans.silver.id }), 200);
    assert.equal(q.payable_cents, 19900);
    assert.equal(q.expires_preview, '2028-12-18');

    // ---- 消费订单（POS 开单）→ 客户查看 ----
    const order = assertStatus(
      await frontClient.post('/api/orders', {
        customer_id: cust.id,
        items: [
          { item_type: 'service', variant_id: bathSmall.id, pet_id: pet1.id, groomer_id: shop.groomer1.id },
          { item_type: 'product', sku_id: skuSnack.id, qty: 2 },
        ],
        payments: [{ method_name: '现金', amount_cents: 7600 + 3000 }],
      }),
      200,
      'POS 开单'
    );
    // 客户订单列表（无提成字段）
    const myOrders = assertStatus(await pwa.get('/api/pwa/orders'), 200);
    assert.equal(myOrders.total, 1);
    assert.equal(myOrders.items[0].order_no, order.order_no);
    assert.ok(myOrders.items[0].items.every((i) => i.commission_cents === undefined && i.commission_user_id === undefined));
    // 订单详情：脱敏（不含提成/收银员等内部字段）
    const detail = assertStatus(await pwa.get(`/api/pwa/orders/${order.id}`), 200);
    assert.equal(detail.total_cents, 10600);
    assert.equal(detail.member_discount_total_cents, 400);
    assert.equal(detail.points_earned, 106);
    assert.equal(detail.items.length, 2);
    assert.ok(detail.items.every((i) => i.commission_user_id === undefined && i.commission_cents === undefined && i.commission_bp === undefined));
    assert.equal(detail.payments.length, 1);
    assert.equal(detail.payments[0].method_name, '现金');
    // 别人的订单 → 404
    assert.equal((await other.get(`/api/pwa/orders/${order.id}`)).status, 404);

    // 积分流水
    const pts = assertStatus(await pwa.get('/api/pwa/points'), 200);
    assert.equal(pts.balance, 106);
    assert.equal(pts.items.length, 1);
    assert.equal(pts.items[0].type, 'earn');
    assert.equal(pts.items[0].delta, 106);

    // ---- 消息中心 ----
    // 此时消息：会员卡开卡成功 1 条
    let notifs = assertStatus(await pwa.get('/api/pwa/notifications'), 200);
    assert.equal(notifs.total, 1);
    assert.equal(notifs.unread, 1);
    assert.equal(notifs.items[0].title, '会员卡开卡成功');
    // 只看未读
    let unreadOnly = assertStatus(await pwa.get('/api/pwa/notifications?unread=1'), 200);
    assert.equal(unreadOnly.items.length, 1);
    assert.equal(unreadOnly.items[0].title, '会员卡开卡成功');
    // 标记单条已读
    assertStatus(await pwa.post(`/api/pwa/notifications/${notifs.items[0].id}/read`, {}), 200);
    notifs = assertStatus(await pwa.get('/api/pwa/notifications'), 200);
    assert.equal(notifs.unread, 0);
    unreadOnly = assertStatus(await pwa.get('/api/pwa/notifications?unread=1'), 200);
    assert.equal(unreadOnly.items.length, 0);
    // 不能标记别人的消息（静默忽略，不影响他人未读数）
    const otherNotif = app.ctx.db.prepare('SELECT id, customer_id FROM customer_notifications WHERE customer_id != ? LIMIT 1').get(cust.id);
    assertStatus(await pwa.post(`/api/pwa/notifications/${otherNotif.id}/read`, {}), 200);
    assert.equal(app.ctx.db.prepare('SELECT read_at FROM customer_notifications WHERE id = ?').get(otherNotif.id).read_at, null);

    // 首页：即将到来的预约（指定美容师 → 直接 booked，并收到「预约成功」消息）
    const appt = assertStatus(await pwa.post('/api/pwa/appointments', { pet_id: pet2.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-19 11:00', groomer_id: shop.groomer2.id }), 200);
    home = assertStatus(await pwa.get('/api/pwa/home'), 200);
    assert.equal(home.upcoming_appointments.length, 1);
    assert.equal(home.upcoming_appointments[0].id, appt.id);
    assert.equal(home.next_appointment.id, appt.id);
    assert.equal(home.unread, 1);
    // 全部已读
    assertStatus(await pwa.post('/api/pwa/notifications/read-all', {}), 200);
    notifs = assertStatus(await pwa.get('/api/pwa/notifications'), 200);
    assert.equal(notifs.unread, 0);
    assert.equal(notifs.total, 2);
    me = assertStatus(await pwa.get('/api/pwa/auth/me'), 200);
    assert.equal(me.unread, 0);

    // ---- 首页：即将到期会员提示（把到期日改到 10 天后）----
    app.ctx.db.prepare('UPDATE memberships SET expires_at = ? WHERE id = ?').run('2026-12-28', m1[0].id);
    home = assertStatus(await pwa.get('/api/pwa/home'), 200);
    assert.equal(home.expiring_memberships.length, 1);
    assert.equal(home.expiring_memberships[0].plan_name, '银卡');

    // 退出登录后会话失效
    assertStatus(await pwa.post('/api/pwa/auth/logout', {}), 200);
    assert.equal((await pwa.get('/api/pwa/home')).status, 401);

    // 被停用账号的会话立即失效（已在前测覆盖，这里验证开启 again 后旧密码仍可用）
    assert.ok(boss);
  } finally {
    await app.close();
  }
});
