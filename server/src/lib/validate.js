import { validationError } from './errors.js';
import { isValidDate, isValidDateTime } from './time.js';

export function str(v, { name = '内容', required = false, max = 200, min = 0, trim = true, allowEmpty = false } = {}) {
  if (v === undefined || v === null) {
    if (required) throw validationError(`${name}不能为空`);
    return null;
  }
  if (typeof v !== 'string') throw validationError(`${name}格式不正确`);
  let s = trim ? v.trim() : v;
  if (s === '' && !allowEmpty) {
    if (required) throw validationError(`${name}不能为空`);
    return null;
  }
  if (s.length < min) throw validationError(`${name}至少 ${min} 个字符`);
  if (s.length > max) throw validationError(`${name}不能超过 ${max} 个字符`);
  return s;
}

export function optionalStr(v, opts = {}) {
  return str(v, { ...opts, required: false });
}

export function int(v, { name = '数值', required = false, min = -Infinity, max = Infinity, default: dflt } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw validationError(`${name}不能为空`);
    if (dflt !== undefined) return dflt;
    return null;
  }
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  if (!Number.isFinite(n) || !Number.isInteger(n)) throw validationError(`${name}必须是整数`);
  if (n < min) throw validationError(`${name}不能小于 ${min}`);
  if (n > max) throw validationError(`${name}不能大于 ${max}`);
  return n;
}

export function num(v, { name = '数值', required = false, min = -Infinity, max = Infinity } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw validationError(`${name}不能为空`);
    return null;
  }
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  if (!Number.isFinite(n)) throw validationError(`${name}必须是数字`);
  if (n < min) throw validationError(`${name}不能小于 ${min}`);
  if (n > max) throw validationError(`${name}不能大于 ${max}`);
  return n;
}

export function bool(v, dflt = false) {
  if (v === undefined || v === null || v === '') return dflt;
  if (typeof v === 'boolean') return v;
  if (v === 1 || v === '1' || v === 'true') return true;
  if (v === 0 || v === '0' || v === 'false') return false;
  return Boolean(v);
}

export function flag(v, dflt = 0) {
  return bool(v, Boolean(dflt)) ? 1 : 0;
}

export function oneOf(v, list, { name = '选项', required = true, default: dflt } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw validationError(`${name}不能为空`);
    return dflt;
  }
  if (!list.includes(v)) throw validationError(`${name}取值不合法`);
  return v;
}

export function phone(v, { name = '手机号', required = true } = {}) {
  const s = str(v, { name, required, max: 20 });
  if (s === null) return null;
  if (!/^1[3-9]\d{9}$/.test(s)) throw validationError(`${name}格式不正确（需为 11 位手机号）`);
  return s;
}

export function dateStr(v, { name = '日期', required = true } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw validationError(`${name}不能为空`);
    return null;
  }
  if (!isValidDate(String(v))) throw validationError(`${name}格式不正确（应为 YYYY-MM-DD）`);
  return String(v);
}

export function dateTimeStr(v, { name = '时间', required = true, withSeconds = false } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw validationError(`${name}不能为空`);
    return null;
  }
  if (!isValidDateTime(String(v), withSeconds)) {
    throw validationError(`${name}格式不正确（应为 YYYY-MM-DD HH:mm）`);
  }
  return String(v);
}

export function hhmmStr(v, { name = '时间点', required = true } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw validationError(`${name}不能为空`);
    return null;
  }
  const s = String(v);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) throw validationError(`${name}格式不正确（应为 HH:mm）`);
  return s;
}

export function arr(v, { name = '列表', required = true, max = 100 } = {}) {
  if (v === undefined || v === null) {
    if (required) throw validationError(`${name}不能为空`);
    return [];
  }
  if (!Array.isArray(v)) throw validationError(`${name}格式不正确`);
  if (v.length > max) throw validationError(`${name}最多 ${max} 项`);
  return v;
}

export function obj(v, { name = '数据', required = true } = {}) {
  if (v === undefined || v === null) {
    if (required) throw validationError(`${name}不能为空`);
    return {};
  }
  if (typeof v !== 'object' || Array.isArray(v)) throw validationError(`${name}格式不正确`);
  return v;
}

export function idParam(v, name = 'ID') {
  return int(v, { name, required: true, min: 1 });
}
