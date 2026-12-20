import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootstrapShop, seedShopData, assertStatus, createClient } from './helpers.js';

const T0 = '2026-12-18T10:00:00+08:00'; // 周五 10:00

async function setup() {
  const shop = await bootstrapShop({ nowFn: () => new Date(T0) });
  const data = await seedShopData(shop);
  return { shop, data };
}

test('v2.1 客户 PWA 会员价参考：最高等级卡种与所选日期工作日/节假日档', async () => {
  const { shop, data } = await setup();
  const { app, owner: boss, base } = shop;
  try {
    const pwa = createClient(base);
    // 未登录不可访问
    let r = await pwa.get('/api/pwa/pricing-info');
    assert.equal(r.status, 401);

    assertStatus(await pwa.post('/api/pwa/auth/register', { phone: '13900007777', password: 'pass12345', name: '会员价客户' }), 200);

    // 初始最高等级卡种为钻石卡（level 3，永久卡）
    let info = assertStatus(await pwa.get('/api/pwa/pricing-info'), 200);
    assert.equal(info.max_plan.id, data.plans.diamond.id, '默认取 level 最高的钻石卡');
    assert.equal(info.max_plan.name, '钻石卡');
    assert.equal(info.max_plan.level, 3);
    assert.equal(info.max_plan.weekday_discount_bp, 8500);
    assert.equal(info.max_plan.holiday_discount_bp, 9000);
    assert.deepEqual(Object.keys(info.max_plan).sort(), ['holiday_discount_bp', 'id', 'level', 'name', 'weekday_discount_bp']);

    // 同等级（level 3）更优折扣卡种胜出
    const better = assertStatus(
      await boss.post('/api/member-plans', {
        name: '钻石至尊卡',
        price_cents: 99900,
        duration_months: null,
        level: 3,
        weekday_discount_bp: 8000,
        holiday_discount_bp: 8800,
      }),
      200,
      '创建同等级更优卡种'
    );
    info = assertStatus(await pwa.get('/api/pwa/pricing-info'), 200);
    assert.equal(info.max_plan.id, better.id);
    assert.equal(info.max_plan.name, '钻石至尊卡');
    assert.equal(info.max_plan.weekday_discount_bp, 8000);

    // 更高等级卡种胜出
    const black = assertStatus(
      await boss.post('/api/member-plans', {
        name: '黑卡',
        price_cents: 199900,
        duration_months: 12,
        level: 5,
        weekday_discount_bp: 7800,
        holiday_discount_bp: 8500,
      }),
      200,
      '创建黑卡'
    );
    info = assertStatus(await pwa.get('/api/pwa/pricing-info'), 200);
    assert.equal(info.max_plan.id, black.id);
    assert.equal(info.max_plan.level, 5);

    // 停用黑卡后回落到钻石至尊卡
    r = await boss.put(`/api/member-plans/${black.id}`, { active: false });
    assert.ok(r.status === 200, `停用卡种应成功，实际 ${r.status}`);
    info = assertStatus(await pwa.get('/api/pwa/pricing-info'), 200);
    assert.equal(info.max_plan.id, better.id, '停用卡种不参与参考价');

    // 日期档：周五工作日、周六节假日、手动覆盖与非法日期
    let dt = assertStatus(await pwa.get('/api/pwa/day-type?date=2026-12-18'), 200);
    assert.equal(dt.date, '2026-12-18');
    assert.equal(dt.day_type, 'workday');
    assert.equal(dt.day_type_name, '工作日');

    dt = assertStatus(await pwa.get('/api/pwa/day-type?date=2026-12-19'), 200);
    assert.equal(dt.day_type, 'holiday');
    assert.ok(dt.day_type_name, '应返回节假日名称');

    // 店长手动把周五设为节日 → 客户侧返回覆盖后的档位
    assertStatus(await boss.post('/api/calendar/overrides', { date: '2026-12-18', day_type: 'holiday', name: '店庆' }), 200, '设置日期覆盖');
    dt = assertStatus(await pwa.get('/api/pwa/day-type?date=2026-12-18'), 200);
    assert.equal(dt.day_type, 'holiday');
    assert.equal(dt.day_type_name, '店庆');

    // 非法日期 → 400；缺日期 → 400
    r = await pwa.get('/api/pwa/day-type?date=2026-13-40');
    assert.equal(r.status, 400);
    r = await pwa.get('/api/pwa/day-type');
    assert.equal(r.status, 400);
  } finally {
    await app.close();
  }
});

test('v2.1 默认美容师：显式不指定（null/空）不套默认，未传才自动带出', async () => {
  const { shop, data } = await setup();
  const { app, owner: boss, frontClient, groomer1, base } = shop;
  const { cust, pet1, bathSmall } = data;
  try {
    assertStatus(await boss.put('/api/settings/rules', { default_groomer_id: groomer1.id }), 200, '设置全局默认美容师');

    // 员工端：显式 null → 不指定，状态待确认
    const a1 = assertStatus(
      await frontClient.post('/api/appointments', {
        customer_id: cust.id,
        pet_id: pet1.id,
        groomer_id: null,
        items: [{ variant_id: bathSmall.id }],
        start_at: '2026-12-18 14:00',
      }),
      200,
      '显式 null 不指定美容师'
    );
    assert.equal(a1.groomer_id, null);
    assert.equal(a1.status, 'pending');

    // 员工端：显式空字符串 → 同样不指定
    const a2 = assertStatus(
      await frontClient.post('/api/appointments', {
        customer_id: cust.id,
        pet_id: pet1.id,
        groomer_id: '',
        items: [{ variant_id: bathSmall.id }],
        start_at: '2026-12-18 15:00',
      }),
      200,
      '显式空字符串不指定美容师'
    );
    assert.equal(a2.groomer_id, null);
    assert.equal(a2.status, 'pending');

    // 员工端：不传 groomer_id → 自动带出默认
    const a3 = assertStatus(
      await frontClient.post('/api/appointments', {
        customer_id: cust.id,
        pet_id: pet1.id,
        items: [{ variant_id: bathSmall.id }],
        start_at: '2026-12-18 16:00',
      }),
      200,
      '未传时自动带默认美容师'
    );
    assert.equal(a3.groomer_id, groomer1.id);
    assert.equal(a3.status, 'booked');

    // 后台确认待确认预约时自动带出默认美容师
    const confirmed = assertStatus(await frontClient.post(`/api/appointments/${a1.id}/status`, { action: 'confirm' }), 200, '确认待确认预约');
    assert.equal(confirmed.groomer_id, groomer1.id);
    assert.equal(confirmed.status, 'booked');

    // 查询默认接口不受此前显式不指定影响
    let d = assertStatus(await frontClient.get(`/api/booking-defaults?pet_id=${pet1.id}`), 200);
    assert.equal(d.default_groomer_id, groomer1.id);

    // 客户 PWA：显式 null 不指定；不传则自动带出默认
    const pwa = createClient(base);
    assertStatus(await pwa.post('/api/pwa/auth/register', { phone: '13900008888', password: 'pass12345', name: '不指定客户' }), 200);
    const pPet = assertStatus(await pwa.post('/api/pwa/pets', { name: '布丁', species: 'dog', weight_kg: 5 }), 200);
    const pa1 = assertStatus(
      await pwa.post('/api/pwa/appointments', { pet_id: pPet.id, groomer_id: null, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-18 17:00' }),
      200,
      '客户显式不指定美容师'
    );
    assert.equal(pa1.groomer_id, null);
    assert.equal(pa1.status, 'pending');

    const pa2 = assertStatus(
      await pwa.post('/api/pwa/appointments', { pet_id: pPet.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-18 18:00' }),
      200,
      '客户未指定自动带出默认'
    );
    assert.equal(pa2.groomer_id, groomer1.id);
    assert.equal(pa2.status, 'booked');

    // 默认美容师停用后未传也不指派
    assertStatus(await boss.patch(`/api/staff/${groomer1.id}/active`, { active: false }), 200);
    const pa3 = assertStatus(
      await pwa.post('/api/pwa/appointments', { pet_id: pPet.id, items: [{ variant_id: bathSmall.id }], start_at: '2026-12-18 19:00' }),
      200,
      '默认美容师停用时不指派'
    );
    assert.equal(pa3.groomer_id, null);
    assert.equal(pa3.status, 'pending');
    d = assertStatus(await frontClient.get(`/api/booking-defaults?pet_id=${pet1.id}`), 200);
    assert.equal(d.default_groomer_id, null);
  } finally {
    await app.close();
  }
});
