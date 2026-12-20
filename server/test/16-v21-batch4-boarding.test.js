import test from 'node:test';
import assert from 'node:assert/strict';
import { bootstrapShop, seedShopData, createClient, assertStatus, setClock } from './helpers.js';

async function enablePwa(frontClient, cust, base) {
  const acc = assertStatus(await frontClient.post(`/api/customers/${cust.id}/app-account`, { action: 'enable' }), 200);
  const pwa = createClient(base);
  assertStatus(await pwa.post('/api/pwa/auth/login', { phone: cust.phone, password: acc.generated_password }), 200);
  return pwa;
}
test('v2.1 store boarding pickup fees', async () => {
  const shop = await bootstrapShop();
  const { app, frontClient, groom1Client } = shop;
  try {
    setClock(app.ctx, '2026-12-21T09:00:00+08:00');
    const d = await seedShopData(shop);
    const addr = assertStatus(await frontClient.post(`/api/customers/${d.cust.id}/addresses`, { contact_name: '王', contact_phone: '13800000001', address: '文一路 1 号' }), 200);
    const body = {
      customer_id: d.cust.id,
      pet_id: d.pet1.id,
      room_type_id: d.rtSmall.id,
      cage_id: d.cageA1.id,
      checkin_date: '2026-12-22',
      expected_checkout_date: '2026-12-24',
      pickup: { required: true, at: '2026-12-21 10:00', address_id: addr.id },
      dropoff: { required: true, at: '2026-12-24 18:00', address_id: addr.id },
      errand_staff_id: shop.groomer1.id,
    };
    const b = assertStatus(await frontClient.post('/api/boardings', body), 200);
    assert.equal(b.pickup_fee_cents, 1500);
    assert.equal(b.dropoff_fee_cents, 1500);
    assert.equal(b.pickup_status, 'pending');
    assert.equal(b.errand_staff_name, '美容师阿杰');
    const tasks = assertStatus(await groom1Client.get('/api/errands?source=boarding'), 200);
    assert.equal(tasks.length, 2);
    assert.equal(tasks[0].pet_name, '豆豆');
    assertStatus(await groom1Client.post(`/api/errands/boarding/${b.id}/complete`, { kind: 'pickup' }), 200);
    setClock(app.ctx, '2026-12-22T10:00:00+08:00');
    assertStatus(await frontClient.post(`/api/boardings/${b.id}/checkin`, {}), 200);
    setClock(app.ctx, '2026-12-24T10:00:00+08:00');
    const quote = assertStatus(await frontClient.post(`/api/boardings/${b.id}/checkout-quote`, { checkout_date: '2026-12-24' }), 200);
    assert.equal(quote.days, 2);
    assert.equal(quote.lines.length, 3);
    assert.equal(quote.lines.filter((l) => l.item_type === 'fee').length, 2);
    assert.equal(quote.total_cents, 12000 + 3000);
    const settle = assertStatus(await frontClient.post(`/api/boardings/${b.id}/settle`, { checkout_date: '2026-12-24', payments: [{ method_name: '现金', amount_cents: 15000 }] }), 200);
    assert.equal(settle.order.total_cents, 15000);
    assert.equal(settle.order.items.filter((i) => i.item_type === 'fee').length, 2);
    assert.equal(settle.boarding.status, 'checked_out');
  } finally {
    await app.close();
  }
});
test('v2.1 home boarding flow', async () => {
  const shop = await bootstrapShop();
  const { app, frontClient, owner, groom1Client } = shop;
  try {
    setClock(app.ctx, '2026-12-21T09:00:00+08:00');
    const d = await seedShopData(shop);
    const pwa = await enablePwa(frontClient, d.cust, app.base);
    const addr = assertStatus(await frontClient.post(`/api/customers/${d.cust.id}/addresses`, { contact_name: '王', contact_phone: '13800000001', address: '文一路 1 号' }), 200);
    const home = {
      boarding_type: 'home',
      customer_id: d.cust.id,
      pet_id: d.pet1.id,
      checkin_date: '2026-12-22',
      expected_checkout_date: '2026-12-24',
      visit_time: '10:00',
      address_id: addr.id,
      errand_staff_id: shop.groomer1.id,
    };
    const b = assertStatus(await frontClient.post('/api/boardings', home), 200);
    assert.equal(b.boarding_type, 'home');
    assert.equal(b.status, 'confirmed');
    assert.equal(b.room_type_id, null);
    assert.equal(b.room_type_name, '上门寄养');
    assert.equal(b.daily_rate_cents, 8000);
    assert.equal(b.visit_time, '10:00');
    assert.equal(b.cage_id, null);
    assert.equal((await frontClient.post('/api/boardings', { ...home, visit_time: '21:00' })).status, 400);
    assert.equal((await frontClient.post('/api/boardings', { ...home, expected_checkout_date: '2026-12-21' })).status, 400);
    const overlap = { ...home, checkin_date: '2026-12-24', expected_checkout_date: '2026-12-25' };
    assert.equal((await frontClient.post('/api/boardings', overlap)).status, 409);
    const adjacent = { ...home, checkin_date: '2026-12-25', expected_checkout_date: '2026-12-25' };
    const b2 = assertStatus(await frontClient.post('/api/boardings', adjacent), 200);
    assert.equal(b2.status, 'confirmed');
    assert.equal(b2.expected_checkout_date, '2026-12-25');
    assert.equal((await frontClient.post(`/api/boardings/${b.id}/checkin`, { deposit_cents: 1000, deposit_method: '现金' })).status, 400);
    const checked = assertStatus(await frontClient.post(`/api/boardings/${b.id}/checkin`, {}), 200);
    assert.equal(checked.status, 'in_service');
    assert.ok(checked.actual_checkin_at);
    assert.equal(checked.deposit_cents, 0);
    const log = assertStatus(await frontClient.post(`/api/boardings/${b.id}/logs`, { notes: '上门喂养' }), 200);
    assert.equal(log.notes, '上门喂养');
    assert.equal((await groom1Client.get(`/api/boardings/${b.id}`)).status, 200);
    const groomList = assertStatus(await groom1Client.get('/api/boardings'), 200);
    assert.ok(groomList.some((x) => x.id === b.id && x.status === 'in_service'));
    const pwaBody = { boarding_type: 'home', pet_id: d.pet2.id, checkin_date: '2026-12-23', expected_checkout_date: '2026-12-24', visit_time: '11:00', address_id: addr.id };
    const pb = assertStatus(await pwa.post('/api/pwa/boardings', pwaBody), 200);
    assert.equal(pb.status, 'pending');
    assert.equal(pb.source, 'pwa');
    const pbConfirmed = assertStatus(await frontClient.post(`/api/boardings/${pb.id}/confirm`, {}), 200);
    assert.equal(pbConfirmed.status, 'confirmed');
    const pbIn = assertStatus(await frontClient.post(`/api/boardings/${pb.id}/checkin`, {}), 200);
    assert.equal(pbIn.status, 'in_service');
    const pbQuote = assertStatus(await frontClient.post(`/api/boardings/${pb.id}/checkout-quote`, {}), 200);
    assert.equal(pbQuote.days, 2);
    assert.equal(pbQuote.total_cents, 16000);
    setClock(app.ctx, '2026-12-24T10:00:00+08:00');
    const quote = assertStatus(await frontClient.post(`/api/boardings/${b.id}/checkout-quote`, {}), 200);
    assert.equal(quote.days, 3);
    assert.equal(quote.total_cents, 24000);
    const settle = assertStatus(await frontClient.post(`/api/boardings/${b.id}/settle`, { payments: [{ method_name: '现金', amount_cents: 24000 }] }), 200);
    assert.equal(settle.boarding.status, 'completed');
    assert.equal(settle.order.total_cents, 24000);
    assert.equal(settle.order.items[0].name, '上门寄养');
    assert.equal(settle.order.items[0].item_type, 'boarding');
    const rules = assertStatus(await owner.put('/api/settings/rules', { home_boarding_daily_rate_cents: 9000, home_boarding_member_discount: false, pickup_fee_cents: 2000 }), 200);
    assert.equal(rules.home_boarding_daily_rate_cents, 9000);
    assert.equal(rules.home_boarding_member_discount, false);
    const single = { ...home, pet_id: d.pet2.id, checkin_date: '2026-12-26', expected_checkout_date: '2026-12-26' };
    const b3 = assertStatus(await frontClient.post('/api/boardings', single), 200);
    assert.equal(b3.daily_rate_cents, 9000);
    assert.equal(b3.discount_eligible, 0);
  } finally {
    await app.close();
  }
});
// __NEXT__
