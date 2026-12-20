import { int } from '../lib/validate.js';
import { quoteOrder, createOrder, listOrders, getOrderDetail, refundOrder, getOrderReceipt, listParked, createParked, deleteParked } from '../services/orders.js';
import { ROLES } from './roles.js';

const owner = { auth: 'staff', roles: ROLES.owner };
const front = { auth: 'staff', roles: ROLES.front };
const idOf = (req) => int(req.params.id, { name: '订单', required: true, min: 1 });

export default function registerOrders(router) {
  router.post('/api/orders/quote', (ctx, req) => quoteOrder(ctx, req.body || {}, { operatorId: req.staff.id }), front);
  router.post('/api/orders', (ctx, req) => {
    const body = req.body || {};
    const appointmentId = body.appointment_id ? int(body.appointment_id, { name: '预约', min: 1 }) : null;
    return createOrder(ctx, req, body, { source: appointmentId ? 'appointment' : 'pos', appointmentId });
  }, front);
  router.get('/api/orders', (ctx, req) => {
    const limitPages = { from: req.query.from || undefined, to: req.query.to || undefined, customer_id: req.query.customer_id ? int(req.query.customer_id, { name: '客户', min: 1 }) : undefined, status: req.query.status || undefined, source: req.query.source || undefined, q: req.query.q || undefined, page: req.query.page || 1, pageSize: req.query.page_size || 20 };
    return listOrders(ctx, limitPages);
  }, front);
  router.get('/api/orders/:id', (ctx, req) => getOrderDetail(ctx, idOf(req)), front);
  router.post('/api/orders/:id/refund', (ctx, req) => refundOrder(ctx, req, idOf(req), req.body || {}), owner);
  router.get('/api/orders/:id/receipt', (ctx, req) => getOrderReceipt(ctx, idOf(req)), front);

  // ---- 挂单 ----
  router.get('/api/parked-orders', (ctx) => listParked(ctx), front);
  router.post('/api/parked-orders', (ctx, req) => createParked(ctx, req, req.body || {}), front);
  router.delete('/api/parked-orders/:id', (ctx, req) => deleteParked(ctx, req, int(req.params.id, { name: '挂单', required: true, min: 1 })), front);
}
