import { all, get, run, insert, tx } from '../db/db.js';
import { conflict, forbidden, notFound, validationError } from '../lib/errors.js';
import { str, int, oneOf, phone as phoneV, bool, flag, optionalStr } from '../lib/validate.js';
import { hashPassword, randomPassword } from '../lib/auth.js';
import { audit } from './audit.js';
import { staffPublic } from './auth.js';

const ROLES = ['owner', 'frontdesk', 'groomer'];

export function listStaff(ctx, { includeInactive = false } = {}) {
  const rows = includeInactive
    ? all(ctx, 'SELECT * FROM users ORDER BY id')
    : all(ctx, 'SELECT * FROM users WHERE active = 1 ORDER BY id');
  return rows.map(staffPublic);
}

// 可接预约 / 可被选为提成归属的员工
export function listGroomers(ctx) {
  return all(ctx, 'SELECT * FROM users WHERE active = 1 AND is_groomer = 1 ORDER BY id').map(staffPublic);
}

export function requireStaff(ctx, id) {
  const u = get(ctx, 'SELECT * FROM users WHERE id = ?', id);
  if (!u) throw notFound('员工不存在');
  return u;
}

export function createStaff(ctx, req, data = {}) {
  const username = str(data.username, { name: '用户名', required: true, min: 2, max: 30 });
  if (!/^[a-zA-Z0-9_.-]+$/.test(username)) throw validationError('用户名只能包含字母、数字、下划线、点或短横线');
  if (get(ctx, 'SELECT id FROM users WHERE username = ?', username)) throw conflict('用户名已被使用', 'USERNAME_EXISTS');
  const password = str(data.password, { name: '初始密码', required: true, min: 6, max: 64, trim: false });
  const name = str(data.name, { name: '姓名', required: true, max: 40 });
  const role = oneOf(data.role, ROLES, { name: '角色' });
  const phone = data.phone ? phoneV(data.phone, { name: '手机号', required: false }) : null;
  const commission_bp = data.commission_bp === undefined || data.commission_bp === null || data.commission_bp === '' ? null : int(data.commission_bp, { name: '提成比例', min: 0, max: 10000 });
  const is_groomer = data.is_groomer === undefined ? (role === 'groomer' ? 1 : 0) : flag(data.is_groomer, 0);
  return tx(ctx, () => {
    const now = ctx.now();
    const id = insert(
      ctx,
      'INSERT INTO users(username, password_hash, name, role, phone, commission_bp, is_groomer, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      username,
      hashPassword(password),
      name,
      role,
      phone,
      commission_bp,
      is_groomer,
      1,
      now,
      now
    );
    audit(ctx, req, 'staff.create', 'user', id, { username, name, role });
    return staffPublic(requireStaff(ctx, id));
  });
}

function activeOwnerCount(ctx) {
  return get(ctx, "SELECT COUNT(*) AS c FROM users WHERE role = 'owner' AND active = 1").c;
}

export function updateStaff(ctx, req, id, data = {}) {
  const u = requireStaff(ctx, id);
  const next = { ...u };
  if (data.name !== undefined) next.name = str(data.name, { name: '姓名', required: true, max: 40 });
  if (data.phone !== undefined) next.phone = data.phone ? phoneV(data.phone, { name: '手机号', required: false }) : null;
  if (data.role !== undefined) {
    const role = oneOf(data.role, ROLES, { name: '角色' });
    if (u.id === req.staff.id && role !== u.role) throw forbidden('不能修改自己的角色');
    if (u.role === 'owner' && role !== 'owner' && u.active && activeOwnerCount(ctx) <= 1) {
      throw conflict('系统至少需要保留一名启用中的店长', 'LAST_OWNER');
    }
    next.role = role;
  }
  if (data.commission_bp !== undefined) {
    next.commission_bp = data.commission_bp === null || data.commission_bp === '' ? null : int(data.commission_bp, { name: '提成比例', min: 0, max: 10000 });
  }
  if (data.is_groomer !== undefined) next.is_groomer = flag(data.is_groomer, 0);
  return tx(ctx, () => {
    run(
      ctx,
      'UPDATE users SET name=?, role=?, phone=?, commission_bp=?, is_groomer=?, updated_at=? WHERE id=?',
      next.name,
      next.role,
      next.phone,
      next.commission_bp,
      next.is_groomer,
      ctx.now(),
      id
    );
    audit(ctx, req, 'staff.update', 'user', id, { name: next.name, role: next.role, commission_bp: next.commission_bp, is_groomer: next.is_groomer });
    return staffPublic(requireStaff(ctx, id));
  });
}

export function setStaffActive(ctx, req, id, active) {
  const u = requireStaff(ctx, id);
  const on = bool(active);
  if (!on && u.id === req.staff.id) throw forbidden('不能停用自己的账号');
  if (!on && u.role === 'owner' && activeOwnerCount(ctx) <= 1) throw conflict('系统至少需要保留一名启用中的店长', 'LAST_OWNER');
  return tx(ctx, () => {
    run(ctx, 'UPDATE users SET active = ?, updated_at = ? WHERE id = ?', on ? 1 : 0, ctx.now(), id);
    if (!on) run(ctx, 'DELETE FROM sessions WHERE user_id = ?', id);
    audit(ctx, req, on ? 'staff.enable' : 'staff.disable', 'user', id, {});
    return staffPublic(requireStaff(ctx, id));
  });
}

export function resetStaffPassword(ctx, req, id, { password } = {}) {
  const u = requireStaff(ctx, id);
  const pw = password ? str(password, { name: '新密码', required: true, min: 6, max: 64, trim: false }) : randomPassword(8);
  return tx(ctx, () => {
    run(ctx, 'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', hashPassword(pw), ctx.now(), id);
    run(ctx, 'DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', id, req.staff.tokenHash || '');
    audit(ctx, req, 'staff.reset_password', 'user', id, { username: u.username });
    return { user: staffPublic(u), generated_password: password ? null : pw };
  });
}

export { optionalStr };
