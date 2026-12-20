// 演示数据脚本：初始化一个带示例数据的开发/验收数据库（不会用于生产）。
// 用法：在 server 目录执行 `node src/db/seed.js`（可用 DATA_DIR 指定数据目录，默认 ../data-dev）
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContext } from '../app.js';
import { get } from './db.js';
import { runSetup } from '../services/setup.js';
import { createStaff } from '../services/staff.js';
import { createCustomer, setCustomerAppPassword } from '../services/customers.js';
import { createPet, addVaccine } from '../services/pets.js';
import { createService, createProduct, createRoomType, createCage, createReward } from '../services/catalog.js';
import { updatePlan } from '../services/memberships.js';
import { stockIn } from '../services/inventory.js';
import { quoteCardOrder, createCardOrder, payCardOrder } from '../services/memberships.js';
import { quoteOrder, createOrder } from '../services/orders.js';
import { createAppointment, updateAppointmentStatus } from '../services/appointments.js';
import { createBoarding, checkinBoarding, addCareLog } from '../services/boardings.js';
import { createReward as _r } from '../services/catalog.js';
import { addDays, nowStr } from '../lib/time.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '../..');
const projectRoot = path.resolve(serverRoot, '..');

const dataDir = process.env.DATA_DIR || path.join(projectRoot, 'data-dev');
const publicDir = path.join(projectRoot, 'public');
const INIT_TOKEN = 'demo-init-token';
const ctx = createContext({ dataDir, publicDir, initToken: INIT_TOKEN, disableJobs: true });
ctx.quiet = true;

if (ctx.isSetupComplete()) {
  console.log('数据库已初始化，跳过演示数据写入：', dataDir);
  process.exit(0);
}

function reqOf(userId, ip = '127.0.0.1') {
  const u = get(ctx, 'SELECT * FROM users WHERE id = ?', userId);
  return { staff: { id: u.id, name: u.name, role: u.role }, customer: null, ip };
}

const fakeReq = { staff: null, customer: null, ip: '127.0.0.1' };

runSetup(ctx, fakeReq, {
  init_token: INIT_TOKEN,
  store: {
    name: '爪爪宠物（演示店）',
    phone: '0571-88886666',
    address: '演示路 88 号（近地铁 1 号线）',
    open_time: '09:00',
    close_time: '20:00',
    receipt_footer: '感谢惠顾，爪爪宠物祝您和毛孩子天天开心！',
    announcement: '新店开业：洗护美容 8 折起，寄养环境宽敞明亮，欢迎到店体验～',
    map_keyword: '爪爪宠物',
  },
  owner: { username: 'boss', password: 'boss123456', name: '陈店长' },
});

const boss = reqOf(1);
const front = createStaff(ctx, boss, { username: 'front', password: 'front123456', name: '前台小美', role: 'frontdesk' });
const groom1 = createStaff(ctx, boss, { username: 'groom1', password: 'groom123456', name: '美容师阿杰', role: 'groomer', commission_bp: 1000 });
const groom2 = createStaff(ctx, boss, { username: 'groom2', password: 'groom123456', name: '美容师小雨', role: 'groomer' });
const frontReq = reqOf(front.id);
const g1Req = reqOf(groom1.id);

// ---- 默认卡种：给示例三档配置开卡折扣（同档第偶数张享受） ----
const plans = ctx.db.prepare('SELECT * FROM member_plans ORDER BY sort_order').all();
const silver = plans.find((p) => p.name === '银卡');
const gold = plans.find((p) => p.name === '金卡');
if (silver) updatePlan(ctx, boss, silver.id, { opening_discount_type: 'rate', opening_discount_value: 9000 });
if (gold) updatePlan(ctx, boss, gold.id, { opening_discount_type: 'amount', opening_discount_value: 5000 });
const planSilver = silver;
const planGold = gold;

// ---- 客户与宠物 ----
const c1 = createCustomer(ctx, frontReq, { name: '王女士', phone: '13800001111', wechat: 'wang_pet', notes: '老客户，人很nice' });
const p1 = createPet(ctx, frontReq, c1.id, { name: '豆豆', species: 'dog', breed: '泰迪', gender: 'male', birthday: '2023-05-01', weight_kg: 4.5, color: '棕色', neutered: true, notes: '怕吹风，剪毛要耐心', default_groomer_id: groom1.id });
const p2 = createPet(ctx, frontReq, c1.id, { name: '咪咪', species: 'cat', breed: '英短蓝猫', gender: 'female', birthday: '2024-03-12', weight_kg: 4.1, color: '蓝灰', neutered: true });
addVaccine(ctx, frontReq, p1.id, { type: 'vaccine', name: '犬六联疫苗', record_date: addDays(ctx.today(), -300), next_due_date: addDays(ctx.today(), 45) });
addVaccine(ctx, frontReq, p1.id, { type: 'rabies', name: '狂犬疫苗', record_date: addDays(ctx.today(), -200), next_due_date: addDays(ctx.today(), 20) });

const c2 = createCustomer(ctx, frontReq, { name: '李先生', phone: '13900002222', wechat: 'li_pet' });
const p3 = createPet(ctx, frontReq, c2.id, { name: '旺财', species: 'dog', breed: '柯基', gender: 'male', birthday: '2022-08-20', weight_kg: 12.3, color: '黄白' });

// 王女士开通客户 App（演示密码 demo1234）
setCustomerAppPassword(ctx, frontReq, c1.id, { password: 'demo1234' });

// ---- 服务项目 ----
const svcBath = createService(ctx, boss, {
  name: '精致洗护',
  category: '洗护',
  description: '温水洗浴 + 吹干 + 修指甲 + 清耳道 + 挤肛腺',
  discount_eligible: true,
  commission_bp: 1500,
  variants: [
    { name: '小型犬（≤10kg）', price_cents: 8000, duration_minutes: 60, species: 'dog', weight_max_kg: 10 },
    { name: '中型犬（10-25kg）', price_cents: 12000, duration_minutes: 90, species: 'dog', weight_min_kg: 10, weight_max_kg: 25 },
    { name: '大型犬（>25kg）', price_cents: 18000, duration_minutes: 120, species: 'dog', weight_min_kg: 25 },
    { name: '猫咪洗护', price_cents: 10000, duration_minutes: 60, species: 'cat' },
  ],
});
const svcCut = createService(ctx, boss, {
  name: '造型美容',
  category: '美容',
  description: '含洗护 + 全身造型修剪',
  discount_eligible: false,
  commission_bp: 2000,
  variants: [
    { name: '泰迪装', price_cents: 15000, duration_minutes: 120, species: 'dog' },
    { name: '清爽短毛', price_cents: 12800, duration_minutes: 100, species: 'dog' },
  ],
});
const svcSpa = createService(ctx, boss, {
  name: '药浴 SPA',
  category: '护理',
  description: '专业药浴 + 皮肤护理',
  discount_eligible: true,
  commission_bp: 1500,
  variants: [{ name: '单次', price_cents: 16000, duration_minutes: 90 }],
});
const vBathSmall = svcBath.variants[0];
const vBathCat = svcBath.variants[3];
const vCut = svcCut.variants[0];

// ---- 商品（多 SKU + 批次库存） ----
const prodFood = createProduct(ctx, boss, {
  name: '全价狗粮 · 三文鱼配方',
  category: '主粮',
  description: '低敏配方，适合中小型犬',
  discount_eligible: true,
  commission_bp: 800,
  skus: [
    { spec: '2kg', barcode: '6901234567891', unit: '袋', price_cents: 9900, low_stock_threshold: 5, expiry_remind_days: 30 },
    { spec: '5kg', barcode: '6901234567892', unit: '袋', price_cents: 21900, low_stock_threshold: 3 },
  ],
});
const prodCat = createProduct(ctx, boss, {
  name: '无谷猫粮 · 鸡肉味',
  category: '主粮',
  discount_eligible: true,
  commission_bp: 800,
  skus: [{ spec: '1.5kg', barcode: '6901234567893', unit: '袋', price_cents: 8900, low_stock_threshold: 5 }],
});
const prodSnack = createProduct(ctx, boss, {
  name: '鸡肉干零食',
  category: '零食',
  discount_eligible: false,
  commission_bp: 500,
  skus: [
    { spec: '100g', barcode: '6901234567894', unit: '包', price_cents: 1500, low_stock_threshold: 10 },
    { spec: '300g', barcode: '6901234567895', unit: '包', price_cents: 3800, low_stock_threshold: 5 },
  ],
});
const prodToy = createProduct(ctx, boss, {
  name: '磨牙玩具球',
  category: '玩具',
  discount_eligible: true,
  commission_bp: 600,
  skus: [{ spec: '中号', unit: '个', price_cents: 2900, low_stock_threshold: 5 }],
});

const today = ctx.today();
stockIn(ctx, frontReq, { sku_id: prodFood.skus[0].id, qty: 20, cost_cents: 6000, expiry_date: addDays(today, 90) });
stockIn(ctx, frontReq, { sku_id: prodFood.skus[0].id, qty: 8, cost_cents: 5800, expiry_date: addDays(today, 15), note: '临期促销批' });
stockIn(ctx, frontReq, { sku_id: prodFood.skus[1].id, qty: 10, cost_cents: 15000, expiry_date: addDays(today, 200) });
stockIn(ctx, frontReq, { sku_id: prodCat.skus[0].id, qty: 15, cost_cents: 5200, expiry_date: addDays(today, 180) });
stockIn(ctx, frontReq, { sku_id: prodSnack.skus[0].id, qty: 40, cost_cents: 800 });
stockIn(ctx, frontReq, { sku_id: prodSnack.skus[1].id, qty: 3, cost_cents: 2000 });
stockIn(ctx, frontReq, { sku_id: prodToy.skus[0].id, qty: 12, cost_cents: 1200 });

// ---- 寄养房型与笼位 ----
const rtStd = createRoomType(ctx, boss, { name: '标准间', daily_price_cents: 6000, discount_eligible: true, description: '约 1.5㎡，适合小型犬猫' });
const rtDeluxe = createRoomType(ctx, boss, { name: '豪华间', daily_price_cents: 10000, discount_eligible: true, description: '约 3㎡，带监控与活动区' });
const rtCat = createRoomType(ctx, boss, { name: '猫咪专属房', daily_price_cents: 8000, discount_eligible: true, description: '独立猫柜，安静避狗' });
const cageA1 = createCage(ctx, boss, { code: 'A1', room_type_id: rtStd.id });
const cageA2 = createCage(ctx, boss, { code: 'A2', room_type_id: rtStd.id });
const cageA3 = createCage(ctx, boss, { code: 'A3', room_type_id: rtStd.id });
const cageB1 = createCage(ctx, boss, { code: 'B1', room_type_id: rtDeluxe.id });
const cageB2 = createCage(ctx, boss, { code: 'B2', room_type_id: rtDeluxe.id });
const cageC1 = createCage(ctx, boss, { code: 'C1', room_type_id: rtCat.id });
const cageC2 = createCage(ctx, boss, { code: 'C2', room_type_id: rtCat.id });

// ---- 积分兑换项目 ----
createReward(ctx, boss, { name: '宠物玩具球', type: 'gift', points_cost: 100, stock: 10, description: '到店凭核销码领取' });
createReward(ctx, boss, { name: '免费剪指甲', type: 'service', points_cost: 50, stock: null, description: '赠送一次剪指甲服务' });
createReward(ctx, boss, { name: '零食大礼包', type: 'product', points_cost: 300, stock: 5, description: '鸡肉干 300g + 磨牙球' });

// ---- 王女士开会员卡（银卡） ----
const card1 = createCardOrder(ctx, frontReq, { customer_id: c1.id, pet_id: p1.id, order_type: 'new', plan_id: planSilver.id }, { source: 'store' });
payCardOrder(ctx, frontReq, card1.id, { payment_method: '微信' });

// ---- 示例订单：王女士（银卡工作日 95 折） ----
function makeOrder(staffReq, payload, method = '微信') {
  const q = quoteOrder(ctx, payload, { operatorId: staffReq.staff.id });
  return createOrder(ctx, staffReq, { ...payload, payments: q.total_cents > 0 ? [{ method_name: method, amount_cents: q.total_cents }] : [] }, { source: 'pos' });
}
makeOrder(frontReq, {
  customer_id: c1.id,
  items: [
    { item_type: 'service', variant_id: vBathSmall.id, pet_id: p1.id, groomer_id: groom1.id },
    { item_type: 'product', sku_id: prodFood.skus[0].id, qty: 1, pet_id: p1.id },
  ],
});
makeOrder(frontReq, {
  customer_id: c2.id,
  items: [
    { item_type: 'service', variant_id: vCut.id, pet_id: p3.id, groomer_id: groom2.id },
    { item_type: 'product', sku_id: prodSnack.skus[0].id, qty: 2 },
  ],
  manual_discount_cents: 800,
}, '现金');

// ---- 今日预约 ----
const appt1 = createAppointment(ctx, frontReq, {
  customer_id: c1.id,
  pet_id: p1.id,
  items: [{ variant_id: vBathSmall.id }],
  start_at: `${today} 15:00`,
  groomer_id: groom1.id,
  notes: '豆豆怕吹风',
});
updateAppointmentStatus(ctx, g1Req, appt1.id, { action: 'arrived' });
createAppointment(ctx, frontReq, {
  customer_id: c1.id,
  pet_id: p2.id,
  items: [{ variant_id: vBathCat.id }],
  start_at: `${addDays(today, 1)} 10:30`,
});
createAppointment(ctx, frontReq, {
  customer_id: c2.id,
  pet_id: p3.id,
  items: [{ variant_id: vCut.id }],
  start_at: `${addDays(today, 1)} 14:00`,
  groomer_id: groom2.id,
});

// ---- 在住寄养一单（咪咪，猫咪专属房 C1），含押金与护理记录 ----
const bd = createBoarding(ctx, frontReq, {
  customer_id: c1.id,
  pet_id: p2.id,
  room_type_id: rtCat.id,
  cage_id: cageC1.id,
  checkin_date: today,
  expected_checkout_date: addDays(today, 2),
  belongings: '猫砂盆、小鱼干、安抚巾',
  notes: '每天拍两张照片',
});
checkinBoarding(ctx, frontReq, bd.id, { deposit_cents: 10000, deposit_method: '微信' });
const pngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
addCareLog(ctx, g1Req, bd.id, { food: '猫粮吃了一半', water: '充足', poop: '正常', mood: '安静，有点想主人', notes: '下午在窗边晒太阳', photos: [pngDataUrl] });
addCareLog(ctx, frontReq, bd.id, { food: '晚餐全部吃完', mood: '开始亲近人了', visible_to_customer: true });

console.log('演示数据已生成：', path.join(dataDir, 'zhuazhua.db'));
console.log('  店长      boss   / boss123456');
console.log('  前台      front  / front123456');
console.log('  美容师    groom1 / groom123456');
console.log('  美容师    groom2 / groom123456');
console.log('  客户 App  13800001111 / demo1234（王女士）');
console.log('  初始化令牌 INIT_TOKEN=demo-init-token');
