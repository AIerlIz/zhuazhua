import { all, get, run, insert, tx } from '../db/db.js';
import { conflict, forbidden, notFound, validationError } from '../lib/errors.js';
import { optionalStr, flag } from '../lib/validate.js';
import { readPhoto, readMediaFile, deletePhotoFile } from '../lib/images.js';
import { readCareInput, saveCareMedia, discardCareMedia, MAX_CARE_PHOTOS } from './careMedia.js';
import { audit } from './audit.js';
import { notify } from './notifications.js';

const ALLOWED_APPT_STATUSES = ['in_service', 'completed'];

function isManager(staff) {
  return Boolean(staff && (staff.role === 'owner' || staff.role === 'frontdesk'));
}

function assertApptStaff(staff, appt, { write = false } = {}) {
  if (isManager(staff)) return;
  if (staff && staff.role === 'groomer' && appt.groomer_id === staff.id) return;
  throw forbidden(write ? '只能填写分配给自己的预约的洗护记录' : '只能查看自己名下预约的洗护记录');
}

function assertOrderStaff(staff, write = false) {
  if (isManager(staff)) return;
  throw forbidden(write ? '美容师只能填写分配给自己的预约的洗护记录' : '只能查看自己名下预约的洗护记录');
}

export function decorateGroomingRecord(ctx, record) {
  if (!record) return null;
  const photos = all(ctx, 'SELECT id FROM grooming_record_photos WHERE record_id = ? ORDER BY sort_order, id', record.id).map((r) => r.id);
  const videos = all(ctx, 'SELECT id, mime, size_bytes FROM grooming_record_videos WHERE record_id = ? ORDER BY sort_order, id', record.id).map((v) => ({
    id: v.id,
    mime: v.mime,
    size_bytes: v.size_bytes,
  }));
  return {
    ...record,
    visible_to_customer: Boolean(record.visible_to_customer),
    photo_ids: photos,
    video_ids: videos.map((v) => v.id),
    videos,
  };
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

function mediaCounts(input) {
  return {
    photos: input.photoBuffers.length + input.jsonPhotos.length,
    videos: input.videoBuffers.length + input.jsonVideos.length,
  };
}

function saveRecord(ctx, req, target, input) {
  const body = input.data || {};
  const existing = target.appointment_id
    ? get(ctx, 'SELECT * FROM grooming_records WHERE appointment_id = ?', target.appointment_id)
    : get(ctx, 'SELECT * FROM grooming_records WHERE order_item_id = ?', target.order_item_id);
  // 未提交的字段保留原值（局部修改/仅追加媒体时不丢失已有内容）
  const fieldValue = (key, name, max) => {
    if (!Object.prototype.hasOwnProperty.call(body, key)) return existing ? existing[key] : null;
    return optionalStr(body[key], { name, max });
  };
  const fields = {
    coat_skin: fieldValue('coat_skin', '毛况/皮肤', 500),
    style: fieldValue('style', '造型/剪毛', 500),
    advice_feedback: fieldValue('advice_feedback', '下次建议/客户反馈', 500),
    notes: fieldValue('notes', '备注', 1000),
  };
  const existingPhotoCount = existing ? get(ctx, 'SELECT COUNT(*) AS c FROM grooming_record_photos WHERE record_id = ?', existing.id).c : 0;
  const existingVideoCount = existing ? get(ctx, 'SELECT COUNT(*) AS c FROM grooming_record_videos WHERE record_id = ?', existing.id).c : 0;
  const counts = mediaCounts(input);
  if (existingPhotoCount + counts.photos > MAX_CARE_PHOTOS) {
    throw validationError(`每条洗护记录最多上传 ${MAX_CARE_PHOTOS} 张照片`);
  }
  const hasAnyField = Boolean(fields.coat_skin || fields.style || fields.advice_feedback || fields.notes);
  if (!existing && !hasAnyField && counts.photos === 0 && counts.videos === 0) {
    throw validationError('请至少填写一项洗护内容或上传照片/视频');
  }
  const visible = body.visible_to_customer === undefined ? (existing ? existing.visible_to_customer : 1) : flag(body.visible_to_customer, 1);
  const media = saveCareMedia(ctx, input, 'grooming', existingPhotoCount);
  const staffId = req && req.staff ? req.staff.id : null;
  try {
    const recordId = tx(ctx, () => {
      const now = ctx.now();
      let id;
      if (existing) {
        id = existing.id;
        run(
          ctx,
          `UPDATE grooming_records SET coat_skin = ?, style = ?, advice_feedback = ?, notes = ?, visible_to_customer = ?,
             order_id = COALESCE(order_id, ?), updated_by = ?, updated_at = ? WHERE id = ?`,
          fields.coat_skin,
          fields.style,
          fields.advice_feedback,
          fields.notes,
          visible,
          target.order_id || null,
          staffId,
          now,
          id
        );
      } else {
        id = insert(
          ctx,
          `INSERT INTO grooming_records(customer_id, pet_id, appointment_id, order_id, order_item_id, coat_skin, style, advice_feedback, notes, visible_to_customer, created_by, updated_by, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          target.customer_id,
          target.pet_id,
          target.appointment_id || null,
          target.order_id || null,
          target.order_item_id || null,
          fields.coat_skin,
          fields.style,
          fields.advice_feedback,
          fields.notes,
          visible,
          staffId,
          staffId,
          now,
          now
        );
      }
      media.savedPhotos.forEach((rel, i) => {
        insert(ctx, 'INSERT INTO grooming_record_photos(record_id, file_path, sort_order, created_at) VALUES (?,?,?,?)', id, rel, existingPhotoCount + i, now);
      });
      media.savedVideos.forEach((v, i) => {
        insert(
          ctx,
          'INSERT INTO grooming_record_videos(record_id, file_path, mime, size_bytes, sort_order, created_at) VALUES (?,?,?,?,?,?)',
          id,
          v.rel,
          v.mime,
          v.size_bytes,
          existingVideoCount + i,
          now
        );
      });
      audit(ctx, req, existing ? 'grooming.record_update' : 'grooming.record_create', 'grooming_record', id, {
        customer_id: target.customer_id,
        pet_id: target.pet_id,
        appointment_id: target.appointment_id || null,
        order_id: target.order_id || null,
        order_item_id: target.order_item_id || null,
        visible: Boolean(visible),
        photos: media.savedPhotos.length,
        videos: media.savedVideos.length,
      });
      if (visible) {
        const pet = get(ctx, 'SELECT name FROM pets WHERE id = ?', target.pet_id);
        const parts = [];
        if (fields.coat_skin) parts.push(`毛况/皮肤：${fields.coat_skin}`);
        if (fields.style) parts.push(`造型/剪毛：${fields.style}`);
        if (fields.advice_feedback) parts.push(`建议/反馈：${fields.advice_feedback}`);
        if (fields.notes) parts.push(`备注：${fields.notes}`);
        const mediaText = `${media.savedPhotos.length ? `，含 ${media.savedPhotos.length} 张照片` : ''}${media.savedVideos.length ? `${media.savedPhotos.length ? '' : '，'}含 ${media.savedVideos.length} 个视频` : ''}`;
        const fieldsText = parts.length ? '：' + parts.join('；') : '';
        notify(ctx, target.customer_id, {
          type: 'grooming_record',
          title: '洗护记录更新',
          body: `宠物「${pet ? pet.name : ''}」的洗护记录已更新${fieldsText}${mediaText}。可在「我的预约」或消费记录中查看。`,
          refType: target.notifyRefType,
          refId: target.notifyRefId,
        });
      }
      return id;
    });
    return get(ctx, 'SELECT * FROM grooming_records WHERE id = ?', recordId);
  } catch (err) {
    discardCareMedia(ctx, media);
    throw err;
  }
}

export function listAppointmentGroomingRecord(ctx, req, appointmentId) {
  const appt = get(ctx, 'SELECT * FROM appointments WHERE id = ?', appointmentId);
  if (!appt) throw notFound('预约不存在');
  assertApptStaff(req.staff, appt);
  const record = get(ctx, 'SELECT * FROM grooming_records WHERE appointment_id = ?', appointmentId);
  return { appointment_id: appointmentId, record: decorateGroomingRecord(ctx, record) };
}

export function saveAppointmentGroomingRecord(ctx, req, appointmentId, data) {
  const appt = get(ctx, 'SELECT * FROM appointments WHERE id = ?', appointmentId);
  if (!appt) throw notFound('预约不存在');
  assertApptStaff(req.staff, appt, { write: true });
  if (!ALLOWED_APPT_STATUSES.includes(appt.status)) {
    throw conflict('预约尚未开始服务或已取消，暂不能填写洗护记录', 'INVALID_STATUS');
  }
  const input = data !== undefined ? inputFromData(data) : readCareInput(req);
  const record = saveRecord(
    ctx,
    req,
    {
      appointment_id: appt.id,
      order_id: appt.converted_order_id || null,
      customer_id: appt.customer_id,
      pet_id: appt.pet_id,
      notifyRefType: 'appointment',
      notifyRefId: appt.id,
    },
    input
  );
  return { appointment_id: appointmentId, record: decorateGroomingRecord(ctx, record) };
}

export function listOrderGroomingRecords(ctx, req, orderId) {
  assertOrderStaff(req.staff, false);
  const order = get(ctx, 'SELECT * FROM orders WHERE id = ?', orderId);
  if (!order) throw notFound('订单不存在');
  const appt = order.appointment_id ? get(ctx, 'SELECT * FROM appointments WHERE id = ?', order.appointment_id) : null;
  const items = all(
    ctx,
    `SELECT i.id, i.name, i.spec, i.qty, i.pet_id, i.commission_user_id, p.name AS pet_name
       FROM order_items i LEFT JOIN pets p ON p.id = i.pet_id
      WHERE i.order_id = ? AND i.item_type = 'service' ORDER BY i.id`,
    orderId
  );
  const apptPet = appt ? get(ctx, 'SELECT name FROM pets WHERE id = ?', appt.pet_id) : null;
  const rows = items.map((it) => {
    const petId = it.pet_id || (appt ? appt.pet_id : null);
    let rec = null;
    if (order.appointment_id) {
      rec = get(ctx, 'SELECT * FROM grooming_records WHERE appointment_id = ?', order.appointment_id);
    } else {
      rec = get(ctx, 'SELECT * FROM grooming_records WHERE order_item_id = ?', it.id);
    }
    return {
      order_item_id: it.id,
      name: it.name,
      spec: it.spec,
      qty: it.qty,
      pet_id: petId,
      pet_name: it.pet_name || (apptPet ? apptPet.name : null),
      grooming_record: decorateGroomingRecord(ctx, rec),
    };
  });
  return { order_id: orderId, order_no: order.order_no, customer_id: order.customer_id, appointment_id: order.appointment_id || null, items: rows };
}

export function saveOrderItemGroomingRecord(ctx, req, itemId, data) {
  assertOrderStaff(req.staff, true);
  const item = get(ctx, 'SELECT * FROM order_items WHERE id = ?', itemId);
  if (!item || item.item_type !== 'service') throw notFound('订单服务项目不存在');
  const order = get(ctx, 'SELECT * FROM orders WHERE id = ?', item.order_id);
  if (!order) throw notFound('订单不存在');
  const input = data !== undefined ? inputFromData(data) : readCareInput(req);
  let target;
  if (order.appointment_id) {
    const appt = get(ctx, 'SELECT * FROM appointments WHERE id = ?', order.appointment_id);
    if (!appt) throw notFound('预约不存在');
    target = {
      appointment_id: appt.id,
      order_id: order.id,
      customer_id: appt.customer_id,
      pet_id: appt.pet_id,
      notifyRefType: 'appointment',
      notifyRefId: appt.id,
    };
  } else {
    if (!item.pet_id) throw validationError('该服务项目未关联宠物，无法填写洗护记录');
    target = {
      appointment_id: null,
      order_id: order.id,
      order_item_id: item.id,
      customer_id: order.customer_id,
      pet_id: item.pet_id,
      notifyRefType: 'order',
      notifyRefId: order.id,
    };
  }
  const record = saveRecord(ctx, req, target, input);
  return { order_item_id: itemId, record: decorateGroomingRecord(ctx, record) };
}

// ---------- 客户 PWA ----------
export function listCustomerAppointmentGroomingRecord(ctx, customerId, appointmentId) {
  const appt = get(ctx, 'SELECT * FROM appointments WHERE id = ?', appointmentId);
  if (!appt || appt.customer_id !== customerId) throw notFound('预约不存在');
  const record = get(ctx, 'SELECT * FROM grooming_records WHERE appointment_id = ? AND customer_id = ? AND visible_to_customer = 1', appointmentId, customerId);
  return { appointment_id: appointmentId, record: decorateGroomingRecord(ctx, record) };
}

export function listCustomerOrderGroomingRecords(ctx, customerId, orderId) {
  const order = get(ctx, 'SELECT id, customer_id, appointment_id FROM orders WHERE id = ?', orderId);
  if (!order || order.customer_id !== customerId) throw notFound('订单不存在');
  const rows = order.appointment_id
    ? all(
        ctx,
        'SELECT * FROM grooming_records WHERE customer_id = ? AND visible_to_customer = 1 AND (appointment_id = ? OR order_id = ?) ORDER BY id',
        customerId,
        order.appointment_id,
        orderId
      )
    : all(ctx, 'SELECT * FROM grooming_records WHERE customer_id = ? AND visible_to_customer = 1 AND order_id = ? ORDER BY id', customerId, orderId);
  return rows.map((r) => decorateGroomingRecord(ctx, r));
}

// ---------- 媒体读取 / 删除 ----------
function recordAccessRow(ctx, table, mediaId) {
  return get(
    ctx,
    `SELECT m.*, r.customer_id, r.visible_to_customer, r.appointment_id, a.groomer_id
       FROM ${table} m JOIN grooming_records r ON r.id = m.record_id LEFT JOIN appointments a ON a.id = r.appointment_id
      WHERE m.id = ?`,
    mediaId
  );
}

function assertMediaAccessWithCtx(ctx, row, { customerId = null, staff = null } = {}) {
  if (customerId !== null) {
    if (row.customer_id !== customerId || !row.visible_to_customer) throw notFound('媒体不存在');
    return;
  }
  if (isManager(staff)) return;
  if (staff && staff.role === 'groomer') {
    if (!row.appointment_id) throw forbidden('只能查看自己名下预约的洗护记录');
    const appt = get(ctx, 'SELECT groomer_id FROM appointments WHERE id = ?', row.appointment_id);
    if (appt && appt.groomer_id === staff.id) return;
  }
  throw forbidden('只能查看自己名下预约的洗护记录');
}

export function getGroomingPhoto(ctx, photoId, opts = {}) {
  const row = recordAccessRow(ctx, 'grooming_record_photos', photoId);
  if (!row) throw notFound('照片不存在');
  assertMediaAccessWithCtx(ctx, row, opts);
  return readPhoto(ctx, row.file_path);
}

export function getGroomingVideo(ctx, videoId, opts = {}) {
  const row = recordAccessRow(ctx, 'grooming_record_videos', videoId);
  if (!row) throw notFound('视频不存在');
  assertMediaAccessWithCtx(ctx, row, opts);
  return readMediaFile(ctx, row.file_path);
}

function assertMediaStaffWrite(ctx, staff, row) {
  if (isManager(staff)) return;
  if (staff && staff.role === 'groomer' && row.appointment_id) {
    const appt = get(ctx, 'SELECT groomer_id FROM appointments WHERE id = ?', row.appointment_id);
    if (appt && appt.groomer_id === staff.id) return;
  }
  throw forbidden('只能修改自己名下预约的洗护记录');
}

export function deleteGroomingPhoto(ctx, req, photoId) {
  const row = recordAccessRow(ctx, 'grooming_record_photos', photoId);
  if (!row) throw notFound('照片不存在');
  assertMediaStaffWrite(ctx, req.staff, row);
  run(ctx, 'DELETE FROM grooming_record_photos WHERE id = ?', photoId);
  audit(ctx, req, 'grooming.photo_delete', 'grooming_record', row.record_id, { photo_id: photoId });
  deletePhotoFile(ctx, row.file_path);
  return { ok: true };
}

export function deleteGroomingVideo(ctx, req, videoId) {
  const row = recordAccessRow(ctx, 'grooming_record_videos', videoId);
  if (!row) throw notFound('视频不存在');
  assertMediaStaffWrite(ctx, req.staff, row);
  run(ctx, 'DELETE FROM grooming_record_videos WHERE id = ?', videoId);
  audit(ctx, req, 'grooming.video_delete', 'grooming_record', row.record_id, { video_id: videoId });
  deletePhotoFile(ctx, row.file_path);
  return { ok: true };
}
