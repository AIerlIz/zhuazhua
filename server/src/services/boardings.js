import { all, get, run, insert, tx } from '../db/db.js';
import { conflict, forbidden, notFound, validationError } from '../lib/errors.js';
import { str, int, arr, optionalStr, dateStr, dateTimeStr, flag, bool, hhmmStr, oneOf } from '../lib/validate.js';
import { applyBp, centsToYuan } from '../lib/money.js';
import { addDays, diffDays, dateOf, isValidDate, timeOf, nowStr, hhmmToMinutes } from '../lib/time.js';
import { nextDailyNo } from '../lib/ids.js';
import { getRules, getStore } from './settings.js';
import { businessHoursForDate, dayInfo, dayTypeForDate } from './calendar.js';
import { activeMembershipForPet } from './memberships.js';
import { requirePet } from './pets.js';
import { requireOwnedAddress, addressSnapshot } from './addresses.js';
import { requireErrandStaff } from './appointments.js';
import { computeOrder, createOrder, getOrderDetail } from './orders.js';
import { saveImageDataUrl, readPhoto, readMediaFile, deletePhotoFile } from '../lib/images.js';
import { readCareInput, saveCareMedia, discardCareMedia, MAX_CARE_PHOTOS } from './careMedia.js';
import { audit } from './audit.js';
import { notify } from './notifications.js';

export const BOARDING_STATUS_LABELS = {
  pending: '待确认',
  confirmed: '已确认',
  in_house: '在住',
  in_service: '服务中',
  completed: '已完成',
  checked_out: '已退房',
  cancelled: '已取消',
};

function yuan(cents) {
  return `¥${centsToYuan(cents)}`;
}

function requireBoarding(ctx, id) {
  const b = get(ctx, 'SELECT * FROM boardings WHERE id = ?', id);
  if (!b) throw notFound('寄养单不存在');
  return b;
}

function boardingRow(ctx, id) {
  return get(
    ctx,
    `SELECT b.*, c.name AS customer_name, c.phone AS customer_phone, p.name AS pet_name, p.species AS pet_species, p.breed AS pet_breed,
            g.code AS cage_code, e.name AS errand_staff_name, o.order_no AS order_no, o.total_cents AS order_total_cents
       FROM boardings b JOIN customers c ON c.id = b.customer_id JOIN pets p ON p.id = b.pet_id
       LEFT JOIN cages g ON g.id = b.cage_id LEFT JOIN users e ON e.id = b.errand_staff_id LEFT JOIN orders o ON o.id = b.order_id WHERE b.id = ?`,
    id
  );
}

function decorateBoarding(ctx, b) {
  const today = ctx.today();
  const out = { ...b, status_label: BOARDING_STATUS_LABELS[b.status] || b.status };
  if (b.status === 'in_house' || b.status === 'in_service') {
    out.overdue_days = b.expected_checkout_date < today ? diffDays(b.expected_checkout_date, today) : 0;
    out.today_care_logged = get(ctx, 'SELECT COUNT(*) AS c FROM boarding_care_logs WHERE boarding_id = ? AND substr(logged_at, 1, 10) = ?', b.id, today).c > 0;
  }
  return out;
}

export function getBoardingDetail(ctx, id, staff = null) {
  const row = boardingRow(ctx, id);
  if (!row) throw notFound('寄养单不存在');
  if (staff && staff.role === 'groomer' && !['in_house', 'in_service'].includes(row.status)) throw forbidden('只能查看在住/服务中的寄养单');
  const out = decorateBoarding(ctx, row);
  out.logs_count = get(ctx, 'SELECT COUNT(*) AS c FROM boarding_care_logs WHERE boarding_id = ?', id).c;
  const lastLog = get(ctx, 'SELECT MAX(logged_at) AS t FROM boarding_care_logs WHERE boarding_id = ?', id);
  out.last_log_at = lastLog ? lastLog.t : null;
  return out;
}

// ============ 笼位与冲突 ============
// 占用结束日（不含）：到店寄养为预计退房日；上门寄养按天计费，为预计退房日 +1
function effectiveEndDate(r) {
  return r.boarding_type === 'home' ? addDays(r.expected_checkout_date, 1) : r.expected_checkout_date;
}

// 占用规则：confirmed 占用 [checkin_date, expected_checkout_date)；in_house 占用至实际退房（视为无限期占用）
function cageConflicts(ctx, cageId, checkin, checkout, excludeId = null) {
  const params = [cageId];
  let sql = "SELECT * FROM boardings WHERE cage_id = ? AND status IN ('confirmed','in_house')";
  if (excludeId) {
    sql += ' AND id != ?';
    params.push(excludeId);
  }
  const rows = all(ctx, sql, ...params);
  return rows.filter((r) => {
    if (r.status === 'in_house') return r.checkin_date < checkout;
    return r.checkin_date < checkout && checkin < effectiveEndDate(r);
  });
}

// 宠物级占用：pending/confirmed/in_house/in_service 都算；区间半开，结束日当天可再次入住
function petBoardingConflicts(ctx, petId, checkin, checkout, excludeId = null) {
  const params = [petId];
  let sql = "SELECT * FROM boardings WHERE pet_id = ? AND status IN ('pending','confirmed','in_house','in_service')";
  if (excludeId) {
    sql += ' AND id != ?';
    params.push(excludeId);
  }
  const rows = all(ctx, sql, ...params);
  return rows.filter((r) => {
    if (r.status === 'in_house') return r.checkin_date < checkout;
    return r.checkin_date < checkout && checkin < effectiveEndDate(r);
  });
}

function assertNoPetBoardingConflict(ctx, petId, checkin, checkout, excludeId = null, { isCustomer = false } = {}) {
  const rows = petBoardingConflicts(ctx, petId, checkin, checkout, excludeId);
  if (rows.length === 0) return;
  if (isCustomer) {
    throw conflict('该宠物在所选日期已有寄养预约，同一时间段只能预约一次寄养，请调整日期', 'PET_BOARDING_CONFLICT');
  }
  const nos = rows.map((r) => r.boarding_no).join('、');
  throw conflict(`该宠物在所选时间段已有寄养单（单号 ${nos}），同一只宠物同一时间段只能有一条寄养预约，请调整日期`, 'PET_BOARDING_CONFLICT');
}

export function countAvailableCages(ctx, roomTypeId, checkin, checkout, excludeId = null) {
  const cages = all(ctx, 'SELECT id FROM cages WHERE room_type_id = ? AND disabled = 0', roomTypeId);
  return cages.filter((c) => cageConflicts(ctx, c.id, checkin, checkout, excludeId).length === 0).length;
}

export function listCagesWithStatus(ctx, { from, to } = {}) {
  const today = ctx.today();
  const f = from ? dateStr(from, { name: '开始日期' }) : today;
  const t = to ? dateStr(to, { name: '结束日期' }) : addDays(f, 1);
  if (t <= f) throw validationError('结束日期必须晚于开始日期');
  const cages = all(
    ctx,
    `SELECT c.id, c.code, c.room_type_id, c.disabled, c.sort_order, c.note, r.name AS room_type_name, r.daily_price_cents, r.discount_eligible, r.active AS room_type_active
       FROM cages c JOIN room_types r ON r.id = c.room_type_id ORDER BY r.sort_order, r.id, c.sort_order, c.id`
  );
  const active = all(
    ctx,
    `SELECT b.id, b.boarding_no, b.status, b.cage_id, b.pet_id, b.customer_id, b.checkin_date, b.expected_checkout_date, p.name AS pet_name, cu.name AS customer_name
       FROM boardings b JOIN pets p ON p.id = b.pet_id JOIN customers cu ON cu.id = b.customer_id
      WHERE b.cage_id IS NOT NULL AND b.status IN ('confirmed','in_house')`
  );
  return cages.map((c) => {
    const out = { ...c, disabled: Boolean(c.disabled), discount_eligible: Boolean(c.discount_eligible), room_type_active: Boolean(c.room_type_active) };
    if (c.disabled) {
      out.status = 'disabled';
      out.status_label = '停用';
      out.boarding = null;
      return out;
    }
    const inHouse = active.find((b) => b.cage_id === c.id && b.status === 'in_house' && b.checkin_date < t);
    if (inHouse) {
      out.status = 'occupied';
      out.status_label = '在住';
      out.boarding = { id: inHouse.id, boarding_no: inHouse.boarding_no, pet_name: inHouse.pet_name, customer_name: inHouse.customer_name, checkin_date: inHouse.checkin_date, expected_checkout_date: inHouse.expected_checkout_date, status: inHouse.status };
      return out;
    }
    const reserved = active.find((b) => b.cage_id === c.id && b.status === 'confirmed' && b.checkin_date < t && f < b.expected_checkout_date);
    if (reserved) {
      out.status = 'reserved';
      out.status_label = '已预订';
      out.boarding = { id: reserved.id, boarding_no: reserved.boarding_no, pet_name: reserved.pet_name, customer_name: reserved.customer_name, checkin_date: reserved.checkin_date, expected_checkout_date: reserved.expected_checkout_date, status: reserved.status };
      return out;
    }
    out.status = 'idle';
    out.status_label = '空闲';
    out.boarding = null;
    return out;
  });
}

// 房型可订数量（客户 PWA / 门店选房）；exclude_boarding_id 用于改期时排除自身占用
export function roomAvailability(ctx, params = {}) {
  const checkin = dateStr(params.checkin_date, { name: '入住日期' });
  const checkout = dateStr(params.expected_checkout_date, { name: '退房日期' });
  if (checkout <= checkin) throw validationError('退房日期必须晚于入住日期');
  let excludeId = null;
  if (params.exclude_boarding_id !== undefined && params.exclude_boarding_id !== null && params.exclude_boarding_id !== '') {
    excludeId = int(params.exclude_boarding_id, { name: '排除的寄养单', min: 1 });
  }
  const days = diffDays(checkin, checkout);
  const types = all(ctx, 'SELECT * FROM room_types WHERE active = 1 ORDER BY sort_order, id');
  return types.map((r) => ({
    id: r.id,
    name: r.name,
    daily_price_cents: r.daily_price_cents,
    discount_eligible: Boolean(r.discount_eligible),
    description: r.description,
    available_cages: countAvailableCages(ctx, r.id, checkin, checkout, excludeId),
    days,
  }));
}

// ---- 上门取送 / 上门寄养辅助（需求 14、15） ----
function parseBoardingErrand(ctx, custId, data, kind) {
  const label = kind === 'pickup' ? '上门接宠' : '上门送宠';
  const nested = data[kind] && typeof data[kind] === 'object' && !Array.isArray(data[kind]) ? data[kind] : null;
  const required = nested ? bool(nested.required, false) : bool(data[`${kind}_required`], false);
  if (!required) return null;
  const atRaw = nested ? nested.at : data[`${kind}_at`];
  const at = dateTimeStr(atRaw, { name: `${label}时间` });
  const addrIdRaw = nested ? nested.address_id : data[`${kind}_address_id`];
  const addr = requireOwnedAddress(ctx, custId, addrIdRaw, `${label}地址`);
  const date = at.slice(0, 10);
  const hours = businessHoursForDate(ctx, date);
  if (hours.closed) throw validationError(`${date} 为${hours.reason || '休息日'}，无法安排${label}`);
  const mins = hhmmToMinutes(at.slice(11, 16));
  if (mins < hhmmToMinutes(hours.open_time) || mins > hhmmToMinutes(hours.close_time)) {
    throw validationError(`${label}时间需在营业时间（${hours.open_time}–${hours.close_time}）内`);
  }
  return { at, address_id: addr.id, address_text: addressSnapshot(addr) };
}

function requireHomeVisitTime(ctx, v) {
  const visitTime = hhmmStr(v, { name: '每日上门时段' });
  const store = getStore(ctx);
  const mins = hhmmToMinutes(visitTime);
  if (mins < hhmmToMinutes(store.open_time) || mins > hhmmToMinutes(store.close_time)) {
    throw validationError(`上门时段需在营业时间（${store.open_time}–${store.close_time}）内`);
  }
  return visitTime;
}

function requireErrandStaffOpt(ctx, data) {
  if (data.errand_staff_id === undefined || data.errand_staff_id === null || data.errand_staff_id === '') return null;
  return requireErrandStaff(ctx, data.errand_staff_id).id;
}

function createHomeBoarding(ctx, req, data, { isCustomer, custId, petId }) {
  const rules = getRules(ctx);
  const checkin = dateStr(data.checkin_date, { name: '开始日期' });
  const checkout = dateStr(data.expected_checkout_date, { name: '结束日期' });
  if (checkout < checkin) throw validationError('结束日期不能早于开始日期');
  if (isCustomer && checkin < ctx.today()) throw validationError('开始日期不能早于今天');
  const visitTime = requireHomeVisitTime(ctx, data.visit_time);
  const firstHours = businessHoursForDate(ctx, checkin);
  if (firstHours.closed) throw validationError(`${checkin} 为${firstHours.reason || '休息日'}，无法开始上门寄养`);
  if (isCustomer && checkin === ctx.today() && hhmmToMinutes(visitTime) <= hhmmToMinutes(ctx.now().slice(11, 16))) {
    throw validationError('今日上门时段已过，请选择其他开始日期');
  }
  const addr = requireOwnedAddress(ctx, custId, data.address_id, '上门寄养地址');
  const addressText = addressSnapshot(addr);
  const errandStaffId = requireErrandStaffOpt(ctx, data);
  const dailyRate = Number(rules.home_boarding_daily_rate_cents);
  const discountEligible = rules.home_boarding_member_discount ? 1 : 0;
  const endExclusive = addDays(checkout, 1);
  assertNoPetBoardingConflict(ctx, petId, checkin, endExclusive, null, { isCustomer });
  const belongings = optionalStr(data.belongings, { name: '随身物品', max: 500 });
  const notes = optionalStr(data.notes, { name: '备注', max: 500 });
  const status = isCustomer ? 'pending' : 'confirmed';
  const id = tx(ctx, () => {
    const now = ctx.now();
    const no = nextDailyNo(ctx, 'B', ctx.today());
    const newId = insert(
      ctx,
      `INSERT INTO boardings(boarding_no, boarding_type, customer_id, pet_id, cage_id, room_type_id, room_type_name, daily_rate_cents, discount_eligible,
        checkin_date, expected_checkout_date, visit_time, address_id, address_text, errand_staff_id, status, source, belongings, notes, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      no, 'home', custId, petId, null, null, '上门寄养', dailyRate, discountEligible,
      checkin, checkout, visitTime, addr.id, addressText, errandStaffId, status, isCustomer ? 'pwa' : 'store',
      belongings, notes, isCustomer ? null : req && req.staff ? req.staff.id : null, now, now
    );
    audit(ctx, req, 'boarding.create', 'boarding', newId, { boarding_no: no, boarding_type: 'home', customer_id: custId, pet_id: petId, checkin, checkout, visit_time: visitTime, address: addressText, source: isCustomer ? 'pwa' : 'store' });
    const pet = get(ctx, 'SELECT name FROM pets WHERE id = ?', petId);
    const petName = pet ? pet.name : '';
    if (isCustomer) {
      notify(ctx, custId, {
        type: 'boarding',
        title: '上门寄养申请已提交',
        body: `宠物「${petName}」的上门寄养申请（${checkin} 至 ${checkout}，每日 ${visitTime} 上门，地址：${addressText}）已提交，门店确认后会通知您。`,
        refType: 'boarding',
        refId: newId,
      });
    } else {
      notify(ctx, custId, {
        type: 'boarding',
        title: '上门寄养已确认',
        body: `宠物「${petName}」的上门寄养已确认：${checkin} 至 ${checkout}，每日 ${visitTime} 上门服务，地址：${addressText}。`,
        refType: 'boarding',
        refId: newId,
      });
    }
    return newId;
  });
  return getBoardingDetail(ctx, id);
}

// ============ 创建 ============
export function createBoarding(ctx, req, data = {}, { customerId = null } = {}) {
  const isCustomer = customerId !== null;
  const custId = isCustomer ? customerId : int(data.customer_id, { name: '客户', required: true, min: 1 });
  const petId = int(data.pet_id, { name: '宠物', required: true, min: 1 });
  requirePet(ctx, petId, custId);
  const boardingType = data.boarding_type === undefined || data.boarding_type === null || data.boarding_type === ''
    ? 'store'
    : oneOf(data.boarding_type, ['store', 'home'], { name: '寄养类型' });
  if (boardingType === 'home') return createHomeBoarding(ctx, req, data, { isCustomer, custId, petId });
  const roomTypeId = int(data.room_type_id, { name: '房型', required: true, min: 1 });
  const rt = get(ctx, 'SELECT * FROM room_types WHERE id = ?', roomTypeId);
  if (!rt) throw notFound('房型不存在');
  if (!rt.active) throw conflict('该房型已停用', 'ROOM_TYPE_INACTIVE');
  const checkin = dateStr(data.checkin_date, { name: '入住日期' });
  const checkout = dateStr(data.expected_checkout_date, { name: '预计退房日期' });
  if (checkout <= checkin) throw validationError('预计退房日期必须晚于入住日期');
  if (isCustomer && checkin < ctx.today()) throw validationError('入住日期不能早于今天');
  const belongings = optionalStr(data.belongings, { name: '随身物品', max: 500 });
  const notes = optionalStr(data.notes, { name: '备注', max: 500 });
  const rules = getRules(ctx);
  const pickup = parseBoardingErrand(ctx, custId, data, 'pickup');
  const dropoff = parseBoardingErrand(ctx, custId, data, 'dropoff');
  if (pickup && pickup.at.slice(0, 10) > checkin) throw validationError('上门接宠时间不能晚于入住日期');
  if (dropoff && dropoff.at.slice(0, 10) < checkout) throw validationError('上门送宠时间不能早于预计退房日期');
  const pickupFee = pickup ? Number(rules.pickup_fee_cents) || 0 : 0;
  const dropoffFee = dropoff ? Number(rules.dropoff_fee_cents) || 0 : 0;
  const errandStaffId = requireErrandStaffOpt(ctx, data);
  assertNoPetBoardingConflict(ctx, petId, checkin, checkout, null, { isCustomer });

  let cageId = null;
  if (!isCustomer && data.cage_id !== undefined && data.cage_id !== null && data.cage_id !== '') {
    cageId = int(data.cage_id, { name: '笼位', min: 1 });
    const cage = get(ctx, 'SELECT * FROM cages WHERE id = ?', cageId);
    if (!cage) throw notFound('笼位不存在');
    if (cage.disabled) throw conflict('该笼位已停用，请选择其他笼位', 'CAGE_DISABLED');
    if (cage.room_type_id !== roomTypeId) throw conflict('笼位与房型不一致，请重新选择', 'CAGE_TYPE_MISMATCH');
    if (cageConflicts(ctx, cageId, checkin, checkout).length > 0) throw conflict('该笼位在所选日期已被占用，请更换笼位或日期', 'CAGE_CONFLICT');
  }
  if (cageId === null) {
    // 没有可用笼位时不允许下单（确认时还会再次检查）
    if (countAvailableCages(ctx, roomTypeId, checkin, checkout) === 0) {
      throw conflict('所选日期该房型已订满，请调整日期或选择其他房型', 'NO_CAGE_AVAILABLE');
    }
  }
  const status = cageId ? 'confirmed' : 'pending';
  const id = tx(ctx, () => {
    const now = ctx.now();
    const today = ctx.today();
    const no = nextDailyNo(ctx, 'B', today);
    const newId = insert(
      ctx,
      `INSERT INTO boardings(boarding_no, customer_id, pet_id, cage_id, room_type_id, room_type_name, daily_rate_cents, discount_eligible,
        checkin_date, expected_checkout_date, status, source, belongings, notes, created_by, created_at, updated_at,
        errand_staff_id, pickup_required, pickup_at, pickup_address_id, pickup_address_text, pickup_status, pickup_fee_cents,
        dropoff_required, dropoff_at, dropoff_address_id, dropoff_address_text, dropoff_status, dropoff_fee_cents)
       VALUES (${Array(30).fill('?').join(',')})`,
      no,
      custId,
      petId,
      cageId,
      rt.id,
      rt.name,
      rt.daily_price_cents,
      rt.discount_eligible,
      checkin,
      checkout,
      status,
      isCustomer ? 'pwa' : 'store',
      belongings,
      notes,
      isCustomer ? null : req && req.staff ? req.staff.id : null,
      now,
      now,
      errandStaffId,
      pickup ? 1 : 0,
      pickup ? pickup.at : null,
      pickup ? pickup.address_id : null,
      pickup ? pickup.address_text : null,
      pickup ? 'pending' : 'none',
      pickupFee,
      dropoff ? 1 : 0,
      dropoff ? dropoff.at : null,
      dropoff ? dropoff.address_id : null,
      dropoff ? dropoff.address_text : null,
      dropoff ? 'pending' : 'none',
      dropoffFee
    );
    audit(ctx, req, 'boarding.create', 'boarding', newId, { boarding_no: no, customer_id: custId, pet_id: petId, room_type: rt.name, checkin, checkout, cage_id: cageId, source: isCustomer ? 'pwa' : 'store' });
    const pet = get(ctx, 'SELECT name FROM pets WHERE id = ?', petId);
    if (isCustomer) {
      notify(ctx, custId, {
        type: 'boarding',
        title: '寄养申请已提交',
        body: `宠物「${pet.name}」的寄养申请（${rt.name}，${checkin} 至 ${checkout}）已提交，门店确认并分配笼位后会通知您。`,
        refType: 'boarding',
        refId: newId,
      });
    } else if (status === 'confirmed') {
      const cage = get(ctx, 'SELECT code FROM cages WHERE id = ?', cageId);
      notify(ctx, custId, {
        type: 'boarding',
        title: '寄养预约已确认',
        body: `宠物「${pet.name}」的寄养已确认：${rt.name}（笼位 ${cage.code}），入住 ${checkin}，预计退房 ${checkout}。`,
        refType: 'boarding',
        refId: newId,
      });
    }
    return newId;
  });
  return getBoardingDetail(ctx, id);
}

// ============ 确认 / 分配笼位 ============
export function confirmBoarding(ctx, req, id, data = {}) {
  const b = requireBoarding(ctx, id);
  if (!['pending', 'confirmed'].includes(b.status)) throw conflict('当前状态的寄养单不能确认或分配笼位', 'INVALID_STATUS');
  if (b.boarding_type === 'home') {
    if (b.status === 'confirmed') return getBoardingDetail(ctx, id);
    tx(ctx, () => {
      run(ctx, "UPDATE boardings SET status = 'confirmed', updated_at = ? WHERE id = ?", ctx.now(), id);
      audit(ctx, req, 'boarding.confirm', 'boarding', id, { boarding_no: b.boarding_no, boarding_type: 'home', from_status: b.status });
      const pet = get(ctx, 'SELECT name FROM pets WHERE id = ?', b.pet_id);
      notify(ctx, b.customer_id, {
        type: 'boarding',
        title: '上门寄养已确认',
        body: `宠物「${pet ? pet.name : ''}」的上门寄养已确认：${b.checkin_date} 至 ${b.expected_checkout_date}，每日 ${b.visit_time || ''} 上门服务。`,
        refType: 'boarding',
        refId: id,
      });
    });
    return getBoardingDetail(ctx, id);
  }
  const cageId = int(data.cage_id, { name: '笼位', required: true, min: 1 });
  const cage = get(ctx, 'SELECT * FROM cages WHERE id = ?', cageId);
  if (!cage) throw notFound('笼位不存在');
  if (cage.disabled) throw conflict('该笼位已停用，请选择其他笼位', 'CAGE_DISABLED');
  if (cage.room_type_id !== b.room_type_id) throw conflict('笼位与房型不一致，请重新选择', 'CAGE_TYPE_MISMATCH');
  if (cageConflicts(ctx, cageId, b.checkin_date, b.expected_checkout_date, b.id).length > 0) {
    throw conflict('该笼位在所选日期已被占用，请更换笼位', 'CAGE_CONFLICT');
  }
  assertNoPetBoardingConflict(ctx, b.pet_id, b.checkin_date, b.expected_checkout_date, b.id);
  tx(ctx, () => {
    const now = ctx.now();
    run(ctx, "UPDATE boardings SET cage_id = ?, status = 'confirmed', updated_at = ? WHERE id = ?", cageId, now, id);
    audit(ctx, req, 'boarding.confirm', 'boarding', id, { boarding_no: b.boarding_no, cage_id: cageId, cage_code: cage.code, from_status: b.status });
    if (b.status === 'pending') {
      const pet = get(ctx, 'SELECT name FROM pets WHERE id = ?', b.pet_id);
      notify(ctx, b.customer_id, {
        type: 'boarding',
        title: '寄养预约已确认',
        body: `宠物「${pet ? pet.name : ''}」的寄养已确认：${b.room_type_name}（笼位 ${cage.code}），入住 ${b.checkin_date}，预计退房 ${b.expected_checkout_date}。`,
        refType: 'boarding',
        refId: id,
      });
    }
  });
  return getBoardingDetail(ctx, id);
}

function updateHomeBoarding(ctx, req, b, data) {
  if (b.status === 'in_service') {
    const blocked = ['checkin_date', 'expected_checkout_date', 'visit_time', 'address_id'].some(
      (k) => data[k] !== undefined && data[k] !== '' && data[k] !== null
    );
    if (blocked) throw conflict('上门寄养服务开始后不能修改日期、时段或地址', 'INVALID_STATUS');
  }
  const next = { ...b };
  if (data.visit_time !== undefined && data.visit_time !== '') next.visit_time = requireHomeVisitTime(ctx, data.visit_time);
  if (data.address_id !== undefined && data.address_id !== null && data.address_id !== '') {
    const addr = requireOwnedAddress(ctx, b.customer_id, data.address_id, '上门寄养地址');
    next.address_id = addr.id;
    next.address_text = addressSnapshot(addr);
  }
  if (data.errand_staff_id !== undefined) next.errand_staff_id = requireErrandStaffOpt(ctx, data);
  if (data.checkin_date !== undefined && data.checkin_date !== '') next.checkin_date = dateStr(data.checkin_date, { name: '开始日期' });
  if (data.expected_checkout_date !== undefined && data.expected_checkout_date !== '') {
    next.expected_checkout_date = dateStr(data.expected_checkout_date, { name: '结束日期' });
  }
  if (next.expected_checkout_date < next.checkin_date) throw validationError('结束日期不能早于开始日期');
  if (data.belongings !== undefined) next.belongings = optionalStr(data.belongings, { name: '随身物品', max: 500 });
  if (data.notes !== undefined) next.notes = optionalStr(data.notes, { name: '备注', max: 500 });
  const datesChanged = next.checkin_date !== b.checkin_date || next.expected_checkout_date !== b.expected_checkout_date;
  if (datesChanged) {
    assertNoPetBoardingConflict(ctx, b.pet_id, next.checkin_date, addDays(next.expected_checkout_date, 1), b.id);
  }
  tx(ctx, () => {
    run(
      ctx,
      `UPDATE boardings SET checkin_date=?, expected_checkout_date=?, visit_time=?, address_id=?, address_text=?, errand_staff_id=?, belongings=?, notes=?, updated_at=? WHERE id=?`,
      next.checkin_date, next.expected_checkout_date, next.visit_time, next.address_id, next.address_text, next.errand_staff_id, next.belongings, next.notes, ctx.now(), b.id
    );
    audit(ctx, req, 'boarding.update', 'boarding', b.id, { boarding_no: b.boarding_no, boarding_type: 'home', checkin_date: next.checkin_date, expected_checkout_date: next.expected_checkout_date });
  });
  return getBoardingDetail(ctx, b.id);
}

// ============ 修改 / 改期（门店） ============
export function updateBoarding(ctx, req, id, data = {}) {
  const b = requireBoarding(ctx, id);
  if (['checked_out', 'completed', 'cancelled'].includes(b.status)) throw conflict('已退房/已完成或已取消的寄养单不能修改', 'INVALID_STATUS');
  if (b.boarding_type === 'home') return updateHomeBoarding(ctx, req, b, data);
  const next = { ...b };
  let datesChanged = false;
  if (data.room_type_id !== undefined && data.room_type_id !== null && data.room_type_id !== '') {
    const newRoomTypeId = int(data.room_type_id, { name: '房型', min: 1 });
    if (newRoomTypeId !== b.room_type_id) {
      if (b.status === 'in_house') throw conflict('在住期间不能更换房型', 'INVALID_STATUS');
      const rt = get(ctx, 'SELECT * FROM room_types WHERE id = ?', newRoomTypeId);
      if (!rt) throw notFound('房型不存在');
      if (b.cage_id) throw conflict('已分配笼位，不能更换房型；请重新分配笼位', 'CAGE_ASSIGNED');
      next.room_type_id = rt.id;
      next.room_type_name = rt.name;
      next.daily_rate_cents = rt.daily_price_cents;
      next.discount_eligible = rt.discount_eligible;
    }
  }
  if (data.checkin_date !== undefined && data.checkin_date !== '') {
    const d = dateStr(data.checkin_date, { name: '入住日期' });
    if (d !== b.checkin_date) {
      if (b.status === 'in_house') throw conflict('已入住的寄养单不能修改入住日期', 'INVALID_STATUS');
      next.checkin_date = d;
      datesChanged = true;
    }
  }
  if (data.expected_checkout_date !== undefined && data.expected_checkout_date !== '') {
    const d = dateStr(data.expected_checkout_date, { name: '预计退房日期' });
    if (d !== b.expected_checkout_date) {
      next.expected_checkout_date = d;
      datesChanged = true;
    }
  }
  if (next.expected_checkout_date <= next.checkin_date) throw validationError('预计退房日期必须晚于入住日期');
  if (data.belongings !== undefined) next.belongings = optionalStr(data.belongings, { name: '随身物品', max: 500 });
  if (data.notes !== undefined) next.notes = optionalStr(data.notes, { name: '备注', max: 500 });
  if (datesChanged) {
    assertNoPetBoardingConflict(ctx, b.pet_id, next.checkin_date, next.expected_checkout_date, b.id);
  }
  if (datesChanged && b.status !== 'in_house') {
    if (next.cage_id) {
      const cage = get(ctx, 'SELECT * FROM cages WHERE id = ?', next.cage_id);
      if (!cage || cage.room_type_id !== next.room_type_id) throw conflict('笼位与房型不一致，请重新分配笼位', 'CAGE_TYPE_MISMATCH');
      if (cageConflicts(ctx, next.cage_id, next.checkin_date, next.expected_checkout_date, b.id).length > 0) {
        throw conflict('新日期与笼位已有预订冲突，请更换笼位或调整日期', 'CAGE_CONFLICT');
      }
    } else if (countAvailableCages(ctx, next.room_type_id, next.checkin_date, next.expected_checkout_date) === 0) {
      throw conflict('所选日期该房型已订满，请调整日期或房型', 'NO_CAGE_AVAILABLE');
    }
  }
  tx(ctx, () => {
    run(
      ctx,
      `UPDATE boardings SET room_type_id=?, room_type_name=?, daily_rate_cents=?, discount_eligible=?, checkin_date=?, expected_checkout_date=?, belongings=?, notes=?, updated_at=? WHERE id=?`,
      next.room_type_id,
      next.room_type_name,
      next.daily_rate_cents,
      next.discount_eligible,
      next.checkin_date,
      next.expected_checkout_date,
      next.belongings,
      next.notes,
      ctx.now(),
      id
    );
    audit(ctx, req, 'boarding.update', 'boarding', id, { boarding_no: b.boarding_no, checkin_date: next.checkin_date, expected_checkout_date: next.expected_checkout_date, room_type_id: next.room_type_id });
  });
  return getBoardingDetail(ctx, id);
}

function rescheduleHomeBoardingByCustomer(ctx, req, b, data) {
  const checkin = dateStr(data.checkin_date, { name: '开始日期' });
  const checkout = dateStr(data.expected_checkout_date, { name: '结束日期' });
  if (checkout < checkin) throw validationError('结束日期不能早于开始日期');
  if (checkin < ctx.today()) throw validationError('开始日期不能早于今天');
  const visitTime = data.visit_time !== undefined && data.visit_time !== '' ? requireHomeVisitTime(ctx, data.visit_time) : b.visit_time;
  let addrId = b.address_id;
  let addrText = b.address_text;
  if (data.address_id !== undefined && data.address_id !== null && data.address_id !== '') {
    const addr = requireOwnedAddress(ctx, b.customer_id, data.address_id, '上门寄养地址');
    addrId = addr.id;
    addrText = addressSnapshot(addr);
  }
  const firstHours = businessHoursForDate(ctx, checkin);
  if (firstHours.closed) throw validationError(`${checkin} 为${firstHours.reason || '休息日'}，无法开始上门寄养`);
  assertNoPetBoardingConflict(ctx, b.pet_id, checkin, addDays(checkout, 1), b.id, { isCustomer: true });
  tx(ctx, () => {
    const now = ctx.now();
    run(ctx, "UPDATE boardings SET checkin_date = ?, expected_checkout_date = ?, visit_time = ?, address_id = ?, address_text = ?, status = 'pending', updated_at = ? WHERE id = ?", checkin, checkout, visitTime, addrId, addrText, now, b.id);
    audit(ctx, req, 'boarding.reschedule', 'boarding', b.id, { boarding_no: b.boarding_no, boarding_type: 'home', from: [b.checkin_date, b.expected_checkout_date], to: [checkin, checkout], status: 'pending' });
    notify(ctx, b.customer_id, {
      type: 'boarding',
      title: '上门寄养改期申请已提交',
      body: `您的上门寄养已改期至 ${checkin} 至 ${checkout}（每日 ${visitTime}），状态回到“待确认”，门店确认后会通知您。`,
      refType: 'boarding',
      refId: b.id,
    });
  });
  return getBoardingDetail(ctx, b.id);
}

// 客户在线改期（入住前）：改期后回到待确认，门店重新确认分配笼位
export function rescheduleBoardingByCustomer(ctx, req, id, data = {}) {
  const b = requireBoarding(ctx, id);
  if (b.customer_id !== req.customer.id) throw notFound('寄养单不存在');
  if (!['pending', 'confirmed'].includes(b.status)) throw conflict('当前状态的寄养单不能在线改期', 'INVALID_STATUS');
  if (b.boarding_type === 'home') return rescheduleHomeBoardingByCustomer(ctx, req, b, data);
  const checkin = dateStr(data.checkin_date, { name: '入住日期' });
  const checkout = dateStr(data.expected_checkout_date, { name: '预计退房日期' });
  if (checkout <= checkin) throw validationError('预计退房日期必须晚于入住日期');
  if (checkin < ctx.today()) throw validationError('入住日期不能早于今天');
  assertNoPetBoardingConflict(ctx, b.pet_id, checkin, checkout, b.id, { isCustomer: true });
  if (countAvailableCages(ctx, b.room_type_id, checkin, checkout, b.id) === 0) {
    throw conflict('所选日期该房型已订满，请调整日期', 'NO_CAGE_AVAILABLE');
  }
  tx(ctx, () => {
    const now = ctx.now();
    run(ctx, "UPDATE boardings SET checkin_date = ?, expected_checkout_date = ?, cage_id = NULL, status = 'pending', updated_at = ? WHERE id = ?", checkin, checkout, now, id);
    audit(ctx, req, 'boarding.reschedule', 'boarding', id, { boarding_no: b.boarding_no, from: [b.checkin_date, b.expected_checkout_date], to: [checkin, checkout], status: 'pending' });
    notify(ctx, b.customer_id, {
      type: 'boarding',
      title: '寄养改期申请已提交',
      body: `您的寄养已改期至 ${checkin} 至 ${checkout}，状态回到“待确认”，门店确认并分配笼位后会通知您。`,
      refType: 'boarding',
      refId: id,
    });
  });
  return getBoardingDetail(ctx, id);
}

// ============ 取消 ============
export function cancelBoarding(ctx, req, id, data = {}, { customerId = null } = {}) {
  const b = requireBoarding(ctx, id);
  const isCustomer = customerId !== null;
  if (isCustomer && b.customer_id !== customerId) throw notFound('寄养单不存在');
  if (!['pending', 'confirmed'].includes(b.status)) throw conflict('已入住或已结束的寄养单不能取消', 'INVALID_STATUS');
  const reason = optionalStr(data.reason, { name: '取消原因', max: 200 }) || (isCustomer ? '客户取消' : '门店取消');
  tx(ctx, () => {
    const now = ctx.now();
    run(ctx, "UPDATE boardings SET status = 'cancelled', cancelled_reason = ?, cage_id = NULL, updated_at = ? WHERE id = ?", reason, now, id);
    audit(ctx, req, 'boarding.cancel', 'boarding', id, { boarding_no: b.boarding_no, reason, by: isCustomer ? 'customer' : 'staff' });
    if (!isCustomer) {
      notify(ctx, b.customer_id, {
        type: 'boarding',
        title: '寄养预约已取消',
        body: `您的寄养预约（${b.room_type_name}，${b.checkin_date} 至 ${b.expected_checkout_date}）已被门店取消。原因：${reason}`,
        refType: 'boarding',
        refId: id,
      });
    }
  });
  return getBoardingDetail(ctx, id);
}

function checkinHomeBoarding(ctx, req, b, data) {
  if (data.deposit_cents !== undefined && data.deposit_cents !== null && data.deposit_cents !== '' && Number(data.deposit_cents) > 0) {
    throw validationError('上门寄养不收押金');
  }
  tx(ctx, () => {
    const now = ctx.now();
    run(ctx, "UPDATE boardings SET status = 'in_service', actual_checkin_at = ?, updated_at = ? WHERE id = ?", now, now, b.id);
    audit(ctx, req, 'boarding.checkin', 'boarding', b.id, { boarding_no: b.boarding_no, boarding_type: 'home' });
    const pet = get(ctx, 'SELECT name FROM pets WHERE id = ?', b.pet_id);
    notify(ctx, b.customer_id, {
      type: 'boarding',
      title: '上门寄养服务已开始',
      body: `宠物「${pet ? pet.name : ''}」的上门寄养已开始（${b.checkin_date} 至 ${b.expected_checkout_date}，每日 ${b.visit_time || ''} 上门），护理记录可在“寄养”中查看。`,
      refType: 'boarding',
      refId: b.id,
    });
  });
  return getBoardingDetail(ctx, b.id);
}

// ============ 入住 ============
export function checkinBoarding(ctx, req, id, data = {}) {
  const b = requireBoarding(ctx, id);
  if (b.status !== 'confirmed') throw conflict('只有已确认的寄养单可以办理入住', 'INVALID_STATUS');
  if (b.boarding_type === 'home') return checkinHomeBoarding(ctx, req, b, data);
  if (!b.cage_id) throw conflict('尚未分配笼位，无法办理入住', 'NO_CAGE');
  const today = ctx.today();
  const isEarly = today < b.checkin_date;
  // 提前入住从今天起占用；按时/逾期入住同样要校验笼位实际未被其他在住宠物或后序预订占用
  const conflictStart = isEarly ? today : b.checkin_date;
  const conflictEnd = b.expected_checkout_date > today ? b.expected_checkout_date : addDays(today, 1);
  if (cageConflicts(ctx, b.cage_id, conflictStart, conflictEnd, b.id).length > 0) {
    throw conflict(isEarly ? '当前笼位尚未空出，无法提前入住，请改期或更换笼位' : '当前笼位已被其他预订或在住宠物占用，无法办理入住，请改期或更换笼位', 'CAGE_CONFLICT');
  }
  assertNoPetBoardingConflict(ctx, b.pet_id, conflictStart, conflictEnd, b.id);
  const checkinDate = isEarly ? today : b.checkin_date;
  const deposit_cents = data.deposit_cents === undefined || data.deposit_cents === null || data.deposit_cents === '' ? 0 : int(data.deposit_cents, { name: '押金金额（分）', min: 0, max: 100000000 });
  let deposit_method = null;
  if (deposit_cents > 0) {
    deposit_method = str(data.deposit_method, { name: '押金收款方式', required: true, max: 30 });
    const m = get(ctx, 'SELECT id FROM payment_methods WHERE name = ? AND active = 1', deposit_method);
    if (!m) throw validationError(`收款方式「${deposit_method}」不可用`);
  }
  const now = ctx.now();
  tx(ctx, () => {
    run(
      ctx,
      `UPDATE boardings SET status = 'in_house', actual_checkin_at = ?, checkin_date = ?, deposit_cents = ?, deposit_method = ?, deposit_received_at = ?, updated_at = ? WHERE id = ?`,
      now,
      checkinDate,
      deposit_cents,
      deposit_method,
      deposit_cents > 0 ? now : null,
      now,
      id
    );
    audit(ctx, req, 'boarding.checkin', 'boarding', id, { boarding_no: b.boarding_no, checkin_date: checkinDate, deposit_cents, deposit_method });
    const pet = get(ctx, 'SELECT name FROM pets WHERE id = ?', b.pet_id);
    notify(ctx, b.customer_id, {
      type: 'boarding',
      title: '宠物已入住',
      body: `宠物「${pet ? pet.name : ''}」已入住${b.room_type_name}，预计 ${b.expected_checkout_date} 退房${deposit_cents > 0 ? `，已收押金 ${yuan(deposit_cents)}` : ''}。您可以在“寄养”中查看护理记录。`,
      refType: 'boarding',
      refId: id,
    });
  });
  return getBoardingDetail(ctx, id);
}

// ============ 护理记录 ============
function mediaForLogs(ctx, logs) {
  if (logs.length === 0) return logs;
  const ids = logs.map((l) => l.id);
  const ph = ids.map(() => '?').join(',');
  const photos = all(ctx, `SELECT id, log_id, sort_order FROM boarding_care_photos WHERE log_id IN (${ph}) ORDER BY sort_order, id`, ...ids);
  const videos = all(ctx, `SELECT id, log_id, mime, size_bytes, sort_order FROM boarding_care_videos WHERE log_id IN (${ph}) ORDER BY sort_order, id`, ...ids);
  const photoBy = new Map();
  const videoBy = new Map();
  for (const p of photos) {
    if (!photoBy.has(p.log_id)) photoBy.set(p.log_id, []);
    photoBy.get(p.log_id).push(p.id);
  }
  for (const v of videos) {
    if (!videoBy.has(v.log_id)) videoBy.set(v.log_id, []);
    videoBy.get(v.log_id).push({ id: v.id, mime: v.mime, size_bytes: v.size_bytes });
  }
  return logs.map((l) => {
    const vids = videoBy.get(l.id) || [];
    return { ...l, photo_ids: photoBy.get(l.id) || [], video_ids: vids.map((v) => v.id), videos: vids };
  });
}

export function listCareLogs(ctx, boardingId, { customerId = null, staff = null } = {}) {
  const b = requireBoarding(ctx, boardingId);
  if (customerId !== null && b.customer_id !== customerId) throw notFound('寄养单不存在');
  if (customerId === null && staff && staff.role === 'groomer' && !['in_house', 'in_service'].includes(b.status)) throw forbidden('只能查看在住/服务中寄养单的护理记录');
  let logs;
  if (customerId !== null) {
    logs = all(ctx, 'SELECT l.*, u.name AS creator_name FROM boarding_care_logs l LEFT JOIN users u ON u.id = l.created_by WHERE l.boarding_id = ? AND l.visible_to_customer = 1 ORDER BY l.logged_at DESC, l.id DESC', boardingId);
  } else {
    logs = all(ctx, 'SELECT l.*, u.name AS creator_name FROM boarding_care_logs l LEFT JOIN users u ON u.id = l.created_by WHERE l.boarding_id = ? ORDER BY l.logged_at DESC, l.id DESC', boardingId);
  }
  return mediaForLogs(ctx, logs).map((l) => ({ ...l, visible_to_customer: Boolean(l.visible_to_customer) }));
}

function inputFromData(data) {
  return {
    data,
    photoBuffers: [],
    videoBuffers: [],
    jsonPhotos: Array.isArray(data.photos) ? data.photos : [],
    jsonVideos: Array.isArray(data.videos) ? data.videos : [],
  };
}

export function addCareLog(ctx, req, boardingId, data) {
  const b = requireBoarding(ctx, boardingId);
  if (!['in_house', 'in_service'].includes(b.status)) throw conflict('只有入住/服务中的宠物可以添加护理记录', 'INVALID_STATUS');
  const input = data !== undefined ? inputFromData(data) : readCareInput(req);
  const body = input.data || {};
  const logged_at = body.logged_at ? dateTimeStr(body.logged_at, { name: '记录时间', required: true }) : ctx.now().slice(0, 16);
  const fields = {
    food: optionalStr(body.food, { name: '进食', max: 100 }),
    water: optionalStr(body.water, { name: '饮水', max: 100 }),
    walk: optionalStr(body.walk, { name: '遛弯/活动', max: 200 }),
    poop: optionalStr(body.poop, { name: '排便', max: 100 }),
    mood: optionalStr(body.mood, { name: '精神状态', max: 100 }),
    notes: optionalStr(body.notes, { name: '备注', max: 500 }),
  };
  const visible = body.visible_to_customer === undefined ? 1 : flag(body.visible_to_customer, 1);
  const newPhotoCount = input.photoBuffers.length + input.jsonPhotos.length;
  const newVideoCount = input.videoBuffers.length + input.jsonVideos.length;
  if (newPhotoCount > MAX_CARE_PHOTOS) throw validationError(`每条护理记录最多上传 ${MAX_CARE_PHOTOS} 张照片`);
  if (!fields.food && !fields.water && !fields.walk && !fields.poop && !fields.mood && !fields.notes && newPhotoCount === 0 && newVideoCount === 0) {
    throw validationError('请至少填写一项护理内容或上传照片/视频');
  }
  const media = saveCareMedia(ctx, input, 'care', 0);
  try {
    const id = tx(ctx, () => {
      const now = ctx.now();
      const logId = insert(
        ctx,
        'INSERT INTO boarding_care_logs(boarding_id, logged_at, food, water, walk, poop, mood, notes, visible_to_customer, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        boardingId,
        logged_at,
        fields.food,
        fields.water,
        fields.walk,
        fields.poop,
        fields.mood,
        fields.notes,
        visible,
        req && req.staff ? req.staff.id : null,
        now
      );
      media.savedPhotos.forEach((rel, i) => {
        insert(ctx, 'INSERT INTO boarding_care_photos(log_id, file_path, sort_order, created_at) VALUES (?,?,?,?)', logId, rel, i, now);
      });
      media.savedVideos.forEach((v, i) => {
        insert(ctx, 'INSERT INTO boarding_care_videos(log_id, file_path, mime, size_bytes, sort_order, created_at) VALUES (?,?,?,?,?,?)', logId, v.rel, v.mime, v.size_bytes, i, now);
      });
      audit(ctx, req, 'boarding.care_log', 'boarding', boardingId, {
        boarding_no: b.boarding_no,
        log_id: logId,
        visible: Boolean(visible),
        photos: media.savedPhotos.length,
        videos: media.savedVideos.length,
      });
      if (visible) {
        const parts = [];
        if (fields.food) parts.push(`进食：${fields.food}`);
        if (fields.water) parts.push(`饮水：${fields.water}`);
        if (fields.walk) parts.push(`活动：${fields.walk}`);
        if (fields.poop) parts.push(`排便：${fields.poop}`);
        if (fields.mood) parts.push(`精神：${fields.mood}`);
        const pet = get(ctx, 'SELECT name FROM pets WHERE id = ?', b.pet_id);
        const mediaText = `${media.savedPhotos.length ? `，含 ${media.savedPhotos.length} 张照片` : ''}${media.savedVideos.length ? `${media.savedPhotos.length ? '' : '，'}含 ${media.savedVideos.length} 个视频` : ''}`;
        notify(ctx, b.customer_id, {
          type: 'boarding_care',
          title: '护理记录更新',
          body: `宠物「${pet ? pet.name : ''}」有新的护理记录（${logged_at.slice(5, 16)}）${parts.length ? '：' + parts.join('，') : ''}${mediaText}。`,
          refType: 'boarding',
          refId: boardingId,
        });
      }
      return logId;
    });
    const row = get(ctx, 'SELECT l.*, u.name AS creator_name FROM boarding_care_logs l LEFT JOIN users u ON u.id = l.created_by WHERE l.id = ?', id);
    const withMedia = mediaForLogs(ctx, [row])[0];
    return { ...withMedia, visible_to_customer: Boolean(withMedia.visible_to_customer) };
  } catch (err) {
    discardCareMedia(ctx, media);
    throw err;
  }
}

export function deleteCareLog(ctx, req, logId) {
  const log = get(ctx, 'SELECT * FROM boarding_care_logs WHERE id = ?', logId);
  if (!log) throw notFound('护理记录不存在');
  const photos = all(ctx, 'SELECT * FROM boarding_care_photos WHERE log_id = ?', logId);
  const videos = all(ctx, 'SELECT * FROM boarding_care_videos WHERE log_id = ?', logId);
  tx(ctx, () => {
    run(ctx, 'DELETE FROM boarding_care_photos WHERE log_id = ?', logId);
    run(ctx, 'DELETE FROM boarding_care_videos WHERE log_id = ?', logId);
    run(ctx, 'DELETE FROM boarding_care_logs WHERE id = ?', logId);
    audit(ctx, req, 'boarding.care_log_delete', 'boarding', log.boarding_id, { log_id: logId, photos: photos.length, videos: videos.length });
  });
  for (const p of photos) deletePhotoFile(ctx, p.file_path);
  for (const v of videos) deletePhotoFile(ctx, v.file_path);
  return { ok: true };
}

// 读取护理照片（鉴权由路由层调用方保证）
export function getCarePhoto(ctx, photoId, { customerId = null, staff = null } = {}) {
  const row = get(
    ctx,
    `SELECT ph.*, l.visible_to_customer, b.customer_id, b.status AS boarding_status FROM boarding_care_photos ph
       JOIN boarding_care_logs l ON l.id = ph.log_id JOIN boardings b ON b.id = l.boarding_id WHERE ph.id = ?`,
    photoId
  );
  if (!row) throw notFound('照片不存在');
  if (customerId !== null) {
    if (row.customer_id !== customerId || !row.visible_to_customer) throw notFound('照片不存在');
  }
  if (customerId === null && staff && staff.role === 'groomer' && !['in_house', 'in_service'].includes(row.boarding_status)) throw forbidden('只能查看在住/服务中寄养单的护理照片');
  return readPhoto(ctx, row.file_path);
}

// 读取护理视频（返回文件路径与 MIME，路由层按 HTTP Range 分段响应）
export function getCareVideo(ctx, videoId, { customerId = null, staff = null } = {}) {
  const row = get(
    ctx,
    `SELECT v.*, l.visible_to_customer, b.customer_id, b.status AS boarding_status FROM boarding_care_videos v
       JOIN boarding_care_logs l ON l.id = v.log_id JOIN boardings b ON b.id = l.boarding_id WHERE v.id = ?`,
    videoId
  );
  if (!row) throw notFound('视频不存在');
  if (customerId !== null) {
    if (row.customer_id !== customerId || !row.visible_to_customer) throw notFound('视频不存在');
  }
  if (customerId === null && staff && staff.role === 'groomer' && !['in_house', 'in_service'].includes(row.boarding_status)) throw forbidden('只能查看在住/服务中寄养单的护理视频');
  return readMediaFile(ctx, row.file_path);
}

// ============ 寄养结算 ============
function validateMethod(ctx, name, label) {
  const m = get(ctx, 'SELECT id FROM payment_methods WHERE name = ? AND active = 1', name);
  if (!m) throw validationError(`${label}「${name}」不可用`);
}

function buildBoardingSettlement(ctx, boarding, params = {}) {
  const today = ctx.today();
  const isHome = boarding.boarding_type === 'home';
  let checkoutDate;
  let autoDays;
  if (isHome) {
    checkoutDate = boarding.expected_checkout_date;
    autoDays = Math.max(1, diffDays(boarding.checkin_date, checkoutDate) + 1);
  } else {
    checkoutDate = params.checkout_date ? dateStr(params.checkout_date, { name: '退房日期' }) : today;
    if (checkoutDate > today) throw validationError('退房日期不能晚于今天');
    if (checkoutDate < boarding.checkin_date) throw validationError('退房日期不能早于入住日期');
    autoDays = Math.max(1, diffDays(boarding.checkin_date, checkoutDate));
  }
  const days = params.days_override !== undefined && params.days_override !== null && params.days_override !== '' ? int(params.days_override, { name: '计费天数', min: 1, max: 3650 }) : autoDays;
  const rate = params.rate_cents !== undefined && params.rate_cents !== null && params.rate_cents !== '' ? int(params.rate_cents, { name: '日价（分）', min: 0, max: 100000000 }) : Number(boarding.daily_rate_cents);

  const breakdown = [];
  let discountSum = 0;
  for (let i = 0; i < days; i++) {
    const d = addDays(boarding.checkin_date, i);
    const info = dayInfo(ctx, d);
    let bp = 10000;
    let memberNo = null;
    if (boarding.discount_eligible) {
      const m = activeMembershipForPet(ctx, boarding.pet_id, d);
      if (m) {
        bp = info.day_type === 'holiday' ? m.holiday_discount_bp : m.weekday_discount_bp;
        memberNo = m.member_no;
      }
    }
    const discount = rate - applyBp(rate, bp);
    breakdown.push({ date: d, day_type: info.day_type, day_type_name: info.name || (info.day_type === 'holiday' ? '节假日' : '工作日'), member_bp: bp, member_no: memberNo, rate_cents: rate, discount_cents: discount });
    discountSum += discount;
  }

  const boardingLine = {
    item_type: 'boarding',
    ref_id: boarding.id,
    pet_id: boarding.pet_id,
    qty: days,
    unit_price_cents: rate,
    discount_eligible: boarding.discount_eligible ? 1 : 0,
    member_discount_cents: discountSum,
    name: isHome ? '上门寄养' : `宠物寄养（${boarding.room_type_name}）`,
    spec: isHome ? `${days} 天·每日 ${boarding.visit_time || ''}` : `${days} 天`,
    meta: {
      boarding_id: boarding.id,
      boarding_type: isHome ? 'home' : 'store',
      visit_time: isHome ? boarding.visit_time : undefined,
      days,
      auto_days: autoDays,
      days_overridden: days !== autoDays ? 1 : 0,
      rate_cents: rate,
      auto_rate_cents: Number(boarding.daily_rate_cents),
      rate_overridden: rate !== Number(boarding.daily_rate_cents) ? 1 : 0,
      checkin_date: boarding.checkin_date,
      checkout_date: checkoutDate,
      breakdown,
    },
  };
  const extras = Array.isArray(params.extras) ? params.extras : [];
  for (const e of extras) {
    if (e && e.item_type === 'boarding') throw validationError('附加项目不支持寄养明细');
  }
  const feeLines = [];
  if (!isHome) {
    if (boarding.pickup_required) feeLines.push({ item_type: 'fee', fee_type: 'boarding_pickup', ref_id: boarding.id });
    if (boarding.dropoff_required) feeLines.push({ item_type: 'fee', fee_type: 'boarding_dropoff', ref_id: boarding.id });
  }
  const q = computeOrder(
    ctx,
    { customer_id: boarding.customer_id, items: [boardingLine, ...extras, ...feeLines], manual_discount_cents: params.manual_discount_cents === undefined ? 0 : params.manual_discount_cents },
    { dayType: dayTypeForDate(ctx, today), allowBoardingLines: true, allowFeeLines: true }
  );
  return { q, boardingLine, breakdown, days, autoDays, rate, checkoutDate, feeLines };
}

function settlementSummary(ctx, boarding, built) {
  const { q, breakdown, days, autoDays, rate, checkoutDate } = built;
  const depositCents = Number(boarding.deposit_cents);
  const maxUsable = Math.min(depositCents, q.total_cents);
  return {
    boarding_id: boarding.id,
    boarding_no: boarding.boarding_no,
    boarding_type: boarding.boarding_type || 'store',
    pet_name: boarding.pet_name,
    room_type_name: boarding.room_type_name,
    checkin_date: boarding.checkin_date,
    checkout_date: checkoutDate,
    auto_days: autoDays,
    days,
    days_overridden: days !== autoDays,
    rate_cents: rate,
    auto_rate_cents: Number(boarding.daily_rate_cents),
    rate_overridden: rate !== Number(boarding.daily_rate_cents),
    breakdown,
    day_type: q.day_type,
    subtotal_cents: q.subtotal_cents,
    member_discount_total_cents: q.member_discount_total_cents,
    manual_discount_cents: q.manual_discount_cents,
    total_cents: q.total_cents,
    points_earned: q.points_earned,
    lines: q.lines.map((l) => ({
      item_type: l.item_type,
      pet_id: l.pet_id,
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
      meta: l.meta,
    })),
    deposit_cents: depositCents,
    deposit_method: boarding.deposit_method,
    deposit_max_usable_cents: maxUsable,
    deposit_suggested_used_cents: maxUsable,
    deposit_suggested_refund_cents: depositCents - maxUsable,
  };
}

export function checkoutQuote(ctx, boardingId, params = {}) {
  const b = requireBoarding(ctx, boardingId);
  if (b.status !== 'in_house' && b.status !== 'in_service') throw conflict('只有在住/服务中的寄养单可以结算', 'INVALID_STATUS');
  const row = boardingRow(ctx, boardingId);
  const built = buildBoardingSettlement(ctx, row, params);
  return settlementSummary(ctx, row, built);
}

export function settleBoarding(ctx, req, boardingId, params = {}) {
  const b = requireBoarding(ctx, boardingId);
  if (b.status !== 'in_house' && b.status !== 'in_service') throw conflict('只有在住/服务中的寄养单可以结算', 'INVALID_STATUS');
  const row = boardingRow(ctx, boardingId);

  const result = tx(ctx, () => {
    const built = buildBoardingSettlement(ctx, row, params);
    const total = built.q.total_cents;
    const isHome = b.boarding_type === 'home';
    const depositCents = isHome ? 0 : Number(b.deposit_cents);
    const maxUsable = Math.min(depositCents, total);
    let depositUsed = params.deposit_used_cents === undefined || params.deposit_used_cents === null || params.deposit_used_cents === '' ? maxUsable : int(params.deposit_used_cents, { name: '押金抵扣金额（分）', min: 0, max: 100000000 });
    if (isHome && depositUsed > 0) throw validationError('上门寄养不收押金，无需抵扣');
    if (depositUsed > maxUsable) throw validationError(`押金抵扣金额不能超过 ${yuan(maxUsable)}`);
    if (depositCents === 0 && depositUsed > 0) throw validationError('该寄养单没有登记押金');
    const refund = depositCents - depositUsed;
    let refundMethod = null;
    if (refund > 0) {
      refundMethod = str(params.deposit_refund_method, { name: '押金退还方式', required: true, max: 30 });
      validateMethod(ctx, refundMethod, '押金退还方式');
    }

    const order = createOrder(
      ctx,
      req,
      {
        customer_id: b.customer_id,
        items: [built.boardingLine, ...(Array.isArray(params.extras) ? params.extras : []), ...(built.feeLines || [])],
        manual_discount_cents: params.manual_discount_cents === undefined ? 0 : params.manual_discount_cents,
        payments: params.payments === undefined ? [] : params.payments,
        remark: optionalStr(params.remark, { name: '备注', max: 200 }) || `寄养结算 ${b.boarding_no}`,
      },
      { source: 'boarding', boardingId, depositUsedCents: depositUsed, allowBoardingLines: true, allowFeeLines: true }
    );

    const now = ctx.now();
    run(
      ctx,
      `UPDATE boardings SET status = ?, actual_checkout_at = ?, order_id = ?, deposit_used_cents = ?, deposit_refunded_cents = ?, deposit_refund_method = ?, deposit_refunded_at = ?, updated_at = ? WHERE id = ?`,
      isHome ? 'completed' : 'checked_out',
      now,
      order.id,
      depositUsed,
      refund,
      refund > 0 ? refundMethod : null,
      refund > 0 ? now : null,
      now,
      boardingId
    );
    audit(ctx, req, 'boarding.settle', 'boarding', boardingId, {
      boarding_no: b.boarding_no,
      order_no: order.order_no,
      days: built.days,
      rate_cents: built.rate,
      total_cents: total,
      deposit_used_cents: depositUsed,
      deposit_refunded_cents: refund,
      deposit_refund_method: refundMethod,
    });
    notify(ctx, b.customer_id, {
      type: 'boarding',
      title: isHome ? '上门寄养已结算' : '寄养已结算',
      body: `宠物「${row.pet_name}」的${isHome ? '上门' : ''}寄养（${built.days} 天）已结算，合计 ${yuan(total)}${depositCents > 0 ? `，押金抵扣 ${yuan(depositUsed)}${refund > 0 ? `，退还 ${yuan(refund)}` : ''}` : ''}。感谢您的信任！`,
      refType: 'boarding',
      refId: boardingId,
    });
    return { orderId: order.id };
  });

  return { order: getOrderDetail(ctx, result.orderId), boarding: getBoardingDetail(ctx, boardingId) };
}

// ============ 列表 ============
export function listBoardings(ctx, params = {}, staff = null) {
  const where = [];
  const args = [];
  if (staff && staff.role === 'groomer') {
    // 美容师仅可查看在住/服务中的寄养单（用于填写护理记录）
    where.push("b.status IN ('in_house','in_service')");
  } else if (params.status) {
    const list = String(params.status).split(',').filter(Boolean);
    if (list.length) {
      where.push(`b.status IN (${list.map(() => '?').join(',')})`);
      args.push(...list);
    }
  }
  if (params.boarding_type) {
    where.push('b.boarding_type = ?');
    args.push(oneOf(params.boarding_type, ['store', 'home'], { name: '寄养类型' }));
  }
  if (params.from) {
    where.push('b.expected_checkout_date >= ?');
    args.push(dateStr(params.from, { name: '开始日期' }));
  }
  if (params.to) {
    where.push('b.checkin_date <= ?');
    args.push(dateStr(params.to, { name: '结束日期' }));
  }
  if (params.customer_id) {
    where.push('b.customer_id = ?');
    args.push(int(params.customer_id, { name: '客户', min: 1 }));
  }
  if (params.q) {
    where.push('(b.boarding_no LIKE ? OR c.name LIKE ? OR c.phone LIKE ? OR p.name LIKE ?)');
    const like = `%${params.q}%`;
    args.push(like, like, like, like);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = all(
    ctx,
    `SELECT b.*, c.name AS customer_name, c.phone AS customer_phone, p.name AS pet_name, p.species AS pet_species, p.breed AS pet_breed,
            g.code AS cage_code, e.name AS errand_staff_name, o.order_no AS order_no, o.total_cents AS order_total_cents
       FROM boardings b JOIN customers c ON c.id = b.customer_id JOIN pets p ON p.id = b.pet_id
       LEFT JOIN cages g ON g.id = b.cage_id LEFT JOIN users e ON e.id = b.errand_staff_id LEFT JOIN orders o ON o.id = b.order_id
       ${clause} ORDER BY b.id DESC LIMIT 300`,
    ...args
  );
  return rows.map((b) => decorateBoarding(ctx, b));
}

export function listCustomerBoardings(ctx, customerId) {
  const rows = all(
    ctx,
    `SELECT b.*, p.name AS pet_name, p.species AS pet_species, g.code AS cage_code, o.order_no AS order_no, o.total_cents AS order_total_cents
       FROM boardings b JOIN pets p ON p.id = b.pet_id LEFT JOIN cages g ON g.id = b.cage_id LEFT JOIN orders o ON o.id = b.order_id
      WHERE b.customer_id = ? ORDER BY b.id DESC LIMIT 100`,
    customerId
  );
  return rows.map((b) => decorateBoarding(ctx, b));
}

export { getRules, addDays, dateOf, isValidDate, timeOf, nowStr, bool, arr };
