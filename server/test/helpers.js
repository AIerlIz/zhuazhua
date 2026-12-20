import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createContext, createApp } from '../src/app.js';

export const INIT_TOKEN = 'test-init-token-123';

export async function startTestApp({ nowFn = null, initToken = INIT_TOKEN } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zhuazhua-test-'));
  const ctx = createContext({
    dataDir: path.join(dir, 'data'),
    publicDir: path.join(dir, 'public'),
    initToken,
    trustProxy: false,
    disableJobs: true,
    nowFn,
  });
  ctx.quiet = true;
  const { server } = createApp(ctx);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  return {
    dir,
    ctx,
    base,
    async close() {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      try {
        ctx.db.close();
      } catch {
        /* ignore */
      }
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    },
  };
}

export function createClient(base) {
  const cookies = {};
  async function req(method, p, body, extraHeaders = {}) {
    const headers = { ...extraHeaders };
    const cookieHeader = Object.entries(cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
    if (cookieHeader) headers.Cookie = cookieHeader;
    let payload;
    if (body !== undefined) {
      headers['Content-Type'] = headers['Content-Type'] || 'application/json';
      payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    }
    const res = await fetch(base + p, { method, headers, body: payload });
    const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const sc of setCookies) {
      const pair = sc.split(';')[0];
      const i = pair.indexOf('=');
      const k = pair.slice(0, i);
      const v = pair.slice(i + 1);
      if (!v) delete cookies[k];
      else cookies[k] = v;
    }
    const ct = res.headers.get('content-type') || '';
    let data;
    if (ct.includes('application/json')) data = await res.json();
    else data = Buffer.from(await res.arrayBuffer());
    return { status: res.status, data, headers: res.headers };
  }
  return {
    cookies,
    req,
    get: (p) => req('GET', p),
    post: (p, b) => req('POST', p, b),
    put: (p, b) => req('PUT', p, b),
    patch: (p, b) => req('PATCH', p, b),
    del: (p) => req('DELETE', p),
  };
}

export function assertStatus(res, status, label = '') {
  if (res.status !== status) {
    const msg = `期望 HTTP ${status}，实际 ${res.status}${label ? `（${label}）` : ''}：${JSON.stringify(res.data).slice(0, 500)}`;
    throw new Error(msg);
  }
  return res.data;
}

// 完成初始化 + 登录店长 + 创建前台/美容师，返回常用客户端与基础数据
export async function bootstrapShop(opts = {}) {
  const app = await startTestApp(opts);
  const anon = createClient(app.base);
  const init = await anon.post('/api/setup/init', {
    init_token: INIT_TOKEN,
    store: { name: '爪爪宠物测试店', phone: '0571-88888888', address: '测试路 1 号', open_time: '09:00', close_time: '20:00' },
    owner: { username: 'boss', password: 'boss12345', name: '店长' },
  });
  assertStatus(init, 200, '初始化');
  const owner = createClient(app.base);
  assertStatus(await owner.post('/api/auth/login', { username: 'boss', password: 'boss12345' }), 200, '店长登录');

  // 创建前台与两名美容师
  const front = assertStatus(await owner.post('/api/staff', { username: 'front', password: 'front12345', name: '前台小美', role: 'frontdesk' }), 200, '创建前台');
  const groomer1 = assertStatus(await owner.post('/api/staff', { username: 'groom1', password: 'groom12345', name: '美容师阿杰', role: 'groomer', commission_bp: 1000 }), 200, '创建美容师1');
  const groomer2 = assertStatus(await owner.post('/api/staff', { username: 'groom2', password: 'groom12345', name: '美容师小雨', role: 'groomer' }), 200, '创建美容师2');

  const frontClient = createClient(app.base);
  assertStatus(await frontClient.post('/api/auth/login', { username: 'front', password: 'front12345' }), 200, '前台登录');
  const groom1Client = createClient(app.base);
  assertStatus(await groom1Client.post('/api/auth/login', { username: 'groom1', password: 'groom12345' }), 200, '美容师登录');

  return { app, anon, owner, frontClient, groom1Client, front, groomer1, groomer2, base: app.base };
}

// 常用基础数据：客户 + 宠物 + 服务 + 商品(SKU+批次) + 房型/笼位 + 礼品
export async function seedShopData(shop) {
  const { frontClient, owner } = shop;

  // 客户与宠物
  const cust = assertStatus(await frontClient.post('/api/customers', { name: '王女士', phone: '13800000001', wechat: 'wang01' }), 200, '创建客户');
  const pet1 = assertStatus(await frontClient.post(`/api/customers/${cust.id}/pets`, { name: '豆豆', species: 'dog', breed: '泰迪', gender: 'male', birthday: '2023-05-01', weight_kg: 4.5 }), 200, '创建宠物1');
  const pet2 = assertStatus(await frontClient.post(`/api/customers/${cust.id}/pets`, { name: '咪咪', species: 'cat', breed: '英短', gender: 'female' }), 200, '创建宠物2');

  // 服务：洗护（两规格）、美容
  const svcBath = assertStatus(
    await owner.post('/api/services', {
      name: '精致洗护',
      category: '洗护',
      discount_eligible: true,
      commission_bp: 1500,
      variants: [
        { name: '小型犬', price_cents: 8000, duration_minutes: 60 },
        { name: '中型犬', price_cents: 12000, duration_minutes: 90 },
      ],
    }),
    200,
    '创建洗护'
  );
  const svcCut = assertStatus(
    await owner.post('/api/services', {
      name: '造型美容',
      category: '美容',
      discount_eligible: false,
      commission_bp: 2000,
      variants: [{ name: '全身造型', price_cents: 15000, duration_minutes: 120 }],
    }),
    200,
    '创建美容'
  );

  // 商品：狗粮（两 SKU）、零食（不参与折扣）
  const prodFood = assertStatus(
    await owner.post('/api/products', {
      name: '全价狗粮',
      category: '主粮',
      discount_eligible: true,
      commission_bp: 800,
      skus: [
        { spec: '2kg', barcode: '6900000000011', unit: '袋', price_cents: 9900, low_stock_threshold: 5, expiry_remind_days: 30 },
        { spec: '5kg', barcode: '6900000000012', unit: '袋', price_cents: 21900 },
      ],
    }),
    200,
    '创建狗粮'
  );
  const prodSnack = assertStatus(
    await owner.post('/api/products', {
      name: '鸡肉干零食',
      discount_eligible: false,
      commission_bp: 500,
      skus: [{ spec: '100g', unit: '包', price_cents: 1500, low_stock_threshold: 3 }],
    }),
    200,
    '创建零食'
  );
  const skuFood2kg = prodFood.skus[0];
  const skuFood5kg = prodFood.skus[1];
  const skuSnack = prodSnack.skus[0];

  // 入库批次
  const today = shop.app.ctx.today();
  assertStatus(await owner.post(`/api/skus/${skuFood2kg.id}/stock-in`, { qty: 20, cost_cents: 6000, expiry_date: addDaysStr(today, 20) }), 200, '入库狗粮2kg');
  assertStatus(await owner.post(`/api/skus/${skuFood5kg.id}/stock-in`, { qty: 10, cost_cents: 15000, expiry_date: addDaysStr(today, 200) }), 200, '入库狗粮5kg');
  assertStatus(await owner.post(`/api/skus/${skuSnack.id}/stock-in`, { qty: 50, cost_cents: 800 }), 200, '入库零食');

  // 房型 + 笼位
  const rtSmall = assertStatus(await owner.post('/api/room-types', { name: '标准间', daily_price_cents: 6000, discount_eligible: true }), 200, '创建房型1');
  const rtBig = assertStatus(await owner.post('/api/room-types', { name: '豪华间', daily_price_cents: 10000, discount_eligible: true }), 200, '创建房型2');
  const cageA1 = assertStatus(await owner.post('/api/cages', { code: 'A1', room_type_id: rtSmall.id }), 200, '创建笼位A1');
  const cageA2 = assertStatus(await owner.post('/api/cages', { code: 'A2', room_type_id: rtSmall.id }), 200, '创建笼位A2');
  const cageB1 = assertStatus(await owner.post('/api/cages', { code: 'B1', room_type_id: rtBig.id }), 200, '创建笼位B1');

  // 积分兑换项目
  const rewardGift = assertStatus(await owner.post('/api/rewards', { name: '宠物玩具球', type: 'gift', points_cost: 100, stock: 10 }), 200, '创建礼品');
  const rewardUnlimited = assertStatus(await owner.post('/api/rewards', { name: '免费剪指甲', type: 'service', points_cost: 50, stock: null }), 200, '创建无限礼品');

  // 会员卡种（调整开卡折扣用于测试：银卡 12 个月，第偶数张 9 折；金卡 12 个月）
  const plans = shop.planIds || {};
  const planSilver = assertStatus(
    await owner.post('/api/member-plans', {
      name: '银卡',
      price_cents: 19900,
      duration_months: 12,
      level: 1,
      weekday_discount_bp: 9500,
      holiday_discount_bp: 9800,
      opening_discount_type: 'rate',
      opening_discount_value: 9000,
    }),
    200,
    '创建银卡'
  );
  const planGold = assertStatus(
    await owner.post('/api/member-plans', {
      name: '金卡',
      price_cents: 39900,
      duration_months: 12,
      level: 2,
      weekday_discount_bp: 9000,
      holiday_discount_bp: 9500,
      opening_discount_type: 'amount',
      opening_discount_value: 5000,
    }),
    200,
    '创建金卡'
  );
  const planDiamond = assertStatus(
    await owner.post('/api/member-plans', {
      name: '钻石卡',
      price_cents: 88800,
      duration_months: null,
      level: 3,
      weekday_discount_bp: 8500,
      holiday_discount_bp: 9000,
    }),
    200,
    '创建钻石卡'
  );
  plans.silver = planSilver;
  plans.gold = planGold;
  plans.diamond = planDiamond;

  return {
    cust,
    pet1,
    pet2,
    svcBath,
    svcCut,
    bathSmall: svcBath.variants[0],
    bathMedium: svcBath.variants[1],
    cutFull: svcCut.variants[0],
    prodFood,
    prodSnack,
    skuFood2kg,
    skuFood5kg,
    skuSnack,
    rtSmall,
    rtBig,
    cageA1,
    cageA2,
    cageB1,
    rewardGift,
    rewardUnlimited,
    plans,
  };
}

export function addDaysStr(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + n);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function setClock(ctx, isoDateTime) {
  const d = new Date(isoDateTime);
  ctx.nowFn = () => d;
  return d;
}

// 时钟跳转后旧会话可能过期：重新登录以刷新 Cookie
export async function relogin(client, username, password) {
  const r = await client.post('/api/auth/login', { username, password });
  assertStatus(r, 200, `重新登录 ${username}`);
  return r.data;
}

export async function reloginCustomer(client, phone, password) {
  const r = await client.post('/api/pwa/auth/login', { phone, password });
  assertStatus(r, 200, `客户重新登录 ${phone}`);
  return r.data;
}

// 开卡 / 续费 / 升级并立即付款，返回订单详情
export async function openCard(client, { customer_id, pet_id, plan_id, order_type = 'new', from_membership_id, payment_method = '现金' }) {
  const payload = { customer_id, pet_id, plan_id, order_type };
  if (from_membership_id) payload.from_membership_id = from_membership_id;
  const order = assertStatus(await client.post('/api/member-orders', payload), 200, '创建会员卡订单');
  return assertStatus(await client.post(`/api/member-orders/${order.id}/pay`, { payment_method }), 200, '支付会员卡订单');
}
