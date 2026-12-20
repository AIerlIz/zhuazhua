import { all, get } from '../db/db.js';
import { nowStr, timeOf, addDays } from '../lib/time.js';
import { getRules } from './settings.js';
import { dayInfo } from './calendar.js';
import { lowStockAlerts, expiringAlerts } from './inventory.js';
import { expiringMemberships } from './memberships.js';
import { vaccineReminders } from './pets.js';
import { APPT_STATUS_LABELS } from './appointments.js';

// 首页工作台：今日经营概览（店长 / 前台）
export function getDashboard(ctx) {
  const today = ctx.today();
  const start = `${today} 00:00:00`;
  const end = `${today} 23:59:59`;
  const rules = getRules(ctx);

  // ---- 今日营收 ----
  const todayAgg = get(
    ctx,
    `SELECT COUNT(*) AS order_count, COALESCE(SUM(total_cents), 0) AS total_cents
       FROM orders WHERE status = 'paid' AND created_at >= ? AND created_at <= ?`,
    start,
    end
  );
  const feeAgg = get(
    ctx,
    `SELECT COUNT(*) AS count, COALESCE(SUM(payable_cents), 0) AS fee_cents FROM member_card_orders WHERE status = 'paid' AND paid_at >= ? AND paid_at <= ?`,
    start,
    end
  );
  const refundAgg = get(ctx, "SELECT COUNT(*) AS c, COALESCE(SUM(total_cents), 0) AS amt FROM orders WHERE status = 'refunded' AND refunded_at >= ? AND refunded_at <= ?", start, end);
  const todayRevenue = {
    order_count: Number(todayAgg.order_count),
    order_total_cents: Number(todayAgg.total_cents),
    member_order_count: Number(feeAgg.count),
    member_fee_cents: Number(feeAgg.fee_cents),
    total_cents: Number(todayAgg.total_cents) + Number(feeAgg.fee_cents),
    refund_count: Number(refundAgg.c),
    refund_amount_cents: Number(refundAgg.amt),
  };

  // ---- 今日预约 ----
  const appts = all(
    ctx,
    `SELECT a.*, c.name AS customer_name, c.phone AS customer_phone, p.name AS pet_name, u.name AS groomer_name,
            (SELECT GROUP_CONCAT(ai.service_name || '·' || ai.variant_name, '、') FROM appointment_items ai WHERE ai.appointment_id = a.id) AS items_text
       FROM appointments a JOIN customers c ON c.id = a.customer_id JOIN pets p ON p.id = a.pet_id LEFT JOIN users u ON u.id = a.groomer_id
      WHERE substr(a.start_at, 1, 10) = ? ORDER BY a.start_at`,
    today
  );
  const apptCounts = {};
  for (const a of appts) apptCounts[a.status] = (apptCounts[a.status] || 0) + 1;
  const activeAppts = appts.filter((a) => ['pending', 'booked', 'arrived', 'in_service'].includes(a.status)).map((a) => ({ ...a, status_label: APPT_STATUS_LABELS[a.status] }));

  // ---- 今日寄养 ----
  const checkinsToday = all(
    ctx,
    `SELECT b.id, b.boarding_no, b.status, b.room_type_name, b.expected_checkout_date, b.cage_id, c.name AS customer_name, c.phone AS customer_phone, p.name AS pet_name, g.code AS cage_code
       FROM boardings b JOIN customers c ON c.id = b.customer_id JOIN pets p ON p.id = b.pet_id LEFT JOIN cages g ON g.id = b.cage_id
      WHERE b.checkin_date = ? AND b.status IN ('pending','confirmed') ORDER BY b.id`,
    today
  );
  const checkoutsToday = all(
    ctx,
    `SELECT b.id, b.boarding_no, b.status, b.room_type_name, b.checkin_date, b.expected_checkout_date, c.name AS customer_name, c.phone AS customer_phone, p.name AS pet_name, g.code AS cage_code
       FROM boardings b JOIN customers c ON c.id = b.customer_id JOIN pets p ON p.id = b.pet_id LEFT JOIN cages g ON g.id = b.cage_id
      WHERE b.status = 'in_house' AND b.expected_checkout_date <= ? ORDER BY b.expected_checkout_date, b.id`,
    today
  );
  const inHouseCount = get(ctx, "SELECT COUNT(*) AS c FROM boardings WHERE status = 'in_house'").c;
  const overdue = checkoutsToday.filter((b) => b.expected_checkout_date < today);
  const careMissing = all(
    ctx,
    `SELECT b.id, b.boarding_no, b.room_type_name, b.checkin_date, p.name AS pet_name, g.code AS cage_code
       FROM boardings b JOIN pets p ON p.id = b.pet_id LEFT JOIN cages g ON g.id = b.cage_id
      WHERE b.status = 'in_house' AND NOT EXISTS (SELECT 1 FROM boarding_care_logs l WHERE l.boarding_id = b.id AND substr(l.logged_at, 1, 10) = ?)
      ORDER BY b.id`,
    today
  );
  const pendingBoardings = get(ctx, "SELECT COUNT(*) AS c FROM boardings WHERE status = 'pending'").c;

  // ---- 待处理事项 ----
  const pendingCardOrders = get(ctx, "SELECT COUNT(*) AS c FROM member_card_orders WHERE status = 'pending_payment'").c;
  const pendingRedemptions = get(ctx, "SELECT COUNT(*) AS c FROM redemptions WHERE status = 'pending'").c;
  const lowStock = lowStockAlerts(ctx);
  const expiring = expiringAlerts(ctx);
  const expiringMembers = expiringMemberships(ctx);
  const vaccines = vaccineReminders(ctx);

  return {
    date: today,
    day_info: dayInfo(ctx, today),
    today_revenue: todayRevenue,
    appointments: {
      total: appts.length,
      counts: apptCounts,
      pending: apptCounts.pending || 0,
      list: activeAppts,
    },
    boarding: {
      checkins_today: checkinsToday,
      checkouts_today: checkoutsToday,
      overdue_count: overdue.length,
      in_house_count: inHouseCount,
      care_missing: careMissing,
      pending_count: pendingBoardings,
    },
    todos: {
      pending_card_orders: pendingCardOrders,
      pending_redemptions: pendingRedemptions,
      pending_appointments: apptCounts.pending || 0,
      pending_boardings: pendingBoardings,
    },
    alerts: {
      low_stock: lowStock,
      expiring_batches: expiring,
      expiring_memberships: expiringMembers.map((m) => ({ id: m.id, member_no: m.member_no, plan_name: m.plan_name, expires_at: m.expires_at, pet_name: m.pet_name, customer_name: m.customer_name, customer_phone: m.customer_phone })),
      vaccine_due: vaccines.map((v) => ({ id: v.id, pet_id: v.pet_id, pet_name: v.pet_name, customer_id: v.customer_id, name: v.name, type: v.type, next_due_date: v.next_due_date })),
    },
    rules: { member_expiry_remind_days: rules.member_expiry_remind_days, appointment_reminders_enabled: rules.appointment_reminders_enabled },
  };
}

export { nowStr, timeOf, addDays };
