import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootstrapShop, createClient } from './helpers.js';

const T0 = '2026-12-18T10:00:00+08:00';

test('员工登录限流按账号计数：其他账号成功登录不会清空目标账号的失败计数', async () => {
  const shop = await bootstrapShop({ nowFn: () => new Date(T0) });
  const { app, base } = shop;
  try {
    const c = createClient(base);
    // 针对 boss 连续 10 次错误密码
    for (let i = 0; i < 10; i++) {
      const r = await c.post('/api/auth/login', { username: 'boss', password: 'wrong-pass' });
      assert.equal(r.status, 401);
    }
    // 攻击者用自己的有效账号成功登录：只清理该账号自身计数，不清空共享 IP 桶或 boss 的计数
    const ok = await c.post('/api/auth/login', { username: 'front', password: 'front12345' });
    assert.equal(ok.status, 200);
    // boss 的第 11 次尝试被按账号限流（即使这次密码正确）
    const blocked = await c.post('/api/auth/login', { username: 'boss', password: 'boss12345' });
    assert.equal(blocked.status, 429);
    // 其他账号不受影响
    const other = await createClient(base).post('/api/auth/login', { username: 'groom1', password: 'groom12345' });
    assert.equal(other.status, 200);
  } finally {
    await app.close();
  }
});
