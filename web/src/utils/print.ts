import { yuan, shortTime, ITEM_TYPE_LABELS, SOURCE_LABELS, WITHDRAW_LABELS } from './format';
import { toast } from '../store';

export function esc(s: any): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function printHtml(title: string, bodyHtml: string) {
  const w = window.open('', '_blank', 'width=460,height=680');
  if (!w) {
    toast('浏览器拦截了打印窗口，请允许本站弹窗后重试', 'error');
    return;
  }
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page { size: 58mm auto; margin: 2mm; }
    * { box-sizing: border-box; }
    body { width: 54mm; margin: 0; font-family: "Microsoft YaHei", "SimSun", monospace; font-size: 11px; line-height: 1.5; color: #000; }
    .c { text-align: center; }
    .b { font-weight: 700; }
    .r { display: flex; justify-content: space-between; gap: 4px; }
    .r span:last-child { text-align: right; white-space: nowrap; }
    .hr { border-top: 1px dashed #000; margin: 4px 0; }
    .big { font-size: 15px; font-weight: 700; }
    .mid { font-size: 12px; font-weight: 700; }
    .sm { font-size: 10px; }
    .item { margin: 1px 0; }
    .ind { padding-left: 8px; }
    .gap { height: 5px; }
  </style></head><body>${bodyHtml}</body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => {
    try {
      w.print();
    } catch {
      /* ignore */
    }
  }, 300);
}

function storeHead(store: any, title: string) {
  return `
    <div class="c mid">${esc(store?.name || '爪爪宠物')}</div>
    ${store?.phone ? `<div class="c sm">电话：${esc(store.phone)}</div>` : ''}
    ${store?.address ? `<div class="c sm">${esc(store.address)}</div>` : ''}
    <div class="hr"></div>
    <div class="c b">${esc(title)}</div>
    <div class="gap"></div>`;
}

function storeFoot(store: any) {
  return `<div class="hr"></div>
    <div class="c sm">${esc(store?.receipt_footer || '感谢惠顾，欢迎再次光临！')}</div>
    <div class="gap"></div><div class="c sm">请妥善保管此小票</div>`;
}

// 销售单 / 寄养结算单
export function buildOrderReceipt(store: any, order: any): { title: string; html: string } {
  const isBoarding = order.source === 'boarding';
  const title = isBoarding ? '寄养结算单' : '销售单';
  const rows: string[] = [];
  rows.push(storeHead(store, title));
  rows.push(`<div class="r"><span>单号：${esc(order.order_no)}</span><span>${esc(shortTime(order.created_at))}</span></div>`);
  rows.push(`<div class="r"><span>客户：${esc(order.customer_name || '')}</span><span>${esc(order.customer_phone || '')}</span></div>`);
  if (order.source) rows.push(`<div class="r"><span>来源：${esc(SOURCE_LABELS[order.source] || order.source)}</span><span>${order.day_type === 'holiday' ? '节假日' : '工作日'}</span></div>`);
  if (order.appointment_id) rows.push(`<div class="sm">关联预约 #${order.appointment_id}</div>`);
  if (order.boarding?.boarding_no) rows.push(`<div class="sm">寄养单：${esc(order.boarding.boarding_no)}（${esc(order.boarding.checkin_date)} 至 ${esc((order.boarding.actual_checkout_at || '').slice(0, 10))}）</div>`);
  rows.push('<div class="hr"></div>');
  for (const it of order.items || []) {
    const label = isBoarding && it.item_type === 'boarding' ? '寄养费' : ITEM_TYPE_LABELS[it.item_type] || it.item_type;
    rows.push(`<div class="item"><span class="b">[${esc(label)}]</span> ${esc(it.name)}${it.spec ? `（${esc(it.spec)}）` : ''}</div>`);
    rows.push(`<div class="r ind sm"><span>${esc(yuan(it.unit_price_cents))} × ${it.qty}${it.pet_name ? ` · ${esc(it.pet_name)}` : ''}</span><span>${esc(yuan(it.net_amount_cents))}</span></div>`);
    if (Number(it.member_discount_cents) > 0) rows.push(`<div class="r ind sm"><span>会员优惠</span><span>-${esc(yuan(it.member_discount_cents))}</span></div>`);
    if (Number(it.order_discount_alloc_cents) > 0) rows.push(`<div class="r ind sm"><span>整单优惠分摊</span><span>-${esc(yuan(it.order_discount_alloc_cents))}</span></div>`);
    if (it.item_type === 'reward' && Number(it.points_cost) > 0) rows.push(`<div class="r ind sm"><span>积分兑换</span><span>${it.points_cost} 分</span></div>`);
  }
  rows.push('<div class="hr"></div>');
  rows.push(`<div class="r"><span>原价合计</span><span>${esc(yuan(order.subtotal_cents))}</span></div>`);
  if (Number(order.member_discount_total_cents) > 0) rows.push(`<div class="r"><span>会员优惠</span><span>-${esc(yuan(order.member_discount_total_cents))}</span></div>`);
  if (Number(order.manual_discount_cents) > 0) rows.push(`<div class="r"><span>手动优惠/抹零</span><span>-${esc(yuan(order.manual_discount_cents))}</span></div>`);
  rows.push(`<div class="r big"><span>实收</span><span>${esc(yuan(order.total_cents))}</span></div>`);
  if (order.boarding && Number(order.boarding.deposit_cents) > 0) {
    const b = order.boarding;
    rows.push('<div class="hr"></div>');
    rows.push(`<div class="r sm"><span>已收押金（${esc(b.deposit_method || '')}）</span><span>${esc(yuan(b.deposit_cents))}</span></div>`);
    rows.push(`<div class="r sm"><span>押金抵扣</span><span>-${esc(yuan(b.deposit_used_cents))}</span></div>`);
    if (Number(b.deposit_refunded_cents) > 0) rows.push(`<div class="r sm"><span>退还押金（${esc(b.deposit_refund_method || '')}）</span><span>${esc(yuan(b.deposit_refunded_cents))}</span></div>`);
  }
  if ((order.payments || []).length) {
    rows.push('<div class="hr"></div>');
    for (const p of order.payments) rows.push(`<div class="r sm"><span>${esc(p.method_name)}</span><span>${esc(yuan(p.amount_cents))}</span></div>`);
  }
  rows.push('<div class="hr"></div>');
  rows.push(`<div class="r sm"><span>本单获得积分</span><span>+${order.points_earned}</span></div>`);
  if (Number(order.redeem_points_total) > 0) rows.push(`<div class="r sm"><span>本单使用积分</span><span>-${order.redeem_points_total}</span></div>`);
  if (order.cashier_name) rows.push(`<div class="r sm"><span>收银员</span><span>${esc(order.cashier_name)}</span></div>`);
  if (order.remark) rows.push(`<div class="sm">备注：${esc(order.remark)}</div>`);
  rows.push(storeFoot(store));
  return { title, html: rows.join('\n') };
}

// 会员卡凭证
export function buildMemberReceipt(store: any, o: any): { title: string; html: string } {
  const title = '会员卡凭证';
  const rows: string[] = [];
  rows.push(storeHead(store, title));
  rows.push(`<div class="r"><span>单号：${esc(o.order_no)}</span><span>${esc(shortTime(o.paid_at || o.created_at))}</span></div>`);
  rows.push(`<div class="r"><span>客户：${esc(o.customer_name || '')}</span><span>${esc(o.customer_phone || '')}</span></div>`);
  rows.push(`<div class="r"><span>宠物：${esc(o.pet_name || '')}</span><span>${esc(WITHDRAW_LABELS[o.order_type] || o.order_type)}</span></div>`);
  rows.push('<div class="hr"></div>');
  rows.push(`<div class="item b">${esc(o.plan_name)}${o.order_type === 'upgrade' && o.from_plan_name ? `（${esc(o.from_plan_name)} 升级）` : ''}</div>`);
  if (o.order_type === 'upgrade') {
    rows.push(`<div class="r sm"><span>升级补差价</span><span>${esc(yuan(o.original_price_cents))}</span></div>`);
  } else {
    rows.push(`<div class="r sm"><span>卡费</span><span>${esc(yuan(o.original_price_cents))}</span></div>`);
    if (Number(o.discount_cents) > 0) {
      rows.push(`<div class="r sm"><span>开卡折扣（同档第 ${Number(o.same_tier_count_before || 0) + 1} 张）</span><span>-${esc(yuan(o.discount_cents))}</span></div>`);
    }
  }
  rows.push(`<div class="r big"><span>实收</span><span>${esc(yuan(o.payable_cents))}</span></div>`);
  rows.push(`<div class="r sm"><span>收款方式</span><span>${esc(o.payment_method || '')}</span></div>`);
  if (o.order_type === 'new') rows.push(`<div class="sm">有效期：${o.plan_duration_months === null ? '永久有效' : `${o.plan_duration_months} 个月`}（自激活日起算）</div>`);
  if (o.order_type === 'renewal') rows.push(`<div class="sm">续费：自原到期日顺延 ${o.plan_duration_months === null ? '（永久有效）' : `${o.plan_duration_months} 个月`}</div>`);
  if (o.order_type === 'upgrade') rows.push(`<div class="sm">升级：新卡立即生效，到期日按原卡到期日 + 新卡时长顺延</div>`);
  rows.push(storeFoot(store));
  return { title, html: rows.join('\n') };
}
