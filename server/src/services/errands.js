import { all, get, run, tx } from '../db/db.js';
import { conflict, forbidden, notFound, validationError } from '../lib/errors.js';
import { oneOf, int } from '../lib/validate.js';
import { audit } from './audit.js';
import { notify } from './notifications.js';

export const ERRAND_KIND_LABELS = {
  pickup: '上门接宠',
  dropoff: '上门送宠',
  delivery: '商品配送',
};

export const ERRAND_SOURCE_LABELS = {
  appointment: '预约',
  boarding: '寄养',
  goods: '商品订单',
};

function sourceKinds(source) {
  oneOf(source, ['appointment', 'boarding', 'goods'], { name: '任务来源' });
  return source === 'goods' ? ['delivery'] : ['pickup', 'dropoff'];
}

function assertKindForSource(source, kind) {
  const kinds = sourceKinds(source);
  oneOf(kind, kinds, { name: '任务类型' });
  return kind;
}

function taskId(source, id, kind) {
  return `${source}:${id}:${kind}`;
}

function buildAppointmentTasks(ctx) {
  const rows = all(
    ctx,
    `SELECT a.*, c.name AS customer_name, c.phone AS customer_phone, p.name AS pet_name, e.name AS errand_staff_name
       FROM appointments a JOIN customers c ON c.id = a.customer_id JOIN pets p ON p.id = a.pet_id
       LEFT JOIN users e ON e.id = a.errand_staff_id
      WHERE a.status NOT IN ('cancelled','no_show') AND (a.pickup_required = 1 OR a.dropoff_required = 1)`
  );
  const out = [];
  for (const a of rows) {
    for (const kind of ['pickup', 'dropoff']) {
      if (!a[`${kind}_required`] || a[`${kind}_status`] === 'none') continue;
      out.push({
        id: taskId('appointment', a.id, kind),
        source: 'appointment',
        source_label: ERRAND_SOURCE_LABELS.appointment,
        kind,
        kind_label: ERRAND_KIND_LABELS[kind],
        ref_id: a.id,
        ref_no: null,
        customer_id: a.customer_id,
        customer_name: a.customer_name,
        customer_phone: a.customer_phone,
        pet_id: a.pet_id,
        pet_name: a.pet_name,
        at: a[`${kind}_at`],
        address_text: a[`${kind}_address_text`],
        fee_cents: Number(a[`${kind}_fee_cents`] || 0),
        status: a[`${kind}_status`],
        done_at: a[`${kind}_done_at`] || null,
        errand_staff_id: a.errand_staff_id,
        errand_staff_name: a.errand_staff_name || null,
        ref_status: a.status,
        extra: `预约服务时间 ${a.start_at.slice(5, 16)}`,
      });
    }
  }
  return out;
}

function buildBoardingTasks(ctx) {
  const rows = all(
    ctx,
    `SELECT b.*, c.name AS customer_name, c.phone AS customer_phone, p.name AS pet_name, e.name AS errand_staff_name
       FROM boardings b JOIN customers c ON c.id = b.customer_id JOIN pets p ON p.id = b.pet_id
       LEFT JOIN users e ON e.id = b.errand_staff_id
      WHERE b.boarding_type = 'store' AND b.status != 'cancelled' AND (b.pickup_required = 1 OR b.dropoff_required = 1)`
  );
  const out = [];
  for (const b of rows) {
    for (const kind of ['pickup', 'dropoff']) {
      if (!b[`${kind}_required`] || b[`${kind}_status`] === 'none') continue;
      out.push({
        id: taskId('boarding', b.id, kind),
        source: 'boarding',
        source_label: ERRAND_SOURCE_LABELS.boarding,
        kind,
        kind_label: ERRAND_KIND_LABELS[kind],
        ref_id: b.id,
        ref_no: b.boarding_no,
        customer_id: b.customer_id,
        customer_name: b.customer_name,
        customer_phone: b.customer_phone,
        pet_id: b.pet_id,
        pet_name: b.pet_name,
        at: b[`${kind}_at`],
        address_text: b[`${kind}_address_text`],
        fee_cents: Number(b[`${kind}_fee_cents`] || 0),
        status: b[`${kind}_status`],
        done_at: b[`${kind}_done_at`] || null,
        errand_staff_id: b.errand_staff_id,
        errand_staff_name: b.errand_staff_name || null,
        ref_status: b.status,
        extra: `寄养 ${b.checkin_date} 至 ${b.expected_checkout_date}`,
      });
    }
  }
  return out;
}

function buildGoodsTasks(ctx) {
  const rows = all(
    ctx,
    `SELECT g.*, c.name AS customer_name, c.phone AS customer_phone, e.name AS errand_staff_name,
            (SELECT GROUP_CONCAT(i.name || '×' || i.qty, '，') FROM goods_order_items i WHERE i.goods_order_id = g.id) AS items_summary
       FROM goods_orders g JOIN customers c ON c.id = g.customer_id LEFT JOIN users e ON e.id = g.errand_staff_id
      WHERE g.delivery_type = 'delivery' AND g.status = 'paid' AND g.delivery_status IN ('pending','done')`
  );
  return rows.map((g) => ({
    id: taskId('goods', g.id, 'delivery'),
    source: 'goods',
    source_label: ERRAND_SOURCE_LABELS.goods,
    kind: 'delivery',
    kind_label: ERRAND_KIND_LABELS.delivery,
    ref_id: g.id,
    ref_no: g.order_no,
    customer_id: g.customer_id,
    customer_name: g.customer_name,
    customer_phone: g.customer_phone,
    pet_id: g.pet_id,
    pet_name: g.pet_name || null,
    at: g.delivery_at,
    address_text: g.address_text,
    fee_cents: Number(g.delivery_fee_cents || 0),
    status: g.delivery_status,
    done_at: g.delivery_done_at || null,
    errand_staff_id: g.errand_staff_id,
    errand_staff_name: g.errand_staff_name || null,
    ref_status: g.status,
    extra: g.items_summary ? `商品：${g.items_summary}` : '商品配送',
  }));
}

// 聚合取送/配送任务；美容师仅看分配给自己的任务，老板/前台看全部
export function listErrands(ctx, params = {}, staff = null) {
  let tasks = [...buildAppointmentTasks(ctx), ...buildBoardingTasks(ctx), ...buildGoodsTasks(ctx)];
  if (params.source && params.source !== 'all') {
    const src = oneOf(params.source, ['appointment', 'boarding', 'goods'], { name: '任务来源' });
    tasks = tasks.filter((t) => t.source === src);
  }
  if (params.kind && params.kind !== 'all') {
    const k = oneOf(params.kind, ['pickup', 'dropoff', 'delivery'], { name: '任务类型' });
    tasks = tasks.filter((t) => t.kind === k);
  }
  if (params.status && params.status !== 'all') {
    const s = oneOf(params.status, ['pending', 'done'], { name: '任务状态' });
    tasks = tasks.filter((t) => t.status === s);
  }
  if (params.date) {
    tasks = tasks.filter((t) => (t.at || '').slice(0, 10) === String(params.date));
  }
  if (params.staff_id) {
    const sid = int(params.staff_id, { name: '上门员工', min: 1 });
    tasks = tasks.filter((t) => t.errand_staff_id === sid);
  }
  if (staff && staff.role === 'groomer') tasks = tasks.filter((t) => t.errand_staff_id === staff.id);
  tasks.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
    if (a.status === 'pending') return String(a.at || '').localeCompare(String(b.at || '')) || a.id.localeCompare(b.id);
    return String(b.done_at || '').localeCompare(String(a.done_at || ''));
  });
  return tasks;
}

function loadErrandSource(ctx, source, refId, kind) {
  assertKindForSource(source, kind);
  const id = int(refId, { name: '任务编号', required: true, min: 1 });
  if (source === 'appointment') {
    const row = get(
      ctx,
      `SELECT a.*, c.name AS customer_name, p.name AS pet_name FROM appointments a
         JOIN customers c ON c.id = a.customer_id JOIN pets p ON p.id = a.pet_id WHERE a.id = ?`,
      id
    );
    if (!row) throw notFound('预约不存在');
    if (['cancelled', 'no_show'].includes(row.status)) throw conflict('该预约已取消，无需上门', 'INVALID_STATUS');
    if (!row[`${kind}_required`] || row[`${kind}_status`] === 'none') throw validationError('该预约未选择对应上门服务');
    return { id, source, kind, row, table: 'appointments', statusCol: `${kind}_status`, doneCol: `${kind}_done_at`, refNo: `预约 ${row.start_at.slice(5, 16)}` };
  }
  if (source === 'boarding') {
    const row = get(
      ctx,
      `SELECT b.*, c.name AS customer_name, p.name AS pet_name FROM boardings b
         JOIN customers c ON c.id = b.customer_id JOIN pets p ON p.id = b.pet_id WHERE b.id = ?`,
      id
    );
    if (!row) throw notFound('寄养单不存在');
    if (row.status === 'cancelled') throw conflict('该寄养单已取消，无需上门', 'INVALID_STATUS');
    if (row.boarding_type === 'home') throw validationError('上门寄养不包含取送任务');
    if (!row[`${kind}_required`] || row[`${kind}_status`] === 'none') throw validationError('该寄养单未选择对应上门服务');
    return { id, source, kind, row, table: 'boardings', statusCol: `${kind}_status`, doneCol: `${kind}_done_at`, refNo: row.boarding_no };
  }
  const row = get(
    ctx,
    `SELECT g.*, c.name AS customer_name FROM goods_orders g JOIN customers c ON c.id = g.customer_id WHERE g.id = ?`,
    id
  );
  if (!row) throw notFound('商品订单不存在');
  if (row.status !== 'paid') throw conflict('商品订单尚未付款或已取消，无法配送', 'INVALID_STATUS');
  if (row.delivery_type !== 'delivery') throw validationError('该商品订单为到店自提，无需配送');
  return { id, source, kind, row, table: 'goods_orders', statusCol: 'delivery_status', doneCol: 'delivery_done_at', refNo: row.order_no };
}

function doneMessage(source, kind, row) {
  const pet = row.pet_name ? `「${row.pet_name}」` : '';
  if (source === 'appointment') {
    if (kind === 'pickup') return { title: '已上门接宠', body: `已从您处接到宠物${pet}，将按时到店提供服务。` };
    return { title: '已上门送宠', body: `已将宠物${pet}送回家（${row.dropoff_address_text || ''}），感谢您的信任！` };
  }
  if (source === 'boarding') {
    if (kind === 'pickup') return { title: '已上门接宠', body: `已从您处接到宠物${pet}，正在前往门店办理寄养。` };
    return { title: '已上门送宠', body: `已将宠物${pet}送回您家（${row.dropoff_address_text || ''}），寄养服务已完成。` };
  }
  return { title: '商品已送达', body: `您的商品订单 ${row.order_no} 已送达（${row.address_text || ''}），感谢惠顾！` };
}

// 完成上门任务：美容师须为被指派员工；老板/前台可操作任一任务
export function completeErrand(ctx, req, source, refId, kind) {
  const t = loadErrandSource(ctx, source, refId, kind);
  const staff = req && req.staff ? req.staff : null;
  if (!staff) throw forbidden('仅员工可操作上门任务');
  if (staff.role === 'groomer' && t.row.errand_staff_id !== staff.id) {
    throw forbidden('只能完成分配给自己的上门任务');
  }
  const curStatus = t.row[t.statusCol];
  if (curStatus === 'done') {
    return { ok: true, already_done: true, source, ref_id: t.id, kind, done_at: t.row[t.doneCol] || null };
  }
  if (curStatus !== 'pending') throw conflict('该任务当前状态不能完成', 'INVALID_STATUS');
  const now = ctx.now();
  tx(ctx, () => {
    run(ctx, `UPDATE ${t.table} SET ${t.statusCol} = 'done', ${t.doneCol} = ?, updated_at = ? WHERE id = ?`, now, now, t.id);
    audit(ctx, req, 'errand.complete', 'errand', t.id, { source, kind, ref_no: t.refNo, by: staff.id });
    const msg = doneMessage(t.source, t.kind, t.row);
    notify(ctx, t.row.customer_id, { type: 'errand', title: msg.title, body: msg.body, refType: source, refId: t.id });
  });
  return { ok: true, source, ref_id: t.id, kind, done_at: now };
}

// 指派/改派上门员工（老板/前台）：staff_id 传 null/空 表示取消指派
export function assignErrand(ctx, req, source, refId, kind, data = {}) {
  const t = loadErrandSource(ctx, source, refId, kind);
  let staffId = null;
  let staffName = null;
  if (data.staff_id !== undefined && data.staff_id !== null && data.staff_id !== '') {
    staffId = int(data.staff_id, { name: '上门员工', required: true, min: 1 });
    const u = get(ctx, 'SELECT id, name, active FROM users WHERE id = ?', staffId);
    if (!u || !u.active) throw validationError('所选上门员工不可用');
    staffName = u.name;
  }
  tx(ctx, () => {
    run(ctx, `UPDATE ${t.table} SET errand_staff_id = ?, updated_at = ? WHERE id = ?`, staffId, ctx.now(), t.id);
    audit(ctx, req, 'errand.assign', 'errand', t.id, { source, kind, ref_no: t.refNo, staff_id: staffId, staff_name: staffName });
  });
  return { ok: true, source, ref_id: t.id, kind, errand_staff_id: staffId, errand_staff_name: staffName };
}
