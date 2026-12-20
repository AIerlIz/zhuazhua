import { get, all } from '../db/db.js';
import { int, dateStr } from '../lib/validate.js';
import { notFound } from '../lib/errors.js';
import { binaryResponse, rangeFileResponse } from '../lib/http.js';
import { getStore } from '../services/settings.js';
import { dayInfo } from '../services/calendar.js';
import { customerSelf } from '../services/auth.js';
import { listPets, decoratePet, createPet, updatePet, deletePet, requirePet, listVaccines, addVaccine, deleteVaccine } from '../services/pets.js';
import { listPlans, quoteCardOrderPublic, createCardOrder, getCardOrderDetail, cancelCardOrder, listCardOrders, listMemberships, expiringMemberships } from '../services/memberships.js';
import { getAvailability, createAppointment, cancelAppointmentByCustomer, rescheduleAppointment, listCustomerAppointments, getCustomerAppointmentDetail, resolveDefaultGroomer } from '../services/appointments.js';
import { listCustomerOrders, getOrderDetail, parseMeta } from '../services/orders.js';
import { listCustomerBoardings, getBoardingDetail, createBoarding, rescheduleBoardingByCustomer, cancelBoarding, listCareLogs, getCarePhoto, getCareVideo, roomAvailability } from '../services/boardings.js';
import { listCustomerAppointmentGroomingRecord, listCustomerOrderGroomingRecords, getGroomingPhoto, getGroomingVideo } from '../services/grooming.js';
import { listRewards, listServices } from '../services/catalog.js';
import { redeemOnline, listCustomerRedemptions, cancelRedemption } from '../services/redemptions.js';
import { listNotifications, markRead, markAllRead, unreadCount } from '../services/notifications.js';
import { listLedger } from '../services/points.js';
import { listAddresses, createAddress, updateAddress, deleteAddress } from '../services/addresses.js';
import { listPublicProducts, listErrandStaff, quoteGoodsOrder, createGoodsOrder, listCustomerGoodsOrders, getGoodsOrderDetail, cancelGoodsOrder } from '../services/goods.js';

const cust = { auth: 'customer' };
const idOf = (req, name = 'ID') => int(req.params.id, { name, required: true, min: 1 });

function publicStore(ctx) {
  const s = getStore(ctx);
  return {
    name: s.name,
    phone: s.phone,
    address: s.address,
    open_time: s.open_time,
    close_time: s.close_time,
    announcement: s.announcement,
    map_keyword: s.map_keyword,
  };
}

function ownBoarding(ctx, req, id) {
  const b = getBoardingDetail(ctx, id);
  if (b.customer_id !== req.customer.id) throw notFound('寄养单不存在');
  return b;
}

function customerOrderView(ctx, id, cid) {
  const o = getOrderDetail(ctx, id);
  if (o.customer_id !== cid) throw notFound('订单不存在');
  return {
    id: o.id,
    order_no: o.order_no,
    status: o.status,
    source: o.source,
    created_at: o.created_at,
    day_type: o.day_type,
    remark: o.remark,
    subtotal_cents: o.subtotal_cents,
    member_discount_total_cents: o.member_discount_total_cents,
    manual_discount_cents: o.manual_discount_cents,
    total_cents: o.total_cents,
    points_earned: o.points_earned,
    refunded_at: o.refunded_at,
    items: o.items.map((it) => ({
      id: it.id,
      item_type: it.item_type,
      name: it.name,
      spec: it.spec,
      qty: it.qty,
      unit_price_cents: it.unit_price_cents,
      member_bp_applied: it.member_bp_applied,
      member_discount_cents: it.member_discount_cents,
      order_discount_alloc_cents: it.order_discount_alloc_cents,
      net_amount_cents: it.net_amount_cents,
      points_cost: it.points_cost,
      pet_name: it.pet_name,
      meta: it.meta,
    })),
    payments: o.payments.map((p) => ({ method_name: p.method_name, amount_cents: p.amount_cents })),
  };
}

export default function registerPwa(router) {
  // ---- 首页 ----
  router.get('/api/pwa/home', (ctx, req) => {
    const cid = req.customer.id;
    const c = get(ctx, 'SELECT * FROM customers WHERE id = ?', cid);
    const pets = listPets(ctx, cid);
    const appts = listCustomerAppointments(ctx, cid);
    const nowMin = ctx.now().slice(0, 16);
    const upcoming = appts
      .filter((a) => ['pending', 'booked', 'arrived'].includes(a.status) && a.start_at >= nowMin)
      .sort((a, b) => (a.start_at < b.start_at ? -1 : a.start_at > b.start_at ? 1 : 0))
      .slice(0, 3);
    const boardings = listCustomerBoardings(ctx, cid);
    const activeBoarding = boardings.find((b) => ['in_house', 'in_service'].includes(b.status)) || null;
    const pendingGoodsOrders = listCustomerGoodsOrders(ctx, cid).filter((g) => g.status === 'pending_payment').slice(0, 5);
    const today = ctx.today();
    const pendingOrders = all(ctx, "SELECT * FROM member_card_orders WHERE customer_id = ? AND status = 'pending_payment' ORDER BY id DESC", cid).map((o) => ({
      id: o.id,
      order_no: o.order_no,
      order_type: o.order_type,
      plan_name: o.plan_name,
      payable_cents: o.payable_cents,
      expire_at: o.expire_at,
      is_expired: o.expire_at && o.expire_at <= ctx.now(),
    }));
    return {
      store: publicStore(ctx),
      customer: customerSelf(c),
      points_balance: c.points_balance,
      pets,
      upcoming_appointments: upcoming,
      next_appointment: upcoming[0] || null,
      expiring_memberships: expiringMemberships(ctx, cid),
      active_boarding: activeBoarding,
      pending_card_orders: pendingOrders,
      pending_goods_orders: pendingGoodsOrders,
      unread: unreadCount(ctx, cid),
      today,
    };
  }, cust);

  router.get('/api/pwa/store', (ctx) => publicStore(ctx), cust);

  // ---- 宠物 ----
  router.get('/api/pwa/pets', (ctx, req) => listPets(ctx, req.customer.id), cust);
  router.post('/api/pwa/pets', (ctx, req) => createPet(ctx, req, req.customer.id, req.body || {}), cust);
  router.get(
    '/api/pwa/pets/:id',
    (ctx, req) => {
      const p = requirePet(ctx, idOf(req, '宠物'), req.customer.id);
      return decoratePet(ctx, p, true);
    },
    cust
  );
  router.put(
    '/api/pwa/pets/:id',
    (ctx, req) => updatePet(ctx, req, idOf(req, '宠物'), req.body || {}, req.customer.id),
    cust
  );
  router.delete(
    '/api/pwa/pets/:id',
    (ctx, req) => deletePet(ctx, req, idOf(req, '宠物'), req.customer.id),
    cust
  );
  router.get(
    '/api/pwa/pets/:id/vaccines',
    (ctx, req) => {
      const p = requirePet(ctx, idOf(req, '宠物'), req.customer.id);
      return listVaccines(ctx, p.id);
    },
    cust
  );
  router.post(
    '/api/pwa/pets/:id/vaccines',
    (ctx, req) => {
      const p = requirePet(ctx, idOf(req, '宠物'), req.customer.id);
      return addVaccine(ctx, req, p.id, req.body || {});
    },
    cust
  );
  router.delete(
    '/api/pwa/vaccines/:id',
    (ctx, req) => {
      const row = get(ctx, 'SELECT v.*, p.customer_id FROM vaccine_records v JOIN pets p ON p.id = v.pet_id WHERE v.id = ?', idOf(req, '记录'));
      if (!row || row.customer_id !== req.customer.id) throw notFound('记录不存在');
      return deleteVaccine(ctx, req, row.id);
    },
    cust
  );

  // ---- 预约 ----
  router.get('/api/pwa/services', (ctx) => listServices(ctx, { forCustomer: true }), cust);
  // 客户侧会员价展示参考：全店最高等级的在售卡种折扣（非会员展示会员价用）
  router.get('/api/pwa/pricing-info', (ctx) => {
    const maxPlan = get(
      ctx,
      'SELECT id, name, level, weekday_discount_bp, holiday_discount_bp FROM member_plans WHERE active = 1 ORDER BY level DESC, weekday_discount_bp ASC, holiday_discount_bp ASC, id DESC LIMIT 1'
    ) || null;
    return { max_plan: maxPlan };
  }, cust);
  // 指定日期的节假日/工作日档（未选日期时前端两档都显示）
  router.get('/api/pwa/day-type', (ctx, req) => {
    const date = dateStr(req.query.date, { name: '日期' });
    const info = dayInfo(ctx, date);
    return { date, day_type: info.day_type, day_type_name: info.name || (info.day_type === 'holiday' ? '节假日' : '工作日') };
  }, cust);
  router.get('/api/pwa/groomers', (ctx) => all(ctx, 'SELECT id, name FROM users WHERE active = 1 AND is_groomer = 1 ORDER BY id'), cust);
  router.get('/api/pwa/default-groomer', (ctx, req) => {
    let petId = null;
    if (req.query.pet_id !== undefined && req.query.pet_id !== '') {
      petId = requirePet(ctx, int(req.query.pet_id, { name: '宠物', required: true, min: 1 }), req.customer.id).id;
    }
    return { pet_id: petId, groomer_id: resolveDefaultGroomer(ctx, petId) };
  }, cust);
  router.get('/api/pwa/availability', (ctx, req) => getAvailability(ctx, req.query || {}, { forCustomer: true }), cust);
  router.get('/api/pwa/appointments', (ctx, req) => listCustomerAppointments(ctx, req.customer.id), cust);
  router.get(
    '/api/pwa/appointments/:id',
    (ctx, req) => {
      const id = idOf(req, '预约');
      const a = getCustomerAppointmentDetail(ctx, req.customer.id, id);
      const grooming = listCustomerAppointmentGroomingRecord(ctx, req.customer.id, id);
      return { ...a, grooming_record: grooming.record };
    },
    cust
  );
  router.get('/api/pwa/appointments/:id/grooming-record', (ctx, req) => listCustomerAppointmentGroomingRecord(ctx, req.customer.id, idOf(req, '预约')), cust);
  router.post(
    '/api/pwa/appointments',
    (ctx, req) => createAppointment(ctx, req, req.body || {}, { source: 'pwa', customerId: req.customer.id }),
    cust
  );
  router.post(
    '/api/pwa/appointments/:id/cancel',
    (ctx, req) => cancelAppointmentByCustomer(ctx, req, idOf(req, '预约'), req.body || {}),
    cust
  );
  router.post(
    '/api/pwa/appointments/:id/reschedule',
    (ctx, req) => rescheduleAppointment(ctx, req, idOf(req, '预约'), req.body || {}, { customerId: req.customer.id }),
    cust
  );

  // ---- 会员卡 ----
  router.get('/api/pwa/member-plans', (ctx) => listPlans(ctx, { forCustomer: true }), cust);
  router.post('/api/pwa/member-orders/quote', (ctx, req) => quoteCardOrderPublic(ctx, { ...(req.body || {}), customer_id: req.customer.id }), cust);
  router.get('/api/pwa/member-orders', (ctx, req) => listCardOrders(ctx, { customerId: req.customer.id }), cust);
  router.post(
    '/api/pwa/member-orders',
    (ctx, req) => createCardOrder(ctx, req, req.body || {}, { source: 'pwa', customerId: req.customer.id }),
    cust
  );
  router.get(
    '/api/pwa/member-orders/:id',
    (ctx, req) => {
      const o = getCardOrderDetail(ctx, idOf(req, '订单'));
      if (o.customer_id !== req.customer.id) throw notFound('订单不存在');
      return o;
    },
    cust
  );
  router.post(
    '/api/pwa/member-orders/:id/cancel',
    (ctx, req) => {
      const o = getCardOrderDetail(ctx, idOf(req, '订单'));
      if (o.customer_id !== req.customer.id) throw notFound('订单不存在');
      return cancelCardOrder(ctx, req, o.id, { reason: (req.body || {}).reason }, { customerId: req.customer.id });
    },
    cust
  );
  router.get('/api/pwa/memberships', (ctx, req) => listMemberships(ctx, { customerId: req.customer.id }), cust);

  // ---- 积分兑换 ----
  router.get('/api/pwa/rewards', (ctx) => listRewards(ctx, { forCustomer: true }), cust);
  router.get('/api/pwa/redemptions', (ctx, req) => listCustomerRedemptions(ctx, req.customer.id), cust);
  router.post('/api/pwa/redemptions', (ctx, req) => redeemOnline(ctx, req, req.body || {}), cust);
  router.post(
    '/api/pwa/redemptions/:id/cancel',
    (ctx, req) => cancelRedemption(ctx, req, idOf(req, '兑换记录'), { customerId: req.customer.id }),
    cust
  );

  // ---- 订单 ----
  router.get('/api/pwa/orders', (ctx, req) => {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    return listCustomerOrders(ctx, req.customer.id, { limit, offset });
  }, cust);
  router.get(
    '/api/pwa/orders/:id',
    (ctx, req) => {
      const id = idOf(req, '订单');
      const view = customerOrderView(ctx, id, req.customer.id);
      return { ...view, grooming_records: listCustomerOrderGroomingRecords(ctx, req.customer.id, id) };
    },
    cust
  );
  router.get('/api/pwa/points', (ctx, req) => {
    const c = get(ctx, 'SELECT points_balance FROM customers WHERE id = ?', req.customer.id);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    return { balance: c.points_balance, ...listLedger(ctx, req.customer.id, { limit, offset }) };
  }, cust);

  // ---- 寄养 ----
  router.get('/api/pwa/room-availability', (ctx, req) => {
    // 改期查询时仅允许排除自己的寄养单占用
    const excludeId = req.query.exclude_boarding_id ? ownBoarding(ctx, req, int(req.query.exclude_boarding_id, { name: '寄养单', min: 1 })).id : null;
    return roomAvailability(ctx, { checkin_date: req.query.checkin_date, expected_checkout_date: req.query.expected_checkout_date, exclude_boarding_id: excludeId });
  }, cust);
  router.get('/api/pwa/boardings', (ctx, req) => listCustomerBoardings(ctx, req.customer.id), cust);
  router.post('/api/pwa/boardings', (ctx, req) => createBoarding(ctx, req, req.body || {}, { customerId: req.customer.id }), cust);
  router.get('/api/pwa/boardings/:id', (ctx, req) => ownBoarding(ctx, req, idOf(req, '寄养单')), cust);
  router.get('/api/pwa/boardings/:id/logs', (ctx, req) => listCareLogs(ctx, idOf(req, '寄养单'), { customerId: req.customer.id }), cust);
  router.post('/api/pwa/boardings/:id/reschedule', (ctx, req) => rescheduleBoardingByCustomer(ctx, req, idOf(req, '寄养单'), req.body || {}), cust);
  router.post('/api/pwa/boardings/:id/cancel', (ctx, req) => cancelBoarding(ctx, req, idOf(req, '寄养单'), req.body || {}, { customerId: req.customer.id }), cust);
  router.get(
    '/api/pwa/care-photos/:pid',
    (ctx, req) => {
      const photo = getCarePhoto(ctx, int(req.params.pid, { name: '照片', required: true, min: 1 }), { customerId: req.customer.id });
      return binaryResponse(photo.buffer, photo.mime);
    },
    cust
  );
  router.get(
    '/api/pwa/care-videos/:vid',
    (ctx, req) => {
      const video = getCareVideo(ctx, int(req.params.vid, { name: '视频', required: true, min: 1 }), { customerId: req.customer.id });
      return rangeFileResponse(req, video.abs, video.mime);
    },
    cust
  );

  // ---- 洗护记录媒体 ----
  router.get(
    '/api/pwa/grooming-photos/:id',
    (ctx, req) => {
      const photo = getGroomingPhoto(ctx, idOf(req, '照片'), { customerId: req.customer.id });
      return binaryResponse(photo.buffer, photo.mime);
    },
    cust
  );
  router.get(
    '/api/pwa/grooming-videos/:id',
    (ctx, req) => {
      const video = getGroomingVideo(ctx, idOf(req, '视频'), { customerId: req.customer.id });
      return rangeFileResponse(req, video.abs, video.mime);
    },
    cust
  );

  // ---- 地址簿（上门取送 / 上门寄养 / 商品配送共用） ----
  router.get('/api/pwa/addresses', (ctx, req) => listAddresses(ctx, req.customer.id), cust);
  router.post('/api/pwa/addresses', (ctx, req) => createAddress(ctx, req.customer.id, req.body || {}), cust);
  router.put('/api/pwa/addresses/:id', (ctx, req) => updateAddress(ctx, req.customer.id, idOf(req, '地址'), req.body || {}), cust);
  router.delete('/api/pwa/addresses/:id', (ctx, req) => deleteAddress(ctx, req.customer.id, idOf(req, '地址')), cust);

  // ---- 线上商品下单（需求 16） ----
  router.get('/api/pwa/products', (ctx) => listPublicProducts(ctx), cust);
  router.get('/api/pwa/errand-staff', (ctx) => listErrandStaff(ctx), cust);
  router.post('/api/pwa/goods-orders/quote', (ctx, req) => quoteGoodsOrder(ctx, req.body || {}, { customerId: req.customer.id }), cust);
  router.post('/api/pwa/goods-orders', (ctx, req) => createGoodsOrder(ctx, req, req.body || {}, { customerId: req.customer.id }), cust);
  router.get('/api/pwa/goods-orders', (ctx, req) => listCustomerGoodsOrders(ctx, req.customer.id), cust);
  router.get(
    '/api/pwa/goods-orders/:id',
    (ctx, req) => getGoodsOrderDetail(ctx, idOf(req, '商品订单'), { customerId: req.customer.id }),
    cust
  );
  router.post(
    '/api/pwa/goods-orders/:id/cancel',
    (ctx, req) => cancelGoodsOrder(ctx, req, idOf(req, '商品订单'), req.body || {}, { customerId: req.customer.id }),
    cust
  );

  // ---- 消息中心 ----
  router.get('/api/pwa/notifications', (ctx, req) => {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    return listNotifications(ctx, req.customer.id, { limit, offset, unreadOnly: req.query.unread === '1' });
  }, cust);
  router.post('/api/pwa/notifications/:id/read', (ctx, req) => markRead(ctx, req.customer.id, idOf(req, '消息')), cust);
  router.post('/api/pwa/notifications/read-all', (ctx, req) => markAllRead(ctx, req.customer.id), cust);
}

export { parseMeta };
