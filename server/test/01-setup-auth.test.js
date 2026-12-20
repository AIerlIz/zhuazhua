import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, createClient, assertStatus, bootstrapShop, INIT_TOKEN } from './helpers.js';

test('首次设置向导：INIT_TOKEN 校验、不可重复初始化、预置卡种与收款方式', async () => {
  const app = await startTestApp();
  const anon = createClient(app.base);
  try {
    let r = await anon.get('/api/setup/status');
    assert.equal(r.status, 200);
    assert.equal(r.data.initialized, false);
    assert.equal(r.data.needs_init_token, true);

    // 未初始化时业务接口被拦截
    r = await anon.get('/api/auth/me');
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'SETUP_REQUIRED');

    // 错误令牌
    r = await anon.post('/api/setup/init', { init_token: 'wrong-token', owner: { username: 'boss', password: 'boss12345', name: '店长' } });
    assert.equal(r.status, 403);

    // 参数校验
    r = await anon.post('/api/setup/init', { init_token: INIT_TOKEN, owner: { username: 'boss', password: '123', name: '店长' } });
    assert.equal(r.status, 400);

    // 正确初始化
    r = await anon.post('/api/setup/init', {
      init_token: INIT_TOKEN,
      store: { name: '爪爪测试店', open_time: '09:00', close_time: '20:00' },
      owner: { username: 'boss', password: 'boss12345', name: '店长大人' },
    });
    assertStatus(r, 200, '初始化');

    r = await anon.get('/api/setup/status');
    assert.equal(r.data.initialized, true);

    // 重复初始化被拒绝
    r = await anon.post('/api/setup/init', { init_token: INIT_TOKEN, owner: { username: 'boss2', password: 'boss12345', name: '再来' } });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'ALREADY_INITIALIZED');

    // 登录并检查预置数据
    r = await anon.post('/api/auth/login', { username: 'boss', password: 'boss12345' });
    assertStatus(r, 200, '登录');
    assert.equal(r.data.user.role, 'owner');
    assert.equal(r.data.user.name, '店长大人');

    const plans = assertStatus(await anon.get('/api/member-plans'), 200);
    assert.deepEqual(plans.map((p) => p.name), ['银卡', '金卡', '钻石卡']);
    assert.equal(plans[0].price_cents, 19900);
    assert.equal(plans[0].weekday_discount_bp, 9500);
    assert.equal(plans[0].holiday_discount_bp, 9800);
    assert.equal(plans[2].duration_months, null);

    const methods = assertStatus(await anon.get('/api/payment-methods'), 200);
    assert.deepEqual(methods.map((m) => m.name), ['现金', '微信', '支付宝', '银行卡']);

    const store = assertStatus(await anon.get('/api/store'), 200);
    assert.equal(store.name, '爪爪测试店');
  } finally {
    await app.close();
  }
});

test('未配置 INIT_TOKEN 时无法初始化', async () => {
  const app = await startTestApp({ initToken: '' });
  const anon = createClient(app.base);
  try {
    const r = await anon.post('/api/setup/init', { init_token: 'x', owner: { username: 'boss', password: 'boss12345', name: '店长' } });
    assert.equal(r.status, 503);
    assert.equal(r.data.error.code, 'INIT_TOKEN_MISSING');
  } finally {
    await app.close();
  }
});

test('登录、鉴权与角色权限边界', async () => {
  const shop = await bootstrapShop();
  const { app, owner, frontClient, groom1Client, anon } = shop;
  try {
    // 错误密码
    let r = await anon.post('/api/auth/login', { username: 'boss', password: 'wrong-pass' });
    assert.equal(r.status, 401);

    // 未登录访问
    r = await anon.get('/api/customers');
    assert.equal(r.status, 401);

    // 前台可以看客户、做收银，但不能：退单/报表/员工管理/设置/商品服务管理
    r = await frontClient.get('/api/customers');
    assert.equal(r.status, 200);
    assert.equal((await frontClient.get('/api/reports/summary')).status, 403);
    assert.equal((await frontClient.get('/api/staff')).status, 403);
    assert.equal((await frontClient.get('/api/settings')).status, 403);
    assert.equal((await frontClient.post('/api/services', { name: 'x', variants: [{ name: 'a', price_cents: 1, duration_minutes: 30 }] })).status, 403);
    assert.equal((await frontClient.post('/api/member-plans', { name: 'x', price_cents: 1, level: 1, weekday_discount_bp: 9000, holiday_discount_bp: 9500 })).status, 403);

    // 美容师：不能用收银/报价，只能看自己的预约；可看客户与在住寄养
    assert.equal((await groom1Client.post('/api/orders/quote', { customer_id: 1, items: [] })).status, 403);
    assert.equal((await groom1Client.get('/api/orders')).status, 403);
    assert.equal((await groom1Client.get('/api/dashboard')).status, 403);
    assert.equal((await groom1Client.get('/api/customers')).status, 200);
    assert.equal((await groom1Client.get('/api/app/me/performance')).status, 200);

    // 店长可以访问所有
    assert.equal((await owner.get('/api/reports/summary')).status, 200);
    assert.equal((await owner.get('/api/staff')).status, 200);

    // 员工管理：不能停用自己 / 不能改自己角色 / 至少保留一个店长
    const bossId = (await owner.get('/api/auth/me')).data.user.id;
    r = await owner.patch(`/api/staff/${bossId}/active`, { active: false });
    assert.equal(r.status, 403);
    r = await owner.put(`/api/staff/${bossId}`, { role: 'frontdesk' });
    assert.equal(r.status, 403);

    // 修改角色 / 提成 / 是否可接单
    r = await owner.put(`/api/staff/${shop.front.id}`, { is_groomer: true, commission_bp: 500 });
    assert.equal(r.status, 200);
    assert.equal(r.data.is_groomer, true);
    assert.equal(r.data.commission_bp, 500);
    let groomers = assertStatus(await owner.get('/api/groomers'), 200);
    assert.ok(groomers.some((g) => g.id === shop.front.id));

    // 停用员工 → 其会话立即失效
    r = await owner.patch(`/api/staff/${shop.front.id}/active`, { active: false });
    assert.equal(r.status, 200);
    assert.equal((await frontClient.get('/api/customers')).status, 401);
    // 停用的员工不再出现在可接单列表
    groomers = assertStatus(await owner.get('/api/groomers'), 200);
    assert.ok(!groomers.some((g) => g.id === shop.front.id));

    // 重置密码后可用新密码登录
    const reset = assertStatus(await owner.post(`/api/staff/${shop.front.id}/reset-password`, {}), 200);
    assert.ok(reset.generated_password && reset.generated_password.length >= 8);
    const front2 = createClient(app.base);
    r = await front2.post('/api/auth/login', { username: 'front', password: reset.generated_password });
    assert.equal(r.status, 401); // 已被停用
    await owner.patch(`/api/staff/${shop.front.id}/active`, { active: true });
    r = await front2.post('/api/auth/login', { username: 'front', password: reset.generated_password });
    assertStatus(r, 200, '新密码登录');

    // 修改自己的密码
    const p1 = await front2.post('/api/auth/password', { old_password: 'wrong', new_password: 'newpass123' });
    assert.equal(p1.status, 400);
    const p2 = await front2.post('/api/auth/password', { old_password: reset.generated_password, new_password: 'newpass123' });
    assert.equal(p2.status, 200);
  } finally {
    await app.close();
  }
});

test('安卓 App 登录：Bearer 令牌可用、退出后失效', async () => {
  const shop = await bootstrapShop();
  const { app, anon } = shop;
  try {
    const login = assertStatus(await anon.post('/api/auth/login', { username: 'groom1', password: 'groom12345', client: 'app' }), 200, 'App 登录');
    assert.ok(login.token);
    assert.equal(login.user.role, 'groomer');
    const bearer = { Authorization: `Bearer ${login.token}` };
    const me = await anon.req('GET', '/api/auth/me', undefined, bearer);
    assert.equal(me.status, 200);
    assert.equal(me.data.user.username, 'groom1');
    // Bearer 可访问 App 接口
    const perf = await anon.req('GET', '/api/app/me/performance', undefined, bearer);
    assert.equal(perf.status, 200);
    assert.equal(perf.data.today.service_count, 0);
    // 退出后令牌失效
    const out = await anon.req('POST', '/api/auth/logout', {}, bearer);
    assert.equal(out.status, 200);
    const me2 = await anon.req('GET', '/api/auth/me', undefined, bearer);
    assert.equal(me2.status, 401);
  } finally {
    await app.close();
  }
});

test('客户 App 账号：门店开通/重置/停用 + PWA 自助注册与登录', async () => {
  const shop = await bootstrapShop();
  const { app, frontClient, anon } = shop;
  try {
    const cust = assertStatus(await frontClient.post('/api/customers', { name: '李先生', phone: '13900000002' }), 200, '创建客户');
    assert.equal(cust.app_enabled, false);

    // 未开通时登录被拒
    let r = await anon.post('/api/pwa/auth/login', { phone: '13900000002', password: 'whatever1' });
    assert.equal(r.status, 403);
    assert.equal(r.data.error.code, 'APP_NOT_ENABLED');

    // 门店开通 → 生成初始密码
    r = await frontClient.post(`/api/customers/${cust.id}/app-account`, { action: 'enable' });
    assertStatus(r, 200, '开通客户 App');
    const initPw = r.data.generated_password;
    assert.ok(initPw && initPw.length === 8);
    assert.equal(r.data.app_enabled, true);
    assert.equal(r.data.must_change_password, true);

    // 客户登录
    const pwa = createClient(app.base);
    r = await pwa.post('/api/pwa/auth/login', { phone: '13900000002', password: initPw });
    assertStatus(r, 200, '客户登录');
    assert.equal(r.data.customer.must_change_password, true);

    // 强制改密提示仍在，改密后清除
    r = await pwa.post('/api/pwa/auth/password', { old_password: initPw, new_password: 'mypassword1' });
    assert.equal(r.status, 200);
    r = await pwa.get('/api/pwa/auth/me');
    assert.equal(r.data.customer.must_change_password, false);

    // 自助注册：已有手机号 → 到店开通
    r = await anon.post('/api/pwa/auth/register', { phone: '13900000002', password: 'abc12345' });
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, 'NEED_STORE_ACTIVATION');

    // 自助注册新手机号 → 成功并直接登录
    const pwa2 = createClient(app.base);
    r = await pwa2.post('/api/pwa/auth/register', { phone: '13700000003', password: 'abc12345', name: '新客小周' });
    assertStatus(r, 200, '自助注册');
    assert.equal(r.data.customer.phone, '13700000003');
    const me = await pwa2.get('/api/pwa/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.data.customer.name, '新客小周');
    // 欢迎消息
    const notifs = assertStatus(await pwa2.get('/api/pwa/notifications'), 200);
    assert.equal(notifs.items.length, 1);
    assert.equal(notifs.unread, 1);

    // 停用账号 → 会话失效、无法登录
    r = await frontClient.post(`/api/customers/${cust.id}/app-account`, { action: 'disable' });
    assert.equal(r.status, 200);
    assert.equal((await pwa.get('/api/pwa/auth/me')).status, 401);
    r = await anon.post('/api/pwa/auth/login', { phone: '13900000002', password: 'mypassword1' });
    assert.equal(r.status, 403);

    // 重新启用（密码保留）→ 可登录
    r = await frontClient.post(`/api/customers/${cust.id}/app-account`, { action: 'enable' });
    assert.equal(r.status, 200);
    assert.equal(r.data.generated_password, null);
    r = await anon.post('/api/pwa/auth/login', { phone: '13900000002', password: 'mypassword1' });
    assert.equal(r.status, 200);
  } finally {
    await app.close();
  }
});
