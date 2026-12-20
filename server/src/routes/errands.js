import { int, str } from '../lib/validate.js';
import { listErrands, completeErrand, assignErrand } from '../services/errands.js';
import { listErrandStaff } from '../services/goods.js';
import { ROLES } from './roles.js';

const front = { auth: 'staff', roles: ROLES.front };
const staff = { auth: 'staff' };
const refIdOf = (req) => int(req.params.id, { name: '任务编号', required: true, min: 1 });

export default function registerErrands(router) {
  // 上门取送 / 商品配送任务（需求 14、16）：老板/前台看全部，美容师仅看分配给自己的
  router.get('/api/errands', (ctx, req) => listErrands(ctx, req.query || {}, req.staff), staff);
  router.get('/api/errand-staff', (ctx) => listErrandStaff(ctx), staff);
  router.get('/api/app/errands', (ctx, req) => listErrands(ctx, req.query || {}, req.staff), staff);
  router.post('/api/errands/:source/:id/complete', (ctx, req) => {
    const kind = str((req.body || {}).kind, { name: '任务类型', required: true, max: 20 });
    return completeErrand(ctx, req, req.params.source, refIdOf(req), kind);
  }, staff);
  router.post('/api/errands/:source/:id/assign', (ctx, req) => {
    const body = req.body || {};
    const kind = str(body.kind, { name: '任务类型', required: true, max: 20 });
    return assignErrand(ctx, req, req.params.source, refIdOf(req), kind, body);
  }, front);
}
