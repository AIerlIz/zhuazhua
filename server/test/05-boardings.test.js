import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootstrapShop, seedShopData, assertStatus, setClock, createClient, openCard } from './helpers.js';

const T0 = '2026-12-18T10:00:00+08:00'; // 周五 10:00
const PNG_1PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function setupShop() {
  const shop = await bootstrapShop({ nowFn: () => new Date(T0) });
  const data = await seedShopData(shop);
  return { shop, data };
}

async function pwaCustomer(shop, phone, password = 'pass12345', name = '寄养客户') {
  const pwa = createClient(shop.base);
  assertStatus(await pwa.post('/api/pwa/auth/register', { phone, password, name }), 200, '客户注册');
  const pet = assertStatus(await pwa.post('/api/pwa/pets', { name: '团子', species: 'cat', breed: '布偶' }), 200, '客户添加宠物');
  return { pwa, pet, password };
}

test('寄养预订：分配笼位确认、笼位动态状态、日期冲突与房型匹配', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient, owner: boss } = shop;
  const { cust, pet1, pet2, rtSmall, rtBig, cageA1, cageA2, cageB1 } = data;
  try {
    // 新建一个停用笼位
    const cageC1 = assertStatus(await boss.post('/api/cages', { code: 'C1', room_type_id: rtSmall.id }), 200);
    assertStatus(await boss.put(`/api/cages/${cageC1.id}`, { disabled: true }), 200);

    // 带笼位直接创建 → confirmed
    const b1 = assertStatus(
      await frontClient.post('/api/boardings', {
        customer_id: cust.id,
        pet_id: pet1.id,
        room_type_id: rtSmall.id,
        cage_id: cageA1.id,
        checkin_date: '2026-12-19',
        expected_checkout_date: '2026-12-22',
        belongings: '狗粮一袋、玩具',
      }),
      200,
      '创建寄养'
    );
    assert.equal(b1.boarding_no, 'B20261218-001');
    assert.equal(b1.status, 'confirmed');
    assert.equal(b1.cage_code, 'A1');
    assert.equal(b1.daily_rate_cents, 6000);
    assert.equal(b1.discount_eligible, 1);
    const n1 = app.ctx.db.prepare("SELECT COUNT(*) AS c FROM customer_notifications WHERE customer_id = ? AND title = '寄养预约已确认'").get(cust.id).c;
    assert.equal(n1, 1);

    // 笼位状态（按日期区间）
    let cages = assertStatus(await frontClient.get('/api/cages/status?from=2026-12-19&to=2026-12-20'), 200);
    const a1 = cages.find((c) => c.code === 'A1');
    assert.equal(a1.status, 'reserved');
    assert.equal(a1.boarding.pet_name, '豆豆');
    assert.equal(cages.find((c) => c.code === 'A2').status, 'idle');
    assert.equal(cages.find((c) => c.code === 'B1').status, 'idle');
    assert.equal(cages.find((c) => c.code === 'C1').status, 'disabled');
    // 不在区间内 → 空闲
    cages = assertStatus(await frontClient.get('/api/cages/status?from=2026-12-22&to=2026-12-23'), 200);
    assert.equal(cages.find((c) => c.code === 'A1').status, 'idle');

    // 同笼位日期重叠 → 冲突
    let r = await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet2.id, room_type_id: rtSmall.id, cage_id: cageA1.id, checkin_date: '2026-12-21', expected_checkout_date: '2026-12-24' });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'CAGE_CONFLICT');
    // 首尾相接（12-22 起）→ 不冲突
    const b2 = assertStatus(await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet2.id, room_type_id: rtSmall.id, cage_id: cageA1.id, checkin_date: '2026-12-22', expected_checkout_date: '2026-12-25' }), 200, '首尾相接');
    assert.equal(b2.status, 'confirmed');
    // 冲突查询 12-22 日：A1 应显示 b2
    cages = assertStatus(await frontClient.get('/api/cages/status?from=2026-12-22&to=2026-12-23'), 200);
    assert.equal(cages.find((c) => c.code === 'A1').boarding.boarding_no, b2.boarding_no);

    // 不带笼位：有可用笼位 → pending
    const b3 = assertStatus(await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet2.id, room_type_id: rtSmall.id, checkin_date: '2026-12-19', expected_checkout_date: '2026-12-22' }), 200, '不带笼位');
    assert.equal(b3.status, 'pending');
    assert.equal(b3.cage_id, null);
    // 确认：房型不匹配 → 409
    r = await frontClient.post(`/api/boardings/${b3.id}/confirm`, { cage_id: cageB1.id });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'CAGE_TYPE_MISMATCH');
    // 确认：笼位已被占用 → 409
    r = await frontClient.post(`/api/boardings/${b3.id}/confirm`, { cage_id: cageA1.id });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'CAGE_CONFLICT');
    // 确认：分配 A2 → confirmed
    const b3c = assertStatus(await frontClient.post(`/api/boardings/${b3.id}/confirm`, { cage_id: cageA2.id }), 200, '确认寄养');
    assert.equal(b3c.status, 'confirmed');
    assert.equal(b3c.cage_code, 'A2');
    const n2 = app.ctx.db.prepare("SELECT COUNT(*) AS c FROM customer_notifications WHERE customer_id = ? AND title = '寄养预约已确认'").get(cust.id).c;
    assert.equal(n2, 3); // b1、b2（直接带笼位确认）与 b3（分配笼位确认）各一条

    // 修改日期导致冲突 → 409；修改备注成功
    // 先在 A2 上放一单 12-16 ~ 12-18（首尾相接不冲突），这样把 b3 入住日提前到 12-17 就会与它冲突
    const b4 = assertStatus(await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet1.id, room_type_id: rtSmall.id, cage_id: cageA2.id, checkin_date: '2026-12-16', expected_checkout_date: '2026-12-18' }), 200, 'A2 前置预订');
    assert.equal(b4.cage_code, 'A2');
    r = await frontClient.put(`/api/boardings/${b3.id}`, { checkin_date: '2026-12-17' });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'CAGE_CONFLICT');
    const upd = assertStatus(await frontClient.put(`/api/boardings/${b3.id}`, { notes: '怕生，多安抚' }), 200);
    assert.equal(upd.notes, '怕生，多安抚');

    // 占用 A1、A2 后（12-19..12-22），该区间 rtSmall 无笼位 → 创建返回 409
    const pet3 = assertStatus(await frontClient.post(`/api/customers/${cust.id}/pets`, { name: '球球', species: 'dog' }), 200, '第三只宠物');
    r = await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet3.id, room_type_id: rtSmall.id, checkin_date: '2026-12-19', expected_checkout_date: '2026-12-21' });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'NO_CAGE_AVAILABLE');
    // 房型可用数量接口
    const avail = assertStatus(await frontClient.get('/api/rooms/availability?checkin_date=2026-12-19&expected_checkout_date=2026-12-21'), 200);
    assert.equal(avail.find((x) => x.id === rtSmall.id).available_cages, 0);
    assert.equal(avail.find((x) => x.id === rtBig.id).available_cages, 1);
    assert.equal(avail[0].days, 2);

    // 非法日期
    r = await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet1.id, room_type_id: rtSmall.id, checkin_date: '2026-12-25', expected_checkout_date: '2026-12-25' });
    assert.equal(r.status, 400);

    // 美容师可以查看在住列表接口（虽然现在为空），不能办理确认
    assert.equal((await shop.groom1Client.get('/api/boardings')).status, 200);
    assert.equal((await shop.groom1Client.post(`/api/boardings/${b3.id}/confirm`, { cage_id: cageA2.id })).status, 403);
  } finally {
    await app.close();
  }
});

test('客户 PWA：寄养申请、门店确认、在线改期回到待确认、入住前取消、满房拦截', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient } = shop;
  const { cust, pet2, rtSmall, cageA1, cageA2 } = data;
  try {
    const { pwa, pet } = await pwaCustomer(shop, '13600000010');

    // 房型可订数量
    let avail = assertStatus(await pwa.get('/api/pwa/room-availability?checkin_date=2027-01-10&expected_checkout_date=2027-01-12'), 200);
    assert.equal(avail.find((x) => x.id === rtSmall.id).available_cages, 2);
    assert.equal(avail.find((x) => x.id === rtSmall.id).days, 2);

    // 提交申请 → pending
    const req1 = assertStatus(
      await pwa.post('/api/pwa/boardings', { pet_id: pet.id, room_type_id: rtSmall.id, checkin_date: '2027-01-10', expected_checkout_date: '2027-01-12', belongings: '猫砂盆', notes: '每天拍照片' }),
      200,
      '客户寄养申请'
    );
    assert.equal(req1.status, 'pending');
    assert.equal(req1.source, 'pwa');
    assert.equal(req1.cage_id, null);
    const notif = app.ctx.db.prepare("SELECT title FROM customer_notifications WHERE customer_id = ? ORDER BY id DESC LIMIT 1").get((await pwa.get('/api/pwa/auth/me')).data.customer.id);
    assert.equal(notif.title, '寄养申请已提交');

    // 门店确认并分配笼位
    const confirmed = assertStatus(await frontClient.post(`/api/boardings/${req1.id}/confirm`, { cage_id: cageA1.id }), 200, '确认客户申请');
    assert.equal(confirmed.status, 'confirmed');
    assert.equal(confirmed.cage_code, 'A1');

    // 客户在线改期 → 回到 pending，释放笼位
    const moved = assertStatus(await pwa.post(`/api/pwa/boardings/${req1.id}/reschedule`, { checkin_date: '2027-01-11', expected_checkout_date: '2027-01-13' }), 200, '客户改期');
    assert.equal(moved.status, 'pending');
    assert.equal(moved.cage_id, null);
    assert.equal(moved.checkin_date, '2027-01-11');
    assert.equal(moved.expected_checkout_date, '2027-01-13');
    // 原日期笼位释放，新日期 A1 未占用
    let cages = assertStatus(await frontClient.get('/api/cages/status?from=2027-01-10&to=2027-01-11'), 200);
    assert.equal(cages.find((c) => c.code === 'A1').status, 'idle');
    cages = assertStatus(await frontClient.get('/api/cages/status?from=2027-01-11&to=2027-01-12'), 200);
    assert.equal(cages.find((c) => c.code === 'A1').status, 'idle');

    // 客户取消（入住前）
    const cancelled = assertStatus(await pwa.post(`/api/pwa/boardings/${req1.id}/cancel`, { reason: '行程取消' }), 200, '客户取消');
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.cancelled_reason, '行程取消');
    // 已取消不能确认/入住
    let r = await frontClient.post(`/api/boardings/${req1.id}/confirm`, { cage_id: cageA1.id });
    assert.equal(r.status, 409);

    // 占满 rtSmall（A1 + A2 两单）
    const dates = { checkin_date: '2027-02-01', expected_checkout_date: '2027-02-03' };
    assertStatus(await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet2.id, room_type_id: rtSmall.id, cage_id: cageA1.id, ...dates }), 200);
    assertStatus(await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: data.pet1.id, room_type_id: rtSmall.id, cage_id: cageA2.id, ...dates }), 200);
    // 满房 → 客户申请被拦截
    r = await pwa.post('/api/pwa/boardings', { pet_id: pet.id, room_type_id: rtSmall.id, ...dates });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'NO_CAGE_AVAILABLE');
    // 客户改期到满房日期 → 拦截
    const req2 = assertStatus(await pwa.post('/api/pwa/boardings', { pet_id: pet.id, room_type_id: rtSmall.id, checkin_date: '2027-02-05', expected_checkout_date: '2027-02-07' }), 200);
    r = await pwa.post(`/api/pwa/boardings/${req2.id}/reschedule`, dates);
    assert.equal(r.status, 409);

    // 客户不能操作别人的寄养单
    const other = await pwaCustomer(shop, '13600000011', 'pass12345', '别人');
    r = await other.pwa.post(`/api/pwa/boardings/${req2.id}/cancel`, {});
    assert.equal(r.status, 404);
    r = await other.pwa.get(`/api/pwa/boardings/${req2.id}`);
    assert.equal(r.status, 404);

    // 门店取消 pending 单 → 通知客户
    const c = assertStatus(await frontClient.post(`/api/boardings/${req2.id}/cancel`, { reason: '房间维修' }), 200);
    assert.equal(c.status, 'cancelled');
    const notif2 = app.ctx.db.prepare("SELECT body FROM customer_notifications WHERE customer_id = ? AND title = '寄养预约已取消' ORDER BY id DESC LIMIT 1").get((await pwa.get('/api/pwa/auth/me')).data.customer.id);
    assert.ok(notif2.body.includes('房间维修'));
  } finally {
    await app.close();
  }
});

test('入住、押金、护理记录（最多 6 张照片、可见性、今日未记录）与照片权限', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient, owner: boss, groom1Client } = shop;
  const { cust, pet1, rtSmall, cageA1 } = data;
  try {
    const { pwa, pet } = await pwaCustomer(shop, '13600000012');
    // 用客户的宠物开一单：客户宠物没有会员卡（原价），方便后续核对
    const b = assertStatus(await frontClient.post('/api/boardings', { customer_id: (await pwa.get('/api/pwa/auth/me')).data.customer.id, pet_id: pet.id, room_type_id: rtSmall.id, cage_id: cageA1.id, checkin_date: '2026-12-19', expected_checkout_date: '2026-12-21' }), 200);

    // 入住前不能写护理记录
    let r = await frontClient.post(`/api/boardings/${b.id}/logs`, { food: '吃了' });
    assert.equal(r.status, 409);

    // 提前到 12-18（今天）办理入住：提前入住允许，计费起始日调整为今天
    const inHouse = assertStatus(await frontClient.post(`/api/boardings/${b.id}/checkin`, { deposit_cents: 10000, deposit_method: '微信' }), 200, '办理入住');
    assert.equal(inHouse.status, 'in_house');
    assert.equal(inHouse.checkin_date, '2026-12-18');
    assert.equal(inHouse.expected_checkout_date, '2026-12-21');
    assert.equal(inHouse.deposit_cents, 10000);
    assert.equal(inHouse.deposit_method, '微信');
    assert.ok(inHouse.actual_checkin_at);
    assert.equal(inHouse.today_care_logged, false);

    // 笼位状态：在住
    let cages = assertStatus(await frontClient.get('/api/cages/status?from=2026-12-18&to=2026-12-19'), 200);
    assert.equal(cages.find((c) => c.code === 'A1').status, 'occupied');

    // 重复入住 → 409
    r = await frontClient.post(`/api/boardings/${b.id}/checkin`, {});
    assert.equal(r.status, 409);

    // 仪表盘：今日未记录护理、今日入住/退房
    let dash = assertStatus(await frontClient.get('/api/dashboard'), 200);
    assert.equal(dash.boarding.in_house_count, 1);
    assert.equal(dash.boarding.care_missing.length, 1);
    assert.equal(dash.boarding.care_missing[0].id, b.id);
    assert.equal(dash.boarding.checkouts_today.length, 0, '预计 12-21 退房，今天 12-18 不在今日退房列表');

    // 押金方式不合法
    // （已入住无法再改押金，这里只验证接口对无押金/非法方式的处理在另一单）

    // 添加护理记录（美容师，带 2 张照片，默认对客户可见）
    const pid = (await pwa.get('/api/pwa/auth/me')).data.customer.id;
    const log1 = assertStatus(
      await groom1Client.post(`/api/boardings/${b.id}/logs`, {
        food: '全部吃完',
        water: '充足',
        walk: '活动区玩耍 20 分钟',
        poop: '正常',
        mood: '活泼',
        notes: '适应良好',
        photos: [PNG_1PX, PNG_1PX],
      }),
      200,
      '添加护理记录'
    );
    assert.equal(log1.visible_to_customer, true);
    assert.equal(log1.photo_ids.length, 2);
    assert.equal(log1.creator_name, '美容师阿杰');
    // 客户收到通知
    const notif = app.ctx.db.prepare("SELECT body FROM customer_notifications WHERE customer_id = ? AND title = '护理记录更新' ORDER BY id DESC LIMIT 1").get(pid);
    assert.ok(notif.body.includes('全部吃完'));
    assert.ok(notif.body.includes('2 张照片'));

    // 客户能看到记录与照片
    let logs = assertStatus(await pwa.get(`/api/pwa/boardings/${b.id}/logs`), 200);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].photo_ids.length, 2);
    const photoRes = await pwa.get(`/api/pwa/care-photos/${logs[0].photo_ids[0]}`);
    assert.equal(photoRes.status, 200);
    assert.equal(photoRes.headers.get('content-type'), 'image/png');
    assert.ok(Buffer.isBuffer(photoRes.data) && photoRes.data.length > 50);

    // 今日已记录
    dash = assertStatus(await frontClient.get('/api/dashboard'), 200);
    assert.equal(dash.boarding.care_missing.length, 0);
    const detail = assertStatus(await frontClient.get(`/api/boardings/${b.id}`), 200);
    assert.equal(detail.today_care_logged, true);
    assert.equal(detail.logs_count, 1);

    // 内部记录（对客户不可见）
    const log2 = assertStatus(await frontClient.post(`/api/boardings/${b.id}/logs`, { poop: '略软，观察中', notes: '内部备注', visible_to_customer: false, photos: [PNG_1PX] }), 200);
    assert.equal(log2.visible_to_customer, false);
    // 客户看不到隐藏记录与照片
    logs = assertStatus(await pwa.get(`/api/pwa/boardings/${b.id}/logs`), 200);
    assert.equal(logs.length, 1);
    assert.equal((await pwa.get(`/api/pwa/care-photos/${log2.photo_ids[0]}`)).status, 404);
    // 员工能看到全部
    const staffLogs = assertStatus(await frontClient.get(`/api/boardings/${b.id}/logs`), 200);
    assert.equal(staffLogs.length, 2);
    // 员工可读照片；未登录不能读
    assert.equal((await frontClient.get(`/api/boarding-logs/photos/${log2.photo_ids[0]}`)).status, 200);
    assert.equal((await shop.anon.get(`/api/boarding-logs/photos/${log2.photo_ids[0]}`)).status, 401);
    assert.equal((await shop.anon.get(`/api/pwa/care-photos/${log1.photo_ids[0]}`)).status, 401);

    // 超过 6 张照片 → 400；非法图片 → 400；空记录 → 400
    r = await frontClient.post(`/api/boardings/${b.id}/logs`, { notes: '多图', photos: new Array(7).fill(PNG_1PX) });
    assert.equal(r.status, 400);
    r = await frontClient.post(`/api/boardings/${b.id}/logs`, { notes: '假图', photos: ['data:image/png;base64,aGVsbG8='] });
    assert.equal(r.status, 400);
    r = await frontClient.post(`/api/boardings/${b.id}/logs`, {});
    assert.equal(r.status, 400);

    // 美容师不能删除护理记录，前台/店长可以（同时清理照片文件）
    r = await groom1Client.del(`/api/boarding-logs/${log2.id}`);
    assert.equal(r.status, 403);
    assertStatus(await frontClient.del(`/api/boarding-logs/${log2.id}`), 200);
    assert.equal((await frontClient.get(`/api/boarding-logs/photos/${log2.photo_ids[0]}`)).status, 404);

    // 今日未记录检查只针对入住中的寄养单
    // 客户 App 寄养详情
    const pwaDetail = assertStatus(await pwa.get(`/api/pwa/boardings/${b.id}`), 200);
    assert.equal(pwaDetail.status, 'in_house');
    // 客户列表包含在住寄养
    const home = assertStatus(await pwa.get('/api/pwa/home'), 200);
    assert.equal(home.active_boarding.id, b.id);

    // 美容师 App：在住列表 & 快捷添加护理记录
    const appInHouse = assertStatus(await groom1Client.get('/api/app/boardings/in-house'), 200);
    assert.equal(appInHouse.length, 1);
    assert.equal(appInHouse[0].id, b.id);
    const appLog = assertStatus(await groom1Client.post(`/api/app/boardings/${b.id}/logs`, { food: '加餐吃了', mood: '开心' }), 200);
    assert.equal(appLog.food, '加餐吃了');
  } finally {
    await app.close();
  }
});

test('寄养结算：按天计算会员折扣、天数/日价覆盖、额外消费、押金抵扣与退还、积分、笼位释放', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient, owner: boss } = shop;
  const { pet1, bathSmall, skuSnack, rtSmall, rtBig, cageA1, cageB1, plans } = data;
  try {
    // 给 pet1 开银卡（工作日 95、节假日 98），到期日 2027-12-18
    const card = await openCard(frontClient, { customer_id: data.cust.id, pet_id: pet1.id, plan_id: plans.silver.id });

    // 预订 12-18 ~ 12-21（3 晚），A1；今天办理入住并交押金 100 元（现金）
    const b = assertStatus(await frontClient.post('/api/boardings', { customer_id: data.cust.id, pet_id: pet1.id, room_type_id: rtSmall.id, cage_id: cageA1.id, checkin_date: '2026-12-18', expected_checkout_date: '2026-12-21' }), 200);
    assertStatus(await frontClient.post(`/api/boardings/${b.id}/checkin`, { deposit_cents: 10000, deposit_method: '现金' }), 200, '入住');

    // 12-21 周一来结算：实际 3 天（12-18 周五工作日、12-19 周六、12-20 周日）
    const T_CHECKOUT = '2026-12-21T10:00:00+08:00';
    setClock(shop.app.ctx, T_CHECKOUT);

    // 结算预览：按天折扣
    let q = assertStatus(await frontClient.post(`/api/boardings/${b.id}/checkout-quote`, {}), 200, '结算预览');
    assert.equal(q.auto_days, 3);
    assert.equal(q.days, 3);
    assert.equal(q.days_overridden, false);
    assert.equal(q.rate_cents, 6000);
    assert.equal(q.breakdown.length, 3);
    assert.deepEqual(q.breakdown.map((x) => [x.date, x.day_type, x.member_bp, x.discount_cents]), [
      ['2026-12-18', 'workday', 9500, 300],
      ['2026-12-19', 'holiday', 9800, 120],
      ['2026-12-20', 'holiday', 9800, 120],
    ]);
    assert.equal(q.subtotal_cents, 18000);
    assert.equal(q.member_discount_total_cents, 540);
    assert.equal(q.total_cents, 17460);
    assert.equal(q.points_earned, 174);
    assert.equal(q.deposit_cents, 10000);
    assert.equal(q.deposit_max_usable_cents, 10000);
    assert.equal(q.deposit_suggested_refund_cents, 0);
    // 结算预览不落库、不释放笼位
    assert.equal(assertStatus(await frontClient.get(`/api/boardings/${b.id}`), 200).status, 'in_house');

    // 预览：天数覆盖为 2 天（12-18、12-19）
    q = assertStatus(await frontClient.post(`/api/boardings/${b.id}/checkout-quote`, { days_override: 2 }), 200);
    assert.equal(q.days, 2);
    assert.equal(q.days_overridden, true);
    assert.equal(q.subtotal_cents, 12000);
    assert.equal(q.member_discount_total_cents, 420);
    assert.equal(q.total_cents, 11580);

    // 预览：日价覆盖为 8000
    q = assertStatus(await frontClient.post(`/api/boardings/${b.id}/checkout-quote`, { rate_cents: 8000 }), 200);
    assert.equal(q.rate_cents, 8000);
    assert.equal(q.rate_overridden, true);
    assert.equal(q.total_cents, 24000 - 720); // 3 天 × 8000，折扣 300+120+120 按 8000 重算：400+160+160=720

    // 正式结算：含额外消费（洗护 7600 + 零食 1500）、押金抵扣 10000、补交 16560（微信 + 现金）
    const settled = assertStatus(
      await frontClient.post(`/api/boardings/${b.id}/settle`, {
        extras: [
          { item_type: 'service', variant_id: bathSmall.id, pet_id: pet1.id, groomer_id: shop.groomer1.id },
          { item_type: 'product', sku_id: skuSnack.id, qty: 1 },
        ],
        deposit_used_cents: 10000,
        payments: [
          { method_name: '微信', amount_cents: 10000 },
          { method_name: '现金', amount_cents: 6560 },
        ],
        remark: '退房时顺便洗护',
      }),
      200,
      '寄养结算'
    );
    const order = settled.order;
    assert.equal(order.source, 'boarding');
    assert.equal(order.boarding_id, b.id);
    assert.equal(order.status, 'paid');
    // 寄养 17460 + 洗护 7600（结账当天周一工作日 95 折）+ 零食 1500（不参与折扣）= 26560
    assert.equal(order.subtotal_cents, 18000 + 8000 + 1500);
    assert.equal(order.member_discount_total_cents, 540 + 400);
    assert.equal(order.total_cents, 26560);
    assert.equal(order.points_earned, 265);
    assert.equal(order.items.length, 3);
    const boardingItem = order.items.find((i) => i.item_type === 'boarding');
    assert.equal(boardingItem.qty, 3);
    assert.equal(boardingItem.unit_price_cents, 6000);
    assert.equal(boardingItem.member_discount_cents, 540);
    assert.equal(boardingItem.meta.days, 3);
    assert.equal(boardingItem.meta.breakdown.length, 3);
    assert.equal(boardingItem.pet_name, '豆豆');
    assert.equal(boardingItem.commission_user_id, null);
    // 额外服务行按结账当天（周一工作日）95 折
    const svcItem = order.items.find((i) => i.item_type === 'service');
    assert.equal(svcItem.member_bp_applied, 9500);
    assert.equal(svcItem.net_amount_cents, 7600);

    // 寄养单状态：已退房、关联订单、押金抵扣记录
    const bo = settled.boarding;
    assert.equal(bo.status, 'checked_out');
    assert.equal(bo.order_id, order.id);
    assert.ok(bo.actual_checkout_at);
    assert.equal(bo.deposit_used_cents, 10000);
    assert.equal(bo.deposit_refunded_cents, 0);
    assert.equal(bo.deposit_refund_method, null);

    // 客户积分增加 265
    let c = assertStatus(await frontClient.get(`/api/customers/${data.cust.id}`), 200);
    assert.equal(c.points_balance, 265);
    // 笼位释放
    const cages = assertStatus(await frontClient.get('/api/cages/status?from=2026-12-21&to=2026-12-22'), 200);
    assert.equal(cages.find((x) => x.code === 'A1').status, 'idle');
    // 通知：已结算
    const notif = app.ctx.db.prepare("SELECT body FROM customer_notifications WHERE customer_id = ? AND title = '寄养已结算' ORDER BY id DESC LIMIT 1").get(data.cust.id);
    assert.ok(notif.body.includes('3 天'));
    assert.ok(notif.body.includes('押金抵扣'));

    // 重复结算 → 409；已退房不能再写护理记录
    assert.equal((await frontClient.post(`/api/boardings/${b.id}/settle`, { payments: [] })).status, 409);
    assert.equal((await frontClient.post(`/api/boardings/${b.id}/logs`, { food: 'x' })).status, 409);

    // ---- 押金大于账单：抵扣后余额退还 ----
    const b2 = assertStatus(await frontClient.post('/api/boardings', { customer_id: data.cust.id, pet_id: data.pet2.id, room_type_id: rtBig.id, cage_id: cageB1.id, checkin_date: '2026-12-21', expected_checkout_date: '2026-12-22' }), 200);
    assertStatus(await frontClient.post(`/api/boardings/${b2.id}/checkin`, { deposit_cents: 15000, deposit_method: '微信' }), 200);
    // 当天退房：自动天数至少 1 天；pet2 无会员 → 无折扣；豪华间 100 元
    q = assertStatus(await frontClient.post(`/api/boardings/${b2.id}/checkout-quote`, {}), 200);
    assert.equal(q.auto_days, 1);
    assert.equal(q.total_cents, 10000);
    assert.equal(q.deposit_max_usable_cents, 10000);
    assert.equal(q.deposit_suggested_refund_cents, 5000);

    // 押金抵扣超过可抵扣上限 → 400
    let r = await frontClient.post(`/api/boardings/${b2.id}/settle`, { deposit_used_cents: 12000, deposit_refund_method: '现金', payments: [] });
    assert.equal(r.status, 400);
    // 退还余额未填方式 → 400
    r = await frontClient.post(`/api/boardings/${b2.id}/settle`, { deposit_used_cents: 10000, payments: [] });
    assert.equal(r.status, 400);
    // 正确结算：押金抵 10000，退 5000（现金），无需另收款
    const s2 = assertStatus(await frontClient.post(`/api/boardings/${b2.id}/settle`, { deposit_used_cents: 10000, deposit_refund_method: '现金', payments: [] }), 200, '押金结算');
    assert.equal(s2.order.total_cents, 10000);
    assert.equal(s2.order.payments.length, 0);
    assert.equal(s2.boarding.deposit_used_cents, 10000);
    assert.equal(s2.boarding.deposit_refunded_cents, 5000);
    assert.equal(s2.boarding.deposit_refund_method, '现金');
    assert.ok(s2.boarding.deposit_refunded_at);

    // ---- 逾期：预期 12-22 退房，实际 12-24 结算 → 自动天数 3 天（原日价）----
    const b3 = assertStatus(await frontClient.post('/api/boardings', { customer_id: data.cust.id, pet_id: data.pet2.id, room_type_id: rtBig.id, cage_id: cageB1.id, checkin_date: '2026-12-22', expected_checkout_date: '2026-12-23' }), 200);
    assertStatus(await frontClient.post(`/api/boardings/${b3.id}/checkin`, {}), 200);
    setClock(shop.app.ctx, '2026-12-24T10:00:00+08:00'); // 周四
    q = assertStatus(await frontClient.post(`/api/boardings/${b3.id}/checkout-quote`, {}), 200);
    assert.equal(q.auto_days, 3); // 12-22、12-23、12-24
    assert.equal(q.total_cents, 30000);
    // 逾期天数展示（昨天 12-22 应退未退：12-23 当天查看逾期 1 天）— 用列表确认状态
    const list = assertStatus(await frontClient.get('/api/boardings?status=in_house'), 200);
    const row = list.find((x) => x.id === b3.id);
    assert.equal(row.overdue_days, 1); // 预期 12-23 退房，今天 12-24 → 逾期 1 天
    // 结算（无押金，全额现金）
    const s3 = assertStatus(await frontClient.post(`/api/boardings/${b3.id}/settle`, { payments: [{ method_name: '现金', amount_cents: 30000 }] }), 200);
    assert.equal(s3.order.items[0].meta.auto_days, 3);
  } finally {
    await app.close();
  }
});

test('寄养按天折扣随会员卡有效期变化：到期当天仍有效，次日恢复原价', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient, owner: boss } = shop;
  const { cust, pet2, rtSmall, cageA2, plans } = data;
  try {
    const card = await openCard(frontClient, { customer_id: cust.id, pet_id: pet2.id, plan_id: plans.silver.id });
    // 人为把这张卡到期日改为 2026-12-19（12-18 周五、12-19 周六有效，12-20 周日起过期）
    app.ctx.db.prepare('UPDATE memberships SET expires_at = ? WHERE id = ?').run('2026-12-19', card.membership_id);

    const b = assertStatus(await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet2.id, room_type_id: rtSmall.id, cage_id: cageA2.id, checkin_date: '2026-12-18', expected_checkout_date: '2026-12-21' }), 200);
    assertStatus(await frontClient.post(`/api/boardings/${b.id}/checkin`, {}), 200);
    // 12-21 退房结算：3 晚（12-18、12-19、12-20）
    setClock(shop.app.ctx, '2026-12-21T10:00:00+08:00');
    const q = assertStatus(await frontClient.post(`/api/boardings/${b.id}/checkout-quote`, {}), 200);
    assert.equal(q.auto_days, 3);
    assert.deepEqual(q.breakdown.map((x) => [x.date, x.member_bp, x.discount_cents]), [
      ['2026-12-18', 9500, 300],
      ['2026-12-19', 9800, 120],
      ['2026-12-20', 10000, 0],
    ]);
    assert.equal(q.total_cents, 18000 - 420);

    // 房价不参与会员折扣的房型：即使有有效会员卡也不打折
    const rtNoDiscount = assertStatus(await boss.post('/api/room-types', { name: '经济间', daily_price_cents: 5000, discount_eligible: false }), 200);
    const cageN = assertStatus(await boss.post('/api/cages', { code: 'N1', room_type_id: rtNoDiscount.id }), 200);
    // 给 pet1 开金卡（工作日 90 折、节假日 95 折，有效期 12-18 ~ 2027-12-18）
    const gold = await openCard(boss, { customer_id: cust.id, pet_id: data.pet1.id, plan_id: plans.gold.id });
    assert.ok(gold.membership_id > 0);
    const b2 = assertStatus(await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: data.pet1.id, room_type_id: rtNoDiscount.id, cage_id: cageN.id, checkin_date: '2026-12-18', expected_checkout_date: '2026-12-20' }), 200);
    assert.equal(b2.discount_eligible, 0);
    assertStatus(await frontClient.post(`/api/boardings/${b2.id}/checkin`, {}), 200);
    const q2 = assertStatus(await frontClient.post(`/api/boardings/${b2.id}/checkout-quote`, {}), 200);
    assert.equal(q2.auto_days, 3);
    assert.equal(q2.member_discount_total_cents, 0);
    assert.deepEqual(q2.breakdown.map((x) => x.member_bp), [10000, 10000, 10000]);
    assert.equal(q2.total_cents, 15000);
  } finally {
    await app.close();
  }
});

test('结算时使用兑换项目：扣积分并在订单中核销', async () => {
  const { shop, data } = await setupShop();
  const { app, frontClient } = shop;
  const { cust, pet1, rtSmall, cageA1, rewardGift } = data;
  try {
    // 先让客户有 100 积分：买个商品 100 元
    assertStatus(
      await frontClient.post('/api/orders', {
        customer_id: cust.id,
        items: [{ item_type: 'product', sku_id: data.skuFood2kg.id, qty: 2 }],
        payments: [{ method_name: '现金', amount_cents: 19800 }],
      }),
      200
    );
    assert.equal(assertStatus(await frontClient.get(`/api/customers/${cust.id}`), 200).points_balance, 198);

    const b = assertStatus(await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet1.id, room_type_id: rtSmall.id, cage_id: cageA1.id, checkin_date: '2026-12-18', expected_checkout_date: '2026-12-19' }), 200);
    assertStatus(await frontClient.post(`/api/boardings/${b.id}/checkin`, {}), 200);
    // 结算：1 天 6000 + 零食 1500 = 7500，用 100 积分兑换玩具球（库存 10 → 9）
    const s = assertStatus(
      await frontClient.post(`/api/boardings/${b.id}/settle`, {
        extras: [
          { item_type: 'product', sku_id: data.skuSnack.id, qty: 1 },
          { item_type: 'reward', reward_id: rewardGift.id, qty: 1 },
        ],
        payments: [{ method_name: '现金', amount_cents: 7500 }],
      }),
      200,
      '结算带兑换'
    );
    assert.equal(s.order.total_cents, 7500);
    assert.equal(s.order.points_earned, 75);
    // 积分：198 - 100 + 75 = 173
    assert.equal(assertStatus(await frontClient.get(`/api/customers/${cust.id}`), 200).points_balance, 173);
    assert.equal(assertStatus(await frontClient.get('/api/rewards?include_inactive=1'), 200).find((r) => r.id === rewardGift.id).stock, 9);
    const reds = assertStatus(await frontClient.get('/api/redemptions'), 200);
    assert.equal(reds[0].status, 'completed');
    assert.equal(reds[0].order_id, s.order.id);
  } finally {
    await app.close();
  }
});
