import { all, get, run, insert, tx } from '../db/db.js';
import { badRequest, conflict, notFound, validationError } from '../lib/errors.js';
import { str, phone, int, optionalStr } from '../lib/validate.js';
import { hashPassword, randomPassword } from '../lib/auth.js';
import { audit } from './audit.js';
import { decoratePet } from './pets.js';

export function publicCustomer(c) {
  if (!c) return null;
  return {
    id: c.id,
    name: c.name,
    phone: c.phone,
    wechat: c.wechat,
    notes: c.notes,
    points_balance: c.points_balance,
    app_enabled: Boolean(c.app_enabled),
    has_app_password: Boolean(c.app_password_hash),
    must_change_password: Boolean(c.must_change_password),
    app_last_login_at: c.app_last_login_at,
    status: c.status || 'active',
    merged_into_id: c.merged_into_id || null,
    merged_at: c.merged_at || null,
    created_at: c.created_at,
    updated_at: c.updated_at,
  };
}

export function findCustomer(ctx, id) {
  return get(ctx, 'SELECT * FROM customers WHERE id = ?', id) || null;
}

export function requireCustomer(ctx, id) {
  const c = findCustomer(ctx, id);
  if (!c) throw notFound('客户不存在');
  return c;
}

export function listCustomers(ctx, { q = '', page = 1, pageSize = 20 } = {}) {
  const kw = String(q || '').trim();
  const lim = int(pageSize, { name: 'pageSize', default: 20, min: 1, max: 200 });
  const pg = int(page, { name: 'page', default: 1, min: 1, max: 100000 });
  const where = kw ? "WHERE status = 'active' AND (name LIKE ? OR phone LIKE ?)" : "WHERE status = 'active'";
  const params = kw ? [`%${kw}%`, `%${kw}%`] : [];
  const total = get(ctx, `SELECT COUNT(*) AS c FROM customers ${where}`, ...params).c;
  const rows = all(ctx, `SELECT * FROM customers ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, ...params, lim, (pg - 1) * lim);
  const items = rows.map((c) => ({
    ...publicCustomer(c),
    pets: all(ctx, 'SELECT id, name, species, breed FROM pets WHERE customer_id = ? ORDER BY id', c.id),
  }));
  return { total, page: pg, pageSize: lim, items };
}

// 快捷搜索：用于收银/预约选客户（最多 30 条）
export function searchCustomers(ctx, q) {
  const kw = String(q || '').trim();
  let rows;
  if (!kw) {
    rows = all(ctx, "SELECT * FROM customers WHERE status = 'active' ORDER BY id DESC LIMIT 30");
  } else {
    rows = all(ctx, "SELECT * FROM customers WHERE status = 'active' AND (name LIKE ? OR phone LIKE ?) ORDER BY id DESC LIMIT 30", `%${kw}%`, `%${kw}%`);
  }
  return rows.map((c) => ({
    ...publicCustomer(c),
    pets: all(ctx, 'SELECT id, name, species, breed FROM pets WHERE customer_id = ? ORDER BY id', c.id),
  }));
}

export function getCustomerDetail(ctx, id) {
  const c = requireCustomer(ctx, id);
  const pets = all(ctx, 'SELECT * FROM pets WHERE customer_id = ? ORDER BY id', id).map((p) => decoratePet(ctx, p));
  const memberships = all(
    ctx,
    `SELECT m.*, p.name AS pet_name FROM memberships m JOIN pets p ON p.id = m.pet_id
      WHERE p.customer_id = ? ORDER BY m.id DESC`,
    id
  );
  const recentOrders = all(ctx, 'SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 20', id);
  const out = { ...publicCustomer(c), pets, memberships, recent_orders: recentOrders };
  if (c.status === 'merged') {
    const t = c.merged_into_id ? findCustomer(ctx, c.merged_into_id) : null;
    out.merged_into = t ? { id: t.id, name: t.name, phone: t.phone } : null;
  }
  return out;
}

export function createCustomer(ctx, req, data = {}) {
  const name = str(data.name, { name: '客户姓名', required: true, max: 40 });
  const ph = phone(data.phone, { name: '手机号', required: true });
  const wechat = optionalStr(data.wechat, { name: '微信号', max: 60 });
  const notes = optionalStr(data.notes, { name: '备注', max: 500 });
  if (get(ctx, 'SELECT id FROM customers WHERE phone = ?', ph)) throw conflict('该手机号已存在客户档案', 'PHONE_EXISTS');
  const now = ctx.now();
  const id = tx(ctx, () => {
    const newId = insert(
      ctx,
      'INSERT INTO customers(name, phone, wechat, notes, created_at, updated_at) VALUES (?,?,?,?,?,?)',
      name,
      ph,
      wechat,
      notes,
      now,
      now
    );
    audit(ctx, req, 'customer.create', 'customer', newId, { name, phone: ph });
    return newId;
  });
  return publicCustomer(findCustomer(ctx, id));
}

export function updateCustomer(ctx, req, id, data = {}) {
  const c = requireCustomer(ctx, id);
  if (c.status === 'merged') throw conflict('该客户档案已合并，不能修改', 'CUSTOMER_MERGED');
  const next = { name: c.name, phone: c.phone, wechat: c.wechat, notes: c.notes };
  if (data.name !== undefined) next.name = str(data.name, { name: '客户姓名', required: true, max: 40 });
  if (data.phone !== undefined) {
    const ph = phone(data.phone, { name: '手机号', required: true });
    const dup = get(ctx, 'SELECT id FROM customers WHERE phone = ? AND id != ?', ph, id);
    if (dup) throw conflict('该手机号已存在客户档案', 'PHONE_EXISTS');
    next.phone = ph;
  }
  if (data.wechat !== undefined) next.wechat = optionalStr(data.wechat, { name: '微信号', max: 60 });
  if (data.notes !== undefined) next.notes = optionalStr(data.notes, { name: '备注', max: 500 });
  tx(ctx, () => {
    run(ctx, 'UPDATE customers SET name = ?, phone = ?, wechat = ?, notes = ?, updated_at = ? WHERE id = ?', next.name, next.phone, next.wechat, next.notes, ctx.now(), id);
    audit(ctx, req, 'customer.update', 'customer', id, next);
  });
  return publicCustomer(findCustomer(ctx, id));
}

// 门店为客户开通 / 重置 / 停用客户 App 账号
export function setCustomerAppAccount(ctx, req, id, { action = 'enable' } = {}) {
  const c = requireCustomer(ctx, id);
  if (c.status === 'merged') throw conflict('该客户档案已合并，不能开通或修改 App 账号', 'CUSTOMER_MERGED');
  if (!['enable', 'reset_password', 'disable'].includes(action)) throw validationError('操作类型不合法');
  return tx(ctx, () => {
    const now = ctx.now();
    if (action === 'disable') {
      run(ctx, 'UPDATE customers SET app_enabled = 0, updated_at = ? WHERE id = ?', now, id);
      run(ctx, 'DELETE FROM customer_sessions WHERE customer_id = ?', id);
      audit(ctx, req, 'customer.app_disable', 'customer', id, {});
      return { ...publicCustomer(findCustomer(ctx, id)), generated_password: null };
    }
    let password = null;
    if (action === 'reset_password' || !c.app_password_hash) {
      password = randomPassword(8);
      run(
        ctx,
        'UPDATE customers SET app_password_hash = ?, must_change_password = 1, app_enabled = 1, updated_at = ? WHERE id = ?',
        hashPassword(password),
        now,
        id
      );
      // 重置密码后需重新登录：踢掉旧会话
      run(ctx, 'DELETE FROM customer_sessions WHERE customer_id = ?', id);
      audit(ctx, req, 'customer.app_reset_password', 'customer', id, {});
      return { ...publicCustomer(findCustomer(ctx, id)), generated_password: password };
    }
    run(ctx, 'UPDATE customers SET app_enabled = 1, updated_at = ? WHERE id = ?', now, id);
    audit(ctx, req, 'customer.app_enable', 'customer', id, {});
    return { ...publicCustomer(findCustomer(ctx, id)), generated_password: null };
  });
}

// 合并客户档案：将被合并档案的宠物及全部业务数据迁到主档案，积分相加；被合并档案标记为已合并并释放旧手机号
export function mergeCustomer(ctx, req, targetId, data = {}) {
  const target = requireCustomer(ctx, targetId);
  if (target.status === 'merged') throw conflict('目标档案已合并，不能作为主档案', 'CUSTOMER_MERGED');
  const sourceId = int(data.source_id, { name: '被合并的档案', required: true, min: 1 });
  if (sourceId === targetId) throw validationError('不能将客户合并到自身');
  const source = requireCustomer(ctx, sourceId);
  if (source.status === 'merged') throw conflict('该档案已被合并，不能再次合并', 'CUSTOMER_ALREADY_MERGED');
  return tx(ctx, () => {
    const now = ctx.now();
    const changes = (r) => Number(r.changes || 0);
    const moved = {
      pets: changes(run(ctx, 'UPDATE pets SET customer_id = ?, updated_at = ? WHERE customer_id = ?', targetId, now, sourceId)),
      appointments: changes(run(ctx, 'UPDATE appointments SET customer_id = ?, updated_at = ? WHERE customer_id = ?', targetId, now, sourceId)),
      boardings: changes(run(ctx, 'UPDATE boardings SET customer_id = ?, updated_at = ? WHERE customer_id = ?', targetId, now, sourceId)),
      orders: changes(run(ctx, 'UPDATE orders SET customer_id = ? WHERE customer_id = ?', targetId, sourceId)),
      member_card_orders: changes(run(ctx, 'UPDATE member_card_orders SET customer_id = ? WHERE customer_id = ?', targetId, sourceId)),
      points_ledger: changes(run(ctx, 'UPDATE points_ledger SET customer_id = ? WHERE customer_id = ?', targetId, sourceId)),
      redemptions: changes(run(ctx, 'UPDATE redemptions SET customer_id = ? WHERE customer_id = ?', targetId, sourceId)),
      notifications: changes(run(ctx, 'UPDATE customer_notifications SET customer_id = ? WHERE customer_id = ?', targetId, sourceId)),
    };
    run(ctx, 'DELETE FROM customer_sessions WHERE customer_id = ?', sourceId);
    const addedPoints = Number(source.points_balance) || 0;
    const newBalance = (Number(target.points_balance) || 0) + addedPoints;
    run(ctx, 'UPDATE customers SET points_balance = ?, updated_at = ? WHERE id = ?', newBalance, now, targetId);
    const oldPhone = source.phone;
    const noteAdd = `（已合并至客户档案 #${targetId}「${target.name}」，原手机号 ${oldPhone}）`;
    const nextNotes = source.notes ? `${source.notes} ${noteAdd}` : noteAdd;
    run(
      ctx,
      `UPDATE customers SET status = 'merged', merged_into_id = ?, merged_at = ?, phone = ?, notes = ?, points_balance = 0,
        app_enabled = 0, app_password_hash = NULL, must_change_password = 0, updated_at = ? WHERE id = ?`,
      targetId,
      now,
      `merged:${sourceId}`,
      nextNotes,
      now,
      sourceId
    );
    audit(ctx, req, 'customer.merge', 'customer', targetId, {
      source_id: sourceId,
      source_name: source.name,
      old_phone: oldPhone,
      points_added: addedPoints,
      moved,
    });
    return { ok: true, target_id: targetId, source_id: sourceId, old_phone: oldPhone, points_added: addedPoints, points_balance: newBalance, moved };
  });
}

// 门店直接为客户设置指定密码（可选）
export function setCustomerAppPassword(ctx, req, id, { password } = {}) {
  const c = requireCustomer(ctx, id);
  if (c.status === 'merged') throw conflict('该客户档案已合并，不能设置 App 密码', 'CUSTOMER_MERGED');
  const pw = str(password, { name: '密码', required: true, min: 6, max: 64 });
  return tx(ctx, () => {
    run(ctx, 'UPDATE customers SET app_password_hash = ?, must_change_password = 0, app_enabled = 1, updated_at = ? WHERE id = ?', hashPassword(pw), ctx.now(), id);
    // 门店改密后旧会话立即失效，需用新密码重新登录
    run(ctx, 'DELETE FROM customer_sessions WHERE customer_id = ?', id);
    audit(ctx, req, 'customer.app_set_password', 'customer', id, {});
    return publicCustomer(findCustomer(ctx, id));
  });
}
