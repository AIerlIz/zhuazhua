import { cookieOpts } from '../lib/http.js';
import { staffLogin, staffLogout, changeStaffPassword, customerRegister, customerLogin, customerLogout, customerChangePassword, customerSelf } from '../services/auth.js';
import { runSetup, setupStatus } from '../services/setup.js';
import { getStore } from '../services/settings.js';
import { unreadCount } from '../services/notifications.js';

const STAFF_COOKIE = 'ps_staff';
const CUSTOMER_COOKIE = 'ps_customer';

export default function registerAuth(router) {
  router.get(
    '/api/healthz',
    (ctx) => ({ ok: true, time: ctx.now() }),
    { auth: 'public', allowBeforeSetup: true }
  );
  router.get('/api/setup/status', (ctx) => setupStatus(ctx), { auth: 'public', allowBeforeSetup: true });
  router.post('/api/setup/init', (ctx, req) => runSetup(ctx, req, req.body), { auth: 'public', allowBeforeSetup: true, bodyLimit: 64 * 1024 });

  // ---- 员工登录 ----
  router.post(
    '/api/auth/login',
    (ctx, req) => {
      const result = staffLogin(ctx, req, req.body);
      if ((req.body.client || 'web') !== 'app') {
        req.addCookie(STAFF_COOKIE, result.token, cookieOpts(ctx, req, 7 * 86400));
      }
      return result;
    },
    { auth: 'public' }
  );

  router.post(
    '/api/auth/logout',
    (ctx, req) => {
      const r = staffLogout(ctx, req);
      req.clearCookie(STAFF_COOKIE);
      return r;
    },
    { auth: 'staff' }
  );

  router.get(
    '/api/auth/me',
    (ctx, req) => ({
      user: {
        id: req.staff.id,
        username: req.staff.username,
        name: req.staff.name,
        role: req.staff.role,
        phone: req.staff.phone,
        commission_bp: req.staff.commission_bp,
        is_groomer: Boolean(req.staff.is_groomer),
      },
      store: getStore(ctx),
    }),
    { auth: 'staff' }
  );

  router.post('/api/auth/password', (ctx, req) => changeStaffPassword(ctx, req, req.body), { auth: 'staff' });

  // ---- 客户 PWA 登录 ----
  router.post(
    '/api/pwa/auth/register',
    (ctx, req) => {
      const result = customerRegister(ctx, req, req.body);
      req.addCookie(CUSTOMER_COOKIE, result.token, cookieOpts(ctx, req, 30 * 86400));
      return result;
    },
    { auth: 'public' }
  );

  router.post(
    '/api/pwa/auth/login',
    (ctx, req) => {
      const result = customerLogin(ctx, req, req.body);
      req.addCookie(CUSTOMER_COOKIE, result.token, cookieOpts(ctx, req, 30 * 86400));
      return result;
    },
    { auth: 'public' }
  );

  router.post(
    '/api/pwa/auth/logout',
    (ctx, req) => {
      const r = customerLogout(ctx, req);
      req.clearCookie(CUSTOMER_COOKIE);
      return r;
    },
    { auth: 'customer' }
  );

  router.post('/api/pwa/auth/password', (ctx, req) => customerChangePassword(ctx, req, req.body), { auth: 'customer' });

  router.get(
    '/api/pwa/auth/me',
    (ctx, req) => {
      const c = ctx.db.prepare('SELECT * FROM customers WHERE id = ?').get(req.customer.id);
      return { customer: customerSelf(c), unread: unreadCount(ctx, req.customer.id), store: getStore(ctx) };
    },
    { auth: 'customer' }
  );
}
