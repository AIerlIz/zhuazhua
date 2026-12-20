import { all, get, run, insert, tx } from '../db/db.js';
import { AppError, badRequest, conflict, forbidden, notFound, validationError } from '../lib/errors.js';
import { str, int, arr, oneOf, optionalStr } from '../lib/validate.js';
import { applyBp, allocate, centsToYuan } from '../lib/money.js';
import { nextDailyNo } from '../lib/ids.js';
import { getRules, getStore } from './settings.js';
import { dayTypeForDate } from './calendar.js';
import { discountBpForPet } from './memberships.js';
import { requireCustomer } from './customers.js';
import { requirePet } from './pets.js';
import { pointsChange } from './points.js';
import { availableStock, takeFromBatchesFefo, restoreToBatches } from './inventory.js';
import { audit } from './audit.js';
import { notify } from './notifications.js';

function yuan(cents) {
  return `¥${centsToYuan(cents)}`;
}

function loadUser(ctx, id) {
  return get(ctx, 'SELECT * FROM users WHERE id = ?', id) || null;
}

// ============ 订单计算引擎（POS 报价与开单共用） ============
export function computeOrder(ctx, data = {}, opts = {}) {
  const customerId = int(data.customer_id, { name: '客户', required: true, min: 1 });
  requireCustomer(ctx, customerId);
  const rawItems = arr(data.items, { name: '订单明细', required: true, max: 100 });
  if (rawItems.length === 0) throw validationError('请先添加服务、商品或兑换项目');

  const today = ctx.today();
  const dayType = opts.dayType || dayTypeForDate(ctx, today);
  const rules = getRules(ctx);
  const operatorId = opts.operatorId === undefined ? null : opts.operatorId;
  const bpCache = new Map();

  // 校验宠物属于该客户
  const petCache = new Map();
  const ensurePet = (petId) => {
    let p = petCache.get(petId);
    if (p === undefined) {
      p = get(ctx, 'SELECT * FROM pets WHERE id = ?', petId) || null;
      if (p && p.customer_id !== customerId) p = null;
      petCache.set(petId, p);
    }
    if (!p) throw validationError('订单中包含不属于该客户的宠物');
    return p;
  };

  const userCache = new Map();
  const getUser = (id) => {
    if (!userCache.has(id)) userCache.set(id, loadUser(ctx, id));
    return userCache.get(id);
  };

  const lines = [];
  const skuQty = new Map(); // sku_id -> qty
  const skuInfo = new Map();
  const rewardQty = new Map();
  const rewardInfo = new Map();

  for (const raw of rawItems) {
    const type = oneOf(raw.item_type, ['service', 'product', 'reward', 'boarding', 'fee'], { name: '明细类型' });
    if (type === 'service') {
      const variantId = int(raw.variant_id, { name: '服务规格', required: true, min: 1 });
      const variant = get(ctx, 'SELECT * FROM service_variants WHERE id = ?', variantId);
      if (!variant || !variant.active) throw conflict('所选服务规格不存在或已下架', 'ITEM_UNAVAILABLE');
      const svc = get(ctx, 'SELECT * FROM services WHERE id = ?', variant.service_id);
      if (!svc || !svc.active) throw conflict('所选服务已下架', 'ITEM_UNAVAILABLE');
      const petId = int(raw.pet_id, { name: '服务关联宠物', required: true, min: 1 });
      ensurePet(petId);
      const groomerId = int(raw.groomer_id, { name: '服务美容师', required: true, min: 1 });
      const groomer = getUser(groomerId);
      if (!groomer || !groomer.active || !groomer.is_groomer) throw validationError('所选美容师不可用，请重新选择');
      const gross = Number(variant.price_cents);
      const eligible = Boolean(svc.discount_eligible);
      const bp = eligible ? discountBpForPet(ctx, petId, dayType, today, bpCache) : 10000;
      const after = eligible ? applyBp(gross, bp) : gross;
      const memberDisc = gross - after;
      const rate = groomer.commission_bp !== null && groomer.commission_bp !== undefined ? Number(groomer.commission_bp) : Number(svc.commission_bp);
      lines.push({
        item_type: 'service',
        pet_id: petId,
        ref_id: svc.id,
        product_id: null,
        sku_id: null,
        name: svc.name,
        spec: variant.name,
        qty: 1,
        unit_price_cents: gross,
        discount_eligible: eligible ? 1 : 0,
        member_bp_applied: bp,
        member_discount_cents: memberDisc,
        line_after_member_cents: after,
        order_discount_alloc_cents: 0,
        net_amount_cents: after,
        points_cost: 0,
        commission_user_id: groomerId,
        commission_bp: rate,
        commission_cents: 0,
        meta: { variant_id: variantId, duration_minutes: variant.duration_minutes, service_id: svc.id },
      });
    } else if (type === 'product') {
      const skuId = int(raw.sku_id, { name: '商品 SKU', required: true, min: 1 });
      const qty = int(raw.qty === undefined ? 1 : raw.qty, { name: '商品数量', required: true, min: 1, max: 1000 });
      const sku = get(
        ctx,
        `SELECT s.*, p.name AS product_name, p.discount_eligible AS product_discount_eligible, p.commission_bp AS product_commission_bp, p.active AS product_active
           FROM product_skus s JOIN products p ON p.id = s.product_id WHERE s.id = ?`,
        skuId
      );
      if (!sku || !sku.active || !sku.product_active) throw conflict('所选商品规格不存在或已下架', 'ITEM_UNAVAILABLE');
      let petId = null;
      if (raw.pet_id !== undefined && raw.pet_id !== null && raw.pet_id !== '') {
        petId = int(raw.pet_id, { name: '商品关联宠物', min: 1 });
        ensurePet(petId);
      }
      let commUserId = operatorId;
      if (raw.commission_user_id !== undefined && raw.commission_user_id !== null && raw.commission_user_id !== '') {
        commUserId = int(raw.commission_user_id, { name: '提成归属人', min: 1 });
      }
      let commUser = null;
      if (commUserId) {
        commUser = getUser(commUserId);
        if (!commUser || !commUser.active) throw validationError('提成归属人不可用，请重新选择');
      }
      const gross = Number(sku.price_cents) * qty;
      const eligible = Boolean(sku.product_discount_eligible);
      const bp = eligible && petId ? discountBpForPet(ctx, petId, dayType, today, bpCache) : 10000;
      const after = eligible && petId ? applyBp(gross, bp) : gross;
      const memberDisc = gross - after;
      const rate = commUser ? (commUser.commission_bp !== null && commUser.commission_bp !== undefined ? Number(commUser.commission_bp) : Number(sku.product_commission_bp)) : 0;
      skuQty.set(skuId, (skuQty.get(skuId) || 0) + qty);
      skuInfo.set(skuId, { name: sku.product_name, spec: sku.spec });
      lines.push({
        item_type: 'product',
        pet_id: petId,
        ref_id: sku.product_id,
        product_id: sku.product_id,
        sku_id: skuId,
        name: sku.product_name,
        spec: sku.spec,
        qty,
        unit_price_cents: Number(sku.price_cents),
        discount_eligible: eligible ? 1 : 0,
        member_bp_applied: bp,
        member_discount_cents: memberDisc,
        line_after_member_cents: after,
        order_discount_alloc_cents: 0,
        net_amount_cents: after,
        points_cost: 0,
        commission_user_id: commUser ? commUser.id : null,
        commission_bp: rate,
        commission_cents: 0,
        meta: { product_id: sku.product_id, sku_id: skuId, unit: sku.unit },
      });
    } else if (type === 'reward') {
      const rewardId = int(raw.reward_id, { name: '兑换项目', required: true, min: 1 });
      const qty = int(raw.qty === undefined ? 1 : raw.qty, { name: '兑换数量', required: true, min: 1, max: 100 });
      const reward = get(ctx, 'SELECT * FROM rewards WHERE id = ?', rewardId);
      if (!reward || !reward.active) throw conflict('所选兑换项目不存在或已下架', 'ITEM_UNAVAILABLE');
      rewardQty.set(rewardId, (rewardQty.get(rewardId) || 0) + qty);
      rewardInfo.set(rewardId, reward);
      lines.push({
        item_type: 'reward',
        pet_id: null,
        ref_id: rewardId,
        product_id: null,
        sku_id: null,
        name: reward.name,
        spec: '积分兑换',
        qty,
        unit_price_cents: 0,
        discount_eligible: 0,
        member_bp_applied: 10000,
        member_discount_cents: 0,
        line_after_member_cents: 0,
        order_discount_alloc_cents: 0,
        net_amount_cents: 0,
        points_cost: Number(reward.points_cost) * qty,
        commission_user_id: null,
        commission_bp: 0,
        commission_cents: 0,
        meta: { reward_id: rewardId, reward_type: reward.type },
      });
    } else if (type === 'boarding') {
      // 内部行（寄养结账）：仅允许服务端内部调用（寄养结算）生成，外部请求一律拒绝
      if (!opts.allowBoardingLines) throw validationError('订单明细不支持寄养项目，寄养费用请在寄养结算中生成');
      const petId = int(raw.pet_id, { name: '寄养宠物', required: true, min: 1 });
      ensurePet(petId);
      const refId = int(raw.ref_id, { name: '寄养单', required: true, min: 1 });
      const boardingRow = get(ctx, 'SELECT * FROM boardings WHERE id = ?', refId);
      if (!boardingRow || boardingRow.pet_id !== petId || boardingRow.customer_id !== customerId) {
        throw validationError('寄养明细对应的寄养单不存在或与客户、宠物不匹配');
      }
      const qty = int(raw.qty, { name: '寄养天数', required: true, min: 1, max: 3650 });
      const unitPrice = int(raw.unit_price_cents, { name: '寄养日价', required: true, min: 0 });
      const gross = unitPrice * qty;
      const memberDisc = int(raw.member_discount_cents || 0, { name: '寄养会员优惠', required: true, min: 0 });
      if (memberDisc > gross) throw validationError('寄养会员优惠金额异常');
      const after = gross - memberDisc;
      lines.push({
        item_type: 'boarding',
        pet_id: petId,
        ref_id: refId,
        product_id: null,
        sku_id: null,
        name: str(raw.name, { name: '寄养房型', required: true, max: 60 }),
        spec: str(raw.spec || '', { name: '寄养说明', max: 100 }) || null,
        qty,
        unit_price_cents: unitPrice,
        discount_eligible: raw.discount_eligible ? 1 : 0,
        member_bp_applied: 10000,
        member_discount_cents: memberDisc,
        line_after_member_cents: after,
        order_discount_alloc_cents: 0,
        net_amount_cents: after,
        points_cost: 0,
        commission_user_id: null,
        commission_bp: 0,
        commission_cents: 0,
        meta: raw.meta || {},
      });
    } else if (type === 'fee') {
      // 费用行：仅服务端内部调用（寄养结算接送费、线上商品订单配送费）可带，金额一律取数据库快照
      if (!opts.allowFeeLines) throw validationError('订单明细不支持费用项目');
      const feeType = oneOf(raw.fee_type, ['boarding_pickup', 'boarding_dropoff', 'goods_delivery'], { name: '费用类型' });
      let amount = 0;
      let meta = { fee_type: feeType };
      let name = '费用';
      let spec = null;
      let refId = null;
      if (feeType === 'boarding_pickup' || feeType === 'boarding_dropoff') {
        refId = int(raw.ref_id, { name: '寄养单', required: true, min: 1 });
        const b = get(ctx, 'SELECT * FROM boardings WHERE id = ?', refId);
        if (!b || b.customer_id !== customerId) throw validationError('费用对应的寄养单不存在或与客户不匹配');
        if (b.boarding_type !== 'store') throw validationError('上门寄养不另收接送费');
        const reqCol = feeType === 'boarding_pickup' ? 'pickup_required' : 'dropoff_required';
        if (!b[reqCol]) throw validationError('该寄养单未选择对应接送服务');
        amount = Number(feeType === 'boarding_pickup' ? b.pickup_fee_cents : b.dropoff_fee_cents) || 0;
        name = feeType === 'boarding_pickup' ? '上门接宠费' : '上门送宠费';
        spec = (feeType === 'boarding_pickup' ? b.pickup_at : b.dropoff_at) || null;
        meta = { fee_type: feeType, boarding_id: b.id };
      } else {
        refId = int(raw.ref_id, { name: '线上商品订单', required: true, min: 1 });
        const g = get(ctx, 'SELECT * FROM goods_orders WHERE id = ?', refId);
        if (!g || g.customer_id !== customerId) throw validationError('费用对应的商品订单不存在或与客户不匹配');
        if (g.delivery_type !== 'delivery') throw validationError('该商品订单不是送货上门');
        amount = Number(g.delivery_fee_cents) || 0;
        name = '商品配送费';
        spec = g.delivery_at || null;
        meta = { fee_type: feeType, goods_order_id: g.id };
      }
      lines.push({
        item_type: 'fee',
        pet_id: null,
        ref_id: refId,
        product_id: null,
        sku_id: null,
        name,
        spec,
        qty: 1,
        unit_price_cents: amount,
        discount_eligible: 0,
        member_bp_applied: 10000,
        member_discount_cents: 0,
        line_after_member_cents: amount,
        order_discount_alloc_cents: 0,
        net_amount_cents: amount,
        points_cost: 0,
        commission_user_id: null,
        commission_bp: 0,
        commission_cents: 0,
        meta,
      });
    }
  }

  // 预约上门取送费（需求 14）：传入 appointment 或 appointment_id 时自动带出，金额取预约快照
  let apptForFees = null;
  if (opts.appointment) {
    apptForFees = opts.appointment;
  } else if (data.appointment_id !== undefined && data.appointment_id !== null && data.appointment_id !== '') {
    const aid = int(data.appointment_id, { name: '关联预约', min: 1 });
    apptForFees = get(ctx, 'SELECT * FROM appointments WHERE id = ?', aid);
    if (!apptForFees) throw notFound('关联的预约不存在');
    if (apptForFees.customer_id !== customerId) throw validationError('预约与订单客户不一致');
  }
  if (apptForFees) {
    const feeDefs = [
      ['pickup', apptForFees.pickup_required, Number(apptForFees.pickup_fee_cents) || 0, '上门接宠费'],
      ['dropoff', apptForFees.dropoff_required, Number(apptForFees.dropoff_fee_cents) || 0, '上门送宠费'],
    ];
    for (const [kind, requiredFlag, amount, name] of feeDefs) {
      if (!requiredFlag || amount <= 0) continue;
      const at = kind === 'pickup' ? apptForFees.pickup_at : apptForFees.dropoff_at;
      const addrText = kind === 'pickup' ? apptForFees.pickup_address_text : apptForFees.dropoff_address_text;
      lines.push({
        item_type: 'fee',
        pet_id: null,
        ref_id: apptForFees.id,
        product_id: null,
        sku_id: null,
        name,
        spec: at,
        qty: 1,
        unit_price_cents: amount,
        discount_eligible: 0,
        member_bp_applied: 10000,
        member_discount_cents: 0,
        line_after_member_cents: amount,
        order_discount_alloc_cents: 0,
        net_amount_cents: amount,
        points_cost: 0,
        commission_user_id: null,
        commission_bp: 0,
        commission_cents: 0,
        meta: { fee_type: kind === 'pickup' ? 'appointment_pickup' : 'appointment_dropoff', appointment_id: apptForFees.id, at, address: addrText },
      });
    }
  }

  // 库存校验（按 SKU 汇总）</｜DSML｜ parameter 
  for (const [skuId, qty] of skuQty) {
    const avail = availableStock(ctx, skuId);
    if (avail < qty) {
      const info = skuInfo.get(skuId);
      throw conflict(`「${info.name}（${info.spec}）」库存不足（现有 ${avail}，需要 ${qty}）`, 'INSUFFICIENT_STOCK');
    }
  }
  // 礼品库存校验 + 积分校验
  let redeemPointsTotal = 0;
  for (const [rewardId, qty] of rewardQty) {
    const r = rewardInfo.get(rewardId);
    if (r.stock !== null && Number(r.stock) < qty) {
      throw conflict(`兑换项目「${r.name}」库存不足（剩余 ${r.stock}）`, 'REWARD_OUT_OF_STOCK');
    }
    redeemPointsTotal += Number(r.points_cost) * qty;
  }
  if (redeemPointsTotal > 0) {
    const c = requireCustomer(ctx, customerId);
    if (Number(c.points_balance) < redeemPointsTotal) {
      throw conflict(`客户积分不足（当前 ${c.points_balance} 分，兑换需要 ${redeemPointsTotal} 分）`, 'INSUFFICIENT_POINTS');
    }
  }

  const subtotal = lines.reduce((a, l) => a + l.unit_price_cents * l.qty, 0);
  const memberDiscountTotal = lines.reduce((a, l) => a + l.member_discount_cents, 0);
  const afterMember = subtotal - memberDiscountTotal;
  const manualDiscount = int(data.manual_discount_cents === undefined || data.manual_discount_cents === null ? 0 : data.manual_discount_cents, {
    name: '手动优惠金额（分）',
    required: true,
    min: 0,
    max: 100000000,
  });
  // 上门/配送费用不参与手动优惠分摊
  const discountWeights = lines.map((l) => (l.item_type === 'fee' ? 0 : l.line_after_member_cents));
  const discountBase = discountWeights.reduce((a, w) => a + w, 0);
  if (manualDiscount > discountBase) throw validationError('优惠金额不能超过折后金额（不含上门/配送费）');
  const allocs = allocate(manualDiscount, discountWeights);
  lines.forEach((l, i) => {
    l.order_discount_alloc_cents = allocs[i];
    l.net_amount_cents = l.line_after_member_cents - allocs[i];
    l.commission_cents = l.commission_user_id ? Math.round((l.net_amount_cents * l.commission_bp) / 10000) : 0;
  });
  const total = afterMember - manualDiscount;
  const pointsEarned = Math.floor(total / 100) * rules.points_per_yuan;

  return {
    customer_id: customerId,
    day_type: dayType,
    subtotal_cents: subtotal,
    member_discount_total_cents: memberDiscountTotal,
    manual_discount_cents: manualDiscount,
    total_cents: total,
    points_earned: pointsEarned,
    redeem_points_total: redeemPointsTotal,
    lines,
  };
}

// 报价接口返回：去掉内部字段、补充可读信息
export function quoteOrder(ctx, data, opts = {}) {
  const q = computeOrder(ctx, data, opts);
  return {
    customer_id: q.customer_id,
    day_type: q.day_type,
    subtotal_cents: q.subtotal_cents,
    member_discount_total_cents: q.member_discount_total_cents,
    manual_discount_cents: q.manual_discount_cents,
    total_cents: q.total_cents,
    points_earned: q.points_earned,
    redeem_points_total: q.redeem_points_total,
    lines: q.lines.map((l) => ({
      item_type: l.item_type,
      pet_id: l.pet_id,
      ref_id: l.ref_id,
      product_id: l.product_id,
      sku_id: l.sku_id,
      name: l.name,
      spec: l.spec,
      qty: l.qty,
      unit_price_cents: l.unit_price_cents,
      discount_eligible: l.discount_eligible,
      member_bp_applied: l.member_bp_applied,
      member_discount_cents: l.member_discount_cents,
      line_after_member_cents: l.line_after_member_cents,
      order_discount_alloc_cents: l.order_discount_alloc_cents,
      net_amount_cents: l.net_amount_cents,
      points_cost: l.points_cost,
      commission_user_id: l.commission_user_id,
      commission_bp: l.commission_bp,
      commission_cents: l.commission_cents,
      meta: l.meta,
    })),
  };
}

// ============ 开单 ============
export function createOrder(ctx, req, data = {}, opts = {}) {
  if (!opts.appointmentId && data.appointment_id !== undefined && data.appointment_id !== null && data.appointment_id !== '') {
    opts = { ...opts, appointmentId: int(data.appointment_id, { name: '关联预约', min: 1 }) };
  }
  const source = opts.source || 'pos';
  const operatorId = req && req.staff ? req.staff.id : null;
  const depositUsed = opts.depositUsedCents ? int(opts.depositUsedCents, { name: '押金抵扣金额', min: 0 }) : 0;
  const remark = optionalStr(data.remark, { name: '备注', max: 300 });

  const orderId = tx(ctx, () => {
    const q = computeOrder(ctx, data, { ...opts, operatorId });
    if (req && req.staff && req.staff.role === 'groomer' && q.manual_discount_cents > 0) {
      throw forbidden('美容师不能操作手动优惠');
    }

    // 收款校验
    const expectedPay = q.total_cents - depositUsed;
    if (expectedPay < 0) throw validationError('押金抵扣金额不能超过订单金额');
    const rawPayments = arr(data.payments === undefined || data.payments === null ? [] : data.payments, { name: '收款明细', required: false, max: 10 });
    const payments = [];
    if (expectedPay > 0) {
      const activeMethods = new Set(all(ctx, 'SELECT name FROM payment_methods WHERE active = 1').map((m) => m.name));
      let sum = 0;
      for (const p of rawPayments) {
        const method = str(p.method_name, { name: '收款方式', required: true, max: 30 });
        if (!activeMethods.has(method)) throw validationError(`收款方式「${method}」不可用`);
        const amt = int(p.amount_cents, { name: '收款金额（分）', required: true, min: 1, max: 100000000 });
        sum += amt;
        payments.push({ method_name: method, amount_cents: amt });
      }
      if (sum !== expectedPay) {
        throw validationError(`收款合计 ${yuan(sum)} 与应收金额 ${yuan(expectedPay)} 不一致`);
      }
    } else if (rawPayments.length > 0) {
      throw validationError('订单无需收款时不应填写收款明细');
    }

    // 预约关联校验
    let appointment = null;
    if (opts.appointmentId) {
      appointment = get(ctx, 'SELECT * FROM appointments WHERE id = ?', opts.appointmentId);
      if (!appointment) throw notFound('关联的预约不存在');
      if (appointment.customer_id !== q.customer_id) throw validationError('预约与订单客户不一致');
      if (appointment.converted_order_id) throw conflict('该预约已开过单', 'APPOINTMENT_ALREADY_ORDERED');
      if (['cancelled', 'no_show', 'completed'].includes(appointment.status)) throw conflict('该预约当前状态不能开单', 'INVALID_STATUS');
    }

    const now = ctx.now();
    const today = ctx.today();
    const orderNo = nextDailyNo(ctx, 'S', today);
    const id = insert(
      ctx,
      `INSERT INTO orders(order_no, customer_id, status, source, appointment_id, boarding_id, goods_order_id, member_discount_total_cents, subtotal_cents,
        manual_discount_cents, total_cents, points_earned, day_type, remark, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      orderNo,
      q.customer_id,
      'paid',
      source,
      opts.appointmentId || null,
      opts.boardingId || null,
      opts.goodsOrderId || null,
      q.member_discount_total_cents,
      q.subtotal_cents,
      q.manual_discount_cents,
      q.total_cents,
      q.points_earned,
      q.day_type,
      remark,
      operatorId,
      now
    );

    const rewardRedemptions = [];
    for (const l of q.lines) {
      const itemId = insert(
        ctx,
        `INSERT INTO order_items(order_id, pet_id, item_type, ref_id, product_id, sku_id, name, spec, qty, unit_price_cents, discount_eligible,
          member_bp_applied, member_discount_cents, line_after_member_cents, order_discount_alloc_cents, net_amount_cents, points_cost,
          commission_user_id, commission_bp, commission_cents, meta_json)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id,
        l.pet_id,
        l.item_type,
        l.ref_id,
        l.product_id,
        l.sku_id,
        l.name,
        l.spec,
        l.qty,
        l.unit_price_cents,
        l.discount_eligible,
        l.member_bp_applied,
        l.member_discount_cents,
        l.line_after_member_cents,
        l.order_discount_alloc_cents,
        l.net_amount_cents,
        l.points_cost,
        l.commission_user_id,
        l.commission_bp,
        l.commission_cents,
        JSON.stringify(l.meta || {})
      );

      if (l.item_type === 'product') {
        const allocs = takeFromBatchesFefo(ctx, l.sku_id, l.qty);
        for (const a of allocs) {
          insert(ctx, 'INSERT INTO order_item_batches(order_item_id, batch_id, qty, cost_cents) VALUES (?,?,?,?)', itemId, a.batch_id, a.qty, a.cost_cents);
          insert(
            ctx,
            'INSERT INTO stock_moves(sku_id, type, qty_delta, batch_id, unit_cost_cents, ref_type, ref_id, note, operator_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
            l.sku_id,
            'sale',
            -a.qty,
            a.batch_id,
            a.cost_cents,
            'order_item',
            itemId,
            `销售出库 ${orderNo}`,
            operatorId,
            now
          );
        }
      } else if (l.item_type === 'reward') {
        const reward = rewardInfoFor(ctx, l.ref_id);
        if (reward.stock !== null) {
          const r = run(ctx, 'UPDATE rewards SET stock = stock - ? WHERE id = ? AND stock IS NOT NULL AND stock >= ?', l.qty, l.ref_id, l.qty);
          if (Number(r.changes) === 0) throw conflict(`兑换项目「${reward.name}」库存不足`, 'REWARD_OUT_OF_STOCK');
        }
        rewardRedemptions.push({ itemId, line: l });
      }
    }

    // 积分：先扣兑换积分，再计消费积分
    if (q.redeem_points_total > 0) {
      pointsChange(ctx, q.customer_id, -q.redeem_points_total, {
        type: 'redeem',
        refType: 'order',
        refId: id,
        note: `收银台积分兑换（订单 ${orderNo}）`,
        createdBy: operatorId,
      });
      for (const rr of rewardRedemptions) {
        insert(
          ctx,
          `INSERT INTO redemptions(customer_id, reward_id, reward_name, reward_type, points_cost, qty, code, status, source, order_id, order_item_id, redeemed_at, redeemed_by, created_by, note, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          q.customer_id,
          rr.line.ref_id,
          rr.line.name,
          rr.line.meta.reward_type || 'gift',
          rr.line.points_cost,
          rr.line.qty,
          null,
          'completed',
          'pos',
          id,
          rr.itemId,
          now,
          operatorId,
          operatorId,
          `收银台核销 · 订单 ${orderNo}`,
          now
        );
      }
    }
    if (q.points_earned > 0) {
      pointsChange(ctx, q.customer_id, q.points_earned, {
        type: 'earn',
        refType: 'order',
        refId: id,
        note: `消费积分（订单 ${orderNo}）`,
        createdBy: operatorId,
      });
    }

    for (const p of payments) {
      insert(ctx, 'INSERT INTO payments(order_id, method_name, amount_cents, created_at) VALUES (?,?,?,?)', id, p.method_name, p.amount_cents, now);
    }

    if (appointment) {
      run(ctx, "UPDATE appointments SET status = 'completed', converted_order_id = ?, completed_at = COALESCE(completed_at, ?), updated_at = ? WHERE id = ?", id, now, now, appointment.id);
    }

    audit(ctx, req, 'order.create', 'order', id, {
      order_no: orderNo,
      customer_id: q.customer_id,
      total_cents: q.total_cents,
      member_discount_cents: q.member_discount_total_cents,
      manual_discount_cents: q.manual_discount_cents,
      points_earned: q.points_earned,
      source,
      item_count: q.lines.length,
    });
    return id;
  });

  return getOrderDetail(ctx, orderId);
}

function rewardInfoFor(ctx, rewardId) {
  const r = get(ctx, 'SELECT * FROM rewards WHERE id = ?', rewardId);
  if (!r) throw notFound('兑换项目不存在');
  return r;
}

// ============ 查询 ============
export function parseMeta(json) {
  if (!json) return {};
  try {
    return JSON.parse(json);
  } catch {
    return {};
  }
}

export function getOrderDetail(ctx, id) {
  const order = get(
    ctx,
    `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, u.name AS cashier_name, ru.name AS refunder_name
       FROM orders o JOIN customers c ON c.id = o.customer_id
       LEFT JOIN users u ON u.id = o.created_by LEFT JOIN users ru ON ru.id = o.refunded_by
      WHERE o.id = ?`,
    id
  );
  if (!order) throw notFound('订单不存在');
  const items = all(
    ctx,
    `SELECT i.*, p.name AS pet_name, u.name AS commission_user_name, u.commission_bp AS commission_user_bp
       FROM order_items i LEFT JOIN pets p ON p.id = i.pet_id LEFT JOIN users u ON u.id = i.commission_user_id
      WHERE i.order_id = ? ORDER BY i.id`,
    id
  ).map((it) => ({ ...it, meta: parseMeta(it.meta_json) }));
  const payments = all(ctx, 'SELECT * FROM payments WHERE order_id = ? ORDER BY id', id);
  let boarding = null;
  if (order.boarding_id) {
    boarding = get(ctx, 'SELECT id, boarding_no, checkin_date, expected_checkout_date, actual_checkout_at, deposit_cents, deposit_used_cents, deposit_refunded_cents, deposit_method, deposit_refund_method FROM boardings WHERE id = ?', order.boarding_id);
  }
  let appointment = null;
  if (order.appointment_id) {
    appointment = get(ctx, 'SELECT id, start_at, duration_minutes, status FROM appointments WHERE id = ?', order.appointment_id);
  }
  let goods_order = null;
  if (order.goods_order_id) {
    goods_order = get(ctx, 'SELECT id, order_no, delivery_type, delivery_at, status, total_cents FROM goods_orders WHERE id = ?', order.goods_order_id) || null;
  }
  return { ...order, items, payments, boarding, appointment, goods_order };
}

export function getOrderReceipt(ctx, id) {
  const detail = getOrderDetail(ctx, id);
  return { store: getStore(ctx), order: detail };
}

export function listOrders(ctx, { from, to, customer_id, status, source, q, page = 1, pageSize = 20 } = {}) {
  const where = [];
  const params = [];
  if (from) {
    where.push('o.created_at >= ?');
    params.push(`${from} 00:00:00`);
  }
  if (to) {
    where.push('o.created_at <= ?');
    params.push(`${to} 23:59:59`);
  }
  if (customer_id) {
    where.push('o.customer_id = ?');
    params.push(int(customer_id, { name: '客户', min: 1 }));
  }
  if (status) {
    where.push('o.status = ?');
    params.push(status);
  }
  if (source) {
    where.push('o.source = ?');
    params.push(source);
  }
  if (q) {
    where.push('(o.order_no LIKE ? OR c.name LIKE ? OR c.phone LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const lim = int(pageSize, { name: 'pageSize', default: 20, min: 1, max: 100 });
  const pg = int(page, { name: 'page', default: 1, min: 1, max: 100000 });
  const total = get(ctx, `SELECT COUNT(*) AS c FROM orders o JOIN customers c ON c.id = o.customer_id ${clause}`, ...params).c;
  const items = all(
    ctx,
    `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, u.name AS cashier_name,
            (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id) AS item_count,
            (SELECT GROUP_CONCAT(i.name || '×' || i.qty, '，') FROM order_items i WHERE i.order_id = o.id) AS items_summary
       FROM orders o JOIN customers c ON c.id = o.customer_id LEFT JOIN users u ON u.id = o.created_by
       ${clause} ORDER BY o.id DESC LIMIT ? OFFSET ?`,
    ...params,
    lim,
    (pg - 1) * lim
  );
  return { total, page: pg, page_size: lim, items };
}

export function listCustomerOrders(ctx, customerId, { limit = 50, offset = 0 } = {}) {
  const total = get(ctx, 'SELECT COUNT(*) AS c FROM orders WHERE customer_id = ?', customerId).c;
  const rows = all(ctx, 'SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT ? OFFSET ?', customerId, limit, offset);
  const items = rows.map((o) => {
    const orderItems = all(ctx, 'SELECT id, item_type, name, spec, qty, net_amount_cents, points_cost, pet_id, meta_json FROM order_items WHERE order_id = ? ORDER BY id', o.id);
    const payments = all(ctx, 'SELECT method_name, amount_cents FROM payments WHERE order_id = ? ORDER BY id', o.id);
    return { ...o, items: orderItems.map((it) => ({ ...it, meta: parseMeta(it.meta_json) })), payments };
  });
  return { total, items };
}

// ============ 整单退单（仅店长） ============
export function refundOrder(ctx, req, id, { reason } = {}) {
  const order = get(ctx, 'SELECT * FROM orders WHERE id = ?', id);
  if (!order) throw notFound('订单不存在');
  if (order.status !== 'paid') throw conflict('只有已完成的订单可以退单', 'INVALID_STATUS');
  const refundReason = optionalStr(reason, { name: '退单原因', max: 200 }) || '门店退单';
  const operatorId = req && req.staff ? req.staff.id : null;

  tx(ctx, () => {
    const now = ctx.now();
    const items = all(ctx, 'SELECT * FROM order_items WHERE order_id = ? ORDER BY id', id);
    let rewardPointsRestore = 0;
    for (const it of items) {
      if (it.item_type === 'product') {
        const used = all(ctx, 'SELECT * FROM order_item_batches WHERE order_item_id = ?', it.id);
        if (used.length > 0) {
          restoreToBatches(
            ctx,
            used.map((u) => ({ batch_id: u.batch_id, qty: u.qty }))
          );
          for (const u of used) {
            insert(
              ctx,
              'INSERT INTO stock_moves(sku_id, type, qty_delta, batch_id, unit_cost_cents, ref_type, ref_id, note, operator_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
              it.sku_id,
              'sale_refund',
              u.qty,
              u.batch_id,
              u.cost_cents,
              'order_refund',
              id,
              `退单入库 ${order.order_no}`,
              operatorId,
              now
            );
          }
        }
      } else if (it.item_type === 'reward') {
        const r = get(ctx, 'SELECT * FROM rewards WHERE id = ?', it.ref_id);
        if (r && r.stock !== null) {
          run(ctx, 'UPDATE rewards SET stock = stock + ? WHERE id = ? AND stock IS NOT NULL', it.qty, it.ref_id);
        }
        run(
          ctx,
          "UPDATE redemptions SET status = 'cancelled', cancelled_at = ?, note = COALESCE(note, '') || '（订单退单冲回）' WHERE order_item_id = ? AND status = 'completed'",
          now,
          it.id
        );
        rewardPointsRestore += Number(it.points_cost || 0);
      }
    }
    if (rewardPointsRestore > 0) {
      pointsChange(ctx, order.customer_id, rewardPointsRestore, {
        type: 'refund_restore',
        refType: 'order',
        refId: id,
        note: `退单返还兑换积分（订单 ${order.order_no}）`,
        createdBy: operatorId,
      });
    }
    if (Number(order.points_earned) > 0) {
      pointsChange(ctx, order.customer_id, -Number(order.points_earned), {
        type: 'refund_clawback',
        refType: 'order',
        refId: id,
        note: `退单扣回消费积分（订单 ${order.order_no}）`,
        createdBy: operatorId,
      });
    }
    run(ctx, "UPDATE orders SET status = 'refunded', refunded_at = ?, refunded_by = ?, refund_reason = ? WHERE id = ? AND status = 'paid'", now, operatorId, refundReason, id);
    if (order.goods_order_id) {
      run(ctx, "UPDATE goods_orders SET status = 'cancelled', cancelled_at = ?, cancelled_reason = ?, updated_at = ? WHERE id = ? AND status = 'paid'", now, `订单退单（${order.order_no}）`, now, order.goods_order_id);
    }
    audit(ctx, req, 'order.refund', 'order', id, { order_no: order.order_no, reason: refundReason, total_cents: order.total_cents, points_earned: order.points_earned });
    notify(ctx, order.customer_id, {
      type: 'order_refund',
      title: '订单已退单',
      body: `订单 ${order.order_no}（实收 ${yuan(order.total_cents)}）已办理退单。消费积分已相应扣回，如有疑问请联系门店。`,
      refType: 'order',
      refId: id,
    });
  });
  return getOrderDetail(ctx, id);
}

// ============ 挂单 / 取单 ============
export function listParked(ctx) {
  const rows = all(ctx, 'SELECT p.*, u.name AS creator_name FROM parked_orders p LEFT JOIN users u ON u.id = p.created_by ORDER BY p.id DESC');
  return rows.map((p) => {
    let payload = null;
    try {
      payload = JSON.parse(p.payload);
    } catch {
      payload = null;
    }
    return { ...p, payload };
  });
}

export function createParked(ctx, req, { label, payload } = {}) {
  const lab = optionalStr(label, { name: '挂单标签', max: 60 }) || '';
  if (payload === undefined || payload === null) throw validationError('挂单内容不能为空');
  const text = JSON.stringify(payload);
  if (text.length > 200000) throw validationError('挂单内容过大');
  const id = tx(ctx, () => {
    const newId = insert(ctx, 'INSERT INTO parked_orders(label, payload, created_by, created_at) VALUES (?,?,?,?)', lab, text, req.staff ? req.staff.id : null, ctx.now());
    audit(ctx, req, 'pos.park', 'parked_order', newId, { label: lab });
    return newId;
  });
  const row = get(ctx, 'SELECT p.*, u.name AS creator_name FROM parked_orders p LEFT JOIN users u ON u.id = p.created_by WHERE p.id = ?', id);
  return { ...row, payload: JSON.parse(row.payload) };
}

export function deleteParked(ctx, req, id) {
  const row = get(ctx, 'SELECT * FROM parked_orders WHERE id = ?', id);
  if (!row) throw notFound('挂单不存在');
  tx(ctx, () => {
    run(ctx, 'DELETE FROM parked_orders WHERE id = ?', id);
    audit(ctx, req, 'pos.unpark', 'parked_order', id, { label: row.label });
  });
  return { ok: true };
}

export { AppError, badRequest };
