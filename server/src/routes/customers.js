import { int } from '../lib/validate.js';
import { notFound } from '../lib/errors.js';
import {
  listCustomers,
  searchCustomers,
  getCustomerDetail,
  createCustomer,
  updateCustomer,
  setCustomerAppAccount,
  setCustomerAppPassword,
  mergeCustomer,
  requireCustomer,
} from '../services/customers.js';
import { createPet, updatePet, deletePet, requirePet, listVaccines, addVaccine, updateVaccine, deleteVaccine } from '../services/pets.js';
import { listLedger } from '../services/points.js';
import { listAddresses, createAddress, updateAddress, deleteAddress } from '../services/addresses.js';
import { ROLES } from './roles.js';

const front = { auth: 'staff', roles: ROLES.front };
const staff = { auth: 'staff' };

export default function registerCustomers(router) {
  router.get('/api/customers', (ctx, req) => listCustomers(ctx, { q: req.query.q || '', page: req.query.page || 1, pageSize: req.query.page_size || 20 }), staff);
  router.get('/api/customers/search', (ctx, req) => searchCustomers(ctx, req.query.q || ''), front);
  router.post('/api/customers', (ctx, req) => createCustomer(ctx, req, req.body || {}), front);
  router.get('/api/customers/:id', (ctx, req) => getCustomerDetail(ctx, int(req.params.id, { name: '客户', required: true, min: 1 })), staff);
  router.put('/api/customers/:id', (ctx, req) => updateCustomer(ctx, req, int(req.params.id, { name: '客户', required: true, min: 1 }), req.body || {}), front);
  router.post('/api/customers/:id/app-account', (ctx, req) => setCustomerAppAccount(ctx, req, int(req.params.id, { name: '客户', required: true, min: 1 }), req.body || {}), front);
  router.post('/api/customers/:id/app-password', (ctx, req) => setCustomerAppPassword(ctx, req, int(req.params.id, { name: '客户', required: true, min: 1 }), req.body || {}), front);
  // 合并客户档案（仅店长；被合并档案的宠物、会员、订单、预约、寄养、积分等迁入主档案）
  router.post('/api/customers/:id/merge', (ctx, req) => mergeCustomer(ctx, req, int(req.params.id, { name: '客户', required: true, min: 1 }), req.body || {}), { auth: 'staff', roles: ROLES.owner });
  router.get('/api/customers/:id/points', (ctx, req) => {
    const id = int(req.params.id, { name: '客户', required: true, min: 1 });
    const c = requireCustomer(ctx, id);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    return { balance: c.points_balance, ...listLedger(ctx, id, { limit, offset }) };
  }, staff);

  // ---- 客户地址簿（上门取送 / 上门寄养 / 商品配送共用） ----
  router.get('/api/customers/:id/addresses', (ctx, req) => listAddresses(ctx, int(req.params.id, { name: '客户', required: true, min: 1 })), staff);
  router.post('/api/customers/:id/addresses', (ctx, req) => {
    const customerId = int(req.params.id, { name: '客户', required: true, min: 1 });
    requireCustomer(ctx, customerId);
    return createAddress(ctx, customerId, req.body || {});
  }, front);
  router.put('/api/addresses/:id', (ctx, req) => {
    const id = int(req.params.id, { name: '地址', required: true, min: 1 });
    const row = ctx.db.prepare('SELECT customer_id FROM customer_addresses WHERE id = ?').get(id);
    if (!row) throw notFound('地址不存在');
    return updateAddress(ctx, row.customer_id, id, req.body || {});
  }, front);
  router.delete('/api/addresses/:id', (ctx, req) => {
    const id = int(req.params.id, { name: '地址', required: true, min: 1 });
    const row = ctx.db.prepare('SELECT customer_id FROM customer_addresses WHERE id = ?').get(id);
    if (!row) throw notFound('地址不存在');
    return deleteAddress(ctx, row.customer_id, id);
  }, front);

  // ---- 宠物 ----
  router.post('/api/customers/:id/pets', (ctx, req) => {
    const customerId = int(req.params.id, { name: '客户', required: true, min: 1 });
    requireCustomer(ctx, customerId);
    return createPet(ctx, req, customerId, req.body || {});
  }, front);
  router.get('/api/pets/:id', (ctx, req) => {
    const p = requirePet(ctx, int(req.params.id, { name: '宠物', required: true, min: 1 }));
    const memberships = ctx.db.prepare('SELECT * FROM memberships WHERE pet_id = ? ORDER BY id DESC').all(p.id);
    const vaccines = listVaccines(ctx, p.id);
    const appointments = ctx.db.prepare('SELECT id, start_at, status, duration_minutes FROM appointments WHERE pet_id = ? ORDER BY id DESC LIMIT 20').all(p.id);
    const boardings = ctx.db.prepare('SELECT id, boarding_no, status, room_type_name, checkin_date, expected_checkout_date FROM boardings WHERE pet_id = ? ORDER BY id DESC LIMIT 20').all(p.id);
    return { ...p, neutered: p.neutered === null ? null : Boolean(p.neutered), memberships, vaccines, appointments, boardings };
  }, staff);
  router.put('/api/pets/:id', (ctx, req) => updatePet(ctx, req, int(req.params.id, { name: '宠物', required: true, min: 1 }), req.body || {}), front);
  router.delete('/api/pets/:id', (ctx, req) => deletePet(ctx, req, int(req.params.id, { name: '宠物', required: true, min: 1 })), front);

  router.get('/api/pets/:id/vaccines', (ctx, req) => {
    requirePet(ctx, int(req.params.id, { name: '宠物', required: true, min: 1 }));
    return listVaccines(ctx, int(req.params.id, { name: '宠物', required: true, min: 1 }));
  }, staff);
  router.post('/api/pets/:id/vaccines', (ctx, req) => addVaccine(ctx, req, int(req.params.id, { name: '宠物', required: true, min: 1 }), req.body || {}), front);
  router.put('/api/vaccines/:id', (ctx, req) => updateVaccine(ctx, req, int(req.params.id, { name: '记录', required: true, min: 1 }), req.body || {}), front);
  router.delete('/api/vaccines/:id', (ctx, req) => deleteVaccine(ctx, req, int(req.params.id, { name: '记录', required: true, min: 1 })), front);
}

export { notFound };
