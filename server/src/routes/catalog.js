import { int } from '../lib/validate.js';
import * as catalog from '../services/catalog.js';
import { stockIn, stockInByBarcode, stockOut, stocktake, listBatches, listMoves, lowStockAlerts, expiringAlerts } from '../services/inventory.js';
import { listCagesWithStatus, roomAvailability } from '../services/boardings.js';
import { ROLES } from './roles.js';

const owner = { auth: 'staff', roles: ROLES.owner };
const front = { auth: 'staff', roles: ROLES.front };
const staff = { auth: 'staff' };

const id = (req) => int(req.params.id, { name: 'ID', required: true, min: 1 });

export default function registerCatalog(router) {
  // ---- 服务项目 ----
  router.get('/api/services', (ctx, req) => catalog.listServices(ctx, { includeInactive: req.staff.role === 'owner' && req.query.include_inactive === '1' }), staff);
  router.post('/api/services', (ctx, req) => catalog.createService(ctx, req, req.body || {}), owner);
  router.put('/api/services/:id', (ctx, req) => catalog.updateService(ctx, req, id(req), req.body || {}), owner);
  router.delete('/api/services/:id', (ctx, req) => catalog.deleteService(ctx, req, id(req)), owner);
  router.post('/api/services/:id/variants', (ctx, req) => catalog.createVariant(ctx, req, id(req), req.body || {}), owner);
  router.put('/api/service-variants/:id', (ctx, req) => catalog.updateVariant(ctx, req, id(req), req.body || {}), owner);
  router.delete('/api/service-variants/:id', (ctx, req) => catalog.deleteVariant(ctx, req, id(req)), owner);

  // ---- 商品与 SKU ----
  router.get('/api/products', (ctx, req) => catalog.listProducts(ctx, { includeInactive: req.staff.role === 'owner' && req.query.include_inactive === '1' }), front);
  router.post('/api/products', (ctx, req) => catalog.createProduct(ctx, req, req.body || {}), owner);
  router.put('/api/products/:id', (ctx, req) => catalog.updateProduct(ctx, req, id(req), req.body || {}), owner);
  router.delete('/api/products/:id', (ctx, req) => catalog.deleteProduct(ctx, req, id(req)), owner);
  router.post('/api/products/:id/skus', (ctx, req) => catalog.createSku(ctx, req, id(req), req.body || {}), owner);
  router.put('/api/skus/:id', (ctx, req) => catalog.updateSku(ctx, req, id(req), req.body || {}), owner);
  router.delete('/api/skus/:id', (ctx, req) => catalog.deleteSku(ctx, req, id(req)), owner);

  // ---- 库存操作（店长 / 前台） ----
  router.post('/api/skus/:id/stock-in', (ctx, req) => stockIn(ctx, req, { ...(req.body || {}), sku_id: id(req) }), front);
  // 员工 App 扫码入库：已建档条码直接入库；未建档可带 new_product 现场建档后入库（仅老板/前台）
  router.post('/api/app/barcode/stock-in', (ctx, req) => stockInByBarcode(ctx, req, req.body || {}), front);
  router.post('/api/skus/:id/stock-out', (ctx, req) => stockOut(ctx, req, { ...(req.body || {}), sku_id: id(req) }), front);
  router.post('/api/skus/:id/stocktake', (ctx, req) => stocktake(ctx, req, { ...(req.body || {}), sku_id: id(req) }), front);
  router.get('/api/skus/:id/batches', (ctx, req) => listBatches(ctx, { sku_id: id(req) }), front);
  router.get('/api/batches', (ctx, req) => listBatches(ctx, { sku_id: req.query.sku_id ? int(req.query.sku_id, { name: 'SKU', min: 1 }) : undefined }), front);
  router.get('/api/stock/moves', (ctx, req) => {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    return listMoves(ctx, { sku_id: req.query.sku_id ? int(req.query.sku_id, { name: 'SKU', min: 1 }) : undefined, type: req.query.type || undefined, from: req.query.from || undefined, to: req.query.to || undefined, limit, offset });
  }, front);
  router.get('/api/stock/alerts', (ctx) => ({ low_stock: lowStockAlerts(ctx), expiring_batches: expiringAlerts(ctx) }), front);

  // ---- 收款方式 ----
  router.get('/api/payment-methods', (ctx, req) => catalog.listPaymentMethods(ctx, { includeInactive: req.staff.role === 'owner' && req.query.include_inactive === '1' }), staff);
  router.post('/api/payment-methods', (ctx, req) => catalog.createPaymentMethod(ctx, req, req.body || {}), owner);
  router.put('/api/payment-methods/:id', (ctx, req) => catalog.updatePaymentMethod(ctx, req, id(req), req.body || {}), owner);
  router.delete('/api/payment-methods/:id', (ctx, req) => catalog.deletePaymentMethod(ctx, req, id(req)), owner);

  // ---- 积分兑换项目 ----
  router.get('/api/rewards', (ctx, req) => catalog.listRewards(ctx, { includeInactive: req.staff.role === 'owner' && req.query.include_inactive === '1' }), staff);
  router.post('/api/rewards', (ctx, req) => catalog.createReward(ctx, req, req.body || {}), owner);
  router.put('/api/rewards/:id', (ctx, req) => catalog.updateReward(ctx, req, id(req), req.body || {}), owner);
  router.delete('/api/rewards/:id', (ctx, req) => catalog.deleteReward(ctx, req, id(req)), owner);

  // ---- 房型与笼位 ----
  router.get('/api/room-types', (ctx, req) => catalog.listRoomTypes(ctx, { includeInactive: req.staff.role === 'owner' && req.query.include_inactive === '1' }), staff);
  router.post('/api/room-types', (ctx, req) => catalog.createRoomType(ctx, req, req.body || {}), owner);
  router.put('/api/room-types/:id', (ctx, req) => catalog.updateRoomType(ctx, req, id(req), req.body || {}), owner);
  router.delete('/api/room-types/:id', (ctx, req) => catalog.deleteRoomType(ctx, req, id(req)), owner);
  router.get('/api/cages', (ctx) => catalog.listCages(ctx), staff);
  router.post('/api/cages', (ctx, req) => catalog.createCage(ctx, req, req.body || {}), owner);
  router.put('/api/cages/:id', (ctx, req) => catalog.updateCage(ctx, req, id(req), req.body || {}), owner);
  router.delete('/api/cages/:id', (ctx, req) => catalog.deleteCage(ctx, req, id(req)), owner);
  router.get('/api/cages/status', (ctx, req) => listCagesWithStatus(ctx, { from: req.query.from || undefined, to: req.query.to || undefined }), staff);
  router.get('/api/rooms/availability', (ctx, req) => roomAvailability(ctx, { checkin_date: req.query.checkin_date, expected_checkout_date: req.query.expected_checkout_date }), staff);
}
