import { int } from '../lib/validate.js';
import * as m from '../services/memberships.js';
import { ROLES } from './roles.js';

const owner = { auth: 'staff', roles: ROLES.owner };
const front = { auth: 'staff', roles: ROLES.front };
const staff = { auth: 'staff' };

const idOf = (req) => int(req.params.id, { name: 'ID', required: true, min: 1 });

export default function registerMemberships(router) {
  // ---- 卡种 ----
  router.get('/api/member-plans', (ctx, req) => m.listPlans(ctx, { includeInactive: req.staff.role === 'owner' && req.query.include_inactive === '1' }), staff);
  router.post('/api/member-plans', (ctx, req) => m.createPlan(ctx, req, req.body || {}), owner);
  router.put('/api/member-plans/:id', (ctx, req) => m.updatePlan(ctx, req, idOf(req), req.body || {}), owner);
  router.delete('/api/member-plans/:id', (ctx, req) => m.deletePlan(ctx, req, idOf(req)), owner);

  // ---- 会员卡订单 ----
  router.post('/api/member-orders/quote', (ctx, req) => m.quoteCardOrderPublic(ctx, req.body || {}), front);
  router.get('/api/member-orders', (ctx, req) => m.listCardOrders(ctx, { status: req.query.status || '', customerId: req.query.customer_id ? int(req.query.customer_id, { name: '客户', min: 1 }) : null, q: req.query.q || '' }), front);
  router.post('/api/member-orders', (ctx, req) => m.createCardOrder(ctx, req, req.body || {}, { source: 'store' }), front);
  router.get('/api/member-orders/:id', (ctx, req) => m.getCardOrderDetail(ctx, idOf(req)), front);
  router.post('/api/member-orders/:id/pay', (ctx, req) => m.payCardOrder(ctx, req, idOf(req), req.body || {}), front);
  router.post('/api/member-orders/:id/cancel', (ctx, req) => m.cancelCardOrder(ctx, req, idOf(req), req.body || {}), front);

  // ---- 会员卡 ----
  router.get('/api/memberships', (ctx, req) => m.listMemberships(ctx, { q: req.query.q || '', status: req.query.status || '', customerId: req.query.customer_id ? int(req.query.customer_id, { name: '客户', min: 1 }) : null }), front);
  router.get('/api/memberships/:id', (ctx, req) => m.getMembershipDetail(ctx, idOf(req)), front);
  router.post('/api/memberships/:id/disable', (ctx, req) => m.disableMembership(ctx, req, idOf(req), req.body || {}), owner);
  router.get('/api/memberships-expiring', (ctx) => m.expiringMemberships(ctx), front);
}
