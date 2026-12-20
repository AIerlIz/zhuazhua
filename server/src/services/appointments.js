import { all, get, run, insert, tx } from '../db/db.js';
import { conflict, forbidden, notFound, validationError } from '../lib/errors.js';
import { str, int, arr, optionalStr, dateStr, dateTimeStr, bool } from '../lib/validate.js';
import { addDays, addMinutes, diffMinutes, hhmmToMinutes, minutesToHhmm, startOfDay, endOfDay, dateOf, timeOf, isValidDate, nowStr } from '../lib/time.js';
import { getRules, getStore } from './settings.js';
import { businessHoursForDate, dayInfo } from './calendar.js';
import { audit } from './audit.js';
import { notify } from './notifications.js';
import { requirePet } from './pets.js';
import { requireOwnedAddress, addressSnapshot } from './addresses.js';

export const APPT_STATUS_LABELS = {
  pending: '待确认',
  booked: '已预约',
  arrived: '已到店',
  in_service: '服务中',
  completed: '已完成',
  cancelled: '已取消',
  no_show: '爽约',
};

const ACTIVE_STATUSES = ['pending', 'booked', 'arrived', 'in_service'];

function decorateAppointment(a, items) {
  return { ...a, status_label: APPT_STATUS_LABELS[a.status] || a.status, items: items || [] };
}

// 客户侧响应剔除内部提成字段
function customerSafeAppointment(a) {
  return { ...a, items: (a.items || []).map(({ commission_bp, ...rest }) => rest) };
}

function loadItems(ctx, appointmentId) {
  return all(ctx, 'SELECT * FROM appointment_items WHERE appointment_id = ? ORDER BY id', appointmentId);
}

function loadAppointmentRow(ctx, id) {
  return get(
    ctx,
    `SELECT a.*, c.name AS customer_name, c.phone AS customer_phone, p.name AS pet_name, p.species AS pet_species, p.breed AS pet_breed,
            u.name AS groomer_name, e.name AS errand_staff_name, o.order_no AS converted_order_no
       FROM appointments a JOIN customers c ON c.id = a.customer_id JOIN pets p ON p.id = a.pet_id
       LEFT JOIN users u ON u.id = a.groomer_id LEFT JOIN users e ON e.id = a.errand_staff_id LEFT JOIN orders o ON o.id = a.converted_order_id
      WHERE a.id = ?`,
    id
  );
}

export function getAppointmentDetail(ctx, id) {
  const row = loadAppointmentRow(ctx, id);
  if (!row) throw notFound('预约不存在');
  return decorateAppointment(row, loadItems(ctx, id));
}

// 权限：店长/前台可操作任意预约；美容师仅能看/操作自己名下的预约
function assertCanAccess(staff, appt, { write = false } = {}) {
  if (!staff) return;
  if (staff.role === 'owner' || staff.role === 'frontdesk') return;
  if (appt.groomer_id === staff.id) return;
  throw forbidden('只能操作自己名下的预约');
}

// ---- 校验服务项 ----
function buildItems(ctx, rawItems) {
  const list = arr(rawItems, { name: '预约服务', required: true, max: 20 });
  if (list.length === 0) throw validationError('请至少选择一个服务项目');
  const out = [];
  for (const raw of list) {
    const variantId = int(raw.variant_id !== undefined ? raw.variant_id : raw, { name: '服务规格', required: true, min: 1 });
    const variant = get(ctx, 'SELECT * FROM service_variants WHERE id = ?', variantId);
    if (!variant || !variant.active) throw conflict('所选服务规格不存在或已下架', 'ITEM_UNAVAILABLE');
    const svc = get(ctx, 'SELECT * FROM services WHERE id = ?', variant.service_id);
    if (!svc || !svc.active) throw conflict('所选服务已下架', 'ITEM_UNAVAILABLE');
    out.push({
      service_id: svc.id,
      variant_id: variant.id,
      service_name: svc.name,
      variant_name: variant.name,
      price_cents: Number(variant.price_cents),
      duration_minutes: Number(variant.duration_minutes),
      discount_eligible: svc.discount_eligible,
      commission_bp: svc.commission_bp,
    });
  }
  const duration = out.reduce((a, i) => a + i.duration_minutes, 0);
  const price = out.reduce((a, i) => a + i.price_cents, 0);
  return { items: out, duration, price };
}

function activeOverlaps(ctx, date, startMin, endMin, excludeId = null) {
  const params = [date];
  let sql = "SELECT * FROM appointments WHERE substr(start_at, 1, 10) = ? AND status IN ('pending','booked','arrived','in_service')";
  if (excludeId) {
    sql += ' AND id != ?';
    params.push(excludeId);
  }
  const rows = all(ctx, sql, ...params);
  return rows.filter((a) => {
    const s = hhmmToMinutes(a.start_at.slice(11, 16));
    const e = s + Number(a.duration_minutes);
    return s < endMin && e > startMin;
  });
}

// ---- 可预约时段 ----
export function getAvailability(ctx, params = {}, { forCustomer = false } = {}) {
  const date = dateStr(params.date, { name: '日期' });
  const rules = getRules(ctx);
  const step = rules.appointment_slot_minutes;
  let duration = 0;
  if (params.variant_ids) {
    const ids = String(params.variant_ids)
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
    for (const id of ids) {
      const v = get(ctx, 'SELECT duration_minutes FROM service_variants WHERE id = ? AND active = 1', id);
      if (v) duration += Number(v.duration_minutes);
    }
  }
  if (params.duration_minutes !== undefined && params.duration_minutes !== '') {
    duration = int(params.duration_minutes, { name: '服务时长', min: 5, max: 1440 });
  }
  if (duration <= 0) duration = step;
  duration = Math.ceil(duration / step) * step;

  const hours = businessHoursForDate(ctx, date);
  const info = dayInfo(ctx, date);
  const now = ctx.now();
  const today = ctx.today();
  if (hours.closed) {
    return { date, closed: true, closed_reason: hours.reason || '休息日', day_type: info.day_type, day_type_name: info.name, duration_minutes: duration, slots: [] };
  }
  const openMin = hhmmToMinutes(hours.open_time);
  const closeMin = hhmmToMinutes(hours.close_time);
  const lead = rules.appointment_lead_minutes;
  const groomerId = params.groomer_id ? int(params.groomer_id, { name: '美容师', min: 1 }) : null;
  const slots = [];
  for (let t = openMin; t + duration <= closeMin; t += step) {
    const time = minutesToHhmm(t);
    const datetime = `${date} ${time}`;
    const overlaps = activeOverlaps(ctx, date, t, t + duration);
    const busyAll = overlaps.length;
    const busyGroomer = groomerId ? overlaps.filter((a) => a.groomer_id === groomerId || a.groomer_id === null).length : 0;
    const minutesUntil = date > today ? Infinity : diffMinutes(now, datetime);
    const tooSoon = date <= today && minutesUntil < lead;
    const past = date <= today && minutesUntil < 0;
    if (forCustomer && (tooSoon || past)) continue;
    let hint = null;
    if (busyAll > 0) hint = '该时段预约较多，可能需要等待';
    slots.push({ time, datetime, busy_count: busyAll, groomer_busy_count: groomerId ? busyGroomer : null, hint, past: forCustomer ? false : past, too_soon: forCustomer ? false : tooSoon });
  }
  return {
    date,
    closed: false,
    open_time: hours.open_time,
    close_time: hours.close_time,
    day_type: info.day_type,
    day_type_name: info.name,
    slot_minutes: step,
    duration_minutes: duration,
    lead_minutes: lead,
    slots,
  };
}

// 校验新时间是否可用；forCustomer 时严格校验，staff 时返回 warnings 数组
function checkStart(ctx, date, startAt, duration, forCustomer, { excludeId = null } = {}) {
  const rules = getRules(ctx);
  const warnings = [];
  const fail = (msg, code = 'SLOT_UNAVAILABLE') => {
    if (forCustomer) throw conflict(msg, code);
    warnings.push(msg);
  };
  const hours = businessHoursForDate(ctx, date);
  if (hours.closed) {
    fail(`${date} 为${hours.reason || '休息日'}，不对外营业`, 'STORE_CLOSED');
    return { warnings };
  }
  const openMin = hhmmToMinutes(hours.open_time);
  const closeMin = hhmmToMinutes(hours.close_time);
  const startMin = hhmmToMinutes(startAt.slice(11, 16));
  if (startMin < openMin || startMin + duration > closeMin) {
    fail(`所选时间超出营业时间（${hours.open_time}–${hours.close_time}）`, 'OUTSIDE_BUSINESS_HOURS');
  }
  const step = rules.appointment_slot_minutes;
  if (forCustomer && (startMin - openMin) % step !== 0) {
    throw conflict('所选时间不在可预约时段内，请重新选择', 'SLOT_UNAVAILABLE');
  }
  const now = ctx.now();
  const today = ctx.today();
  if (date < today || (date === today && diffMinutes(now, startAt) < rules.appointment_lead_minutes)) {
    fail(`需要至少提前 ${rules.appointment_lead_minutes} 分钟预约`, 'TOO_SOON');
  }
  if (hours.closed) return { warnings };
  const overlaps = activeOverlaps(ctx, date, startMin, startMin + duration, excludeId);
  if (overlaps.length > 0) warnings.push('该时段已有预约，可能需要等待');
  return { warnings };
}

// 默认美容师：宠物默认优先，其次全局默认；对应员工已停用或不再可接单时忽略，不自动指派
export function resolveDefaultGroomer(ctx, petId) {
  const pet = petId ? get(ctx, 'SELECT default_groomer_id FROM pets WHERE id = ?', petId) : null;
  const rules = getRules(ctx);
  for (const gid of [pet && pet.default_groomer_id, rules.default_groomer_id]) {
    if (!gid) continue;
    const g = get(ctx, 'SELECT id, active, is_groomer FROM users WHERE id = ?', gid);
    if (g && g.active && g.is_groomer) return g.id;
  }
  return null;
}

// ---- 上门取送（需求 14） ----
export const ERRAND_STATUS_LABELS = {
  none: '无需上门',
  pending: '待上门',
  done: '已完成',
};

export function requireErrandStaff(ctx, staffId, label = '上门员工') {
  const sid = int(staffId, { name: label, required: true, min: 1 });
  const u = get(ctx, 'SELECT id, name, active FROM users WHERE id = ?', sid);
  if (!u || !u.active) throw validationError(`所选${label}不可用`);
  return u;
}

function parseErrand(ctx, custId, data, kind, { isCustomer = false, startAt = null } = {}) {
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
  if (isCustomer && at <= ctx.now().slice(0, 16)) throw validationError(`${label}时间需晚于当前时间`);
  if (startAt) {
    if (kind === 'pickup' && at > startAt.slice(0, 16)) throw validationError('上门接宠时间不能晚于预约开始时间');
    if (kind === 'dropoff' && at < startAt.slice(0, 16)) throw validationError('上门送宠时间不能早于预约开始时间');
  }
  return { at, address_id: addr.id, address_text: addressSnapshot(addr) };
}

// ============ 创建预约 ============
export function createAppointment(ctx, req, data = {}, { source = 'store', customerId = null } = {}) {
  const isCustomer = customerId !== null;
  const custId = isCustomer ? customerId : int(data.customer_id, { name: '客户', required: true, min: 1 });
  const petId = int(data.pet_id, { name: '宠物', required: true, min: 1 });
  requirePet(ctx, petId, custId);
  const built = buildItems(ctx, data.items);
  const startAt = dateTimeStr(data.start_at, { name: '预约时间' });
  const date = startAt.slice(0, 10);
  let groomerId = null;
  if (data.groomer_id !== undefined && data.groomer_id !== null && data.groomer_id !== '') {
    groomerId = int(data.groomer_id, { name: '美容师', min: 1 });
    const g = get(ctx, 'SELECT * FROM users WHERE id = ?', groomerId);
    if (!g || !g.active || !g.is_groomer) throw validationError('所选美容师不可用，请重新选择');
  } else if (data.groomer_id === undefined) {
    // 未传 groomer_id：自动带出默认美容师；显式传 null / 空表示「不指定」
    groomerId = resolveDefaultGroomer(ctx, petId);
  }
  const notes = optionalStr(data.notes, { name: '备注', max: 300 });
  const rules = getRules(ctx);
  const pickup = parseErrand(ctx, custId, data, 'pickup', { isCustomer, startAt });
  const dropoff = parseErrand(ctx, custId, data, 'dropoff', { isCustomer, startAt });
  const pickupFee = pickup ? Number(rules.pickup_fee_cents) || 0 : 0;
  const dropoffFee = dropoff ? Number(rules.dropoff_fee_cents) || 0 : 0;
  let errandStaffId = null;
  if (data.errand_staff_id !== undefined && data.errand_staff_id !== null && data.errand_staff_id !== '') {
    errandStaffId = requireErrandStaff(ctx, data.errand_staff_id).id;
  }
  const estimatedPrice = built.price + pickupFee + dropoffFee;
  const { warnings } = checkStart(ctx, date, startAt, built.duration, isCustomer);
  const status = groomerId ? 'booked' : 'pending';
  const errandParts = [];
  if (pickup) errandParts.push(`上门接宠 ${pickup.at.slice(11, 16)}（${pickup.address_text}）`);
  if (dropoff) errandParts.push(`上门送宠 ${dropoff.at.slice(11, 16)}（${dropoff.address_text}）`);
  const errandText = errandParts.length ? `；已选择${errandParts.join('、')}，费用已计入预估。` : '';

  const id = tx(ctx, () => {
    const now = ctx.now();
    const newId = insert(
      ctx,
      `INSERT INTO appointments(customer_id, pet_id, groomer_id, start_at, duration_minutes, estimated_price_cents, status, source, notes, created_by, created_at, updated_at,
         errand_staff_id, pickup_required, pickup_at, pickup_address_id, pickup_address_text, pickup_status, pickup_fee_cents,
         dropoff_required, dropoff_at, dropoff_address_id, dropoff_address_text, dropoff_status, dropoff_fee_cents)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      custId,
      petId,
      groomerId,
      startAt,
      built.duration,
      estimatedPrice,
      status,
      isCustomer ? 'pwa' : source,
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
    for (const it of built.items) {
      insert(
        ctx,
        `INSERT INTO appointment_items(appointment_id, service_id, variant_id, service_name, variant_name, price_cents, duration_minutes, discount_eligible, commission_bp)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        newId,
        it.service_id,
        it.variant_id,
        it.service_name,
        it.variant_name,
        it.price_cents,
        it.duration_minutes,
        it.discount_eligible,
        it.commission_bp
      );
    }
    audit(ctx, req, 'appointment.create', 'appointment', newId, { customer_id: custId, pet_id: petId, start_at: startAt, groomer_id: groomerId, status, source: isCustomer ? 'pwa' : source });
    if (isCustomer) {
      const gname = groomerId ? get(ctx, 'SELECT name FROM users WHERE id = ?', groomerId).name : null;
      const itemsText = built.items.map((i) => `${i.service_name}·${i.variant_name}`).join('、');
      if (status === 'booked') {
        notify(ctx, custId, {
          type: 'appointment',
          title: '预约成功',
          body: `已为您预约 ${startAt} 的「${itemsText}」，美容师：${gname}${errandText}请准时到店，如需取消或改期请提前联系门店。`,
          refType: 'appointment',
          refId: newId,
        });
      } else {
        notify(ctx, custId, {
          type: 'appointment',
          title: '预约已提交，待门店确认',
          body: `您已提交 ${startAt} 的「${itemsText}」预约申请${errandText}门店确认后会通知您，请留意消息。`,
          refType: 'appointment',
          refId: newId,
        });
      }
    }
    return newId;
  });
  const detail = getAppointmentDetail(ctx, id);
  if (warnings.length) detail.warnings = warnings;
  return isCustomer ? customerSafeAppointment(detail) : detail;
}

// ============ 状态流转 ============
const TRANSITIONS = {
  confirm: { from: ['pending'], to: 'booked' },
  arrived: { from: ['pending', 'booked'], to: 'arrived' },
  in_service: { from: ['arrived', 'booked'], to: 'in_service' },
  completed: { from: ['arrived', 'in_service'], to: 'completed' },
  cancel: { from: ['pending', 'booked', 'arrived', 'in_service'], to: 'cancelled' },
  no_show: { from: ['pending', 'booked', 'arrived'], to: 'no_show' },
};

export function updateAppointmentStatus(ctx, req, id, data = {}) {
  const appt = get(ctx, 'SELECT * FROM appointments WHERE id = ?', id);
  if (!appt) throw notFound('预约不存在');
  assertCanAccess(req.staff, appt, { write: true });
  const action = str(data.action, { name: '操作', required: true, max: 30 });
  const rule = TRANSITIONS[action];
  if (!rule) throw validationError('不支持的操作');
  if (!rule.from.includes(appt.status)) {
    throw conflict(`当前状态（${APPT_STATUS_LABELS[appt.status]}）不能执行该操作`, 'INVALID_STATUS');
  }
  tx(ctx, () => {
    const now = ctx.now();
    let newGroomerId = appt.groomer_id;
    if (action === 'confirm') {
      if (data.groomer_id !== undefined && data.groomer_id !== null && data.groomer_id !== '') {
        const gid = int(data.groomer_id, { name: '美容师', min: 1 });
        const g = get(ctx, 'SELECT * FROM users WHERE id = ?', gid);
        if (!g || !g.active || !g.is_groomer) throw validationError('所选美容师不可用');
        newGroomerId = gid;
      }
      if (!newGroomerId) newGroomerId = resolveDefaultGroomer(ctx, appt.pet_id);
      if (!newGroomerId) throw validationError('确认预约前请先分配美容师');
    }
    if (action === 'cancel') {
      const reason = optionalStr(data.cancel_reason, { name: '取消原因', max: 200 }) || '门店取消';
      run(ctx, "UPDATE appointments SET status = 'cancelled', cancel_reason = ?, cancelled_by = ?, groomer_id = ?, updated_at = ? WHERE id = ?", reason, `staff:${req.staff.name}`, newGroomerId, now, id);
    } else if (action === 'completed') {
      run(ctx, 'UPDATE appointments SET status = ?, groomer_id = ?, completed_at = COALESCE(completed_at, ?), updated_at = ? WHERE id = ?', rule.to, newGroomerId, now, now, id);
    } else {
      run(ctx, 'UPDATE appointments SET status = ?, groomer_id = ?, updated_at = ? WHERE id = ?', rule.to, newGroomerId, now, id);
    }
    audit(ctx, req, `appointment.${action}`, 'appointment', id, { from: appt.status, to: rule.to, groomer_id: newGroomerId, cancel_reason: action === 'cancel' ? data.cancel_reason || null : undefined });

    if (action === 'confirm') {
      const gname = newGroomerId ? get(ctx, 'SELECT name FROM users WHERE id = ?', newGroomerId).name : '';
      const pet = get(ctx, 'SELECT name FROM pets WHERE id = ?', appt.pet_id);
      notify(ctx, appt.customer_id, {
        type: 'appointment',
        title: '预约已确认',
        body: `您 ${appt.start_at} 的预约（宠物：${pet ? pet.name : ''}）已确认，美容师：${gname}。请准时到店。`,
        refType: 'appointment',
        refId: id,
      });
    } else if (action === 'cancel') {
      notify(ctx, appt.customer_id, {
        type: 'appointment',
        title: '预约已取消',
        body: `您 ${appt.start_at} 的预约已被门店取消。原因：${data.cancel_reason || '门店安排调整'}。给您带来不便敬请谅解。`,
        refType: 'appointment',
        refId: id,
      });
    } else if (action === 'no_show') {
      notify(ctx, appt.customer_id, {
        type: 'appointment',
        title: '预约已标记爽约',
        body: `您 ${appt.start_at} 的预约未按时到店，已记录为爽约。如有疑问请联系门店。`,
        refType: 'appointment',
        refId: id,
      });
    }
  });
  return getAppointmentDetail(ctx, id);
}

// ============ 改期 ============
export function rescheduleAppointment(ctx, req, id, data = {}, { customerId = null } = {}) {
  const appt = get(ctx, 'SELECT * FROM appointments WHERE id = ?', id);
  if (!appt) throw notFound('预约不存在');
  const isCustomer = customerId !== null;
  if (isCustomer) {
    if (appt.customer_id !== customerId) throw notFound('预约不存在');
  } else {
    assertCanAccess(req.staff, appt, { write: true });
  }
  if (!['pending', 'booked'].includes(appt.status)) {
    throw conflict(`当前状态（${APPT_STATUS_LABELS[appt.status]}）不能改期`, 'INVALID_STATUS');
  }
  const newStart = dateTimeStr(data.start_at, { name: '新预约时间' });
  const date = newStart.slice(0, 10);
  const rules = getRules(ctx);
  if (isCustomer) {
    const now = ctx.now();
    if (diffMinutes(now, appt.start_at) < rules.customer_cancel_hours * 60) {
      throw conflict(`距预约开始不足 ${rules.customer_cancel_hours} 小时，无法自助改期，请联系门店`, 'TOO_LATE');
    }
  }
  let newGroomerId = appt.groomer_id;
  if (!isCustomer && data.groomer_id !== undefined && data.groomer_id !== null && data.groomer_id !== '') {
    const gid = int(data.groomer_id, { name: '美容师', min: 1 });
    const g = get(ctx, 'SELECT * FROM users WHERE id = ?', gid);
    if (!g || !g.active || !g.is_groomer) throw validationError('所选美容师不可用');
    newGroomerId = gid;
  }
  const { warnings } = checkStart(ctx, date, newStart, Number(appt.duration_minutes), isCustomer, { excludeId: id });
  // 客户改期后回到待确认；店员改期保持原状态（若原为 pending 仍为 pending）
  const newStatus = isCustomer ? 'pending' : appt.status;

  // 取送信息：未传则保持不变；传了则按新预约时间重新校验
  let ePickup = { required: appt.pickup_required, at: appt.pickup_at, address_id: appt.pickup_address_id, address_text: appt.pickup_address_text, fee: appt.pickup_fee_cents };
  let eDropoff = { required: appt.dropoff_required, at: appt.dropoff_at, address_id: appt.dropoff_address_id, address_text: appt.dropoff_address_text, fee: appt.dropoff_fee_cents };
  let priceDelta = 0;
  if (data.pickup !== undefined) {
    const p = parseErrand(ctx, appt.customer_id, data, 'pickup', { isCustomer, startAt: newStart });
    const fee = p ? Number(rules.pickup_fee_cents) || 0 : 0;
    priceDelta += fee - Number(appt.pickup_fee_cents || 0);
    ePickup = p ? { required: 1, at: p.at, address_id: p.address_id, address_text: p.address_text, fee } : { required: 0, at: null, address_id: null, address_text: null, fee: 0 };
  }
  if (data.dropoff !== undefined) {
    const d = parseErrand(ctx, appt.customer_id, data, 'dropoff', { isCustomer, startAt: newStart });
    const fee = d ? Number(rules.dropoff_fee_cents) || 0 : 0;
    priceDelta += fee - Number(appt.dropoff_fee_cents || 0);
    eDropoff = d ? { required: 1, at: d.at, address_id: d.address_id, address_text: d.address_text, fee } : { required: 0, at: null, address_id: null, address_text: null, fee: 0 };
  }
  let errandStaffId = appt.errand_staff_id;
  if (data.errand_staff_id !== undefined) {
    errandStaffId = data.errand_staff_id === null || data.errand_staff_id === '' ? null : requireErrandStaff(ctx, data.errand_staff_id).id;
  }

  tx(ctx, () => {
    const now = ctx.now();
    run(
      ctx,
      `UPDATE appointments SET start_at = ?, groomer_id = ?, status = ?, updated_at = ?,
         errand_staff_id = ?, pickup_required = ?, pickup_at = ?, pickup_address_id = ?, pickup_address_text = ?, pickup_status = ?, pickup_fee_cents = ?,
         dropoff_required = ?, dropoff_at = ?, dropoff_address_id = ?, dropoff_address_text = ?, dropoff_status = ?, dropoff_fee_cents = ?,
         estimated_price_cents = estimated_price_cents + ?
       WHERE id = ?`,
      newStart, newGroomerId, newStatus, now,
      errandStaffId,
      ePickup.required ? 1 : 0, ePickup.at, ePickup.address_id, ePickup.address_text, ePickup.required ? (appt.pickup_required ? appt.pickup_status : 'pending') : 'none', ePickup.fee,
      eDropoff.required ? 1 : 0, eDropoff.at, eDropoff.address_id, eDropoff.address_text, eDropoff.required ? (appt.dropoff_required ? appt.dropoff_status : 'pending') : 'none', eDropoff.fee,
      priceDelta,
      id
    );
    audit(ctx, req, 'appointment.reschedule', 'appointment', id, { from: appt.start_at, to: newStart, status: newStatus, by: isCustomer ? 'customer' : 'staff' });
    if (isCustomer) {
      notify(ctx, appt.customer_id, {
        type: 'appointment',
        title: '改期申请已提交',
        body: `您的预约已改期至 ${newStart}，状态回到“待确认”，门店确认后会通知您。`,
        refType: 'appointment',
        refId: id,
      });
    } else {
      notify(ctx, appt.customer_id, {
        type: 'appointment',
        title: '预约时间已变更',
        body: `门店已将您的预约时间由 ${appt.start_at} 调整为 ${newStart}。`,
        refType: 'appointment',
        refId: id,
      });
    }
  });
  const detail = getAppointmentDetail(ctx, id);
  if (warnings.length) detail.warnings = warnings;
  return isCustomer ? customerSafeAppointment(detail) : detail;
}

// ============ 取消 ============
export function cancelAppointmentByCustomer(ctx, req, id, data = {}) {
  const appt = get(ctx, 'SELECT * FROM appointments WHERE id = ?', id);
  if (!appt || appt.customer_id !== req.customer.id) throw notFound('预约不存在');
  if (!['pending', 'booked'].includes(appt.status)) throw conflict('当前状态的预约不能取消', 'INVALID_STATUS');
  const rules = getRules(ctx);
  const now = ctx.now();
  if (diffMinutes(now, appt.start_at) < rules.customer_cancel_hours * 60) {
    throw conflict(`距预约开始不足 ${rules.customer_cancel_hours} 小时，无法自助取消，请联系门店`, 'TOO_LATE');
  }
  const reason = optionalStr(data.reason, { name: '取消原因', max: 200 }) || '客户取消';
  tx(ctx, () => {
    run(ctx, "UPDATE appointments SET status = 'cancelled', cancel_reason = ?, cancelled_by = 'customer', updated_at = ? WHERE id = ?", reason, ctx.now(), id);
    audit(ctx, req, 'appointment.cancel', 'appointment', id, { by: 'customer', reason });
  });
  return customerSafeAppointment(getAppointmentDetail(ctx, id));
}

// ============ 列表 ============
export function listAppointments(ctx, params = {}, { staff = null } = {}) {
  const where = [];
  const args = [];
  if (params.date) {
    where.push('substr(a.start_at, 1, 10) = ?');
    args.push(dateStr(params.date, { name: '日期' }));
  }
  if (params.from) {
    where.push('a.start_at >= ?');
    args.push(`${params.from} 00:00`);
  }
  if (params.to) {
    where.push('a.start_at <= ?');
    args.push(`${params.to} 23:59`);
  }
  if (params.status) {
    const list = String(params.status).split(',').filter(Boolean);
    if (list.length) {
      where.push(`a.status IN (${list.map(() => '?').join(',')})`);
      args.push(...list);
    }
  }
  if (params.groomer_id) {
    where.push('a.groomer_id = ?');
    args.push(int(params.groomer_id, { name: '美容师', min: 1 }));
  }
  if (staff && staff.role === 'groomer') {
    where.push('a.groomer_id = ?');
    args.push(staff.id);
  }
  if (params.customer_id) {
    where.push('a.customer_id = ?');
    args.push(int(params.customer_id, { name: '客户', min: 1 }));
  }
  if (params.q) {
    where.push('(c.name LIKE ? OR c.phone LIKE ? OR p.name LIKE ?)');
    const like = `%${params.q}%`;
    args.push(like, like, like);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = all(
    ctx,
    `SELECT a.*, c.name AS customer_name, c.phone AS customer_phone, p.name AS pet_name, p.species AS pet_species, p.breed AS pet_breed,
            u.name AS groomer_name, e.name AS errand_staff_name, o.order_no AS converted_order_no
       FROM appointments a JOIN customers c ON c.id = a.customer_id JOIN pets p ON p.id = a.pet_id
       LEFT JOIN users u ON u.id = a.groomer_id LEFT JOIN users e ON e.id = a.errand_staff_id LEFT JOIN orders o ON o.id = a.converted_order_id
       ${clause} ORDER BY a.start_at ASC, a.id ASC LIMIT 300`,
    ...args
  );
  const withItems = rows.map((a) => decorateAppointment(a, loadItems(ctx, a.id)));
  return withItems;
}

export function listCustomerAppointments(ctx, customerId) {
  const rows = all(
    ctx,
    `SELECT a.*, p.name AS pet_name, p.species AS pet_species, u.name AS groomer_name, e.name AS errand_staff_name, o.order_no AS converted_order_no
       FROM appointments a JOIN pets p ON p.id = a.pet_id LEFT JOIN users u ON u.id = a.groomer_id LEFT JOIN users e ON e.id = a.errand_staff_id LEFT JOIN orders o ON o.id = a.converted_order_id
      WHERE a.customer_id = ? ORDER BY a.start_at DESC, a.id DESC LIMIT 100`,
    customerId
  );
  return rows.map((a) => customerSafeAppointment(decorateAppointment(a, loadItems(ctx, a.id))));
}

export function getCustomerAppointmentDetail(ctx, customerId, id) {
  const a = getAppointmentDetail(ctx, id);
  if (a.customer_id !== customerId) throw notFound('预约不存在');
  return customerSafeAppointment(a);
}

// 美容师 App：按日期查看自己的预约
export function listGroomerDayAppointments(ctx, staffId, date) {
  const d = dateStr(date, { name: '日期', required: false }) || ctx.today();
  const rows = all(
    ctx,
    `SELECT a.*, c.name AS customer_name, c.phone AS customer_phone, p.name AS pet_name, p.species AS pet_species, p.breed AS pet_breed, u.name AS groomer_name, e.name AS errand_staff_name
       FROM appointments a JOIN customers c ON c.id = a.customer_id JOIN pets p ON p.id = a.pet_id LEFT JOIN users u ON u.id = a.groomer_id LEFT JOIN users e ON e.id = a.errand_staff_id
      WHERE a.groomer_id = ? AND substr(a.start_at, 1, 10) = ? ORDER BY a.start_at ASC, a.id ASC`,
    staffId,
    d
  );
  return rows.map((a) => decorateAppointment(a, loadItems(ctx, a.id)));
}

// ============ 定时提醒 ============
export function runAppointmentReminders(ctx) {
  const rules = getRules(ctx);
  if (!rules.appointment_reminders_enabled) return { created: 0 };
  const now = ctx.now();
  const today = ctx.today();
  const tomorrow = addDays(today, 1);
  let created = 0;

  const baseSql = `SELECT a.*, p.name AS pet_name, u.name AS groomer_name,
      (SELECT GROUP_CONCAT(ai.service_name || '·' || ai.variant_name, '、') FROM appointment_items ai WHERE ai.appointment_id = a.id) AS items_text
    FROM appointments a JOIN pets p ON p.id = a.pet_id LEFT JOIN users u ON u.id = a.groomer_id`;

  // 前一天 18:00 以后提醒次日预约
  if (timeOf(now) >= '18:00') {
    const rows = all(ctx, `${baseSql} WHERE a.status IN ('pending','booked') AND substr(a.start_at, 1, 10) = ?`, tomorrow);
    for (const a of rows) {
      const id = notify(ctx, a.customer_id, {
        type: 'appointment_reminder',
        title: '预约提醒：明天',
        body: `您预约了明天 ${timeOf(a.start_at)} 的「${a.items_text || '洗护服务'}」，宠物「${a.pet_name}」，美容师：${a.groomer_name || '到店安排'}，请准时到店。`,
        refType: 'appointment',
        refId: a.id,
        dedupeKey: `appt-remind-day:${a.id}:${a.start_at}`,
      });
      if (id) created += 1;
    }
  }

  // 提前 2 小时提醒（未来 2 小时内开始且尚未开始）
  const rows2 = all(ctx, `${baseSql} WHERE a.status IN ('pending','booked') AND a.start_at > ? AND a.start_at <= ?`, now.slice(0, 16), addMinutes(now, 120).slice(0, 16));
  for (const a of rows2) {
    const id = notify(ctx, a.customer_id, {
      type: 'appointment_reminder',
      title: '预约提醒：即将开始',
      body: `您预约的「${a.items_text || '洗护服务'}」将于 ${timeOf(a.start_at)} 开始（约 2 小时后），宠物「${a.pet_name}」，请安排好时间准时到店。`,
      refType: 'appointment',
      refId: a.id,
      dedupeKey: `appt-remind-2h:${a.id}:${a.start_at}`,
    });
    if (id) created += 1;
  }
  return { created };
}

export { startOfDay, endOfDay, addDays, getStore, isValidDate, nowStr, dateOf };
