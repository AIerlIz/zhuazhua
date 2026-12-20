import { get, run, insert, tx } from '../db/db.js';
import { AppError, conflict, forbidden, unauthorized, validationError } from '../lib/errors.js';
import { str, phone, oneOf } from '../lib/validate.js';
import { hashPassword, verifyPassword, randomToken, sha256 } from '../lib/auth.js';
import { addHours } from '../lib/time.js';
import { checkRate, clearRate } from '../lib/http.js';
import { audit } from './audit.js';
import { notify } from './notifications.js';

export function staffPublic(u) {
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    role: u.role,
    phone: u.phone,
    commission_bp: u.commission_bp,
    is_groomer: Boolean(u.is_groomer),
    active: Boolean(u.active),
    created_at: u.created_at,
    updated_at: u.updated_at,
  };
}

function validatePassword(pw, name = '密码') {
  const p = str(pw, { name, required: true, min: 6, max: 64, trim: false });
  return p;
}

export function staffLogin(ctx, req, body = {}) {
  const username = str(body.username, { name: '用户名', required: true, max: 40 });
  const ipKey = `staff-login:${req.ip || 'ip'}`;
  const userKey = `staff-login-user:${username.toLowerCase()}`;
  checkRate(ipKey, 30, 5 * 60 * 1000);
  checkRate(userKey, 10, 5 * 60 * 1000);
  const password = String(body.password ?? '');
  const user = get(ctx, 'SELECT * FROM users WHERE username = ?', username);
  if (!user || !user.active || !verifyPassword(password, user.password_hash)) {
    throw new AppError(401, 'INVALID_CREDENTIALS', '用户名或密码错误');
  }
  // 仅清理该账号自身的失败计数，不能用其他账号的成功登录清空共享 IP 限流桶
  clearRate(userKey);
  const client = body.client === 'app' ? 'app' : 'web';
  const token = randomToken(32);
  const ttlHours = client === 'app' ? 24 * 30 : 24 * 7;
  const now = ctx.now();
  const expiresAt = addHours(now, ttlHours);
  insert(
    ctx,
    'INSERT INTO sessions(token_hash, user_id, kind, created_at, expires_at, last_seen_at, ip, user_agent) VALUES (?,?,?,?,?,?,?,?)',
    sha256(token),
    user.id,
    client,
    now,
    expiresAt,
    now,
    req.ip || null,
    String(req.headers['user-agent'] || '').slice(0, 200)
  );
  audit(ctx, { ...req, staff: { id: user.id, name: user.name } }, 'auth.staff_login', 'user', user.id, { client });
  return { token, expires_at: expiresAt, user: staffPublic(user) };
}

export function staffLogout(ctx, req) {
  if (req.staff && req.staff.tokenHash) {
    run(ctx, 'DELETE FROM sessions WHERE token_hash = ?', req.staff.tokenHash);
  }
  return { ok: true };
}

export function changeStaffPassword(ctx, req, body = {}) {
  const oldPw = String(body.old_password ?? '');
  const newPw = validatePassword(body.new_password, '新密码');
  const u = get(ctx, 'SELECT * FROM users WHERE id = ?', req.staff.id);
  if (!u || !verifyPassword(oldPw, u.password_hash)) throw new AppError(400, 'WRONG_PASSWORD', '原密码不正确');
  if (oldPw === newPw) throw validationError('新密码不能与原密码相同');
  tx(ctx, () => {
    run(ctx, 'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', hashPassword(newPw), ctx.now(), u.id);
    run(ctx, 'DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', u.id, req.staff.tokenHash || '');
    audit(ctx, req, 'auth.change_password', 'user', u.id, {});
  });
  return { ok: true };
}

// ============ 客户端（客户 PWA） ============
export function customerRegister(ctx, req, body = {}) {
  const key = `cust-reg:${req.ip || 'ip'}`;
  checkRate(key, 10, 10 * 60 * 1000);
  const ph = phone(body.phone, { name: '手机号', required: true });
  const password = validatePassword(body.password, '密码');
  const name = String(body.name ?? '').trim().slice(0, 40) || `顾客${ph.slice(-4)}`;
  const existing = get(ctx, 'SELECT * FROM customers WHERE phone = ?', ph);
  if (existing) {
    throw new AppError(409, 'NEED_STORE_ACTIVATION', '该手机号已在门店登记，请到店开通客户 App 账号');
  }
  const now = ctx.now();
  const customerId = tx(ctx, () => {
    const id = insert(
      ctx,
      'INSERT INTO customers(name, phone, app_enabled, app_password_hash, must_change_password, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
      name,
      ph,
      1,
      hashPassword(password),
      0,
      now,
      now
    );
    audit(ctx, { ...req, customer: { id, name } }, 'auth.customer_register', 'customer', id, { phone: ph });
    notify(ctx, id, {
      type: 'account',
      title: '欢迎加入爪爪宠物',
      body: '您的账号已注册成功，可以在线预约洗护、查看寄养记录、管理会员卡和积分兑换。',
    });
    return id;
  });
  const token = randomToken(32);
  insert(
    ctx,
    'INSERT INTO customer_sessions(token_hash, customer_id, created_at, expires_at, last_seen_at, ip, user_agent) VALUES (?,?,?,?,?,?,?)',
    sha256(token),
    customerId,
    now,
    addHours(now, 24 * 30),
    now,
    req.ip || null,
    String(req.headers['user-agent'] || '').slice(0, 200)
  );
  const c = get(ctx, 'SELECT * FROM customers WHERE id = ?', customerId);
  return { token, customer: customerSelf(c) };
}

export function customerSelf(c) {
  return {
    id: c.id,
    name: c.name,
    phone: c.phone,
    points_balance: c.points_balance,
    must_change_password: Boolean(c.must_change_password),
    created_at: c.created_at,
  };
}

export function customerLogin(ctx, req, body = {}) {
  const ph = str(body.phone, { name: '手机号', required: true, max: 20 });
  const key = `cust-login:${req.ip || 'ip'}:${ph}`;
  checkRate(key, 20, 10 * 60 * 1000);
  const password = String(body.password ?? '');
  const c = get(ctx, 'SELECT * FROM customers WHERE phone = ?', ph);
  if (!c || c.status === 'merged' || !c.app_enabled || !c.app_password_hash) {
    throw new AppError(403, 'APP_NOT_ENABLED', '客户 App 账号未开通，请联系门店到店开通');
  }
  if (!verifyPassword(password, c.app_password_hash)) {
    throw new AppError(401, 'INVALID_CREDENTIALS', '手机号或密码错误');
  }
  clearRate(key);
  const now = ctx.now();
  const token = randomToken(32);
  run(ctx, 'UPDATE customers SET app_last_login_at = ? WHERE id = ?', now, c.id);
  insert(
    ctx,
    'INSERT INTO customer_sessions(token_hash, customer_id, created_at, expires_at, last_seen_at, ip, user_agent) VALUES (?,?,?,?,?,?,?)',
    sha256(token),
    c.id,
    now,
    addHours(now, 24 * 30),
    now,
    req.ip || null,
    String(req.headers['user-agent'] || '').slice(0, 200)
  );
  return { token, customer: customerSelf(c) };
}

export function customerLogout(ctx, req) {
  if (req.customer && req.customer.tokenHash) {
    run(ctx, 'DELETE FROM customer_sessions WHERE token_hash = ?', req.customer.tokenHash);
  }
  return { ok: true };
}

export function customerChangePassword(ctx, req, body = {}) {
  const oldPw = String(body.old_password ?? '');
  const newPw = validatePassword(body.new_password, '新密码');
  const c = get(ctx, 'SELECT * FROM customers WHERE id = ?', req.customer.id);
  if (!c || !verifyPassword(oldPw, c.app_password_hash || '')) throw new AppError(400, 'WRONG_PASSWORD', '原密码不正确');
  if (oldPw === newPw) throw validationError('新密码不能与原密码相同');
  tx(ctx, () => {
    run(ctx, 'UPDATE customers SET app_password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?', hashPassword(newPw), ctx.now(), c.id);
    run(ctx, 'DELETE FROM customer_sessions WHERE customer_id = ? AND token_hash != ?', c.id, req.customer.tokenHash || '');
    audit(ctx, req, 'auth.customer_change_password', 'customer', c.id, {});
  });
  return { ok: true };
}

export { oneOf, forbidden, unauthorized };
