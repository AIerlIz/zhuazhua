export function yuan(cents?: number | null): string {
  const n = Number(cents ?? 0);
  const sign = n < 0 ? '-' : '';
  return `${sign}¥${(Math.abs(n) / 100).toFixed(2)}`;
}
export function yuanNum(cents?: number | null): string {
  return (Number(cents ?? 0) / 100).toFixed(2);
}
export function parseYuan(v: string | number | null | undefined): number {
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(v);
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n * 100);
}
export function bpLabel(bp?: number | null): string {
  if (bp === null || bp === undefined) return '—';
  if (bp >= 10000) return '原价';
  const z = bp / 1000;
  return `${Number.isInteger(z) ? z : z.toFixed(1)} 折`;
}

export const SPECIES_LABELS: Record<string, string> = { dog: '狗狗', cat: '猫咪', other: '其他' };
export const GENDER_LABELS: Record<string, string> = { male: '公', female: '母' };
export const APPT_STATUS_LABELS: Record<string, string> = {
  pending: '待确认',
  booked: '已预约',
  arrived: '已到店',
  in_service: '服务中',
  completed: '已完成',
  cancelled: '已取消',
  no_show: '爽约',
};
export const BOARDING_STATUS_LABELS: Record<string, string> = {
  pending: '待确认',
  confirmed: '已确认',
  in_house: '在住',
  in_service: '服务中',
  completed: '已完成',
  checked_out: '已退房',
  cancelled: '已取消',
};
export const BOARDING_TYPE_LABELS: Record<string, string> = { store: '到店寄养', home: '上门寄养' };
export const ERRAND_STATUS_LABELS: Record<string, string> = { none: '无需上门', pending: '待上门', done: '已完成' };
export const GOODS_ORDER_STATUS_LABELS: Record<string, string> = { pending_payment: '待付款', paid: '已付款', cancelled: '已取消' };
export const DELIVERY_TYPE_LABELS: Record<string, string> = { delivery: '送货上门', pickup: '到店自提' };
export const DELIVERY_STATUS_LABELS: Record<string, string> = { none: '无需配送', pending: '待送货', done: '已送达' };
export const WITHDRAW_LABELS: Record<string, string> = { new: '开卡', renewal: '续费', upgrade: '升级' };
export const MEMBER_ORDER_STATUS_LABELS: Record<string, string> = { pending_payment: '待付款', paid: '已付款', cancelled: '已取消', expired: '已过期' };
export const REWARD_TYPE_LABELS: Record<string, string> = { gift: '礼品', product: '商品', service: '服务' };
export const ITEM_TYPE_LABELS: Record<string, string> = { service: '服务', product: '商品', reward: '积分兑换', boarding: '寄养', fee: '上门/配送费' };
export const SOURCE_LABELS: Record<string, string> = { pos: '到店消费', appointment: '预约消费', boarding: '寄养结算' };
export const ORDER_STATUS_LABELS: Record<string, string> = { paid: '已完成', refunded: '已退单' };
export const VACCINE_TYPE_LABELS: Record<string, string> = { vaccine: '疫苗', rabies: '狂犬疫苗', deworm: '驱虫', other: '其他' };
export const SOURCE_TYPE_LABELS: Record<string, string> = {
  earn: '消费积分',
  redeem: '积分兑换',
  redeem_cancel: '取消兑换退回',
  redeem_expire: '过期退回',
  refund_clawback: '退单扣回',
  refund_restore: '退单返还兑换积分',
  adjust: '手动调整',
};

export function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function addDaysStr(dateStr: string, n: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + n);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}
export function shortTime(dt?: string | null): string {
  return dt ? String(dt).slice(5, 16) : '';
}
export function timeOnly(dt?: string | null): string {
  return dt ? String(dt).slice(11, 16) : '';
}
export function weekdayShort(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
}
export function dayNum(dateStr: string): string {
  return String(Number(dateStr.slice(8, 10)));
}
export function monthDay(dateStr: string): string {
  return `${Number(dateStr.slice(5, 7))}月${Number(dateStr.slice(8, 10))}日`;
}
export function durationText(startAt: string, minutes: number): string {
  const s = startAt.slice(11, 16);
  const [h, m] = s.split(':').map(Number);
  const total = h * 60 + m + (Number(minutes) || 0);
  const eh = Math.floor(total / 60) % 24;
  const em = total % 60;
  return `${s}–${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`;
}
export function nightsBetween(a: string, b: string): number {
  return Math.max(1, Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000));
}
