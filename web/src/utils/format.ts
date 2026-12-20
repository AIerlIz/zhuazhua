export function yuan(cents?: number | null): string {
  const n = Number(cents ?? 0);
  const sign = n < 0 ? '-' : '';
  return `${sign}¥${(Math.abs(n) / 100).toFixed(2)}`;
}

export function yuanNum(cents?: number | null): string {
  return (Number(cents ?? 0) / 100).toFixed(2);
}

// '12.5' → 1250；非法输入返回 NaN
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

export function bpPct(bp?: number | null): string {
  if (bp === null || bp === undefined) return '—';
  return `${Math.round(Number(bp) / 100)}%`;
}

export function pctText(bpRatio?: number | null): string {
  const v = Number(bpRatio ?? 0) / 100;
  return `${Number.isInteger(v) ? v : v.toFixed(1)}%`;
}

export const ROLE_LABELS: Record<string, string> = { owner: '店长', frontdesk: '前台', groomer: '美容师' };
export const SPECIES_LABELS: Record<string, string> = { dog: '狗狗', cat: '猫咪', other: '其他' };
export const GENDER_LABELS: Record<string, string> = { male: '公', female: '母' };
export const SOURCE_LABELS: Record<string, string> = { pos: '收银台', appointment: '预约开单', boarding: '寄养结算' };
export const ORDER_STATUS_LABELS: Record<string, string> = { paid: '已完成', refunded: '已退单' };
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
export const ERRAND_KIND_LABELS: Record<string, string> = { pickup: '上门接宠', dropoff: '上门送宠', delivery: '商品配送' };
export const GOODS_ORDER_STATUS_LABELS: Record<string, string> = {
  pending_payment: '待付款',
  paid: '已付款',
  cancelled: '已取消',
};
export const DELIVERY_TYPE_LABELS: Record<string, string> = { delivery: '送货上门', pickup: '到店自提' };
export const DELIVERY_STATUS_LABELS: Record<string, string> = { none: '无需配送', pending: '待送货', done: '已送达' };
export const WITHDRAW_LABELS: Record<string, string> = {
  new: '开卡',
  renewal: '续费',
  upgrade: '升级',
};
export const MEMBER_ORDER_STATUS_LABELS: Record<string, string> = {
  pending_payment: '待付款',
  paid: '已付款',
  cancelled: '已取消',
  expired: '已过期',
};
export const ITEM_TYPE_LABELS: Record<string, string> = { service: '服务', product: '商品', reward: '积分兑换', boarding: '寄养', fee: '上门/配送费' };
export const REWARD_TYPE_LABELS: Record<string, string> = { gift: '礼品', product: '商品', service: '服务' };
export const VACCINE_TYPE_LABELS: Record<string, string> = { vaccine: '疫苗', rabies: '狂犬疫苗', deworm: '驱虫', other: '其他' };
export const WEEKDAYS = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
export const SOURCE_TYPE_LABELS: Record<string, string> = {
  earn: '消费积分',
  redeem: '积分兑换',
  redeem_cancel: '取消兑换退回',
  redeem_expire: '过期退回',
  refund_clawback: '退单扣回',
  refund_restore: '退单返还兑换积分',
  adjust: '手动调整',
};
export const STOCK_MOVE_LABELS: Record<string, string> = {
  in: '入库',
  out: '出库',
  adjust_gain: '盘盈',
  adjust_loss: '盘亏',
  sale: '销售出库',
  sale_refund: '退货入库',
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
export function dateOnly(dt?: string | null): string {
  return dt ? String(dt).slice(0, 10) : '';
}
export function timeOnly(dt?: string | null): string {
  return dt ? String(dt).slice(11, 16) : '';
}

export function maskSecret(s?: string | null): string {
  return s ? '********' : '';
}
