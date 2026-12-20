import fs from 'node:fs';
import path from 'node:path';
import { all, get, run, insert, tx } from '../db/db.js';
import { AppError, conflict, notFound, validationError } from '../lib/errors.js';
import { str } from '../lib/validate.js';
import { randomToken } from '../lib/auth.js';
import { openDatabase } from '../db/db.js';
import { isR2Configured, r2HeadBucket, r2PutObject } from '../lib/s3.js';
import { getR2Config, setSetting } from './settings.js';
import { audit } from './audit.js';
import { nowStr } from '../lib/time.js';
import { createZipFromDir, extractZipToDir } from '../lib/zip.js';

const KEEP_LOCAL_BACKUPS = 30;

function backupsDir(ctx) {
  return path.join(ctx.dataDir, 'backups');
}

function backupName(ctx, kind) {
  const stamp = ctx.now().replace(/[-: ]/g, '');
  const base = `zhuazhua-${kind}-${stamp}.db`;
  if (!fs.existsSync(path.join(backupsDir(ctx), base))) return base;
  return `zhuazhua-${kind}-${stamp}-${randomToken(2)}.db`;
}

function photosDir(ctx) {
  return path.join(ctx.dataDir, 'photos');
}

function mediaBackupName(fileName) {
  return fileName.replace(/\.db$/i, '') + '.media.zip';
}

// 本地备份（VACUUM INTO 生成一致性快照 + 照片/视频媒体包），并清理超过保留数量的旧备份
export function createBackup(ctx, req, { kind = 'manual' } = {}) {
  if (!['manual', 'daily', 'pre-restore'].includes(kind)) kind = 'manual';
  fs.mkdirSync(backupsDir(ctx), { recursive: true });
  const fileName = backupName(ctx, kind);
  const abs = path.join(backupsDir(ctx), fileName);
  try {
    ctx.db.prepare('VACUUM INTO ?').run(abs);
  } catch (err) {
    // 某些旧版本不支持参数绑定，退回到转义字面量
    const literal = abs.replace(/'/g, "''");
    ctx.db.exec(`VACUUM INTO '${literal}'`);
  }
  const size = fs.statSync(abs).size;
  // 照片 + 视频纳入备份（正常备份媒体目录 photos/，含 care、grooming 等子目录）
  const mediaName = mediaBackupName(fileName);
  const mediaAbs = path.join(backupsDir(ctx), mediaName);
  let mediaSize = 0;
  let mediaFiles = 0;
  try {
    const z = createZipFromDir(photosDir(ctx), mediaAbs);
    mediaSize = z.size_bytes;
    mediaFiles = z.file_count;
  } catch (err) {
    mediaSize = 0;
    try {
      if (fs.existsSync(mediaAbs)) fs.unlinkSync(mediaAbs);
    } catch {
      /* ignore */
    }
  }
  const createdAt = ctx.now();
  const id = insert(
    ctx,
    'INSERT INTO backup_logs(file_name, size_bytes, kind, media_file_name, media_size_bytes, created_at) VALUES (?,?,?,?,?,?)',
    fileName,
    size,
    kind,
    mediaSize > 0 || fs.existsSync(mediaAbs) ? mediaName : null,
    mediaSize,
    createdAt
  );
  enforceRetention(ctx);
  audit(ctx, req, 'backup.create', 'backup', id, { file_name: fileName, size_bytes: size, kind, media_file_name: mediaName, media_size_bytes: mediaSize, media_files: mediaFiles });
  return { id, file_name: fileName, size_bytes: size, kind, created_at: createdAt, media_file_name: mediaName, media_size_bytes: mediaSize };
}

function enforceRetention(ctx) {
  const rows = all(ctx, 'SELECT id, file_name, media_file_name FROM backup_logs ORDER BY created_at DESC, id DESC');
  for (const r of rows.slice(KEEP_LOCAL_BACKUPS)) {
    for (const name of [r.file_name, r.media_file_name || mediaBackupName(r.file_name)]) {
      try {
        const abs = path.join(backupsDir(ctx), name);
        if (fs.existsSync(abs)) fs.unlinkSync(abs);
      } catch {
        /* ignore */
      }
    }
    run(ctx, 'DELETE FROM backup_logs WHERE id = ?', r.id);
  }
}

export function listBackups(ctx) {
  const rows = all(ctx, 'SELECT * FROM backup_logs ORDER BY created_at DESC, id DESC LIMIT 100');
  return rows.map((r) => ({
    ...r,
    exists: fs.existsSync(path.join(backupsDir(ctx), r.file_name)),
    media_exists: Boolean(r.media_file_name) && fs.existsSync(path.join(backupsDir(ctx), r.media_file_name)),
  }));
}

function resolveBackupFile(ctx, id) {
  const row = get(ctx, 'SELECT * FROM backup_logs WHERE id = ?', id);
  if (!row) throw notFound('备份记录不存在');
  if (!/^[A-Za-z0-9._-]+\.db$/.test(row.file_name)) throw notFound('备份文件不存在');
  const abs = path.resolve(backupsDir(ctx), row.file_name);
  if (!abs.startsWith(path.resolve(backupsDir(ctx)) + path.sep)) throw notFound('备份文件不存在');
  if (!fs.existsSync(abs)) throw conflict('备份文件已不存在（可能已被清理）', 'BACKUP_FILE_MISSING');
  return { row, abs };
}

export function readBackupFile(ctx, id) {
  const { row, abs } = resolveBackupFile(ctx, id);
  return { row, buffer: fs.readFileSync(abs) };
}

function resolveBackupMediaFile(ctx, row) {
  const name = row.media_file_name;
  if (!name) throw conflict('该备份不包含照片/视频媒体包（可能由旧版本创建）', 'BACKUP_MEDIA_MISSING');
  if (!/^[A-Za-z0-9._-]+\.zip$/.test(name)) throw notFound('媒体包不存在');
  const abs = path.resolve(backupsDir(ctx), name);
  if (!abs.startsWith(path.resolve(backupsDir(ctx)) + path.sep)) throw notFound('媒体包不存在');
  if (!fs.existsSync(abs)) throw conflict('备份媒体包已不存在（可能已被清理）', 'BACKUP_MEDIA_MISSING');
  return { name, abs };
}

export function readBackupMediaFile(ctx, id) {
  const row = get(ctx, 'SELECT * FROM backup_logs WHERE id = ?', id);
  if (!row) throw notFound('备份记录不存在');
  const { name, abs } = resolveBackupMediaFile(ctx, row);
  return { row, name, buffer: fs.readFileSync(abs) };
}

// 上传到 Cloudflare R2
export async function uploadBackupToR2(ctx, req, id) {
  const cfg = getR2Config(ctx);
  if (!isR2Configured(cfg)) throw validationError('请先在系统设置中配置 Cloudflare R2 备份参数');
  const { row, abs } = resolveBackupFile(ctx, id);
  const key = `${cfg.prefix || ''}${row.file_name}`;
  const now = ctx.now();
  try {
    const buffer = fs.readFileSync(abs);
    await r2PutObject(cfg, key, buffer, 'application/octet-stream');
    run(ctx, "UPDATE backup_logs SET r2_status = 'ok', r2_key = ?, r2_error = NULL WHERE id = ?", key, id);
    const fresh = getR2Config(ctx);
    setSetting(ctx, 'r2', { ...fresh, last_upload_at: now, last_status: 'ok', last_error: null });
    // 媒体包一并上传（失败只记录媒体上传状态，不影响数据库备份上传结果）
    if (row.media_file_name) {
      try {
        const mediaName = row.media_file_name;
        const mediaAbs = path.resolve(backupsDir(ctx), mediaName);
        if (mediaAbs.startsWith(path.resolve(backupsDir(ctx)) + path.sep) && fs.existsSync(mediaAbs)) {
          const mediaKey = `${cfg.prefix || ''}${mediaName}`;
          await r2PutObject(cfg, mediaKey, fs.readFileSync(mediaAbs), 'application/zip');
          run(ctx, "UPDATE backup_logs SET r2_media_key = ?, r2_media_status = 'ok', r2_media_error = NULL WHERE id = ?", mediaKey, id);
        }
      } catch (err) {
        run(
          ctx,
          "UPDATE backup_logs SET r2_media_status = 'error', r2_media_error = ? WHERE id = ?",
          err && err.message ? err.message : '媒体包上传失败',
          id
        );
      }
    }
    audit(ctx, req, 'backup.upload_r2', 'backup', id, { file_name: row.file_name, key });
    return { ...get(ctx, 'SELECT * FROM backup_logs WHERE id = ?', id), uploaded: true };
  } catch (err) {
    const message = err && err.message ? err.message : '上传失败';
    run(ctx, "UPDATE backup_logs SET r2_status = 'error', r2_key = ?, r2_error = ? WHERE id = ?", key, message, id);
    const fresh = getR2Config(ctx);
    setSetting(ctx, 'r2', { ...fresh, last_upload_at: now, last_status: 'error', last_error: message });
    throw new AppError(502, 'R2_UPLOAD_FAILED', `上传到 R2 失败：${message}`);
  }
}

// 创建备份；若已启用并配置 R2 则自动上传（上传失败不影响本地备份成功）
export async function createBackupWithR2(ctx, req, { kind = 'manual' } = {}) {
  const backup = createBackup(ctx, req, { kind });
  const cfg = getR2Config(ctx);
  let r2 = null;
  if (cfg.enabled && isR2Configured(cfg)) {
    try {
      await uploadBackupToR2(ctx, req, backup.id);
      r2 = { status: 'ok' };
    } catch (err) {
      r2 = { status: 'error', message: err.message };
    }
  } else if (cfg.enabled) {
    r2 = { status: 'skipped', message: 'R2 配置不完整' };
  }
  const row = get(ctx, 'SELECT * FROM backup_logs WHERE id = ?', backup.id);
  return { ...row, exists: true, r2 };
}

export async function testR2Connection(ctx, req) {
  const cfg = getR2Config(ctx);
  if (!isR2Configured(cfg)) throw validationError('请先填写并保存 R2 的 Account ID、Bucket、Access Key ID 与 Secret Access Key');
  const now = ctx.now();
  try {
    await r2HeadBucket(cfg);
    setSetting(ctx, 'r2', { ...cfg, last_status: 'ok', last_error: null });
    audit(ctx, req, 'backup.r2_test', 'settings', null, { bucket: cfg.bucket });
    return { ok: true, message: '连接成功，Bucket 可访问' };
  } catch (err) {
    const message = err && err.message ? err.message : '连接失败';
    setSetting(ctx, 'r2', { ...cfg, last_status: 'error', last_error: message });
    throw new AppError(502, 'R2_TEST_FAILED', `R2 连接失败：${message}`);
  }
}

// 恢复备份：先自动做一份当前数据的保护性备份，再替换数据库文件并重新打开
export function restoreBackup(ctx, req, id) {
  const { row, abs } = resolveBackupFile(ctx, id);
  const header = Buffer.alloc(16);
  const fd = fs.openSync(abs, 'r');
  try {
    fs.readSync(fd, header, 0, 16, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (header.toString('latin1') !== 'SQLite format 3\u0000') {
    throw conflict('该文件不是有效的数据库备份，无法恢复', 'INVALID_BACKUP_FILE');
  }
  // 若备份包含媒体包，先解压到临时目录（失败则不破坏现有数据与照片）
  let mediaTmp = null;
  if (row.media_file_name) {
    try {
      const { abs: mediaAbs } = resolveBackupMediaFile(ctx, row);
      mediaTmp = path.join(ctx.dataDir, `.photos-restore-${randomToken(4)}`);
      extractZipToDir(mediaAbs, mediaTmp);
    } catch (err) {
      if (mediaTmp) {
        try {
          fs.rmSync(mediaTmp, { recursive: true, force: true });
        } catch {
          /* ignore */
        }
      }
      throw err;
    }
  }
  // 保护性备份当前数据（kind = pre-restore）
  const safety = createBackup(ctx, null, { kind: 'pre-restore' });
  try {
    ctx.db.close();
  } catch {
    /* ignore */
  }
  for (const suf of ['-wal', '-shm']) {
    try {
      if (fs.existsSync(ctx.dbPath + suf)) fs.unlinkSync(ctx.dbPath + suf);
    } catch {
      /* ignore */
    }
  }
  fs.copyFileSync(abs, ctx.dbPath);
  ctx._inTx = false;
  ctx.db = openDatabase(ctx.dbPath);
  // 恢复媒体目录（照片 + 视频）
  if (mediaTmp) {
    const pdir = photosDir(ctx);
    try {
      if (fs.existsSync(pdir)) fs.rmSync(pdir, { recursive: true, force: true });
      fs.mkdirSync(path.dirname(pdir), { recursive: true });
      fs.renameSync(mediaTmp, pdir);
    } catch {
      /* 媒体恢复失败不影响数据库恢复 */
      try {
        fs.rmSync(mediaTmp, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
  }
  // 备份文件生成于写入备份日志之前，恢复后补回「被恢复的备份」与「恢复前安全备份」的日志记录
  for (const rec of [row, safety]) {
    if (!get(ctx, 'SELECT id FROM backup_logs WHERE file_name = ?', rec.file_name)) {
      insert(ctx, 'INSERT INTO backup_logs(file_name, size_bytes, kind, created_at) VALUES (?,?,?,?)', rec.file_name, rec.size_bytes, rec.kind, rec.created_at);
    }
  }
  audit(ctx, req, 'backup.restore', 'backup', id, { restored_file: row.file_name, safety_backup: safety.file_name });
  return { ok: true, restored: row.file_name, safety_backup: safety.file_name };
}

// 全量 JSON 导出（用于查看/迁移业务数据；不包含密码哈希与 R2 密钥，完整恢复请使用 .db 备份）
const JSON_TABLES = [
  'users',
  'settings',
  'customers',
  'pets',
  'vaccine_records',
  'member_plans',
  'memberships',
  'member_card_orders',
  'points_ledger',
  'rewards',
  'redemptions',
  'services',
  'service_variants',
  'payment_methods',
  'appointments',
  'appointment_items',
  'orders',
  'order_items',
  'payments',
  'products',
  'product_skus',
  'product_batches',
  'stock_moves',
  'order_item_batches',
  'room_types',
  'cages',
  'boardings',
  'boarding_care_logs',
  'boarding_care_photos',
  'boarding_care_videos',
  'grooming_records',
  'grooming_record_photos',
  'grooming_record_videos',
  'calendar_overrides',
  'special_hours',
  'customer_notifications',
  'audit_logs',
  'parked_orders',
];

export function exportAllJson(ctx) {
  const tables = {};
  for (const t of JSON_TABLES) {
    let rows = all(ctx, `SELECT * FROM ${t}`);
    if (t === 'users') rows = rows.map(({ password_hash, ...rest }) => rest);
    if (t === 'customers') rows = rows.map(({ app_password_hash, ...rest }) => rest);
    if (t === 'settings') {
      rows = rows.map((r) => {
        if (r.key === 'r2') {
          try {
            const v = JSON.parse(r.value);
            delete v.secret_access_key;
            return { ...r, value: JSON.stringify(v) };
          } catch {
            return r;
          }
        }
        return r;
      });
    }
    tables[t] = rows;
  }
  const exportedAt = ctx.now();
  return { json: JSON.stringify({ exported_at: exportedAt, app: 'zhuazhua-pet-shop', tables }, null, 2), filename: `爪爪数据导出_${exportedAt.slice(0, 10)}.json` };
}

export { nowStr, str, tx };
