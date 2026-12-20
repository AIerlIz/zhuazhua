import { fileResponse } from '../lib/http.js';
import { validationError } from '../lib/errors.js';
import { getDashboard } from '../services/dashboard.js';
import {
  revenueSummary,
  revenueTrend,
  rankings,
  commissionReport,
  productProfitReport,
  exportOrdersCsv,
  exportCommissionCsv,
  exportProductProfitCsv,
  exportRevenueCsv,
  exportMembersCsv,
} from '../services/reports.js';
import { ROLES } from './roles.js';

const owner = { auth: 'staff', roles: ROLES.owner };
const front = { auth: 'staff', roles: ROLES.front };

export default function registerReports(router) {
  router.get('/api/dashboard', (ctx) => getDashboard(ctx), front);

  router.get('/api/reports/summary', (ctx, req) => revenueSummary(ctx, { from: req.query.from, to: req.query.to }), owner);
  router.get('/api/reports/trend', (ctx, req) => revenueTrend(ctx, { from: req.query.from, to: req.query.to }), owner);
  router.get('/api/reports/rankings', (ctx, req) => rankings(ctx, { from: req.query.from, to: req.query.to, limit: req.query.limit }), owner);
  router.get('/api/reports/commission', (ctx, req) => commissionReport(ctx, { from: req.query.from, to: req.query.to }), owner);
  router.get('/api/reports/product-profit', (ctx, req) => productProfitReport(ctx, { from: req.query.from, to: req.query.to }), owner);

  router.get('/api/reports/export/:type', (ctx, req) => {
    const params = { from: req.query.from, to: req.query.to };
    let out;
    switch (req.params.type) {
      case 'orders':
        out = exportOrdersCsv(ctx, params);
        break;
      case 'commission':
        out = exportCommissionCsv(ctx, params);
        break;
      case 'product-profit':
        out = exportProductProfitCsv(ctx, params);
        break;
      case 'revenue':
        out = exportRevenueCsv(ctx, params);
        break;
      case 'members':
        out = exportMembersCsv(ctx);
        break;
      default:
        throw validationError('不支持的导出类型');
    }
    return fileResponse(Buffer.from(out.csv, 'utf8'), 'text/csv; charset=utf-8', out.filename);
  }, owner);
}
