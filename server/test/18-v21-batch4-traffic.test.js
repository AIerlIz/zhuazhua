import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { bootstrapShop, seedShopData, createClient, assertStatus } from './helpers.js';
import { openDatabase } from '../src/db/db.js';

function rawGet(base, p, headers = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(base + p);
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: 'GET', headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}
test('v2.1 traffic saving: gzip, etag and static', async () => {
  const shop = await bootstrapShop();
  const { app, frontClient, owner } = shop;
  try {
    const d = await seedShopData(shop);
    const acc = assertStatus(await frontClient.post(`/api/customers/${d.cust.id}/app-account`, { action: 'enable' }), 200);
    const pwa = createClient(app.base);
    assertStatus(await pwa.post('/api/pwa/auth/login', { phone: d.cust.phone, password: acc.generated_password }), 200);
    const cookie = Object.entries(pwa.cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
    for (let i = 0; i < 8; i++) {
      assertStatus(await owner.post('/api/products', { name: `item ${i}`, skus: [{ spec: '1kg', price_cents: 1000 + i }] }), 200);
    }
    const r1 = await rawGet(app.base, '/api/pwa/products', { Cookie: cookie, 'Accept-Encoding': 'gzip' });
    assert.equal(r1.status, 200);
    assert.equal(r1.headers['content-encoding'], 'gzip');
    assert.equal(r1.body[0], 0x1f);
    const parsed = JSON.parse(zlib.gunzipSync(r1.body).toString('utf8'));
    assert.equal(Array.isArray(parsed), true);
    assert.ok(parsed.length >= 3);
    const etag = r1.headers.etag;
    assert.ok(etag);
    const r304 = await rawGet(app.base, '/api/pwa/products', { Cookie: cookie, 'Accept-Encoding': 'gzip', 'If-None-Match': etag });
    assert.equal(r304.status, 304);
    assert.equal(r304.body.length, 0);
    const rPlain = await rawGet(app.base, '/api/pwa/products', { Cookie: cookie });
    assert.equal(rPlain.status, 200);
    assert.equal(rPlain.headers['content-encoding'], undefined);
    assert.equal(JSON.parse(rPlain.body.toString('utf8')).length, parsed.length);
    const adminDir = path.join(app.ctx.publicDir, 'admin');
    fs.mkdirSync(path.join(adminDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(adminDir, 'index.html'), '<!doctype html><div id="app">' + 'hello '.repeat(200) + '</div>');
    fs.writeFileSync(path.join(adminDir, 'assets', 'app.js'), 'console.log("' + 'x'.repeat(400) + '");');
    const h = await rawGet(app.base, '/admin/', { 'Accept-Encoding': 'gzip' });
    assert.equal(h.status, 200);
    assert.equal(h.headers['content-encoding'], 'gzip');
    assert.ok(zlib.gunzipSync(h.body).toString('utf8').includes('hello'));
    assert.equal(h.headers['cache-control'], 'no-cache');
    const h304 = await rawGet(app.base, '/admin/', { 'Accept-Encoding': 'gzip', 'If-None-Match': h.headers.etag });
    assert.equal(h304.status, 304);
    const ha = await rawGet(app.base, '/admin/assets/app.js', { 'Accept-Encoding': 'gzip' });
    assert.equal(ha.status, 200);
    assert.equal(ha.headers['content-encoding'], 'gzip');
    assert.ok(String(ha.headers['cache-control']).includes('immutable'));
    const hp = await rawGet(app.base, '/admin/assets/app.js', {});
    assert.equal(hp.headers['content-encoding'], undefined);
    assert.ok(hp.body.toString('utf8').includes('x'.repeat(400)));
  } finally {
    await app.close();
  }
});
test('v3 database migrates to v4', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-mig-'));
  const p = path.join(dir, 'old.db');
  const db = new DatabaseSync(p);
  db.exec('CREATE TABLE orders (id INTEGER PRIMARY KEY AUTOINCREMENT, order_no TEXT, customer_id INTEGER, subtotal_cents INTEGER NOT NULL, total_cents INTEGER NOT NULL, created_at TEXT NOT NULL)');
  db.exec("CREATE TABLE boardings (id INTEGER PRIMARY KEY AUTOINCREMENT, boarding_no TEXT NOT NULL UNIQUE, customer_id INTEGER NOT NULL, pet_id INTEGER NOT NULL, cage_id INTEGER, room_type_id INTEGER NOT NULL, room_type_name TEXT NOT NULL, daily_rate_cents INTEGER NOT NULL, discount_eligible INTEGER NOT NULL DEFAULT 1, checkin_date TEXT NOT NULL, expected_checkout_date TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'confirmed' CHECK(status IN ('pending','confirmed','in_house','checked_out','cancelled')), source TEXT NOT NULL DEFAULT 'store', belongings TEXT, notes TEXT, deposit_cents INTEGER NOT NULL DEFAULT 0, deposit_method TEXT, deposit_received_at TEXT, deposit_used_cents INTEGER NOT NULL DEFAULT 0, deposit_refunded_cents INTEGER NOT NULL DEFAULT 0, deposit_refund_method TEXT, deposit_refunded_at TEXT, order_id INTEGER, cancelled_reason TEXT, created_by INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)");
  db.exec("CREATE TABLE boarding_care_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, boarding_id INTEGER NOT NULL REFERENCES boardings(id) ON DELETE CASCADE, logged_at TEXT NOT NULL, notes TEXT, visible_to_customer INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL)");
  db.exec("CREATE TABLE order_items (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, item_type TEXT NOT NULL CHECK(item_type IN ('service','product','reward','boarding')), name TEXT NOT NULL, qty INTEGER NOT NULL DEFAULT 1, meta_json TEXT)");
  db.exec("INSERT INTO orders(order_no, customer_id, subtotal_cents, total_cents, created_at) VALUES ('S1', 1, 100, 100, '2026-12-20 10:00:00')");
  db.exec("INSERT INTO order_items(order_id, item_type, name, qty) VALUES (1, 'service', 'bath', 1)");
  db.exec("INSERT INTO boardings(boarding_no, customer_id, pet_id, room_type_id, room_type_name, daily_rate_cents, checkin_date, expected_checkout_date, created_at, updated_at) VALUES ('B1', 1, 1, 1, 'std', 6000, '2026-12-21', '2026-12-22', '2026-12-20 10:00:00', '2026-12-20 10:00:00')");
  db.exec("INSERT INTO boarding_care_logs(boarding_id, logged_at, notes, created_at) VALUES (1, '2026-12-21 12:00', 'fed', '2026-12-21 12:00:00')");
  db.close();
  const db2 = openDatabase(p);
  assert.equal(db2.prepare('PRAGMA user_version').get().user_version, 4);
  const bSql = db2.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='boardings'").get().sql;
  assert.ok(bSql.includes('boarding_type'));
  assert.ok(bSql.includes('in_service'));
  const old = db2.prepare('SELECT * FROM boardings WHERE boarding_no = ?').get('B1');
  assert.equal(old.boarding_type, 'store');
  assert.equal(old.daily_rate_cents, 6000);
  db2.prepare("UPDATE boardings SET status = 'in_service' WHERE id = 1").run();
  const oiSql = db2.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='order_items'").get().sql;
  assert.ok(oiSql.includes("'fee'"));
  db2.prepare("INSERT INTO order_items(order_id, item_type, name) VALUES (1, 'fee', 'f1')").run();
  assert.equal(db2.prepare("SELECT COUNT(*) AS c FROM order_items WHERE item_type = 'fee'").get().c, 1);
  const fks = db2.prepare('PRAGMA foreign_key_list(boarding_care_logs)').all();
  assert.ok(fks.some((f) => f.table === 'boardings'));
  assert.equal(db2.prepare('SELECT COUNT(*) AS c FROM boarding_care_logs').get().c, 1);
  db2.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
