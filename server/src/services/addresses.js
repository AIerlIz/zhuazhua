import { all, get, insert, run, tx } from '../db/db.js';
import { validationError, notFound } from '../lib/errors.js';
import { str, bool, int } from '../lib/validate.js';

function cleanPhone(v) {
  const s = str(v, { name: '联系电话', required: true, max: 20 });
  if (!/^[0-9+\-\s]{5,20}$/.test(s)) throw validationError('联系电话格式不正确');
  return s;
}

export function listAddresses(ctx, customerId) {
  return all(
    ctx,
    'SELECT * FROM customer_addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC',
    customerId
  );
}

export function getAddress(ctx, customerId, id) {
  return get(ctx, 'SELECT * FROM customer_addresses WHERE id = ? AND customer_id = ?', id, customerId);
}

export function addressSnapshot(addr) {
  const base = `${addr.contact_name} ${addr.contact_phone} · ${addr.address}`;
  return addr.note ? `${base}（${addr.note}）` : base;
}

// 校验地址属于该客户并返回记录（预约取送、上门寄养、商品配送引用）
export function requireOwnedAddress(ctx, customerId, addressId, label = '地址') {
  const id = int(addressId, { name: label, required: true, min: 1 });
  const addr = get(ctx, 'SELECT * FROM customer_addresses WHERE id = ? AND customer_id = ?', id, customerId);
  if (!addr) throw validationError(`所选${label}不存在`);
  return addr;
}

export function createAddress(ctx, customerId, data = {}) {
  const now = ctx.now();
  const contactName = str(data.contact_name, { name: '联系人', required: true, max: 30 });
  const contactPhone = cleanPhone(data.contact_phone);
  const address = str(data.address, { name: '详细地址', required: true, max: 200 });
  const note = str(data.note, { name: '备注', max: 100 }) || null;
  return tx(ctx, () => {
    const count = get(ctx, 'SELECT COUNT(*) AS c FROM customer_addresses WHERE customer_id = ?', customerId).c;
    const wantDefault = bool(data.is_default, false) || count === 0;
    if (wantDefault) {
      run(ctx, 'UPDATE customer_addresses SET is_default = 0, updated_at = ? WHERE customer_id = ?', now, customerId);
    }
    const id = insert(
      ctx,
      `INSERT INTO customer_addresses(customer_id, contact_name, contact_phone, address, note, is_default, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?)`,
      customerId,
      contactName,
      contactPhone,
      address,
      note,
      wantDefault ? 1 : 0,
      now,
      now
    );
    return get(ctx, 'SELECT * FROM customer_addresses WHERE id = ?', id);
  });
}

export function updateAddress(ctx, customerId, id, data = {}) {
  const cur = getAddress(ctx, customerId, id);
  if (!cur) throw notFound('地址不存在');
  const now = ctx.now();
  const contactName = data.contact_name !== undefined ? str(data.contact_name, { name: '联系人', required: true, max: 30 }) : cur.contact_name;
  const contactPhone = data.contact_phone !== undefined ? cleanPhone(data.contact_phone) : cur.contact_phone;
  const address = data.address !== undefined ? str(data.address, { name: '详细地址', required: true, max: 200 }) : cur.address;
  const note = data.note !== undefined ? str(data.note, { name: '备注', max: 100 }) || null : cur.note;
  return tx(ctx, () => {
    let isDefault = cur.is_default;
    if (data.is_default !== undefined && bool(data.is_default, false)) {
      run(ctx, 'UPDATE customer_addresses SET is_default = 0, updated_at = ? WHERE customer_id = ?', now, customerId);
      isDefault = 1;
    }
    run(
      ctx,
      'UPDATE customer_addresses SET contact_name = ?, contact_phone = ?, address = ?, note = ?, is_default = ?, updated_at = ? WHERE id = ?',
      contactName,
      contactPhone,
      address,
      note,
      isDefault,
      now,
      id
    );
    return get(ctx, 'SELECT * FROM customer_addresses WHERE id = ?', id);
  });
}

export function deleteAddress(ctx, customerId, id) {
  const cur = getAddress(ctx, customerId, id);
  if (!cur) throw notFound('地址不存在');
  return tx(ctx, () => {
    run(ctx, 'DELETE FROM customer_addresses WHERE id = ?', id);
    if (cur.is_default) {
      const next = get(ctx, 'SELECT id FROM customer_addresses WHERE customer_id = ? ORDER BY id ASC LIMIT 1', customerId);
      if (next) {
        run(ctx, 'UPDATE customer_addresses SET is_default = 1, updated_at = ? WHERE id = ?', ctx.now(), next.id);
      }
    }
    return { ok: true };
  });
}
