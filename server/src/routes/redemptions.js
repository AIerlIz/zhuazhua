import { int } from '../lib/validate.js';
import { listStaffRedemptions, verifyRedemption, cancelRedemption } from '../services/redemptions.js';
import { ROLES } from './roles.js';

const front = { auth: 'staff', roles: ROLES.front };

export default function registerRedemptions(router) {
  router.get('/api/redemptions', (ctx, req) => listStaffRedemptions(ctx, { status: req.query.status || '', q: req.query.q || '' }), front);
  router.post('/api/redemptions/verify', (ctx, req) => verifyRedemption(ctx, req, req.body || {}), front);
  router.post('/api/redemptions/:id/cancel', (ctx, req) => cancelRedemption(ctx, req, int(req.params.id, { name: '兑换记录', required: true, min: 1 }), { reason: (req.body || {}).reason }), front);
}
