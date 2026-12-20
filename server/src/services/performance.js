import { all } from '../db/db.js';

// 员工业绩：今日/本月服务次数、服务营收、商品提成、服务提成、总提成、按日明细
export function staffPerformance(ctx, staffId, monthParam) {
  const today = ctx.today();
  const month = /^\d{4}-\d{2}$/.test(String(monthParam || '')) ? String(monthParam) : today.slice(0, 7);
  const rows = all(
    ctx,
    `SELECT i.item_type, i.qty, i.net_amount_cents, i.commission_cents, substr(o.created_at, 1, 10) AS d
       FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE o.status = 'paid' AND i.commission_user_id = ? AND i.item_type IN ('service','product') AND substr(o.created_at, 1, 7) = ?`,
    staffId,
    month
  );

  const empty = () => ({
    service_count: 0,
    service_qty: 0,
    service_net_cents: 0,
    service_commission_cents: 0,
    product_qty: 0,
    product_net_cents: 0,
    product_commission_cents: 0,
    total_commission_cents: 0,
  });
  const add = (s, r) => {
    if (r.item_type === 'service') {
      s.service_count += 1;
      s.service_qty += Number(r.qty);
      s.service_net_cents += Number(r.net_amount_cents);
      s.service_commission_cents += Number(r.commission_cents);
    } else if (r.item_type === 'product') {
      s.product_qty += Number(r.qty);
      s.product_net_cents += Number(r.net_amount_cents);
      s.product_commission_cents += Number(r.commission_cents);
    }
    s.total_commission_cents += Number(r.commission_cents);
  };

  const todayStats = empty();
  const monthStats = empty();
  const dailyMap = new Map();
  for (const r of rows) {
    add(monthStats, r);
    const day = dailyMap.get(r.d) || { date: r.d, ...empty() };
    add(day, r);
    dailyMap.set(r.d, day);
    if (r.d === today) add(todayStats, r);
  }
  const daily = [...dailyMap.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  return {
    staff_id: staffId,
    month,
    date: today,
    today: { date: today, ...todayStats },
    month_stats: monthStats,
    daily,
  };
}
