import { int } from '../lib/validate.js';
import { binaryResponse, rangeFileResponse } from '../lib/http.js';
import {
  createBoarding,
  confirmBoarding,
  updateBoarding,
  cancelBoarding,
  checkinBoarding,
  listBoardings,
  getBoardingDetail,
  listCareLogs,
  addCareLog,
  deleteCareLog,
  getCarePhoto,
  getCareVideo,
  checkoutQuote,
  settleBoarding,
} from '../services/boardings.js';
import { ROLES } from './roles.js';

const owner = { auth: 'staff', roles: ROLES.owner };
const front = { auth: 'staff', roles: ROLES.front };
const staff = { auth: 'staff' };
const careUpload = { auth: 'staff', bodyLimit: 210 * 1024 * 1024 };
const idOf = (req) => int(req.params.id, { name: '寄养单', required: true, min: 1 });

export default function registerBoardings(router) {
  router.get('/api/boardings', (ctx, req) => listBoardings(ctx, req.query || {}, req.staff), staff);
  router.post('/api/boardings', (ctx, req) => createBoarding(ctx, req, req.body || {}, {}), front);
  router.get('/api/boardings/:id', (ctx, req) => getBoardingDetail(ctx, idOf(req), req.staff), staff);
  router.put('/api/boardings/:id', (ctx, req) => updateBoarding(ctx, req, idOf(req), req.body || {}), front);
  router.post('/api/boardings/:id/confirm', (ctx, req) => confirmBoarding(ctx, req, idOf(req), req.body || {}), front);
  router.post('/api/boardings/:id/checkin', (ctx, req) => checkinBoarding(ctx, req, idOf(req), req.body || {}), front);
  router.post('/api/boardings/:id/cancel', (ctx, req) => cancelBoarding(ctx, req, idOf(req), req.body || {}), front);
  router.post('/api/boardings/:id/checkout-quote', (ctx, req) => checkoutQuote(ctx, idOf(req), req.body || {}), front);
  router.post('/api/boardings/:id/settle', (ctx, req) => settleBoarding(ctx, req, idOf(req), req.body || {}), front);

  // ---- 护理记录 ----
  router.get('/api/boardings/:id/logs', (ctx, req) => listCareLogs(ctx, idOf(req), { staff: req.staff }), staff);
  router.post('/api/boardings/:id/logs', (ctx, req) => addCareLog(ctx, req, idOf(req)), careUpload);
  router.delete('/api/boarding-logs/:id', (ctx, req) => deleteCareLog(ctx, req, int(req.params.id, { name: '护理记录', required: true, min: 1 })), front);
  router.get(
    '/api/boarding-logs/photos/:pid',
    (ctx, req) => {
      const photo = getCarePhoto(ctx, int(req.params.pid, { name: '照片', required: true, min: 1 }), { staff: req.staff });
      return binaryResponse(photo.buffer, photo.mime);
    },
    staff
  );
  router.get(
    '/api/boarding-logs/videos/:vid',
    (ctx, req) => {
      const video = getCareVideo(ctx, int(req.params.vid, { name: '视频', required: true, min: 1 }), { staff: req.staff });
      return rangeFileResponse(req, video.abs, video.mime);
    },
    staff
  );

  // ---- 安卓 App 快捷入口 ----
  router.get('/api/app/boardings/in-house', (ctx, req) => listBoardings(ctx, { status: 'in_house,in_service' }, req.staff), staff);
  router.get('/api/app/boardings/:id/logs', (ctx, req) => listCareLogs(ctx, idOf(req), { staff: req.staff }), staff);
  router.post('/api/app/boardings/:id/logs', (ctx, req) => addCareLog(ctx, req, idOf(req)), careUpload);
}
