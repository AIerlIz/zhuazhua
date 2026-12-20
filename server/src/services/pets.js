import { all, get, run, insert, tx } from '../db/db.js';
import { conflict, notFound, validationError } from '../lib/errors.js';
import { str, oneOf, dateStr, num, bool, optionalStr, int, flag } from '../lib/validate.js';
import { addDays } from '../lib/time.js';
import { audit } from './audit.js';
import { getRules } from './settings.js';

const SPECIES = ['dog', 'cat', 'other'];
const GENDERS = ['male', 'female'];

function validatePetData(data, existing = null) {
  const out = {};
  const src = { ...(existing || {}), ...data };
  out.name = str(src.name, { name: '宠物名字', required: true, max: 40 });
  out.species = oneOf(src.species || 'dog', SPECIES, { name: '宠物类型' });
  out.breed = optionalStr(src.breed, { name: '品种', max: 60 });
  out.gender = src.gender ? oneOf(src.gender, GENDERS, { name: '性别' }) : null;
  out.birthday = src.birthday ? dateStr(src.birthday, { name: '生日', required: false }) : null;
  out.weight_kg = src.weight_kg === '' || src.weight_kg === null || src.weight_kg === undefined ? null : num(src.weight_kg, { name: '体重(kg)', min: 0, max: 300 });
  out.color = optionalStr(src.color, { name: '毛色', max: 40 });
  out.neutered = src.neutered === null || src.neutered === undefined || src.neutered === '' ? null : bool(src.neutered) ? 1 : 0;
  out.notes = optionalStr(src.notes, { name: '备注', max: 500 });
  const g = src.default_groomer_id;
  out.default_groomer_id = g === undefined || g === null || g === '' || g === 0 ? null : int(g, { name: '默认美容师', min: 1 });
  return out;
}

function assertGroomerUsable(ctx, groomerId) {
  if (groomerId === null) return;
  const g = get(ctx, 'SELECT id, active, is_groomer FROM users WHERE id = ?', groomerId);
  if (!g || !g.active || !g.is_groomer) throw validationError('所选默认美容师不可用，请重新选择');
}

export function listPets(ctx, customerId, { includeAll = false } = {}) {
  const rows = all(ctx, 'SELECT * FROM pets WHERE customer_id = ? ORDER BY id', customerId);
  return rows.map((p) => decoratePet(ctx, p, includeAll));
}

export function decoratePet(ctx, p, includeAll = false) {
  const today = ctx.today();
  const memberships = all(
    ctx,
    `SELECT * FROM memberships WHERE pet_id = ? AND status = 'active' AND (expires_at IS NULL OR expires_at >= ?)
      ORDER BY plan_level DESC, id DESC`,
    p.id,
    today
  );
  const active = memberships[0] || null;
  const defaultGroomer = p.default_groomer_id
    ? get(ctx, 'SELECT id, name FROM users WHERE id = ? AND active = 1 AND is_groomer = 1', p.default_groomer_id) || null
    : null;
  const base = { ...p, neutered: p.neutered === null ? null : Boolean(p.neutered), active_membership: active, default_groomer: defaultGroomer };
  if (includeAll) {
    base.memberships = all(ctx, 'SELECT * FROM memberships WHERE pet_id = ? ORDER BY id DESC', p.id);
    base.vaccines = all(ctx, 'SELECT * FROM vaccine_records WHERE pet_id = ? ORDER BY record_date DESC, id DESC', p.id);
  }
  return base;
}

export function requirePet(ctx, id, customerId = null) {
  const p = get(ctx, 'SELECT * FROM pets WHERE id = ?', id);
  if (!p) throw notFound('宠物不存在');
  if (customerId !== null && p.customer_id !== customerId) throw notFound('宠物不存在');
  return p;
}

export function createPet(ctx, req, customerId, data = {}) {
  const v = validatePetData(data);
  assertGroomerUsable(ctx, v.default_groomer_id);
  return tx(ctx, () => {
    const now = ctx.now();
    const id = insert(
      ctx,
      `INSERT INTO pets(customer_id, name, species, breed, gender, birthday, weight_kg, color, neutered, notes, default_groomer_id, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      customerId,
      v.name,
      v.species,
      v.breed,
      v.gender,
      v.birthday,
      v.weight_kg,
      v.color,
      v.neutered,
      v.notes,
      v.default_groomer_id,
      now,
      now
    );
    audit(ctx, req, 'pet.create', 'pet', id, { customer_id: customerId, name: v.name });
    return decoratePet(ctx, get(ctx, 'SELECT * FROM pets WHERE id = ?', id), true);
  });
}

export function updatePet(ctx, req, id, data = {}, customerId = null) {
  const p = requirePet(ctx, id, customerId);
  const v = validatePetData(data, p);
  if (data.default_groomer_id !== undefined && v.default_groomer_id !== p.default_groomer_id) assertGroomerUsable(ctx, v.default_groomer_id);
  return tx(ctx, () => {
    run(
      ctx,
      `UPDATE pets SET name=?, species=?, breed=?, gender=?, birthday=?, weight_kg=?, color=?, neutered=?, notes=?, default_groomer_id=?, updated_at=? WHERE id=?`,
      v.name,
      v.species,
      v.breed,
      v.gender,
      v.birthday,
      v.weight_kg,
      v.color,
      v.neutered,
      v.notes,
      v.default_groomer_id,
      ctx.now(),
      id
    );
    audit(ctx, req, 'pet.update', 'pet', id, v);
    return decoratePet(ctx, get(ctx, 'SELECT * FROM pets WHERE id = ?', id), true);
  });
}

export function deletePet(ctx, req, id, customerId = null) {
  const p = requirePet(ctx, id, customerId);
  const used =
    get(ctx, 'SELECT COUNT(*) AS c FROM memberships WHERE pet_id = ?', id).c +
    get(ctx, 'SELECT COUNT(*) AS c FROM appointments WHERE pet_id = ?', id).c +
    get(ctx, 'SELECT COUNT(*) AS c FROM boardings WHERE pet_id = ?', id).c +
    get(ctx, 'SELECT COUNT(*) AS c FROM order_items WHERE pet_id = ?', id).c;
  if (used > 0) throw conflict('该宠物已有会员、预约、寄养或消费记录，不能删除', 'PET_IN_USE');
  return tx(ctx, () => {
    run(ctx, 'DELETE FROM vaccine_records WHERE pet_id = ?', id);
    run(ctx, 'DELETE FROM pets WHERE id = ?', id);
    audit(ctx, req, 'pet.delete', 'pet', id, { customer_id: p.customer_id, name: p.name });
    return { ok: true };
  });
}

// ---- 疫苗 / 驱虫记录 ----
const VACCINE_TYPES = ['vaccine', 'rabies', 'deworm', 'other'];

export function listVaccines(ctx, petId) {
  return all(ctx, 'SELECT * FROM vaccine_records WHERE pet_id = ? ORDER BY record_date DESC, id DESC', petId);
}

export function addVaccine(ctx, req, petId, data = {}) {
  requirePet(ctx, petId);
  const type = oneOf(data.type || 'vaccine', VACCINE_TYPES, { name: '记录类型' });
  const name = str(data.name, { name: '疫苗/驱虫名称', required: true, max: 60 });
  const record_date = dateStr(data.record_date || ctx.today(), { name: '接种日期' });
  const next_due_date = data.next_due_date ? dateStr(data.next_due_date, { name: '下次到期日期', required: false }) : null;
  const notes = optionalStr(data.notes, { name: '备注', max: 300 });
  if (next_due_date && next_due_date < record_date) throw conflict('下次到期日期不能早于接种日期', 'VALIDATION');
  const id = tx(ctx, () => {
    const newId = insert(
      ctx,
      'INSERT INTO vaccine_records(pet_id, type, name, record_date, next_due_date, notes, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)',
      petId,
      type,
      name,
      record_date,
      next_due_date,
      notes,
      req && req.staff ? req.staff.id : null,
      ctx.now()
    );
    audit(ctx, req, 'vaccine.create', 'pet', petId, { id: newId, name });
    return newId;
  });
  return get(ctx, 'SELECT * FROM vaccine_records WHERE id = ?', id);
}

export function updateVaccine(ctx, req, id, data = {}) {
  const row = get(ctx, 'SELECT * FROM vaccine_records WHERE id = ?', id);
  if (!row) throw notFound('记录不存在');
  const merged = { ...row, ...data };
  const type = oneOf(merged.type, VACCINE_TYPES, { name: '记录类型' });
  const name = str(merged.name, { name: '疫苗/驱虫名称', required: true, max: 60 });
  const record_date = dateStr(merged.record_date, { name: '接种日期' });
  const next_due_date = merged.next_due_date ? dateStr(merged.next_due_date, { name: '下次到期日期', required: false }) : null;
  const notes = optionalStr(merged.notes, { name: '备注', max: 300 });
  if (next_due_date && next_due_date < record_date) throw conflict('下次到期日期不能早于接种日期', 'VALIDATION');
  tx(ctx, () => {
    run(ctx, 'UPDATE vaccine_records SET type=?, name=?, record_date=?, next_due_date=?, notes=? WHERE id=?', type, name, record_date, next_due_date, notes, id);
    audit(ctx, req, 'vaccine.update', 'pet', row.pet_id, { id });
  });
  return get(ctx, 'SELECT * FROM vaccine_records WHERE id = ?', id);
}

export function deleteVaccine(ctx, req, id) {
  const row = get(ctx, 'SELECT * FROM vaccine_records WHERE id = ?', id);
  if (!row) throw notFound('记录不存在');
  tx(ctx, () => {
    run(ctx, 'DELETE FROM vaccine_records WHERE id = ?', id);
    audit(ctx, req, 'vaccine.delete', 'pet', row.pet_id, { id });
  });
  return { ok: true };
}

// 即将到期的疫苗提醒（供定时任务/首页提示使用）
export function vaccineReminders(ctx) {
  const today = ctx.today();
  const rules = getRules(ctx);
  const limit = addDays(today, rules.vaccine_remind_days);
  return all(
    ctx,
    `SELECT v.*, p.name AS pet_name, p.customer_id
       FROM vaccine_records v JOIN pets p ON p.id = v.pet_id
      WHERE v.next_due_date IS NOT NULL AND v.next_due_date >= ? AND v.next_due_date <= ?
      ORDER BY v.next_due_date`,
    today,
    limit
  );
}
