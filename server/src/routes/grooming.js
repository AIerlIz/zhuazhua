import { int } from '../lib/validate.js';
import { binaryResponse, rangeFileResponse } from '../lib/http.js';
import {
  listAppointmentGroomingRecord,
  saveAppointmentGroomingRecord,
  listOrderGroomingRecords,
  saveOrderItemGroomingRecord,
  getGroomingPhoto,
  getGroomingVideo,
  deleteGroomingPhoto,
  deleteGroomingVideo,
} from '../services/grooming.js';

const staff = { auth: 'staff' };
const upload = { auth: 'staff', bodyLimit: 210 * 1024 * 1024 };
const idOf = (req, name) => int(req.params.id, { name, required: true, min: 1 });

export default function registerGrooming(router) {
  // 按预约的洗护记录（每次预约一条）
  router.get('/api/appointments/:id/grooming-record', (ctx, req) => listAppointmentGroomingRecord(ctx, req, idOf(req, '预约')), staff);
  router.put('/api/appointments/:id/grooming-record', (ctx, req) => saveAppointmentGroomingRecord(ctx, req, idOf(req, '预约')), upload);
  router.post('/api/appointments/:id/grooming-record', (ctx, req) => saveAppointmentGroomingRecord(ctx, req, idOf(req, '预约')), upload);

  // 直接收银订单的服务行补填
  router.get('/api/orders/:id/grooming-records', (ctx, req) => listOrderGroomingRecords(ctx, req, idOf(req, '订单')), staff);
  router.put('/api/order-items/:id/grooming-record', (ctx, req) => saveOrderItemGroomingRecord(ctx, req, idOf(req, '订单项目')), upload);
  router.post('/api/order-items/:id/grooming-record', (ctx, req) => saveOrderItemGroomingRecord(ctx, req, idOf(req, '订单项目')), upload);

  // 媒体读取 / 删除
  router.get(
    '/api/grooming-photos/:id',
    (ctx, req) => {
      const photo = getGroomingPhoto(ctx, idOf(req, '照片'), { staff: req.staff });
      return binaryResponse(photo.buffer, photo.mime);
    },
    staff
  );
  router.get(
    '/api/grooming-videos/:id',
    (ctx, req) => {
      const video = getGroomingVideo(ctx, idOf(req, '视频'), { staff: req.staff });
      return rangeFileResponse(req, video.abs, video.mime);
    },
    staff
  );
  router.delete('/api/grooming-photos/:id', (ctx, req) => deleteGroomingPhoto(ctx, req, idOf(req, '照片')), staff);
  router.delete('/api/grooming-videos/:id', (ctx, req) => deleteGroomingVideo(ctx, req, idOf(req, '视频')), staff);
}
