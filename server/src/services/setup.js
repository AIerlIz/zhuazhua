import { all, get, insert, tx } from '../db/db.js';
import { AppError, conflict } from '../lib/errors.js';
import { str, obj, phone as phoneV, hhmmStr } from '../lib/validate.js';
import { hashPassword, timingSafeEqualStr } from '../lib/auth.js';
import { checkRate } from '../lib/http.js';
import { updateStore, setSetting, DEFAULT_SETTINGS, getSetting } from './settings.js';
import { audit } from './audit.js';

export function setupStatus(ctx) {
  return {
    initialized: ctx.isSetupComplete(),
    needs_init_token: Boolean(ctx.initToken),
  };
}

// 预置基础数据：默认收款方式 + 示例三档会员卡（仅在对应表为空时写入）
export function seedDefaults(ctx) {
  tx(ctx, () => {
    const now = ctx.now();
    if (get(ctx, 'SELECT COUNT(*) AS c FROM payment_methods').c === 0) {
      const methods = ['现金', '微信', '支付宝', '银行卡'];
      methods.forEach((name, i) => {
        insert(ctx, 'INSERT INTO payment_methods(name, active, builtin, sort_order, created_at, updated_at) VALUES (?,?,?,?,?,?)', name, 1, 1, i + 1, now, now);
      });
    }
    if (get(ctx, 'SELECT COUNT(*) AS c FROM member_plans').c === 0) {
      const plans = [
        { name: '银卡', price: 19900, months: 12, level: 1, weekday: 9500, holiday: 9800, desc: '有效期 12 个月，工作日 95 折、节假日 98 折' },
        { name: '金卡', price: 39900, months: 12, level: 2, weekday: 9000, holiday: 9500, desc: '有效期 12 个月，工作日 90 折、节假日 95 折' },
        { name: '钻石卡', price: 88800, months: null, level: 3, weekday: 8500, holiday: 9000, desc: '永久有效，工作日 85 折、节假日 90 折' },
      ];
      plans.forEach((p, i) => {
        insert(
          ctx,
          `INSERT INTO member_plans(name, price_cents, duration_months, level, weekday_discount_bp, holiday_discount_bp, opening_discount_type, opening_discount_value, description, active, sort_order, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          p.name,
          p.price,
          p.months,
          p.level,
          p.weekday,
          p.holiday,
          'none',
          0,
          p.desc,
          1,
          i + 1,
          now,
          now
        );
      });
    }
    // 确保默认设置落库（便于后续读取与展示）
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      if (!get(ctx, 'SELECT key FROM settings WHERE key = ?', key)) setSetting(ctx, key, getSetting(ctx, key));
    }
  });
}

export function runSetup(ctx, req, body = {}) {
  if (ctx.isSetupComplete()) throw conflict('系统已完成初始化，不能重复初始化', 'ALREADY_INITIALIZED');
  if (!ctx.initToken) throw new AppError(503, 'INIT_TOKEN_MISSING', '服务器未配置 INIT_TOKEN 环境变量，请先配置后重启服务');
  checkRate(`setup:${req.ip || 'ip'}`, 20, 10 * 60 * 1000);
  const token = str(body.init_token, { name: '初始化令牌', required: true, max: 200 });
  if (!timingSafeEqualStr(token, ctx.initToken)) throw new AppError(403, 'INVALID_INIT_TOKEN', '初始化令牌不正确');

  const store = obj(body.store || {}, { name: '门店信息', required: false });
  const owner = obj(body.owner || {}, { name: '店长账号', required: true });
  const username = str(owner.username, { name: '店长用户名', required: true, min: 2, max: 30 });
  if (!/^[a-zA-Z0-9_.-]+$/.test(username)) throw new AppError(400, 'VALIDATION_ERROR', '用户名只能包含字母、数字、下划线、点或短横线');
  const password = str(owner.password, { name: '登录密码', required: true, min: 6, max: 64, trim: false });
  const name = str(owner.name, { name: '店长姓名', required: true, max: 40 });
  const phone = owner.phone ? phoneV(owner.phone, { name: '手机号', required: false }) : null;
  // 先校验门店字段
  const storePatch = {};
  if (store.name !== undefined) storePatch.name = store.name;
  if (store.phone !== undefined) storePatch.phone = store.phone;
  if (store.address !== undefined) storePatch.address = store.address;
  if (store.open_time !== undefined) storePatch.open_time = hhmmStr(store.open_time, { name: '开始营业时间' });
  if (store.close_time !== undefined) storePatch.close_time = hhmmStr(store.close_time, { name: '结束营业时间' });
  if (store.announcement !== undefined) storePatch.announcement = store.announcement;

  tx(ctx, () => {
    const now = ctx.now();
    const ownerId = insert(
      ctx,
      'INSERT INTO users(username, password_hash, name, role, phone, commission_bp, is_groomer, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      username,
      hashPassword(password),
      name,
      'owner',
      phone,
      null,
      0,
      1,
      now,
      now
    );
    if (Object.keys(storePatch).length > 0) updateStore(ctx, storePatch);
    seedDefaults(ctx);
    audit(ctx, { ...req, staff: { id: ownerId, name } }, 'setup.init', 'user', ownerId, { store_name: storePatch.name || '爪爪宠物' });
  });
  ctx.setSetupComplete(true);
  return { ok: true };
}
