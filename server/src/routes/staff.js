import { int } from '../lib/validate.js';
import { fileResponse } from '../lib/http.js';
import { listStaff, listGroomers, createStaff, updateStaff, setStaffActive, resetStaffPassword } from '../services/staff.js';
import { listAudit } from '../services/audit.js';
import {
  getStore,
  getRules,
  getIcs,
  getR2Config,
  updateStore,
  updateRules,
  updateIcsSettings,
  updateR2Settings,
  r2PublicView,
  setSetting,
} from '../services/settings.js';
import {
  createBackupWithR2,
  listBackups,
  readBackupFile,
  readBackupMediaFile,
  uploadBackupToR2,
  restoreBackup,
  testR2Connection,
  exportAllJson,
} from '../services/backups.js';

import { ROLES } from './roles.js';
const owner = { auth: 'staff', roles: ROLES.owner };
const staff = { auth: 'staff' };

export default function registerStaff(router) {
  // ---- 员工管理（店长） ----
  router.get('/api/staff', (ctx) => listStaff(ctx, { includeInactive: true }), owner);
  router.post('/api/staff', (ctx, req) => createStaff(ctx, req, req.body), owner);
  router.put('/api/staff/:id', (ctx, req) => updateStaff(ctx, req, int(req.params.id, { name: '员工', required: true, min: 1 }), req.body), owner);
  router.patch('/api/staff/:id/active', (ctx, req) => setStaffActive(ctx, req, int(req.params.id, { name: '员工', required: true, min: 1 }), req.body.active), owner);
  router.post(
    '/api/staff/:id/reset-password',
    (ctx, req) => resetStaffPassword(ctx, req, int(req.params.id, { name: '员工', required: true, min: 1 }), req.body || {}),
    owner
  );

  // 可接单美容师（所有员工可见，用于预约/开单选人）
  router.get('/api/groomers', (ctx) => listGroomers(ctx).map((u) => ({ id: u.id, name: u.name, commission_bp: u.commission_bp })), staff);

  // ---- 审计日志 ----
  router.get('/api/audit-logs', (ctx, req) => {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    return listAudit(ctx, { limit, offset, action: req.query.action || '', from: req.query.from || '', to: req.query.to || '' });
  }, owner);

  // ---- 设置 ----
  router.get('/api/store', (ctx) => getStore(ctx), staff);
  router.get('/api/settings', (ctx) => ({ store: getStore(ctx), rules: getRules(ctx), ics: getIcs(ctx), r2: r2PublicView(getR2Config(ctx)) }), owner);
  router.put('/api/settings/store', (ctx, req) => updateStore(ctx, req.body || {}), owner);
  router.put('/api/settings/rules', (ctx, req) => updateRules(ctx, req.body || {}), owner);
  router.put('/api/settings/ics', (ctx, req) => updateIcsSettings(ctx, req.body || {}), owner);
  router.get('/api/settings/r2', (ctx) => r2PublicView(getR2Config(ctx)), owner);
  router.put('/api/settings/r2', (ctx, req) => r2PublicView(updateR2Settings(ctx, req.body || {})), owner);

  // ---- 备份 ----
  router.get('/api/backups', (ctx) => ({ items: listBackups(ctx), r2: r2PublicView(getR2Config(ctx)) }), owner);
  router.post(
    '/api/backups',
    async (ctx, req) => {
      await createBackupWithR2(ctx, req, { kind: 'manual' });
      return { items: listBackups(ctx), r2: r2PublicView(getR2Config(ctx)) };
    },
    owner
  );
  router.post('/api/backups/r2/test', (ctx, req) => testR2Connection(ctx, req), owner);
  router.get('/api/backups/export-json', (ctx) => {
    const { json, filename } = exportAllJson(ctx);
    return fileResponse(Buffer.from(json, 'utf8'), 'application/json; charset=utf-8', filename);
  }, owner);
  router.get('/api/backups/:id/download', (ctx, req) => {
    const { row, buffer } = readBackupFile(ctx, int(req.params.id, { name: '备份', required: true, min: 1 }));
    return fileResponse(buffer, 'application/octet-stream', row.file_name);
  }, owner);
  router.get('/api/backups/:id/media', (ctx, req) => {
    const { name, buffer } = readBackupMediaFile(ctx, int(req.params.id, { name: '备份', required: true, min: 1 }));
    return fileResponse(buffer, 'application/zip', name);
  }, owner);
  router.post('/api/backups/:id/upload', (ctx, req) => uploadBackupToR2(ctx, req, int(req.params.id, { name: '备份', required: true, min: 1 })), owner);
  router.post('/api/backups/:id/restore', (ctx, req) => restoreBackup(ctx, req, int(req.params.id, { name: '备份', required: true, min: 1 })), owner);
}

export { setSetting };
