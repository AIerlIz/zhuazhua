import test from 'node:test';
import assert from 'node:assert/strict';
import { bootstrapShop, seedShopData, createClient, assertStatus, setClock } from './helpers.js';

async function enablePwa(frontClient, cust, base) {
  const acc = assertStatus(await frontClient.post(`/api/customers/${cust.id}/app-account`, { action: 'enable' }), 200);
  const pwa = createClient(base);
  assertStatus(await pwa.post('/api/pwa/auth/login', { phone: cust.phone, password: acc.generated_password }), 200);
  return pwa;
}

test('v2.1 address book', async () => {
  const shop = await bootstrapShop();
  const { app, frontClient } = shop;
  try {
    setClock(app.ctx, '2026-12-21T09:00:00+08:00');
    const d = await seedShopData(shop);
    const a1 = assertStatus(await frontClient.post(`/api/customers/${d.cust.id}/addresses`, { contact_name: '王', contact_phone: '13800000001', address: '文一路 1 号', note: '电梯' }), 200);
    assert.equal(a1.is_default, 1);
    const a2 = assertStatus(await frontClient.post(`/api/customers/${d.cust.id}/addresses`, { contact_name: '王', contact_phone: '13800000001', address: '江南大道 2 号', is_default: true }), 200);
    assert.equal(a2.is_default, 1);
    let list = assertStatus(await frontClient.get(`/api/customers/${d.cust.id}/addresses`), 200);
    assert.equal(list.length, 2);
    assert.equal(list.find((a) => a.id === a1.id).is_default, 0);
    assertStatus(await frontClient.put(`/api/addresses/${a1.id}`, { contact_name: '王', contact_phone: '13800000001', address: '文一路 1 号 2 单元', is_default: true }), 200);
    list = assertStatus(await frontClient.get(`/api/customers/${d.cust.id}/addresses`), 200);
    assert.equal(list.find((a) => a.id === a1.id).is_default, 1);
    assert.equal(list.find((a) => a.id === a2.id).is_default, 0);
    const pwa = await enablePwa(frontClient, d.cust, app.base);
    assert.equal(assertStatus(await pwa.get('/api/pwa/addresses'), 200).length, 2);
    assertStatus(await frontClient.del(`/api/addresses/${a1.id}`), 200);
    list = assertStatus(await pwa.get('/api/pwa/addresses'), 200);
    assert.equal(list.length, 1);
    assert.equal(list[0].is_default, 1);
    const p3 = assertStatus(await pwa.post('/api/pwa/addresses', { contact_name: '王', contact_phone: '13800000001', address: '莫干山路 3 号' }), 200);
    assert.equal(p3.is_default, 0);
    assertStatus(await pwa.put(`/api/pwa/addresses/${p3.id}`, { is_default: true }), 200);
    list = assertStatus(await pwa.get('/api/pwa/addresses'), 200);
    assert.equal(list.find((a) => a.id === p3.id).is_default, 1);
    assert.equal((await pwa.post('/api/pwa/addresses', { contact_name: '王', contact_phone: 'abc', address: 'x' })).status, 400);
  } finally {
    await app.close();
  }
});

test('v2.1 appointment errands', async () => {
  const shop = await bootstrapShop();
  const { app, frontClient, owner, groom1Client } = shop;
  try {
    setClock(app.ctx, '2026-12-21T09:00:00+08:00');
    const d = await seedShopData(shop);
    const groom2Client = createClient(app.base);
    assertStatus(await groom2Client.post('/api/auth/login', { username: 'groom2', password: 'groom12345' }), 200);
    const pwa = await enablePwa(frontClient, d.cust, app.base);
    const a1 = assertStatus(await frontClient.post(`/api/customers/${d.cust.id}/addresses`, { contact_name: '王', contact_phone: '13800000001', address: '文一路 1 号' }), 200);
    const a2 = assertStatus(await frontClient.post(`/api/customers/${d.cust.id}/addresses`, { contact_name: '王', contact_phone: '13800000001', address: '江南大道 2 号', is_default: true }), 200);
    const base = {
      customer_id: d.cust.id,
      pet_id: d.pet1.id,
      start_at: '2026-12-21 14:00',
      items: [{ variant_id: d.bathSmall.id }],
      groomer_id: shop.groomer1.id,
      pickup: { required: true, at: '2026-12-21 13:00', address_id: a2.id },
      dropoff: { required: true, at: '2026-12-21 16:30', address_id: a1.id },
    };
    const bad1 = { ...base, pickup: { required: true, at: '2026-12-21 15:00', address_id: a2.id } };
    assert.equal((await frontClient.post('/api/appointments', bad1)).status, 400);
    const bad2 = { ...base, pickup: { required: true, at: '2026-12-21 08:00', address_id: a2.id } };
    assert.equal((await frontClient.post('/api/appointments', bad2)).status, 400);
    const bad3 = { ...base, dropoff: { required: true, at: '2026-12-21 13:30', address_id: a1.id } };
    assert.equal((await frontClient.post('/api/appointments', bad3)).status, 400);
    const appt = assertStatus(await frontClient.post('/api/appointments', { ...base, errand_staff_id: shop.groomer2.id }), 200);
    assert.equal(appt.estimated_price_cents, 11000);
    assert.equal(appt.pickup_status, 'pending');
    assert.equal(appt.errand_staff_name, '美容师小雨');
    const svcItem = { item_type: 'service', variant_id: d.bathSmall.id, pet_id: d.pet1.id, groomer_id: shop.groomer1.id };
    const q1 = assertStatus(await frontClient.post('/api/orders/quote', { customer_id: d.cust.id, items: [svcItem], appointment_id: appt.id }), 200);
    assert.equal(q1.lines.length, 3);
    assert.equal(q1.subtotal_cents, 11000);
    assert.equal(q1.total_cents, 11000);
    const feeLines = q1.lines.filter((l) => l.item_type === 'fee');
    assert.equal(feeLines.length, 2);
    assert.equal(feeLines.reduce((s, l) => s + l.unit_price_cents, 0), 3000);
    assert.equal(feeLines.every((l) => l.discount_eligible === 0 && l.member_discount_cents === 0), true);
    const q2 = assertStatus(await frontClient.post('/api/orders/quote', { customer_id: d.cust.id, items: [svcItem], appointment_id: appt.id, manual_discount_cents: 1000 }), 200);
    assert.equal(q2.total_cents, 10000);
    const svcLine = q2.lines.find((l) => l.item_type === 'service');
    assert.equal(svcLine.net_amount_cents, 7000);
    const f2 = q2.lines.filter((l) => l.item_type === 'fee');
    assert.equal(f2.every((l) => l.order_discount_alloc_cents === 0 && l.net_amount_cents === 1500), true);
    const qBad = { customer_id: d.cust.id, items: [svcItem], appointment_id: appt.id, manual_discount_cents: 9000 };
    assert.equal((await frontClient.post('/api/orders/quote', qBad)).status, 400);
    const g2 = assertStatus(await groom2Client.get('/api/errands'), 200);
    assert.equal(g2.length, 2);
    assert.equal(g2.every((t) => t.errand_staff_id === shop.groomer2.id), true);
    assert.equal(assertStatus(await groom1Client.get('/api/errands'), 200).length, 0);
    const deny = await groom1Client.post(`/api/errands/appointment/${appt.id}/complete`, { kind: 'pickup' });
    assert.equal(deny.status, 403);
    const done = assertStatus(await groom2Client.post(`/api/errands/appointment/${appt.id}/complete`, { kind: 'pickup' }), 200);
    assert.ok(done.done_at);
    const again = assertStatus(await groom2Client.post(`/api/errands/appointment/${appt.id}/complete`, { kind: 'pickup' }), 200);
    assert.equal(again.already_done, true);
    const assignPath = `/api/errands/appointment/${appt.id}/assign`;
    assert.equal((await groom1Client.post(assignPath, { kind: 'dropoff', staff_id: shop.groomer1.id })).status, 403);
    assertStatus(await frontClient.post(assignPath, { kind: 'dropoff', staff_id: shop.groomer1.id }), 200);
    const pending1 = assertStatus(await groom1Client.get('/api/errands?status=pending'), 200);
    assert.equal(pending1.length, 1);
    assertStatus(await groom1Client.post(`/api/errands/appointment/${appt.id}/complete`, { kind: 'dropoff' }), 200);
    const apptAfter = assertStatus(await frontClient.get(`/api/appointments/${appt.id}`), 200);
    assert.equal(apptAfter.pickup_status, 'done');
    assert.equal(apptAfter.dropoff_status, 'done');
    const notes = assertStatus(await pwa.get('/api/pwa/notifications'), 200);
    assert.ok(notes.items.some((n) => n.type === 'errand' && n.title === '已上门接宠'));
    const orderPayload = {
      customer_id: d.cust.id,
      appointment_id: appt.id,
      items: [svcItem],
      manual_discount_cents: 1000,
      payments: [{ method_name: '现金', amount_cents: 10000 }],
    };
    const order = assertStatus(await frontClient.post('/api/orders', orderPayload), 200);
    assert.equal(order.total_cents, 10000);
    const orderFees = order.items.filter((i) => i.item_type === 'fee');
    assert.equal(orderFees.length, 2);
    assert.equal(orderFees.every((i) => i.commission_cents === 0), true);
    const apptDone = assertStatus(await frontClient.get(`/api/appointments/${appt.id}`), 200);
    assert.equal(apptDone.status, 'completed');
    const dup = { customer_id: d.cust.id, appointment_id: appt.id, items: [svcItem], payments: [{ method_name: '现金', amount_cents: 11000 }] };
    assert.equal((await frontClient.post('/api/orders', dup)).status, 409);
    const paBody = { pet_id: d.pet2.id, start_at: '2026-12-22 14:00', items: [{ variant_id: d.bathSmall.id }], pickup: { required: true, at: '2026-12-22 13:00', address_id: a1.id } };
    const pa = assertStatus(await pwa.post('/api/pwa/appointments', paBody), 200);
    assert.equal(pa.status, 'pending');
    assert.equal(pa.estimated_price_cents, 9500);
    assert.ok(pa.pickup_address_text.includes('文一路 1 号'));
    const paLate = { ...paBody, pickup: { required: true, at: '2026-12-22 15:00', address_id: a1.id } };
    assert.equal((await pwa.post('/api/pwa/appointments', paLate)).status, 400);
    const paPast = { ...paBody, start_at: '2026-12-21 11:00', pickup: { required: true, at: '2026-12-21 08:30', address_id: a1.id } };
    assert.equal((await pwa.post('/api/pwa/appointments', paPast)).status, 400);
  } finally {
    await app.close();
  }
});
// __NEXT__
