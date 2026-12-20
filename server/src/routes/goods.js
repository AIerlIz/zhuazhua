import { int } from '../lib/validate.js';
import { listGoodsOrders, getGoodsOrderDetail, payGoodsOrder, cancelGoodsOrder } from '../services/goods.js';
import { ROLES } from './roles.js';

const front = { auth: 'staff', roles: ROLES.front };
const staff = { auth: 'staff' };
const idOf = (req) => int(req.params.id, { name: '商品订单', required: true, min: 1 });

export default function registerGoodsOrders(router) {
  // 线上商品订单（需求 16）：门店端列表/详情（所有员工可查看），收款与取消仅老板/前台
  router.get('/api/goods-orders', (ctx, req) => listGoodsOrders(ctx, req.query || {}), staff);
  router.get('/api/goods-orders/:id', (ctx, req) => getGoodsOrderDetail(ctx, idOf(req)), staff);
  router.post('/api/goods-orders/:id/pay', (ctx, req) => payGoodsOrder(ctx, req, idOf(req), req.body || {}), front);
  router.post('/api/goods-orders/:id/cancel', (ctx, req) => cancelGoodsOrder(ctx, req, idOf(req), req.body || {}), front);
}
