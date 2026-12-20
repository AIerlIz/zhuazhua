import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootstrapShop, seedShopData, assertStatus, createClient, openCard, setClock, relogin } from './helpers.js';

const T0 = '2026-12-18T10:00:00+08:00'; // 周五 10:00

async function setup() {
  const shop = await bootstrapShop({ nowFn: () => new Date(T0) });
  const data = await seedShopData(shop);
  return { shop, data };
}

test('v2.1 服务规格：区分犬/猫/不限与体重上下限，校验并回传客户侧', async () => {
  const { shop, data } = await setup();
  const { app, owner: boss, frontClient } = shop;
  try {
    const svc = assertStatus(
      await boss.post('/api/services', {
        name: '猫咪美容',
        category: '美容',
        variants: [
          { name: '猫咪小体型', price_cents: 12000, duration_minutes: 60, species: 'cat', weight_min_kg: null, weight_max_kg: 6 },
          { name: '犬中大型', price_cents: 16000, duration_minutes: 90, species: 'dog', weight_min_kg: 10.5, weight_max_kg: 25 },
          { name: '通用', price_cents: 9000, duration_minutes: 30 },
        ],
      }),
      200,
      '创建带种类体重规格的服务'
    );
    assert.equal(svc.variants[0].species, 'cat');
    assert.equal(svc.variants[0].weight_min_kg, null);
    assert.equal(svc.variants[0].weight_max_kg, 6);
    assert.equal(svc.variants[1].weight_min_kg, 10.5);
    assert.equal(svc.variants[2].species, 'any', '未填种类默认不限');

    // 体重上下限颠倒 → 400
    let r = await boss.post('/api/services', {
      name: '错误服务',
      variants: [{ name: '错', price_cents: 1000, duration_minutes: 30, species: 'dog', weight_min_kg: 10, weight_max_kg: 5 }],
    });
    assert.equal(r.status, 400);
    // 非法种类 → 400
    r = await boss.post('/api/services', {
      name: '错误服务2',
      variants: [{ name: '错', price_cents: 1000, duration_minutes: 30, species: 'rabbit' }],
    });
    assert.equal(r.status, 400);

    // 修改规格：可清空体重上限，可切换种类
    const v = assertStatus(await boss.put(`/api/service-variants/${svc.variants[1].id}`, { species: 'any', weight_min_kg: '', weight_max_kg: 20 }), 200, '更新规格');
    assert.equal(v.species, 'any');
    assert.equal(v.weight_min_kg, null);
    assert.equal(v.weight_max_kg, 20);

    // 客户 PWA 服务列表包含种类与体重字段
    const pwa = createClient(shop.base);
    assertStatus(await pwa.post('/api/pwa/auth/register', { phone: '13900004444', password: 'pass12345', name: '规格客户' }), 200);
    const list = assertStatus(await pwa.get('/api/pwa/services'), 200);
    const got = list.find((s) => s.id === svc.id);
    assert.ok(got);
    const cat = got.variants.find((x) => x.name === '猫咪小体型');
    assert.equal(cat.species, 'cat');
    assert.equal(cat.weight_max_kg, 6);
    assert.equal(cat.weight_min_kg, null);
    assert.equal('commission_bp' in cat, false);

    // 员工侧列表同样带字段
    const staffList = assertStatus(await frontClient.get('/api/services'), 200);
    const s2 = staffList.find((s) => s.id === svc.id);
    assert.equal(s2.variants.length, 3);
    assert.equal(s2.variants[1].species, 'any');
    assert.equal(s2.variants[1].weight_max_kg, 20);
    void data;
  } finally {
    await app.close();
  }
});

test('v2.1 默认美容师：全局默认、宠物默认优先、停用忽略、PWA 与后台取默认', async () => {
  const { shop, data } = await setup();
  const { app, owner: boss, frontClient, groomer1, groomer2, base } = shop;
  const { cust, pet1, pet2, bathSmall } = data;
  try {
    // 前台不能修改全局默认美容师（设置仅店长）
    let r = await frontClient.put('/api/settings/rules', { default_groomer_id: groomer1.id });
    assert.equal(r.status, 403);

    // 店长设置全局默认美容师
    const rules = assertStatus(await boss.put('/api/settings/rules', { default_groomer_id: groomer2.id }), 200);
    assert.equal(rules.default_groomer_id, groomer2.id);
    // 非美容师不能设为默认
    const frontUser = shop.front;
    r = await boss.put('/api/settings/rules', { default_groomer_id: frontUser.id });
    assert.equal(r.status, 400);

    // 清空全局默认
    const cleared = assertStatus(await boss.put('/api/settings/rules', { default_groomer_id: null }), 200);
    assert.equal(cleared.default_groomer_id, null);
    // 设为全局默认 groomer2
    assertStatus(await boss.put('/api/settings/rules', { default_groomer_id: groomer2.id }), 200);

    // 未设宠物默认：取全局默认；创建预约未指定美容师时自动指派
    let d = assertStatus(await frontClient.get(`/api/booking-defaults?pet_id=${pet1.id}`), 200);
    assert.equal(d.default_groomer_id, groomer2.id);
    const appt1 = assertStatus(
      await frontClient.post('/api/appointments', { customer_id: cust.id, pet_id: pet1.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-18 14:00' }),
      200,
      '创建预约自动带默认美容师'
    );
    assert.equal(appt1.groomer_id, groomer2.id);
    assert.equal(appt1.status, 'booked');

    // 前台给宠物设置默认美容师（宠物默认优先）
    const up = assertStatus(await frontClient.put(`/api/pets/${pet1.id}`, { default_groomer_id: groomer1.id }), 200, '设置宠物默认美容师');
    assert.equal(up.default_groomer_id, groomer1.id);
    assert.equal(up.default_groomer.name, groomer1.name);
    d = assertStatus(await frontClient.get(`/api/booking-defaults?pet_id=${pet1.id}`), 200);
    assert.equal(d.default_groomer_id, groomer1.id);
    const appt2 = assertStatus(
      await frontClient.post('/api/appointments', { customer_id: cust.id, pet_id: pet1.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-18 15:00' }),
      200
    );
    assert.equal(appt2.groomer_id, groomer1.id, '宠物默认优先于全局默认');

    // 宠物默认不可用（员工停用）→ 回退到全局默认
    assertStatus(await boss.patch(`/api/staff/${groomer1.id}/active`, { active: false }), 200);
    d = assertStatus(await frontClient.get(`/api/booking-defaults?pet_id=${pet1.id}`), 200);
    assert.equal(d.default_groomer_id, groomer2.id, '宠物默认不可用时回退全局默认');
    // 全局默认也不可用 → 不指派
    assertStatus(await boss.patch(`/api/staff/${groomer2.id}/active`, { active: false }), 200);
    d = assertStatus(await frontClient.get(`/api/booking-defaults?pet_id=${pet1.id}`), 200);
    assert.equal(d.default_groomer_id, null);
    const appt3 = assertStatus(
      await frontClient.post('/api/appointments', { customer_id: cust.id, pet_id: pet1.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-18 16:00' }),
      200
    );
    assert.equal(appt3.groomer_id, null);
    assert.equal(appt3.status, 'pending');
    // 恢复美容师，确认待确认预约时也自动带出默认
    assertStatus(await boss.patch(`/api/staff/${groomer2.id}/active`, { active: true }), 200);
    assertStatus(await boss.patch(`/api/staff/${groomer1.id}/active`, { active: true }), 200);
    const confirmed = assertStatus(await frontClient.post(`/api/appointments/${appt3.id}/status`, { action: 'confirm' }), 200, '确认预约');
    assert.equal(confirmed.status, 'booked');
    assert.ok(confirmed.groomer_id, '确认时自动带出默认美容师');

    // 客户 PWA：取默认美容师（需登录），下单未传美容师时服务端同样带出默认
    const pwa = createClient(base);
    assertStatus(await pwa.post('/api/pwa/auth/register', { phone: '13900005555', password: 'pass12345', name: '默认客户' }), 200);
    const pPet = assertStatus(await pwa.post('/api/pwa/pets', { name: '团子', species: 'cat', weight_kg: 4.2 }), 200);
    d = assertStatus(await pwa.get(`/api/pwa/default-groomer?pet_id=${pPet.id}`), 200);
    assert.equal(d.groomer_id, groomer2.id);
    const pAppt = assertStatus(await pwa.post('/api/pwa/appointments', { pet_id: pPet.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-18 17:00' }), 200, '客户预约');
    assert.equal(pAppt.groomer_id, groomer2.id);
    // 客户不能把别人的宠物传给默认接口
    assert.equal((await pwa.get(`/api/pwa/default-groomer?pet_id=${pet2.id}`)).status, 404);
  } finally {
    await app.close();
  }
});

test('v2.1 寄养唯一性：待确认/已确认/在住占用、退房当天可再约、客户提示不含单号、改期校验', async () => {
  const { shop, data } = await setup();
  const { app, frontClient, owner: boss, base } = shop;
  const { cust, pet1, rtSmall, rtBig, cageA1, cageB1 } = data;
  try {
    const cageB2 = assertStatus(await boss.post('/api/cages', { code: 'B2', room_type_id: rtBig.id }), 200, '创建笼位 B2');
    // 待确认单 12-20 ~ 12-22（豪华间，无笼位）
    const b1 = assertStatus(await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet1.id, room_type_id: rtBig.id, checkin_date: '2026-12-20', expected_checkout_date: '2026-12-22' }), 200);
    assert.equal(b1.status, 'pending');
    // 同宠物重叠 → 409，门店提示带单号
    let r = await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet1.id, room_type_id: rtSmall.id, checkin_date: '2026-12-21', expected_checkout_date: '2026-12-23' });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'PET_BOARDING_CONFLICT');
    assert.ok(r.data.error.message.includes(b1.boarding_no));
    // 退房当天可再次入住
    const b3 = assertStatus(await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet1.id, room_type_id: rtSmall.id, cage_id: cageA1.id, checkin_date: '2026-12-22', expected_checkout_date: '2026-12-24' }), 200, '退房当天可再约');
    // 改期 b3 与 b1 重叠 → 409
    r = await frontClient.put(`/api/boardings/${b3.id}`, { checkin_date: '2026-12-21', expected_checkout_date: '2026-12-24' });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'PET_BOARDING_CONFLICT');
    // 确认 b1（分配 B1，空闲）并入住 → 在住占用
    assertStatus(await frontClient.post(`/api/boardings/${b1.id}/confirm`, { cage_id: cageB1.id }), 200, '确认 b1');
    assertStatus(await frontClient.post(`/api/boardings/${b1.id}/checkin`, {}), 200, '入住 b1');
    // 在住期间同宠物再约 → 冲突（即使日期在 b1 预计退房后也算被在住占用至退房）
    r = await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: pet1.id, room_type_id: rtSmall.id, checkin_date: '2026-12-23', expected_checkout_date: '2026-12-25' });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'PET_BOARDING_CONFLICT');
    // 其他宠物同房型同日期可约
    const other = assertStatus(await frontClient.post('/api/boardings', { customer_id: cust.id, pet_id: data.pet2.id, room_type_id: rtBig.id, cage_id: cageB2.id, checkin_date: '2026-12-20', expected_checkout_date: '2026-12-22' }), 200);
    assert.equal(other.status, 'confirmed');

    // 客户 PWA：同一宠物已有预约（待确认）再申请重叠 → 409，提示不含内部单号
    const pwa = createClient(base);
    assertStatus(await pwa.post('/api/pwa/auth/register', { phone: '13900006666', password: 'pass12345', name: '寄养客户' }), 200);
    const pPet = assertStatus(await pwa.post('/api/pwa/pets', { name: '团子', species: 'cat' }), 200);
    const pb = assertStatus(await pwa.post('/api/pwa/boardings', { pet_id: pPet.id, room_type_id: rtBig.id, checkin_date: '2026-12-25', expected_checkout_date: '2026-12-27' }), 200);
    r = await pwa.post('/api/pwa/boardings', { pet_id: pPet.id, room_type_id: rtBig.id, checkin_date: '2026-12-26', expected_checkout_date: '2026-12-28' });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'PET_BOARDING_CONFLICT');
    assert.ok(!r.data.error.message.includes(pb.boarding_no), '客户端提示不应暴露内部单号');
    // 客户在线改期与自身不冲突，但改成与其他单重叠？客户只有这一单，改为接续日期应成功
    const rs = assertStatus(await pwa.post(`/api/pwa/boardings/${pb.id}/reschedule`, { checkin_date: '2026-12-26', expected_checkout_date: '2026-12-28' }), 200, '改期排除自身');
    assert.equal(rs.status, 'pending');
  } finally {
    await app.close();
  }
});

test('v2.1 合并客户档案：数据迁移、积分相加、旧手机号释放、权限与状态限制', async () => {
  const { shop, data } = await setup();
  const { app, owner: boss, frontClient, base } = shop;
  const { pet1, pet2, bathSmall, plans, skuSnack } = data;
  try {
    // 主档案：王女士（pet1/pet2）；被合并档案：李女士（另建宠物 + 订单 + 积分 + 会员卡订单 + 预约 + 寄养）
    const main = assertStatus(await frontClient.post('/api/customers', { name: '主档案', phone: '13800001001' }), 200);
    const mainPet = assertStatus(await frontClient.post(`/api/customers/${main.id}/pets`, { name: '主宠', species: 'dog', weight_kg: 5 }), 200);
    const src = assertStatus(await frontClient.post('/api/customers', { name: '被合并', phone: '13800001002', notes: '老备注' }), 200);
    const srcPet = assertStatus(await frontClient.post(`/api/customers/${src.id}/pets`, { name: '副宠', species: 'cat', weight_kg: 3 }), 200);
    // 被合并档案：开卡订单（银卡，已支付）
    const cardOrder = await openCard(frontClient, { customer_id: src.id, pet_id: srcPet.id, plan_id: plans.silver.id });
    const cardMembershipId = cardOrder.membership_id;
    // 被合并档案：消费订单（含商品）→ 获得积分
    const orderSrc = assertStatus(
      await frontClient.post('/api/orders', {
        customer_id: src.id,
        items: [{ item_type: 'product', sku_id: skuSnack.id, qty: 2 }],
        payments: [{ method_name: '现金', amount_cents: 3000 }],
      }),
      200,
      '被合并客户订单'
    );
    const pointsBefore = assertStatus(await frontClient.get(`/api/customers/${src.id}/points`), 200).balance;
    assert.ok(pointsBefore > 0);
    // 被合并档案：预约、寄养
    const appt = assertStatus(await frontClient.post('/api/appointments', { customer_id: src.id, pet_id: srcPet.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-18 18:00', groomer_id: shop.groomer1.id }), 200);
    const boarding = assertStatus(await frontClient.post('/api/boardings', { customer_id: src.id, pet_id: srcPet.id, room_type_id: data.rtSmall.id, checkin_date: '2026-12-28', expected_checkout_date: '2026-12-30' }), 200);
    // 主档案给自己积累一些积分
    const orderMain = assertStatus(
      await frontClient.post('/api/orders', {
        customer_id: main.id,
        items: [{ item_type: 'product', sku_id: skuSnack.id, qty: 1 }],
        payments: [{ method_name: '现金', amount_cents: 1500 }],
      }),
      200
    );
    const mainPointsBefore = assertStatus(await frontClient.get(`/api/customers/${main.id}/points`), 200).balance;
    const srcPointsBefore = assertStatus(await frontClient.get(`/api/customers/${src.id}/points`), 200).balance;

    // 前台不能合并（仅店长）
    assert.equal((await frontClient.post(`/api/customers/${main.id}/merge`, { source_id: src.id })).status, 403);
    // 不能合并到自己
    assert.equal((await boss.post(`/api/customers/${main.id}/merge`, { source_id: main.id })).status, 400);

    const merged = assertStatus(await boss.post(`/api/customers/${main.id}/merge`, { source_id: src.id }), 200, '合并客户档案');
    assert.equal(merged.target_id, main.id);
    assert.equal(merged.points_added, srcPointsBefore);
    assert.equal(merged.points_balance, mainPointsBefore + srcPointsBefore);
    assert.equal(merged.moved.pets, 1);
    assert.equal(merged.moved.orders, 1);
    assert.equal(merged.moved.appointments, 1);
    assert.equal(merged.moved.boardings, 1);
    assert.equal(merged.moved.member_card_orders, 1);

    // 主档案数据：宠物、订单、积分、会员卡
    const mainDetail = assertStatus(await frontClient.get(`/api/customers/${main.id}`), 200);
    assert.equal(mainDetail.points_balance, mainPointsBefore + srcPointsBefore);
    assert.equal(mainDetail.pets.length, 2);
    assert.ok(mainDetail.pets.some((p) => p.id === srcPet.id), '宠物已迁移');
    assert.ok(mainDetail.recent_orders.some((o) => o.id === orderSrc.id), '订单已迁移');
    const ordersList = assertStatus(await frontClient.get(`/api/orders?customer_id=${main.id}`), 200);
    assert.ok(ordersList.items.some((o) => o.id === orderSrc.id && o.id !== orderMain.id));
    const appts = assertStatus(await frontClient.get(`/api/appointments?customer_id=${main.id}`), 200);
    assert.ok(appts.some((a) => a.id === appt.id));
    const bds = assertStatus(await frontClient.get(`/api/boardings?customer_id=${main.id}`), 200);
    assert.ok(bds.some((b) => b.id === boarding.id));
    const ms = assertStatus(await frontClient.get(`/api/memberships/${cardMembershipId}`), 200);
    assert.equal(ms.customer_id, main.id);

    // 被合并档案：标记 merged、旧手机号释放并记录在备注、不出现在列表与搜索、不能再操作
    const srcDetail = assertStatus(await boss.get(`/api/customers/${src.id}`), 200);
    assert.equal(srcDetail.status, 'merged');
    assert.equal(srcDetail.merged_into_id, main.id);
    assert.equal(srcDetail.merged_into.name, '主档案');
    assert.ok(srcDetail.notes.includes('13800001002'), '备注应记录原手机号');
    assert.notEqual(srcDetail.phone, '13800001002');
    const list = assertStatus(await frontClient.get('/api/customers?page_size=100'), 200);
    assert.ok(!list.items.some((c) => c.id === src.id), '已合并档案不进入客户列表');
    const search = assertStatus(await frontClient.get('/api/customers/search?q=13800001002'), 200);
    assert.ok(!search.some((c) => c.id === src.id), '已合并档案不进入快捷搜索');
    // 旧手机号可重新建档
    const reuse = assertStatus(await frontClient.post('/api/customers', { name: '新客户', phone: '13800001002' }), 200, '旧手机号释放后可新建客户');
    assert.notEqual(reuse.id, src.id);
    // 已合并档案不能再修改/开通账号/再次合并
    assert.equal((await frontClient.put(`/api/customers/${src.id}`, { name: '改名' })).status, 409);
    assert.equal((await frontClient.post(`/api/customers/${src.id}/app-account`, { action: 'enable' })).status, 409);
    const other = assertStatus(await frontClient.post('/api/customers', { name: '其他', phone: '13800001003' }), 200);
    assert.equal((await boss.post(`/api/customers/${other.id}/merge`, { source_id: src.id })).status, 409, '已合并档案不能再次被合并');
    // 合并日志
    const logs = app.ctx.db.prepare("SELECT * FROM audit_logs WHERE action = 'customer.merge' ORDER BY id DESC LIMIT 1").get();
    assert.ok(logs, '应记录合并审计日志');
    assert.equal(JSON.parse(logs.detail).source_id, src.id);
    // 客户 App 账号：被合并档案不能设置密码/开通
    assert.equal((await frontClient.post(`/api/customers/${src.id}/app-password`, { password: 'pass12345' })).status, 409);
    void base;
    void pet1;
    void pet2;
    void mainPet;
  } finally {
    await app.close();
  }
});

test('v2.1 升级补差：已付实付价参与折算（开卡折扣），补差最低 0', async () => {
  const { shop, data } = await setup();
  const { app, frontClient, owner: boss } = shop;
  const { cust, pet1, pet2, plans } = data;
  try {
    // 同档第 2 张享 9 折：pet2 开银卡实付 17910（挂牌 19900）
    await openCard(frontClient, { customer_id: cust.id, pet_id: pet1.id, order_type: 'new', plan_id: plans.silver.id });
    const silver2 = await openCard(frontClient, { customer_id: cust.id, pet_id: pet2.id, order_type: 'new', plan_id: plans.silver.id });
    assert.equal(silver2.payable_cents, 17910);
    // 时钟推进到剩余 180 天时升级：oldResidual = round(17910*180/360)=8955；newProrated = round(39900*180/360)=19950；补差 = 10995
    setClock(app.ctx, '2027-06-21T10:00:00+08:00'); // 2027-12-18 前 180 天
    await relogin(frontClient, 'front', 'front12345');
    await relogin(boss, 'boss', 'boss12345');
    const q = assertStatus(await frontClient.post('/api/member-orders/quote', { customer_id: cust.id, pet_id: pet2.id, order_type: 'upgrade', plan_id: plans.gold.id, from_membership_id: silver2.membership_id }), 200);
    assert.equal(q.remaining_days, 180);
    assert.equal(q.old_paid_cents, 17910);
    assert.equal(q.old_residual_cents, 8955);
    assert.equal(q.new_prorated_cents, 19950);
    assert.equal(q.payable_cents, 10995);
    assert.equal(q.expires_preview, '2027-12-18');

    // 新卡剩余半年折算价低于原卡剩余价值时，补差最低 0
    const cheap = assertStatus(await boss.post('/api/member-plans', { name: '促销金卡', price_cents: 10000, duration_months: 12, level: 2, weekday_discount_bp: 9000, holiday_discount_bp: 9500 }), 200);
    const q2 = assertStatus(await frontClient.post('/api/member-orders/quote', { customer_id: cust.id, pet_id: pet2.id, order_type: 'upgrade', plan_id: cheap.id, from_membership_id: silver2.membership_id }), 200);
    assert.equal(q2.payable_cents, 0, '补差最低为 0');
  } finally {
    await app.close();
  }
});
