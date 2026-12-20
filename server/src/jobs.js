import { nowStr, timeOf } from './lib/time.js';
import { getSetting, setSetting, getIcs, getR2Config } from './services/settings.js';
import { expirePendingCardOrders, runMembershipExpiryReminders } from './services/memberships.js';
import { expireRedemptions } from './services/redemptions.js';
import { runAppointmentReminders } from './services/appointments.js';
import { syncIcs } from './services/calendar.js';
import { vaccineReminders } from './services/pets.js';
import { notify } from './services/notifications.js';
import { createBackupWithR2 } from './services/backups.js';
import { cleanupExpiredCareMedia } from './services/mediaCleanup.js';
import { isR2Configured } from './lib/s3.js';

// 一轮定时任务。每分钟调用一次；每日任务通过 jobs_state 记录执行日期，重启后不会重复。
export async function runTick(ctx) {
  const results = {};
  if (!ctx.isSetupComplete()) return results;

  safeRun(results, 'cardExpire', () => expirePendingCardOrders(ctx));
  safeRun(results, 'redeemExpire', () => expireRedemptions(ctx));
  safeRun(results, 'appointmentReminders', () => runAppointmentReminders(ctx));

  const today = ctx.today();
  const state = getSetting(ctx, 'jobs_state') || {};
  let dirty = false;

  // 每日：会员到期提醒
  if (state.member_remind_date !== today) {
    safeRun(results, 'memberReminders', () => runMembershipExpiryReminders(ctx));
    state.member_remind_date = today;
    dirty = true;
  }
  // 每日：疫苗到期提醒
  if (state.vaccine_date !== today) {
    safeRun(results, 'vaccineReminders', () => {
      let created = 0;
      for (const v of vaccineReminders(ctx)) {
        const id = notify(ctx, v.customer_id, {
          type: 'vaccine_due',
          title: '疫苗/驱虫到期提醒',
          body: `宠物「${v.pet_name}」的「${v.name}」将于 ${v.next_due_date} 到期，建议及时安排接种或驱虫。`,
          refType: 'pet',
          refId: v.pet_id,
          dedupeKey: `vaccine-due:${v.id}:${v.next_due_date}`,
        });
        if (id) created += 1;
      }
      return { created };
    });
    state.vaccine_date = today;
    dirty = true;
  }
  // 每日：清理退房 / 预约完成满 3 天的护理与洗护照片、视频（文字记录保留）
  if (state.media_cleanup_date !== today) {
    safeRun(results, 'mediaCleanup', () => cleanupExpiredCareMedia(ctx));
    state.media_cleanup_date = today;
    dirty = true;
  }
  // 每日：节假日 ICS 自动同步
  const ics = getIcs(ctx);
  if (ics.auto_sync && state.ics_date !== today) {
    try {
      const r = await syncIcs(ctx, null);
      results.icsSync = r;
    } catch (err) {
      results.icsSync = { error: err.message };
    }
    state.ics_date = today;
    dirty = true;
  }
  // 每日：凌晨 2 点后自动备份（并上传 R2，如已启用）
  // 先在 jobs_state 记录本次尝试时间再执行，避免进程重启/并发导致重复备份；失败时 10 分钟后重试，成功后当天不再执行
  const hour = Number(timeOf(ctx.now()).slice(0, 2));
  const BACKUP_RETRY_MS = 10 * 60 * 1000;
  if (hour >= 2 && state.backup_date !== today) {
    const lastAttempt = Number(state.backup_attempt_at || 0);
    if (!lastAttempt || Date.now() - lastAttempt > BACKUP_RETRY_MS) {
      state.backup_attempt_at = Date.now();
      setSetting(ctx, 'jobs_state', { ...state });
      try {
        const r = await createBackupWithR2(ctx, null, { kind: 'daily' });
        results.dailyBackup = { file_name: r.file_name, r2: r.r2 };
        state.backup_date = today;
        state.backup_attempt_at = 0;
      } catch (err) {
        results.dailyBackup = { error: err.message };
      }
      dirty = true;
    }
  }

  if (dirty) setSetting(ctx, 'jobs_state', state);
  return results;
}

function safeRun(results, key, fn) {
  try {
    results[key] = fn();
  } catch (err) {
    console.error(`[${nowStr()}] 定时任务 ${key} 失败:`, err);
    results[key] = { error: err && err.message ? err.message : String(err) };
  }
}

export function startJobs(ctx, intervalMs = 60000) {
  if (ctx.disableJobs) return () => {};
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const r = await runTick(ctx);
      if (Object.keys(r).length > 0) {
        const brief = Object.entries(r)
          .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
          .join(' ');
        console.log(`[${nowStr()}] 定时任务: ${brief}`);
      }
    } catch (err) {
      console.error(`[${nowStr()}] 定时任务异常:`, err);
    } finally {
      running = false;
    }
  };
  setTimeout(tick, 3000);
  const timer = setInterval(tick, intervalMs);
  if (timer.unref) timer.unref();
  return () => clearInterval(timer);
}

export { getR2Config, isR2Configured };
