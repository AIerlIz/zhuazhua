import { all, get, run, tx } from '../db/db.js';
import { addDays } from '../lib/time.js';
import { deletePhotoFile } from '../lib/images.js';

export const CARE_MEDIA_RETENTION_DAYS = 3;

// 退房 / 预约完成（或订单结账）当天记为第 0 天，满 3 天后删除该单的照片和视频；文字记录保留
export function cleanupExpiredCareMedia(ctx) {
  const today = ctx.today();
  const result = {
    boardings: 0,
    boarding_photos: 0,
    boarding_videos: 0,
    grooming_records: 0,
    grooming_photos: 0,
    grooming_videos: 0,
  };

  // ---- 寄养护理记录：已退房（到店）或已完成（上门）的单 ----
  const boardings = all(ctx, "SELECT id, actual_checkout_at, updated_at FROM boardings WHERE status IN ('checked_out','completed')");
  for (const b of boardings) {
    const day0 = String(b.actual_checkout_at || b.updated_at || '').slice(0, 10);
    if (!day0) continue;
    if (addDays(day0, CARE_MEDIA_RETENTION_DAYS) > today) continue;
    const logs = all(ctx, 'SELECT id FROM boarding_care_logs WHERE boarding_id = ?', b.id);
    if (logs.length === 0) continue;
    const ids = logs.map((l) => l.id);
    const ph = ids.map(() => '?').join(',');
    const photos = all(ctx, `SELECT * FROM boarding_care_photos WHERE log_id IN (${ph})`, ...ids);
    const videos = all(ctx, `SELECT * FROM boarding_care_videos WHERE log_id IN (${ph})`, ...ids);
    if (photos.length === 0 && videos.length === 0) continue;
    tx(ctx, () => {
      run(ctx, `DELETE FROM boarding_care_photos WHERE log_id IN (${ph})`, ...ids);
      run(ctx, `DELETE FROM boarding_care_videos WHERE log_id IN (${ph})`, ...ids);
    });
    for (const p of photos) deletePhotoFile(ctx, p.file_path);
    for (const v of videos) deletePhotoFile(ctx, v.file_path);
    result.boardings += 1;
    result.boarding_photos += photos.length;
    result.boarding_videos += videos.length;
  }

  // ---- 洗护记录：预约已完成，或直接收银订单已结账 ----
  const records = all(ctx, 'SELECT * FROM grooming_records');
  for (const r of records) {
    const photos = all(ctx, 'SELECT * FROM grooming_record_photos WHERE record_id = ?', r.id);
    const videos = all(ctx, 'SELECT * FROM grooming_record_videos WHERE record_id = ?', r.id);
    if (photos.length === 0 && videos.length === 0) continue;
    let day0 = null;
    if (r.appointment_id) {
      const a = get(ctx, 'SELECT status, completed_at, updated_at FROM appointments WHERE id = ?', r.appointment_id);
      if (!a || a.status !== 'completed') continue;
      day0 = String(a.completed_at || a.updated_at || '').slice(0, 10);
    } else if (r.order_id) {
      const o = get(ctx, 'SELECT created_at FROM orders WHERE id = ?', r.order_id);
      if (!o) continue;
      day0 = String(o.created_at || '').slice(0, 10);
    }
    if (!day0) continue;
    if (addDays(day0, CARE_MEDIA_RETENTION_DAYS) > today) continue;
    tx(ctx, () => {
      run(ctx, 'DELETE FROM grooming_record_photos WHERE record_id = ?', r.id);
      run(ctx, 'DELETE FROM grooming_record_videos WHERE record_id = ?', r.id);
    });
    for (const p of photos) deletePhotoFile(ctx, p.file_path);
    for (const v of videos) deletePhotoFile(ctx, v.file_path);
    result.grooming_records += 1;
    result.grooming_photos += photos.length;
    result.grooming_videos += videos.length;
  }
  return result;
}
