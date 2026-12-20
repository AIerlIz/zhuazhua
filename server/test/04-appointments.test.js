import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootstrapShop, seedShopData, assertStatus, setClock, createClient } from './helpers.js';
import { runAppointmentReminders } from '../src/services/appointments.js';

const T0 = '2026-12-18T10:00:00+08:00'; // 周五 10:00

async function setupShop() {
  const shop = await bootstrapShop({ nowFn: () => new Date(T0) });
  const data = await seedShopData(shop);
  return { shop, data };
}

async function pwaCustomer(shop, phone, password = 'pass12345', name = '新客户') {
  const pwa = createClient(shop.base);
  const r = await pwa.post('/api/pwa/auth/register', { phone, password, name });
  assertStatus(r, 200, '客户注册');
  const pet = assertStatus(await pwa.post('/api/pwa/pets', { name: '旺财', species: 'dog', breed: '柯基' }), 200, '客户添加宠物');
  return { pwa, pet };
}

test('可预约时段：营业时间网格、提前预约分钟、每周休息日、特殊营业时间', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient, owner: boss } = shop;
  const { bathSmall, cutFull } = data;
  try {
    // 周六 2026-12-19：09:00–20:00，60 分钟服务，30 分钟粒度 → 09:00 … 19:00 共 21 个时段
    let r = assertStatus(await frontClient.get(`/api/availability?date=2026-12-19&variant_ids=${bathSmall.id}`), 200);
    assert.equal(r.closed, false);
    assert.equal(r.open_time, '09:00');
    assert.equal(r.close_time, '20:00');
    assert.equal(r.duration_minutes, 60);
    assert.equal(r.slots.length, 21);
    assert.equal(r.slots[0].time, '09:00');
    assert.equal(r.slots[r.slots.length - 1].time, '19:00');
    assert.equal(r.slots[0].busy_count, 0);
    assert.equal(r.slots[0].hint, null);

    // 120 分钟服务 → 最后一个时段 18:00
    r = assertStatus(await frontClient.get(`/api/availability?date=2026-12-19&variant_ids=${cutFull.id}`), 200);
    assert.equal(r.duration_minutes, 120);
    assert.equal(r.slots[r.slots.length - 1].time, '18:00');

    // 今天（周五）10:00，提前 30 分钟：店员可见全部时段并标记 too_soon/past；客户只看到 ≥10:30 的时段
    const staffAvail = assertStatus(await frontClient.get(`/api/availability?date=2026-12-18&variant_ids=${bathSmall.id}`), 200);
    assert.equal(staffAvail.slots[0].time, '09:00');
    assert.equal(staffAvail.slots[0].past, true);
    assert.equal(staffAvail.slots.find((s) => s.time === '10:00').too_soon, true);
    assert.equal(staffAvail.slots.find((s) => s.time === '10:30').too_soon, false);

    const { pwa } = await pwaCustomer(shop, '13600000001');
    const custAvail = assertStatus(await pwa.get(`/api/pwa/availability?date=2026-12-18&variant_ids=${bathSmall.id}`), 200);
    assert.equal(custAvail.slots[0].time, '10:30');
    assert.equal(custAvail.slots.some((s) => s.time === '10:00'), false);

    // 每周休息日：周一休息
    assertStatus(await boss.put('/api/settings/rules', { weekly_closed_days: [1] }), 200);
    r = assertStatus(await frontClient.get(`/api/availability?date=2026-12-21&variant_ids=${bathSmall.id}`), 200);
    assert.equal(r.closed, true);
    assert.equal(r.closed_reason, '每周休息日');
    assert.equal(r.slots.length, 0);
    // 客户预约休息日被拒
    let res = await pwa.post('/api/pwa/appointments', { pet_id: (await pwa.get('/api/pwa/pets')).data[0].id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-21 10:00' });
    assert.equal(res.status, 409);
    assert.equal(res.data.error.code, 'STORE_CLOSED');
    // 店员可强制预约（有警告）
    const forced = assertStatus(
      await frontClient.post('/api/appointments', { customer_id: data.cust.id, pet_id: data.pet1.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-21 10:00', groomer_id: shop.groomer1.id }),
      200,
      '店员强制休息日预约'
    );
    assert.ok(Array.isArray(forced.warnings) && forced.warnings.some((w) => w.includes('不对外营业')));
    assert.equal(forced.status, 'booked');

    // 特殊营业时间：12-22 店休；12-23 10:00–16:00
    assertStatus(await boss.post('/api/special-hours', { date: '2026-12-22', closed: true, note: '店休一天' }), 200);
    r = assertStatus(await frontClient.get(`/api/availability?date=2026-12-22&variant_ids=${bathSmall.id}`), 200);
    assert.equal(r.closed, true);
    assert.equal(r.closed_reason, '店休一天');

    assertStatus(await boss.post('/api/special-hours', { date: '2026-12-23', closed: false, open_time: '10:00', close_time: '16:00' }), 200);
    r = assertStatus(await frontClient.get(`/api/availability?date=2026-12-23&variant_ids=${bathSmall.id}`), 200);
    assert.equal(r.open_time, '10:00');
    assert.equal(r.close_time, '16:00');
    assert.equal(r.slots[0].time, '10:00');
    assert.equal(r.slots[r.slots.length - 1].time, '15:00');

    // 客户预约超出特殊营业时间 → 409
    res = await pwa.post('/api/pwa/appointments', { pet_id: (await pwa.get('/api/pwa/pets')).data[0].id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-23 15:30' });
    assert.equal(res.status, 409);
    assert.equal(res.data.error.code, 'OUTSIDE_BUSINESS_HOURS');
    // 客户预约不在网格上的时间 → 409
    res = await pwa.post('/api/pwa/appointments', { pet_id: (await pwa.get('/api/pwa/pets')).data[0].id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-23 10:10' });
    assert.equal(res.status, 409);
    // 客户预约太近 → 409 TOO_SOON
    res = await pwa.post('/api/pwa/appointments', { pet_id: (await pwa.get('/api/pwa/pets')).data[0].id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-18 10:00' });
    assert.equal(res.status, 409);
    assert.equal(res.data.error.code, 'TOO_SOON');
  } finally {
    await app.close();
  }
});

test('预约创建：未指定美容师待确认、指定直接已预约；不限制并发，仅提示可能需要等待', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient, anon } = shop;
  const { bathSmall, cust, pet1 } = data;
  try {
    const { pwa, pet } = await pwaCustomer(shop, '13600000002');

    // 客户不指定美容师 → pending，带预约快照
    const a1 = assertStatus(
      await pwa.post('/api/pwa/appointments', { pet_id: pet.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-19 10:00', notes: '第一次来' }),
      200,
      '客户预约(未指定美容师)'
    );
    assert.equal(a1.status, 'pending');
    assert.equal(a1.groomer_id, null);
    assert.equal(a1.duration_minutes, 60);
    assert.equal(a1.estimated_price_cents, 8000);
    assert.equal(a1.items.length, 1);
    assert.equal(a1.items[0].variant_name, '小型犬');
    assert.equal(a1.source, 'pwa');
    // 客户收到待确认消息
    let notifs = assertStatus(await pwa.get('/api/pwa/notifications'), 200);
    assert.equal(notifs.items[0].title, '预约已提交，待门店确认');

    // 客户查看可约时段：10:00 已被占用 1 单（仍可预约，仅提示）
    let avail = assertStatus(await pwa.get(`/api/pwa/availability?date=2026-12-19&variant_ids=${bathSmall.id}`), 200);
    const slot10 = avail.slots.find((s) => s.time === '10:00');
    assert.equal(slot10.busy_count, 1);
    assert.equal(slot10.hint, '该时段预约较多，可能需要等待');
    const slot11 = avail.slots.find((s) => s.time === '11:00');
    assert.equal(slot11.busy_count, 0);

    // 客户指定美容师 → 直接 booked
    const a2 = assertStatus(
      await pwa.post('/api/pwa/appointments', { pet_id: pet.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-19 10:30', groomer_id: shop.groomer1.id }),
      200,
      '客户预约(指定美容师)'
    );
    assert.equal(a2.status, 'booked');
    assert.equal(a2.groomer_id, shop.groomer1.id);
    notifs = assertStatus(await pwa.get('/api/pwa/notifications'), 200);
    assert.equal(notifs.items[0].title, '预约成功');

    // 同一时段再多约几单（不限制并发）
    const a3 = assertStatus(await frontClient.post('/api/appointments', { customer_id: cust.id, pet_id: pet1.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-19 10:00', groomer_id: shop.groomer1.id }), 200, '店员预约重叠');
    assert.equal(a3.status, 'booked');
    assert.deepEqual(a3.warnings, ['该时段已有预约，可能需要等待']);
    avail = assertStatus(await pwa.get(`/api/pwa/availability?date=2026-12-19&variant_ids=${bathSmall.id}&groomer_id=${shop.groomer1.id}`), 200);
    assert.equal(avail.slots.find((s) => s.time === '10:00').busy_count, 3);
    assert.equal(avail.slots.find((s) => s.time === '10:00').groomer_busy_count, 3);
    assert.equal(avail.slots.find((s) => s.time === '11:00').busy_count, 1, '10:30 的预约与 11:00 时段重叠');
    assert.equal(avail.slots.find((s) => s.time === '11:30').busy_count, 0);

    // 客户不能指定不可接单的人（前台未勾选 is_groomer）
    let r = await pwa.post('/api/pwa/appointments', { pet_id: pet.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-19 12:00', groomer_id: shop.front.id });
    assert.equal(r.status, 400);

    // 客户预约别人的宠物 → 404
    r = await pwa.post('/api/pwa/appointments', { pet_id: pet1.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-19 12:00' });
    assert.equal(r.status, 404);

    // 未预约时间：员工可在营业时间外强制并警告
    r = assertStatus(await frontClient.post('/api/appointments', { customer_id: cust.id, pet_id: pet1.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-19 19:30', groomer_id: shop.groomer1.id }), 200);
    assert.ok(r.warnings.some((w) => w.includes('超出营业时间')));
  } finally {
    await app.close();
  }
});

test('预约状态流转、爽约记录、权限：美容师仅操作自己名下预约', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient, groom1Client, owner: boss } = shop;
  const { bathSmall, cust, pet1, pet2 } = data;
  try {
    // 员工创建预约：指定美容师 1 → booked，周三 12-23 10:00
    const mk = async (start_at, groomer_id, pet_id = pet1.id) =>
      assertStatus(await frontClient.post('/api/appointments', { customer_id: cust.id, pet_id, items: [{ variant_id: bathSmall.id }], start_at, groomer_id }), 200, '创建预约');

    const a1 = await mk('2026-12-24 10:00', shop.groomer1.id);
    // 美容师 1 能在 App 看到；美容师 2 看不到且不能查看/操作详情
    let day1 = assertStatus(await groom1Client.get('/api/app/appointments?date=2026-12-24'), 200);
    assert.equal(day1.items.length, 1);
    assert.equal(day1.items[0].customer_name, '王女士');
    assert.equal(day1.items[0].customer_phone, '13800000001');
    assert.equal(day1.items[0].pet_name, '豆豆');
    const groom2 = createClient(app.base);
    assertStatus(await groom2.post('/api/auth/login', { username: 'groom2', password: 'groom12345' }), 200);
    assert.equal((await groom2.get('/api/app/appointments?date=2026-12-24')).data.items.length, 0);
    assert.equal((await groom2.get(`/api/app/appointments/${a1.id}`)).status, 403);
    assert.equal((await groom2.post(`/api/app/appointments/${a1.id}/status`, { action: 'arrived' })).status, 403);
    // 前台可查看任意预约
    assertStatus(await frontClient.get(`/api/appointments/${a1.id}`), 200);

    // 美容师 1：到店 → 服务中 → 完成
    assert.equal(assertStatus(await groom1Client.post(`/api/app/appointments/${a1.id}/status`, { action: 'arrived' }), 200).status, 'arrived');
    assert.equal(assertStatus(await groom1Client.post(`/api/app/appointments/${a1.id}/status`, { action: 'in_service' }), 200).status, 'in_service');
    assert.equal(assertStatus(await groom1Client.post(`/api/app/appointments/${a1.id}/status`, { action: 'completed' }), 200).status, 'completed');
    // 已完成不能再变更
    assert.equal((await frontClient.post(`/api/appointments/${a1.id}/status`, { action: 'arrived' })).status, 409);

    // 爽约：创建 → 标记 no_show（来自 booked 也可）
    const a2 = await mk('2026-12-24 11:00', shop.groomer2.id, pet2.id);
    const ns = assertStatus(await frontClient.post(`/api/appointments/${a2.id}/status`, { action: 'no_show' }), 200);
    assert.equal(ns.status, 'no_show');
    assert.equal(ns.status_label, '爽约');
    // 爽约后不能再取消/到店
    assert.equal((await frontClient.post(`/api/appointments/${a2.id}/status`, { action: 'cancel' })).status, 409);
    assert.equal((await frontClient.post(`/api/appointments/${a2.id}/status`, { action: 'arrived' })).status, 409);
    // 列表中可见并计入统计
    const dayList = assertStatus(await frontClient.get('/api/appointments?date=2026-12-24'), 200);
    assert.equal(dayList.filter((a) => a.status === 'no_show').length, 1);

    // 待确认 → 确认必须分配美容师
    const a3 = await mk('2026-12-24 14:00', null);
    assert.equal(a3.status, 'pending');
    let r = await frontClient.post(`/api/appointments/${a3.id}/status`, { action: 'confirm' });
    assert.equal(r.status, 400);
    const a3c = assertStatus(await frontClient.post(`/api/appointments/${a3.id}/status`, { action: 'confirm', groomer_id: shop.groomer2.id }), 200);
    assert.equal(a3c.status, 'booked');
    assert.equal(a3c.groomer_id, shop.groomer2.id);

    // 门店取消 → 通知客户
    const a4 = await mk('2026-12-24 15:00', shop.groomer1.id);
    const cancelled = assertStatus(await frontClient.post(`/api/appointments/${a4.id}/status`, { action: 'cancel', cancel_reason: '美容师请假' }), 200);
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.cancel_reason, '美容师请假');
    assert.equal(cancelled.cancelled_by, 'staff:前台小美');
    const notif = app.ctx.db
      .prepare("SELECT body FROM customer_notifications WHERE customer_id = ? AND type = 'appointment' AND title = '预约已取消' ORDER BY id DESC LIMIT 1")
      .get(cust.id);
    assert.ok(notif.body.includes('美容师请假'));
  } finally {
    await app.close();
  }
});

test('客户自助取消与改期：开始前 2 小时截止；改期后回到待确认', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient } = shop;
  const { bathSmall } = data;
  try {
    const { pwa, pet } = await pwaCustomer(shop, '13600000003');

    // 预约明天 12-19 10:00（距现在 24h，可取消）
    const a1 = assertStatus(await pwa.post('/api/pwa/appointments', { pet_id: pet.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-19 10:00', groomer_id: shop.groomer1.id }), 200);
    assert.equal(a1.status, 'booked');
    const c1 = assertStatus(await pwa.post(`/api/pwa/appointments/${a1.id}/cancel`, { reason: '临时有事' }), 200);
    assert.equal(c1.status, 'cancelled');
    assert.equal(c1.cancelled_by, 'customer');
    assert.equal(c1.cancel_reason, '临时有事');
    // 已取消不能再取消
    assert.equal((await pwa.post(`/api/pwa/appointments/${a1.id}/cancel`, {})).status, 409);

    // 预约今天 11:00（距现在 1 小时 < 2 小时）→ 客户不能取消/改期
    const a2 = assertStatus(await pwa.post('/api/pwa/appointments', { pet_id: pet.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-18 11:00', groomer_id: shop.groomer1.id }), 200);
    let r = await pwa.post(`/api/pwa/appointments/${a2.id}/cancel`, {});
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'TOO_LATE');
    r = await pwa.post(`/api/pwa/appointments/${a2.id}/reschedule`, { start_at: '2026-12-18 15:00' });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'TOO_LATE');
    // 但门店仍可取消
    assert.equal((await frontClient.post(`/api/appointments/${a2.id}/status`, { action: 'cancel' })).status, 200);

    // 客户改期 12-19 12:00 → 12-20 11:00：状态回到 pending
    const a3 = assertStatus(await pwa.post('/api/pwa/appointments', { pet_id: pet.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-19 12:00', groomer_id: shop.groomer1.id }), 200);
    assert.equal(a3.status, 'booked');
    const moved = assertStatus(await pwa.post(`/api/pwa/appointments/${a3.id}/reschedule`, { start_at: '2026-12-20 11:00' }), 200);
    assert.equal(moved.start_at, '2026-12-20 11:00');
    assert.equal(moved.status, 'pending');
    assert.equal(moved.groomer_id, shop.groomer1.id, '保留原美容师，由门店确认');
    const notif = app.ctx.db.prepare("SELECT title, body FROM customer_notifications WHERE customer_id = ? ORDER BY id DESC LIMIT 1").get((await pwa.get('/api/pwa/auth/me')).data.customer.id);
    assert.equal(notif.title, '改期申请已提交');

    // 客户只能操作自己的预约
    const other = await pwaCustomer(shop, '13600000004', 'pass12345', '另一位');
    r = await other.pwa.post(`/api/pwa/appointments/${a3.id}/cancel`, {});
    assert.equal(r.status, 404);
    r = await pwa.post('/api/pwa/appointments/99999/cancel', {});
    assert.equal(r.status, 404);

    // 门店改期：保持状态，且可强制给出警告
    const confirmed = assertStatus(await frontClient.post(`/api/appointments/${a3.id}/status`, { action: 'confirm' }), 200);
    assert.equal(confirmed.status, 'booked');
    const staffMoved = assertStatus(await frontClient.post(`/api/appointments/${a3.id}/reschedule`, { start_at: '2026-12-20 19:30' }), 200);
    assert.equal(staffMoved.start_at, '2026-12-20 19:30');
    assert.equal(staffMoved.status, 'booked');
    assert.ok(staffMoved.warnings.some((w) => w.includes('超出营业时间')));
  } finally {
    await app.close();
  }
});

test('预约提醒：前一天 18:00 后 + 提前 2 小时，不重复；关闭开关不提醒', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient, owner: boss } = shop;
  const { bathSmall, cust, pet1 } = data;
  try {
    const a1 = assertStatus(await frontClient.post('/api/appointments', { customer_id: cust.id, pet_id: pet1.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-19 10:00', groomer_id: shop.groomer1.id }), 200);
    const count = (title) => app.ctx.db.prepare('SELECT COUNT(*) AS c FROM customer_notifications WHERE customer_id = ? AND title = ?').get(cust.id, title).c;

    // 当天 17:59：无提醒
    setClock(shop.app.ctx, '2026-12-18T17:59:00+08:00');
    assert.equal(runAppointmentReminders(shop.app.ctx).created, 0);
    // 18:00：前一天提醒
    setClock(shop.app.ctx, '2026-12-18T18:00:00+08:00');
    assert.equal(runAppointmentReminders(shop.app.ctx).created, 1);
    assert.equal(count('预约提醒：明天'), 1);
    // 重复执行不重复发送
    assert.equal(runAppointmentReminders(shop.app.ctx).created, 0);
    // 提前 2 小时：08:30（距 10:00 90 分钟）
    setClock(shop.app.ctx, '2026-12-19T08:30:00+08:00');
    assert.equal(runAppointmentReminders(shop.app.ctx).created, 1);
    assert.equal(count('预约提醒：即将开始'), 1);
    // 再次执行（如 09:00）：不重复
    setClock(shop.app.ctx, '2026-12-19T09:00:00+08:00');
    assert.equal(runAppointmentReminders(shop.app.ctx).created, 0);
    // 3 小时前（07:00 对应 10:00 是 3h）不会触发 2h 提醒：另一个 13:00 的预约在 09:00 时距 4h → 不发
    const a2 = assertStatus(await frontClient.post('/api/appointments', { customer_id: cust.id, pet_id: pet1.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-19 13:00', groomer_id: shop.groomer1.id }), 200);
    setClock(shop.app.ctx, '2026-12-19T09:10:00+08:00');
    assert.equal(runAppointmentReminders(shop.app.ctx).created, 0);
    // 改期后按新时间重新提醒
    assertStatus(await frontClient.post(`/api/appointments/${a2.id}/reschedule`, { start_at: '2026-12-19 11:00' }), 200);
    setClock(shop.app.ctx, '2026-12-19T09:20:00+08:00'); // 距 11:00 100 分钟
    assert.equal(runAppointmentReminders(shop.app.ctx).created, 1);
    assert.equal(count('预约提醒：即将开始'), 2);

    // 关闭提醒开关
    assertStatus(await boss.put('/api/settings/rules', { appointment_reminders_enabled: false }), 200);
    const a3 = assertStatus(await frontClient.post('/api/appointments', { customer_id: cust.id, pet_id: pet1.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-19 10:30', groomer_id: shop.groomer1.id }), 200);
    assert.equal(a3.status, 'booked');
    setClock(shop.app.ctx, '2026-12-19T09:30:00+08:00');
    assert.equal(runAppointmentReminders(shop.app.ctx).created, 0);
  } finally {
    await app.close();
  }
});

test('美容师 App：我的业绩（今日/本月服务次数、营收、商品提成、提成与按日明细）', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient, owner: boss } = shop;
  const { bathSmall, cutFull, skuSnack, cust, pet1, plans } = data;
  try {
    // 给 pet1 开银卡：工作日 95 折 → 洗护 8000 → 7600
    const q = (await frontClient.post('/api/member-orders/quote', { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id })).data;
    const o0 = assertStatus(await frontClient.post('/api/member-orders', { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id }), 200);
    assertStatus(await frontClient.post(`/api/member-orders/${o0.id}/pay`, { payment_method: '现金' }), 200);

    // 订单：洗护（美容师1，提成覆盖 1000）+ 造型（美容师1，不参与折扣，提成 2000）+ 零食 2 袋（提成归属美容师1，比例 500）
    // 无手动优惠：洗护 7600，造型 15000，零食 3000
    const order = assertStatus(
      await frontClient.post('/api/orders', {
        customer_id: cust.id,
        items: [
          { item_type: 'service', variant_id: bathSmall.id, pet_id: pet1.id, groomer_id: shop.groomer1.id },
          { item_type: 'service', variant_id: cutFull.id, pet_id: pet1.id, groomer_id: shop.groomer1.id },
          { item_type: 'product', sku_id: skuSnack.id, qty: 2, commission_user_id: shop.groomer1.id },
        ],
        payments: [{ method_name: '微信', amount_cents: 7600 + 15000 + 3000 }],
      }),
      200,
      '业绩订单'
    );
    assert.equal(order.total_cents, 25600);
    const [s1, s2, p1] = order.items;
    assert.equal(s1.commission_cents, 760); // 7600 * 10%（美容师个人比例覆盖服务默认 15%）
    assert.equal(s2.commission_cents, 1500); // 15000 * 10%（个人比例 10% 覆盖服务默认 20%）
    assert.equal(p1.commission_cents, 300); // 3000 * 10%（归属美容师1，个人比例 10% 覆盖商品默认 5%）

    // 美容师1 登录 App 查看业绩
    const groom1 = createClient(app.base);
    const login = assertStatus(await groom1.post('/api/auth/login', { username: 'groom1', password: 'groom12345', client: 'app' }), 200);
    const r = await groom1.req('GET', '/api/app/me/performance', undefined, { Authorization: `Bearer ${login.token}` });
    assertStatus(r, 200, '业绩');
    const perf = r.data;
    assert.equal(perf.today.service_count, 2);
    assert.equal(perf.today.service_net_cents, 7600 + 15000);
    assert.equal(perf.today.service_commission_cents, 760 + 1500);
    assert.equal(perf.today.product_qty, 2);
    assert.equal(perf.today.product_net_cents, 3000);
    assert.equal(perf.today.product_commission_cents, 300);
    assert.equal(perf.today.total_commission_cents, 2560);
    assert.equal(perf.month_stats.service_count, 2);
    assert.equal(perf.month_stats.total_commission_cents, 2560);
    assert.equal(perf.daily.length, 1);
    assert.equal(perf.daily[0].date, '2026-12-18');
    assert.equal(perf.daily[0].total_commission_cents, 2560);

    // 美容师2 没有业绩
    const groom2 = createClient(app.base);
    const login2 = assertStatus(await groom2.post('/api/auth/login', { username: 'groom2', password: 'groom12345', client: 'app' }), 200);
    const r2 = await groom2.req('GET', '/api/app/me/performance', undefined, { Authorization: `Bearer ${login2.token}` });
    assert.equal(r2.data.today.service_count, 0);
    assert.equal(r2.data.today.total_commission_cents, 0);
  } finally {
    await app.close();
  }
});
