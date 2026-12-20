import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bootstrapShop, seedShopData, assertStatus, createClient, setClock } from './helpers.js';
import { runTick } from '../src/jobs.js';
import { cleanupExpiredCareMedia } from '../src/services/mediaCleanup.js';
import { extractZipToDir } from '../src/lib/zip.js';

const T0 = '2026-12-18T10:00:00+08:00';
const PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function fakeMp4(size = 64) {
  const b = Buffer.alloc(size, 0);
  b.writeUInt32BE(24, 0);
  b.write('ftypmp42', 4, 'latin1');
  b.write('mp42', 8, 'latin1');
  return b;
}
function fakeWebm(size = 48) {
  const b = Buffer.alloc(size, 0);
  b[0] = 0x1a;
  b[1] = 0x45;
  b[2] = 0xdf;
  b[3] = 0xa3;
  return b;
}
function mp4DataUrl(size = 64) {
  return `data:video/mp4;base64,${fakeMp4(size).toString('base64')}`;
}

function buildMultipart(parts, boundary = '----zzcareboundary') {
  const chunks = [];
  for (const p of parts) {
    chunks.push(Buffer.from(`--${boundary}\r\n`));
    let disp = `Content-Disposition: form-data; name="${p.name}"`;
    if (p.filename) disp += `; filename="${p.filename}"`;
    chunks.push(Buffer.from(disp + '\r\n'));
    if (p.contentType) chunks.push(Buffer.from(`Content-Type: ${p.contentType}\r\n`));
    chunks.push(Buffer.from('\r\n'));
    chunks.push(Buffer.isBuffer(p.data) ? p.data : Buffer.from(String(p.data)));
    chunks.push(Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return { buffer: Buffer.concat(chunks), contentType: `multipart/form-data; boundary=${boundary}` };
}

function countFiles(dir) {
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) n += countFiles(abs);
    else if (ent.isFile()) n += 1;
  }
  return n;
}

async function setup() {
  const shop = await bootstrapShop({ nowFn: () => new Date(T0) });
  const data = await seedShopData(shop);
  return { shop, data };
}

test('v2.1 护理视频：不限数量、multipart/JSON 上传、Range 播放、备份媒体包与退房 3 天清理', async () => {
  const { shop, data } = await setup();
  const { app, owner: boss, frontClient, base } = shop;
  const { cust, pet1, rtSmall, cageA2 } = data;
  try {
    const b = assertStatus(
      await frontClient.post('/api/boardings', {
        customer_id: cust.id,
        pet_id: pet1.id,
        room_type_id: rtSmall.id,
        cage_id: cageA2.id,
        checkin_date: '2026-12-18',
        expected_checkout_date: '2026-12-20',
      }),
      200,
      '创建寄养单'
    );
    assertStatus(await frontClient.post(`/api/boardings/${b.id}/checkin`, {}), 200, '办理入住');

    // 1) JSON 方式上传视频（base64 dataURL）
    const log1 = assertStatus(
      await frontClient.post(`/api/boardings/${b.id}/logs`, { food: '吃得很好', videos: [mp4DataUrl(80)] }),
      200,
      'JSON 上传视频'
    );
    assert.equal(log1.video_ids.length, 1);
    assert.equal(log1.videos[0].mime, 'video/mp4');
    assert.equal(log1.videos[0].size_bytes, 80);
    assert.equal(log1.photo_ids.length, 0);

    // 2) multipart 上传：meta + 1 张照片 + 2 个视频（mp4 + webm）
    const mp = buildMultipart([
      { name: 'meta', data: JSON.stringify({ water: '充足', notes: '视频记录', visible_to_customer: true }) },
      { name: 'photos', filename: 'a.png', contentType: 'image/png', data: Buffer.from(PNG_DATA_URL.split(',')[1], 'base64') },
      { name: 'videos', filename: 'b.mp4', contentType: 'video/mp4', data: fakeMp4(120) },
      { name: 'videos', filename: 'c.webm', contentType: 'video/webm', data: fakeWebm(70) },
    ]);
    const log2 = assertStatus(
      await frontClient.req('POST', `/api/boardings/${b.id}/logs`, mp.buffer, { 'Content-Type': mp.contentType }),
      200,
      'multipart 上传照片与视频'
    );
    assert.equal(log2.water, '充足');
    assert.equal(log2.photo_ids.length, 1);
    assert.equal(log2.video_ids.length, 2);
    assert.equal(log2.videos[1].mime, 'video/webm');
    assert.equal(log2.videos[1].size_bytes, 70);

    // 3) 照片仍限 6 张；视频格式校验
    const pngBuf = Buffer.from(PNG_DATA_URL.split(',')[1], 'base64');
    const tooMany = buildMultipart([
      { name: 'meta', data: JSON.stringify({ notes: '超照片数' }) },
      ...Array.from({ length: 7 }, (_, i) => ({ name: 'photos', filename: `p${i}.png`, contentType: 'image/png', data: pngBuf })),
    ]);
    let r = await frontClient.req('POST', `/api/boardings/${b.id}/logs`, tooMany.buffer, { 'Content-Type': tooMany.contentType });
    assert.equal(r.status, 400);
    const logsBefore = assertStatus(await frontClient.get(`/api/boardings/${b.id}/logs`), 200);
    assert.equal(logsBefore.length, 2, '失败请求不应产生护理记录');

    const badVideo = buildMultipart([
      { name: 'meta', data: JSON.stringify({ notes: '错误格式视频' }) },
      { name: 'videos', filename: 'x.avi', contentType: 'video/x-msvideo', data: Buffer.from('not a video file at all') },
    ]);
    r = await frontClient.req('POST', `/api/boardings/${b.id}/logs`, badVideo.buffer, { 'Content-Type': badVideo.contentType });
    assert.equal(r.status, 400);
    assert.equal((await frontClient.get(`/api/boardings/${b.id}/logs`)).data.length, 2);
    // JSON 方式不支持的视频格式 / 超过 6 张照片
    r = await frontClient.post(`/api/boardings/${b.id}/logs`, { videos: ['data:video/mp4;base64,' + Buffer.from('junk').toString('base64')] });
    assert.equal(r.status, 400);
    r = await frontClient.post(`/api/boardings/${b.id}/logs`, { photos: Array(7).fill(PNG_DATA_URL) });
    assert.equal(r.status, 400);

    // 4) 视频 Range 播放（206）
    const vidId = log1.videos[0].id;
    let res = await frontClient.get(`/api/boarding-logs/videos/${vidId}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'video/mp4');
    assert.equal(res.headers.get('accept-ranges'), 'bytes');
    assert.equal(res.data.length, 80);
    res = await frontClient.req('GET', `/api/boarding-logs/videos/${vidId}`, undefined, { Range: 'bytes=0-7' });
    assert.equal(res.status, 206);
    assert.equal(res.headers.get('content-range'), 'bytes 0-7/80');
    assert.equal(res.data.length, 8);
    assert.deepEqual(res.data, fakeMp4(80).subarray(0, 8));
    res = await frontClient.req('GET', `/api/boarding-logs/videos/${vidId}`, undefined, { Range: 'bytes=70-' });
    assert.equal(res.status, 206);
    assert.equal(res.data.length, 10);
    res = await frontClient.req('GET', `/api/boarding-logs/videos/${vidId}`, undefined, { Range: 'bytes=999-' });
    assert.equal(res.status, 416);

    // 5) 客户 PWA：可见记录能看视频（Range）与照片；登录后校验归属
    const acc = assertStatus(await frontClient.post(`/api/customers/${cust.id}/app-account`, { action: 'enable' }), 200);
    const pwa = createClient(base);
    assertStatus(await pwa.post('/api/pwa/auth/login', { phone: cust.phone, password: acc.generated_password }), 200, '客户登录');
    const pwaLogs = assertStatus(await pwa.get(`/api/pwa/boardings/${b.id}/logs`), 200);
    assert.equal(pwaLogs.length, 2);
    res = await pwa.req('GET', `/api/pwa/care-videos/${vidId}`, undefined, { Range: 'bytes=0-3' });
    assert.equal(res.status, 206);
    assert.equal(res.data.length, 4);
    assert.equal((await pwa.get(`/api/pwa/care-photos/${log2.photo_ids[0]}`)).status, 200);
    // 未登录不可访问
    assert.equal((await createClient(base).get(`/api/pwa/care-videos/${vidId}`)).status, 401);

    // 6) 备份纳入照片+视频（媒体 zip 包），可下载并解压；恢复同时还原媒体
    const backupResp = assertStatus(await boss.post('/api/backups', {}), 200, '创建备份');
    const item = backupResp.items[0];
    assert.ok(item.media_file_name && item.media_file_name.endsWith('.media.zip'));
    assert.ok(item.media_size_bytes > 0);
    assert.equal(item.media_exists, true);
    const mediaRes = await boss.get(`/api/backups/${item.id}/media`);
    assert.equal(mediaRes.status, 200);
    assert.equal(mediaRes.data.subarray(0, 4).toString('latin1'), 'PK\u0003\u0004');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zzzip-'));
    try {
      const ex = extractZipToDir(path.join(app.ctx.dataDir, 'backups', item.media_file_name), tmpDir);
      assert.equal(ex.entries, 4, '备份媒体包含 1 张照片 + 3 个视频');
      assert.ok(countFiles(tmpDir) === 4);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    // 备份后再加一条记录与照片 → 恢复备份应回到备份时状态且媒体目录还原
    const log3 = assertStatus(
      await frontClient.post(`/api/boardings/${b.id}/logs`, { notes: '备份后新增', photos: [PNG_DATA_URL] }),
      200
    );
    assertStatus(await boss.post(`/api/backups/${item.id}/restore`, {}), 200, '恢复含媒体备份');
    const afterRestore = assertStatus(await frontClient.get(`/api/boardings/${b.id}/logs`), 200);
    assert.equal(afterRestore.length, 2, '恢复后不含备份后新增的记录');
    assert.ok(!afterRestore.some((l) => l.id === log3.id));
    assert.equal(countFiles(path.join(app.ctx.dataDir, 'photos')), 4, '恢复后媒体目录回到备份时 4 个文件');

    // 7) 退房后 3 天自动清理照片与视频（文字保留）
    assertStatus(
      await frontClient.post(`/api/boardings/${b.id}/settle`, { checkout_date: '2026-12-18', payments: [{ method_name: '现金', amount_cents: 6000 }] }),
      200,
      '退房结算'
    );
    setClock(app.ctx, '2026-12-20T10:00:00+08:00');
    let cleaned = cleanupExpiredCareMedia(app.ctx);
    assert.equal(cleaned.boarding_photos, 0);
    assert.equal(cleaned.boarding_videos, 0);
    assert.equal(countFiles(path.join(app.ctx.dataDir, 'photos')), 4, '未满 3 天不删除');

    setClock(app.ctx, '2026-12-21T10:00:00+08:00');
    const tick = await runTick(app.ctx);
    assert.equal(tick.mediaCleanup.boarding_photos, 1);
    assert.equal(tick.mediaCleanup.boarding_videos, 3);
    assert.equal(countFiles(path.join(app.ctx.dataDir, 'photos')), 0, '满 3 天后删除全部照片和视频文件');

    const staffLogs = assertStatus(await frontClient.get(`/api/boardings/${b.id}/logs`), 200);
    assert.equal(staffLogs.length, 2, '文字记录保留');
    assert.equal(staffLogs.find((l) => l.id === log1.id).video_ids.length, 0);
    assert.equal(staffLogs.find((l) => l.id === log2.id).photo_ids.length, 0);
    assert.equal(staffLogs.find((l) => l.id === log2.id).notes, '视频记录');
    // 历史照片/视频地址不再可用
    assert.equal((await frontClient.get(`/api/boarding-logs/videos/${vidId}`)).status, 404);
    assert.equal((await frontClient.get(`/api/boarding-logs/photos/${log2.photo_ids[0]}`)).status, 404);
    const pwaLogsAfter = assertStatus(await pwa.get(`/api/pwa/boardings/${b.id}/logs`), 200);
    assert.equal(pwaLogsAfter.every((l) => l.photo_ids.length === 0 && l.video_ids.length === 0), true);
  } finally {
    await app.close();
  }
});

test('v2.1 洗护记录：按预约一次一条、分项字段与媒体、权限、PWA 可见与消息、完成 3 天清理、订单服务行补填', async () => {
  const { shop, data } = await setup();
  const { app, owner: boss, frontClient, groom1Client, groomer1, groomer2, base } = shop;
  const { cust, pet1, bathSmall } = data;
  try {
    // 给客户开通 PWA 账号
    const acc = assertStatus(await frontClient.post(`/api/customers/${cust.id}/app-account`, { action: 'enable' }), 200);
    const pwa = createClient(base);
    assertStatus(await pwa.post('/api/pwa/auth/login', { phone: cust.phone, password: acc.generated_password }), 200, '客户登录');

    const appt = assertStatus(
      await frontClient.post('/api/appointments', {
        customer_id: cust.id,
        pet_id: pet1.id,
        groomer_id: groomer1.id,
        items: [{ variant_id: bathSmall.id }],
        start_at: '2026-12-18 14:00',
      }),
      200,
      '创建预约'
    );
    // 未开始服务不能填
    let r = await frontClient.put(`/api/appointments/${appt.id}/grooming-record`, { coat_skin: '偏干' });
    assert.equal(r.status, 409);
    assertStatus(await frontClient.post(`/api/appointments/${appt.id}/status`, { action: 'arrived' }), 200);
    assertStatus(await frontClient.post(`/api/appointments/${appt.id}/status`, { action: 'in_service' }), 200);

    // 初始无记录
    let got = assertStatus(await frontClient.get(`/api/appointments/${appt.id}/grooming-record`), 200);
    assert.equal(got.record, null);

    // 权限：非本单美容师不能填写/查看；本单美容师可填写；美容师可看自己名下
    assert.equal((await createClient(base).req('PUT', `/api/appointments/${appt.id}/grooming-record`, { coat_skin: 'x' })).status, 401);
    const groom2 = createClient(base);
    assertStatus(await groom2.post('/api/auth/login', { username: 'groom2', password: 'groom12345' }), 200);
    r = await groom2.put(`/api/appointments/${appt.id}/grooming-record`, { coat_skin: 'x' });
    assert.equal(r.status, 403);
    assert.equal((await groom2.get(`/api/appointments/${appt.id}/grooming-record`)).status, 403);

    // 美容师填写（JSON 含 1 张照片 + 1 个视频）→ 保存成功并给客户发消息
    let saved = assertStatus(
      await groom1Client.put(`/api/appointments/${appt.id}/grooming-record`, {
        coat_skin: '背部轻微打结，皮肤无红肿',
        style: '泰迪装，耳部留毛',
        advice_feedback: '建议两周后复查',
        notes: '洗澡时比较配合',
        photos: [PNG_DATA_URL],
        videos: [mp4DataUrl(48)],
      }),
      200,
      '美容师填写洗护记录'
    );
    const recId = saved.record.id;
    assert.equal(saved.record.appointment_id, appt.id);
    assert.equal(saved.record.pet_id, pet1.id);
    assert.equal(saved.record.customer_id, cust.id);
    assert.equal(saved.record.coat_skin, '背部轻微打结，皮肤无红肿');
    assert.equal(saved.record.style, '泰迪装，耳部留毛');
    assert.equal(saved.record.advice_feedback, '建议两周后复查');
    assert.equal(saved.record.notes, '洗澡时比较配合');
    assert.equal(saved.record.visible_to_customer, true);
    assert.equal(saved.record.photo_ids.length, 1);
    assert.equal(saved.record.video_ids.length, 1);
    assert.equal(saved.record.videos[0].mime, 'video/mp4');

    // 客户收到消息提醒
    let notesResp = assertStatus(await pwa.get('/api/pwa/notifications'), 200);
    const noteItems = Array.isArray(notesResp) ? notesResp : notesResp.items || [];
    const groomingNotes = noteItems.filter((n) => n.type === 'grooming_record');
    assert.ok(groomingNotes.length >= 1, '保存洗护记录后应通知客户');
    assert.ok(groomingNotes[0].body.includes('豆豆'));

    // 修改（前台）追加照片 + 表单 multipart 上传 1 照片 1 视频；记录仍只有一条
    const mp = buildMultipart([
      { name: 'meta', data: JSON.stringify({ notes: '洗澡时比较配合，吹干后很乖' }) },
      { name: 'photos', filename: 'p.png', contentType: 'image/png', data: Buffer.from(PNG_DATA_URL.split(',')[1], 'base64') },
      { name: 'videos', filename: 'v.mp4', contentType: 'video/mp4', data: fakeMp4(60) },
    ]);
    let updated = assertStatus(
      await frontClient.req('PUT', `/api/appointments/${appt.id}/grooming-record`, mp.buffer, { 'Content-Type': mp.contentType }),
      200,
      '前台修改并追加媒体'
    );
    assert.equal(updated.record.id, recId, '同一预约始终只有一条洗护记录');
    assert.equal(updated.record.coat_skin, '背部轻微打结，皮肤无红肿', '未提交的字段保留原值');
    assert.equal(updated.record.notes, '洗澡时比较配合，吹干后很乖');
    assert.equal(updated.record.photo_ids.length, 2);
    assert.equal(updated.record.video_ids.length, 2);

    // 照片总数上限 6 张（已有 2 张，再传 5 张 → 400）；视频不限数量
    r = await frontClient.put(`/api/appointments/${appt.id}/grooming-record`, { photos: Array(5).fill(PNG_DATA_URL) });
    assert.equal(r.status, 400);
    updated = assertStatus(await frontClient.put(`/api/appointments/${appt.id}/grooming-record`, { videos: [mp4DataUrl(40), mp4DataUrl(44)] }), 200);
    assert.equal(updated.record.video_ids.length, 4);

    // PWA：预约详情包含洗护记录；照片/视频可看（视频 Range）
    const pwaDetail = assertStatus(await pwa.get(`/api/pwa/appointments/${appt.id}`), 200);
    assert.ok(pwaDetail.grooming_record);
    assert.equal(pwaDetail.grooming_record.coat_skin, '背部轻微打结，皮肤无红肿');
    assert.equal(pwaDetail.grooming_record.photo_ids.length, 2);
    assert.equal(pwaDetail.grooming_record.video_ids.length, 4);
    const pwaRec = assertStatus(await pwa.get(`/api/pwa/appointments/${appt.id}/grooming-record`), 200);
    assert.equal(pwaRec.record.id, recId);
    assert.equal((await pwa.get(`/api/pwa/grooming-photos/${updated.record.photo_ids[0]}`)).status, 200);
    let res = await pwa.req('GET', `/api/pwa/grooming-videos/${updated.record.video_ids[0]}`, undefined, { Range: 'bytes=0-3' });
    assert.equal(res.status, 206);
    assert.equal(res.data.length, 4);
    // 其他客户不能看
    const pwaOther = createClient(base);
    assertStatus(await pwaOther.post('/api/pwa/auth/register', { phone: '13900009999', password: 'pass12345', name: '其他客户' }), 200);
    assert.equal((await pwaOther.get(`/api/pwa/appointments/${appt.id}`)).status, 404);
    assert.equal((await pwaOther.get(`/api/pwa/grooming-photos/${updated.record.photo_ids[0]}`)).status, 404);

    // 「对客户可见」关闭：客户看不到记录与媒体，门店仍可见
    const hidden = assertStatus(await frontClient.put(`/api/appointments/${appt.id}/grooming-record`, { visible_to_customer: false }), 200);
    assert.equal(hidden.record.visible_to_customer, false);
    assert.equal(assertStatus(await pwa.get(`/api/pwa/appointments/${appt.id}/grooming-record`), 200).record, null);
    assert.equal(assertStatus(await pwa.get(`/api/pwa/appointments/${appt.id}`), 200).grooming_record, null);
    assert.equal((await pwa.get(`/api/pwa/grooming-photos/${updated.record.photo_ids[0]}`)).status, 404);
    assert.equal((await frontClient.get(`/api/grooming-photos/${updated.record.photo_ids[0]}`)).status, 200);
    res = await frontClient.req('GET', `/api/grooming-videos/${updated.record.video_ids[0]}`, undefined, { Range: 'bytes=0-1' });
    assert.equal(res.status, 206);
    assertStatus(await frontClient.put(`/api/appointments/${appt.id}/grooming-record`, { visible_to_customer: true }), 200);

    // 删除单张媒体（美容师可删自己名下）
    const delPhotoId = updated.record.photo_ids[1];
    assertStatus(await groom1Client.del(`/api/grooming-photos/${delPhotoId}`), 200, '删除洗护照片');
    assert.equal((await frontClient.get(`/api/appointments/${appt.id}/grooming-record`)).data.record.photo_ids.length, 1);
    assert.equal((await groom2.del(`/api/grooming-photos/${updated.record.photo_ids[0]}`)).status, 403);

    // 预约完成 → 第 0 天；满 3 天后清理照片和视频，文字保留
    const done = assertStatus(await frontClient.post(`/api/appointments/${appt.id}/status`, { action: 'completed' }), 200, '预约完成');
    assert.ok(done.completed_at, '记录预约完成时间');
    setClock(app.ctx, '2026-12-20T10:00:00+08:00');
    let cleaned = cleanupExpiredCareMedia(app.ctx);
    assert.equal(cleaned.grooming_photos, 0);
    assert.equal(cleaned.grooming_videos, 0);
    setClock(app.ctx, '2026-12-21T10:00:00+08:00');
    const tick = await runTick(app.ctx);
    assert.equal(tick.mediaCleanup.grooming_photos, 1);
    assert.equal(tick.mediaCleanup.grooming_videos, 4);
    const after = assertStatus(await frontClient.get(`/api/appointments/${appt.id}/grooming-record`), 200).record;
    assert.equal(after.id, recId);
    assert.equal(after.coat_skin, '背部轻微打结，皮肤无红肿');
    assert.equal(after.notes, '洗澡时比较配合，吹干后很乖', '文字记录保留');
    assert.equal(after.photo_ids.length, 0);
    assert.equal(after.video_ids.length, 0);
    assert.equal((await frontClient.get(`/api/grooming-photos/${updated.record.photo_ids[0]}`)).status, 404);
    assert.equal((await frontClient.req('GET', `/api/grooming-videos/${updated.record.video_ids[0]}`, undefined, { Range: 'bytes=0-1' })).status, 404);
    const pwaAfter = assertStatus(await pwa.get(`/api/pwa/appointments/${appt.id}`), 200);
    assert.equal(pwaAfter.grooming_record.photo_ids.length, 0);

    // ---- 直接收银（无预约）订单的服务行补填 ----
    const order = assertStatus(
      await frontClient.post('/api/orders', {
        customer_id: cust.id,
        items: [{ item_type: 'service', variant_id: bathSmall.id, pet_id: pet1.id, groomer_id: groomer1.id }],
        payments: [{ method_name: '现金', amount_cents: bathSmall.price_cents }],
      }),
      200,
      '直接收银开单'
    );
    const svcItem = order.items.find((it) => it.item_type === 'service');
    assert.ok(svcItem);
    let orderRecs = assertStatus(await frontClient.get(`/api/orders/${order.id}/grooming-records`), 200);
    assert.equal(orderRecs.items.length, 1);
    assert.equal(orderRecs.items[0].grooming_record, null);

    // 美容师不能填写无预约的订单洗护记录；老板/前台可填
    r = await groom1Client.put(`/api/order-items/${svcItem.id}/grooming-record`, { coat_skin: '测试' });
    assert.equal(r.status, 403);
    const savedOrderRec = assertStatus(
      await frontClient.post(`/api/order-items/${svcItem.id}/grooming-record`, {
        coat_skin: '毛发蓬松',
        style: '夏季短毛',
        advice_feedback: '一个月后可再修剪',
        notes: '无需预约直接到店',
        photos: [PNG_DATA_URL],
      }),
      200,
      '订单服务行填写洗护记录'
    );
    assert.equal(savedOrderRec.record.appointment_id, null);
    assert.equal(savedOrderRec.record.order_id, order.id);
    assert.equal(savedOrderRec.record.order_item_id, svcItem.id);
    assert.equal(savedOrderRec.record.photo_ids.length, 1);
    // 同一订单服务行再次保存仍是同一条
    const again = assertStatus(await boss.put(`/api/order-items/${svcItem.id}/grooming-record`, { notes: '老板补充备注' }), 200);
    assert.equal(again.record.id, savedOrderRec.record.id);

    orderRecs = assertStatus(await frontClient.get(`/api/orders/${order.id}/grooming-records`), 200);
    assert.equal(orderRecs.items[0].grooming_record.notes, '老板补充备注');
    // PWA 消费记录详情可看到洗护记录与照片
    const pwaOrder = assertStatus(await pwa.get(`/api/pwa/orders/${order.id}`), 200);
    assert.equal(pwaOrder.grooming_records.length, 1);
    assert.equal(pwaOrder.grooming_records[0].coat_skin, '毛发蓬松');
    assert.equal(pwaOrder.grooming_records[0].photo_ids.length, 1);
    assert.equal((await pwa.get(`/api/pwa/grooming-photos/${pwaOrder.grooming_records[0].photo_ids[0]}`)).status, 200);

    // 订单结账（2026-12-21）起 3 天后清理其洗护照片
    setClock(app.ctx, '2026-12-24T10:00:00+08:00');
    cleaned = cleanupExpiredCareMedia(app.ctx);
    assert.equal(cleaned.grooming_photos, 1);
    assert.equal(cleaned.grooming_videos, 0);
    orderRecs = assertStatus(await frontClient.get(`/api/orders/${order.id}/grooming-records`), 200);
    assert.equal(orderRecs.items[0].grooming_record.notes, '老板补充备注', '文字记录保留');
    assert.equal(orderRecs.items[0].grooming_record.photo_ids.length, 0);
    assert.equal((await frontClient.get(`/api/orders/${order.id}/grooming-records`)).status, 200);
  } finally {
    await app.close();
  }
});
