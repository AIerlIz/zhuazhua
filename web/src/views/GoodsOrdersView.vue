<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">线上商品订单</div>
        <div class="page-sub">客户 App 线上下单的商品订单：待付款订单可收款或取消；已付款送货订单可指派送货员工</div>
      </div>
      <button class="btn btn-ghost btn-sm" :disabled="loading" @click="load(page)"><Icon name="refresh" :size="15" /> 刷新</button>
    </div>

    <div class="card card-pad">
      <div class="row gap8 mb12">
        <div class="row gap6">
          <span
            v-for="s in STATUS_CHIPS"
            :key="s.key"
            class="chip"
            :class="{ active: status === s.key }"
            @click="setStatus(s.key)"
          >{{ s.label }}</span>
        </div>
        <div class="grow"></div>
        <select v-model="deliveryType" class="select select-sm" style="width: 130px" @change="load(1)">
          <option value="">全部收货方式</option>
          <option value="delivery">送货上门</option>
          <option value="pickup">到店自提</option>
        </select>
        <div class="input-group" style="max-width: 280px">
          <input v-model.trim="q" class="input input-sm" placeholder="订单号 / 客户 / 手机号 / 宠物名" @keyup.enter="load(1)" />
          <button class="addon" style="cursor: pointer" aria-label="搜索" @click="load(1)"><Icon name="search" :size="15" /></button>
        </div>
        <span class="small muted">共 {{ total }} 条</span>
      </div>

      <Skeleton v-if="loading" type="table" :rows="6" />
      <div v-else-if="items.length === 0" class="empty">
        <div class="big-ico">📦</div>
        没有符合条件的线上商品订单
      </div>
      <div v-else class="table-wrap">
        <table class="tbl">
          <thead>
            <tr>
              <th>订单号</th>
              <th>客户</th>
              <th>宠物</th>
              <th>收货方式</th>
              <th class="right">金额</th>
              <th>状态</th>
              <th>配送状态</th>
              <th>下单时间</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="o in items" :key="o.id">
              <td>
                <span class="num bold">{{ o.order_no || ('#' + o.id) }}</span>
                <div v-if="o.items_summary" class="small muted">{{ o.items_summary }}</div>
              </td>
              <td>
                <div class="sm bold">{{ o.customer_name }}</div>
                <div class="small muted num">{{ o.customer_phone }}</div>
              </td>
              <td>{{ o.pet_name || '—' }}</td>
              <td>
                <span class="pill-tag">{{ o.delivery_type_label || DELIVERY_TYPE_LABELS[o.delivery_type] || o.delivery_type }}</span>
                <div v-if="o.delivery_type === 'delivery' && o.address_text" class="small muted" style="max-width: 200px">{{ o.address_text }}</div>
                <div v-if="o.errand_staff_name" class="small muted">送货员工：{{ o.errand_staff_name }}</div>
              </td>
              <td class="right num bold">{{ yuan(o.total_cents) }}
                <div v-if="Number(o.delivery_fee_cents) > 0" class="small muted" style="font-weight: 400">含配送费 {{ yuan(o.delivery_fee_cents) }}</div>
              </td>
              <td><span class="badge" :class="statusBadge(o.status)">{{ o.status_label || GOODS_ORDER_STATUS_LABELS[o.status] || o.status }}</span></td>
              <td>
                <span class="badge" :class="deliveryBadge(o.delivery_status)">{{ o.delivery_status_label || DELIVERY_STATUS_LABELS[o.delivery_status] || o.delivery_status }}</span>
              </td>
              <td class="num small muted">{{ shortTime(o.created_at) }}</td>
              <td class="right nowrap">
                <button class="btn btn-soft btn-xs" @click="openDetail(o)">详情</button>
                <template v-if="canWrite && o.status === 'pending_payment'">
                  <button class="btn btn-primary btn-xs" @click="openPay(o)">收款</button>
                  <button class="btn btn-danger-ghost btn-xs" @click="openCancel(o)">取消</button>
                </template>
                <button v-if="canWrite && o.status === 'paid' && o.delivery_type === 'delivery'" class="btn btn-xs" @click="openAssign(o)">
                  {{ o.errand_staff_id ? '改派送货' : '指派送货' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="total > pageSize" class="row between mt12">
        <span class="small muted">第 {{ page }} / {{ totalPages }} 页 · 共 {{ total }} 条</span>
        <div class="row gap6">
          <button class="btn btn-sm" :disabled="page <= 1 || loading" @click="load(page - 1)">上一页</button>
          <button class="btn btn-sm" :disabled="page >= totalPages || loading" @click="load(page + 1)">下一页</button>
        </div>
      </div>
    </div>

    <!-- 订单详情 -->
    <Modal v-if="detailOpen" :title="`商品订单详情${detail ? ' · ' + (detail.order_no || '#' + detail.id) : ''}`" size="lg" @close="detailOpen = false">
      <div v-if="detailLoading" class="empty">正在加载订单详情…</div>
      <div v-else-if="detail" class="col gap12">
        <div class="between">
          <div class="row gap6">
            <span class="badge" :class="statusBadge(detail.status)">{{ detail.status_label || GOODS_ORDER_STATUS_LABELS[detail.status] || detail.status }}</span>
            <span class="pill-tag">{{ detail.delivery_type_label || DELIVERY_TYPE_LABELS[detail.delivery_type] || detail.delivery_type }}</span>
            <span class="badge" :class="deliveryBadge(detail.delivery_status)">{{ detail.delivery_status_label || DELIVERY_STATUS_LABELS[detail.delivery_status] || detail.delivery_status }}</span>
          </div>
          <div class="row gap6">
            <template v-if="canWrite && detail.status === 'pending_payment'">
              <button class="btn btn-primary btn-sm" @click="openPay(detail)">收款</button>
              <button class="btn btn-danger-ghost btn-sm" @click="openCancel(detail)">取消订单</button>
            </template>
            <button v-if="canWrite && detail.status === 'paid' && detail.delivery_type === 'delivery'" class="btn btn-sm" @click="openAssign(detail)">
              {{ detail.errand_staff_id ? '改派送货员工' : '指派送货员工' }}
            </button>
          </div>
        </div>

        <dl class="kv">
          <dt>订单号</dt><dd class="num">{{ detail.order_no || ('#' + detail.id) }}</dd>
          <dt>客户</dt><dd>{{ detail.customer_name }} · <span class="num">{{ detail.customer_phone }}</span></dd>
          <dt>宠物</dt><dd>{{ detail.pet_name || '—' }}</dd>
          <dt>收货方式</dt><dd>{{ detail.delivery_type_label || DELIVERY_TYPE_LABELS[detail.delivery_type] || detail.delivery_type }}</dd>
          <dt v-if="detail.delivery_type === 'delivery'">收货地址</dt><dd v-if="detail.delivery_type === 'delivery'">{{ detail.address_text || '—' }}</dd>
          <dt v-if="detail.delivery_at">期望时间</dt><dd v-if="detail.delivery_at" class="num">{{ detail.delivery_at }}</dd>
          <dt v-if="detail.errand_staff_id">送货员工</dt><dd v-if="detail.errand_staff_id">{{ detail.errand_staff_name || '—' }}</dd>
          <dt>下单时间</dt><dd class="num">{{ detail.created_at }}</dd>
          <dt v-if="detail.paid_at">付款时间</dt><dd v-if="detail.paid_at" class="num">{{ detail.paid_at }}</dd>
          <dt v-if="detail.payment_method">收款方式</dt><dd v-if="detail.payment_method">{{ detail.payment_method }}</dd>
          <dt v-if="detail.cancelled_reason">取消原因</dt><dd v-if="detail.cancelled_reason">{{ detail.cancelled_reason }}</dd>
          <dt>来源</dt><dd>{{ detail.source === 'pwa' ? '客户线上' : '门店代下单' }}</dd>
          <dt v-if="detail.note">备注</dt><dd v-if="detail.note">{{ detail.note }}</dd>
        </dl>

        <div>
          <div class="label mb8">商品明细（下单快照）</div>
          <div class="table-wrap">
            <table class="tbl tbl-compact">
              <thead><tr><th>商品</th><th class="right">数量</th><th class="right">单价</th><th class="right">会员优惠</th><th class="right">折后金额</th></tr></thead>
              <tbody>
                <tr v-for="it in detail.items || []" :key="it.id">
                  <td><span class="bold">{{ it.name }}</span> <span class="small muted">{{ it.spec }}</span></td>
                  <td class="right num">{{ it.qty }} {{ it.unit || '件' }}</td>
                  <td class="right num">{{ yuan(it.unit_price_cents) }}</td>
                  <td class="right num text-ok">{{ Number(it.member_discount_cents) > 0 ? '-' + yuan(it.member_discount_cents) : '—' }}</td>
                  <td class="right num bold">{{ yuan(it.line_after_member_cents) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="card card-pad" style="box-shadow: none; background: var(--surface-2)">
          <div class="label mb8">下单金额</div>
          <div class="sum-row"><span>商品原价合计</span><span class="v">{{ yuan(detail.items_total_cents) }}</span></div>
          <div v-if="Number(detail.member_discount_cents) > 0" class="sum-row minus"><span>会员优惠</span><span class="v">-{{ yuan(detail.member_discount_cents) }}</span></div>
          <div v-if="Number(detail.delivery_fee_cents) > 0" class="sum-row"><span>商品配送费</span><span class="v">{{ yuan(detail.delivery_fee_cents) }}</span></div>
          <div class="dashed"></div>
          <div class="sum-row bold"><span>订单合计</span><span class="v">{{ yuan(detail.total_cents) }}</span></div>
          <div class="small muted">预计获得积分 +{{ detail.points_earned }}</div>
        </div>

        <div v-if="detail.status === 'pending_payment'" class="card card-pad" style="box-shadow: none; border-color: var(--accent)">
          <div class="card-title-row">
            <h3>当前应付（按今日价格与会员折扣重算）</h3>
            <button class="btn btn-ghost btn-xs" @click="refreshDetail()">刷新重算</button>
          </div>
          <template v-if="detail.current_quote && detail.current_quote.stock_ok === false">
            <div style="color: var(--danger); font-size: 13px">{{ detail.current_quote.error || '当前库存或价格异常，无法收款，请先处理后重试' }}</div>
          </template>
          <template v-else-if="detail.current_quote">
            <div v-for="(it, i) in detail.current_quote.items || []" :key="'q' + i" class="list-row" style="padding: 5px 0">
              <span class="sm">{{ it.name }} <span class="muted">{{ it.spec }}</span> × {{ it.qty }}</span>
              <span class="num">{{ yuan(it.line_after_member_cents) }}</span>
            </div>
            <div class="dashed"></div>
            <div class="sum-row"><span>商品原价合计</span><span class="v">{{ yuan(detail.current_quote.items_total_cents) }}</span></div>
            <div v-if="Number(detail.current_quote.member_discount_cents) > 0" class="sum-row minus"><span>会员优惠</span><span class="v">-{{ yuan(detail.current_quote.member_discount_cents) }}</span></div>
            <div v-if="Number(detail.current_quote.delivery_fee_cents) > 0" class="sum-row"><span>商品配送费</span><span class="v">{{ yuan(detail.current_quote.delivery_fee_cents) }}</span></div>
            <div class="sum-row bold"><span>应付合计</span><span class="v">{{ yuan(detail.current_quote.total_cents) }}</span></div>
            <div class="small muted">重算可获得积分 +{{ detail.current_quote.points_earned }}</div>
          </template>
          <div v-else class="sm muted">暂无重算结果，请刷新重算</div>
        </div>
      </div>
    </Modal>

    <!-- 收款 -->
    <Modal v-if="payTarget" :title="`订单收款 · ${payTarget.order_no || '#' + payTarget.id}`" size="md" @close="payTarget = null">
      <div v-if="payLoading" class="empty">正在获取当前应付金额…</div>
      <div v-else-if="payDetail" class="col gap12">
        <template v-if="payQuote && payQuote.stock_ok === false">
          <div style="background: var(--danger-soft); color: var(--danger-ink); padding: 8px 12px; border-radius: 10px; font-size: 13px">
            无法收款：{{ payQuote.error || '当前库存或价格异常' }}。请先处理库存/商品状态后刷新重试。
          </div>
        </template>
        <template v-else-if="payQuote">
          <div class="card card-pad" style="box-shadow: none; background: var(--surface-2)">
            <div v-for="(it, i) in payQuote.items || []" :key="'p' + i" class="list-row" style="padding: 5px 0">
              <span class="sm">{{ it.name }} <span class="muted">{{ it.spec }}</span> × {{ it.qty }} · 单价 {{ yuan(it.unit_price_cents) }}</span>
              <span class="num">{{ yuan(it.line_after_member_cents) }}</span>
            </div>
            <div class="dashed"></div>
            <div class="sum-row"><span>商品原价合计</span><span class="v">{{ yuan(payQuote.items_total_cents) }}</span></div>
            <div v-if="Number(payQuote.member_discount_cents) > 0" class="sum-row minus"><span>会员优惠</span><span class="v">-{{ yuan(payQuote.member_discount_cents) }}</span></div>
            <div v-if="Number(payQuote.delivery_fee_cents) > 0" class="sum-row"><span>商品配送费</span><span class="v">{{ yuan(payQuote.delivery_fee_cents) }}</span></div>
            <div class="sum-row bold"><span>应收合计</span><span class="v">{{ yuan(payQuote.total_cents) }}</span></div>
          </div>
          <template v-if="payQuote.total_cents > 0">
            <div class="label">收款方式（可多行组合，合计需等于应收金额）</div>
            <div v-for="(p, i) in payPayments" :key="i" class="row gap6 nowrap">
              <select v-model="p.method_name" class="select select-sm" style="width: 130px">
                <option v-for="m in methods" :key="m.id" :value="m.name">{{ m.name }}</option>
              </select>
              <div class="input-group grow">
                <input v-model="p.amount" class="input input-sm" inputmode="decimal" placeholder="金额" />
                <span class="addon">元</span>
              </div>
              <button v-if="payPayments.length > 1" class="btn btn-danger-ghost btn-sm btn-icon" aria-label="移除" @click="payPayments.splice(i, 1)"><Icon name="x" :size="14" /></button>
            </div>
            <div class="row between">
              <button class="btn btn-ghost btn-sm" @click="payPayments.push({ method_name: methods[0]?.name || '现金', amount: '' })">+ 分次收款</button>
              <span v-if="payDiff !== 0" class="small" :class="payDiff > 0 ? 'text-warning' : 'text-danger'">
                {{ payDiff > 0 ? `还差 ${yuan(payDiff)}` : `多收 ${yuan(-payDiff)}` }}
              </span>
              <span v-else class="small text-ok">收款金额已配平</span>
            </div>
          </template>
          <div v-else class="sm muted">应收为 0 元，无需填写收款明细。</div>
          <input v-model.trim="payRemark" class="input input-sm" maxlength="200" placeholder="备注（选填，默认记录线上商品订单号）" />
          <div v-if="!payCanSubmit && payQuote.stock_ok !== false" class="hint text-warning">
            请确保各收款方式金额为正且合计等于应收 {{ yuan(payQuote.total_cents) }}。
          </div>
        </template>
        <div v-else class="sm muted">暂无应付金额，请关闭后重试。</div>
      </div>
      <template #foot>
        <button class="btn" @click="payTarget = null">取消</button>
        <button class="btn btn-primary" :disabled="payLoading || paySubmitting || !payCanSubmit" @click="submitPay">{{ paySubmitting ? '收款中…' : '确认收款' }}</button>
      </template>
    </Modal>

    <!-- 取消 -->
    <Modal v-if="cancelTarget" :title="`取消商品订单 · ${cancelTarget.order_no || '#' + cancelTarget.id}`" size="sm" @close="cancelTarget = null">
      <div class="field">
        <label>取消原因</label>
        <textarea v-model.trim="cancelReason" class="textarea" maxlength="200" placeholder="如：客户取消 / 商品缺货" />
      </div>
      <div class="hint mt8">取消后订单状态变为「已取消」，不会生成收银订单。</div>
      <template #foot>
        <button class="btn" @click="cancelTarget = null">再想想</button>
        <button class="btn btn-danger" :disabled="saving" @click="submitCancel">确认取消订单</button>
      </template>
    </Modal>

    <!-- 指派送货员工 -->
    <Modal v-if="assignTarget" :title="`指派送货员工 · ${assignTarget.order_no || '#' + assignTarget.id}`" size="sm" @close="assignTarget = null">
      <div class="col gap12">
        <div class="sm muted">
          收货地址：{{ assignTarget.address_text || '—' }}<template v-if="assignTarget.delivery_at"> · 期望送达 {{ assignTarget.delivery_at }}</template>
        </div>
        <div class="field">
          <label>送货员工</label>
          <select v-model="assignStaffId" class="select">
            <option value="">不指派（取消指派）</option>
            <option v-for="e in errandStaff" :key="e.id" :value="e.id">{{ e.name }}（{{ ROLE_LABELS[e.role] || e.role }}）</option>
          </select>
          <div class="hint">指派后可在「上门任务」中查看并完成商品配送任务。</div>
        </div>
      </div>
      <template #foot>
        <button class="btn" @click="assignTarget = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitAssign">保存指派</button>
      </template>
    </Modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { get, post } from '../api';
import { store, toast, toastError, confirmDialog } from '../store';
import { yuan, parseYuan, shortTime, GOODS_ORDER_STATUS_LABELS, DELIVERY_TYPE_LABELS, DELIVERY_STATUS_LABELS, ROLE_LABELS } from '../utils/format';
import Modal from '../components/Modal.vue';
import Icon from '../components/Icon.vue';
import Skeleton from '../components/Skeleton.vue';

const STATUS_CHIPS = [
  { key: '', label: '全部' },
  { key: 'pending_payment', label: '待付款' },
  { key: 'paid', label: '已付款' },
  { key: 'cancelled', label: '已取消' },
];

const canWrite = computed(() => store.user?.role === 'owner' || store.user?.role === 'frontdesk');

const status = ref('');
const deliveryType = ref('');
const q = ref('');
const page = ref(1);
const pageSize = 20;
const total = ref(0);
const items = ref<any[]>([]);
const loading = ref(false);
const saving = ref(false);
const methods = ref<any[]>([]);
const errandStaff = ref<any[]>([]);

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)));

function statusBadge(s: string) {
  return { pending_payment: 'badge-warn', paid: 'badge-ok', cancelled: 'badge-muted' }[s] || 'badge-muted';
}
function deliveryBadge(s: string) {
  return { none: 'badge-muted', pending: 'badge-warn', done: 'badge-ok' }[s] || 'badge-muted';
}

async function load(p = 1) {
  page.value = p;
  loading.value = true;
  try {
    const r = await get('/api/goods-orders', {
      status: status.value || undefined,
      delivery_type: deliveryType.value || undefined,
      q: q.value || undefined,
      page: p,
      page_size: pageSize,
    });
    items.value = r.items || [];
    total.value = Number(r.total || 0);
  } catch (e) {
    toastError(e);
  } finally {
    loading.value = false;
  }
}

function setStatus(s: string) {
  status.value = s;
  load(1);
}

// ---------- 详情 ----------
const detailOpen = ref(false);
const detailLoading = ref(false);
const detail = ref<any>(null);

async function refreshDetail(id?: number) {
  const targetId = id || detail.value?.id;
  if (!targetId) return;
  detailLoading.value = true;
  try {
    detail.value = await get(`/api/goods-orders/${targetId}`);
    detailOpen.value = true;
  } catch (e) {
    toastError(e);
  } finally {
    detailLoading.value = false;
  }
}

function openDetail(o: any) {
  detail.value = null;
  detailOpen.value = true;
  refreshDetail(o.id);
}

// ---------- 收款 ----------
const payTarget = ref<any>(null);
const payDetail = ref<any>(null);
const payLoading = ref(false);
const paySubmitting = ref(false);
const payPayments = ref<{ method_name: string; amount: string }[]>([]);
const payRemark = ref('');

const payQuote = computed(() => payDetail.value?.current_quote || null);
const payPaidSum = computed(() => payPayments.value.reduce((a, p) => a + (Number.isFinite(parseYuan(p.amount)) ? parseYuan(p.amount) : 0), 0));
const payDiff = computed(() => (payQuote.value ? Number(payQuote.value.total_cents) - payPaidSum.value : 0));
const payCanSubmit = computed(() => {
  const qt = payQuote.value;
  if (!qt || qt.stock_ok === false) return false;
  const totalCents = Number(qt.total_cents || 0);
  if (totalCents <= 0) return true;
  if (payPayments.value.length === 0) return false;
  return payPayments.value.every((p) => p.method_name && parseYuan(p.amount) > 0) && payPaidSum.value === totalCents;
});

function setPayTotal() {
  const totalCents = Number(payQuote.value?.total_cents || 0);
  if (totalCents > 0) {
    payPayments.value = [{ method_name: methods.value[0]?.name || '现金', amount: (totalCents / 100).toFixed(2) }];
  } else {
    payPayments.value = [{ method_name: methods.value[0]?.name || '现金', amount: '' }];
  }
}

async function openPay(o: any) {
  payTarget.value = o;
  payDetail.value = null;
  payRemark.value = '';
  payPayments.value = [{ method_name: methods.value[0]?.name || '现金', amount: '' }];
  payLoading.value = true;
  try {
    payDetail.value = await get(`/api/goods-orders/${o.id}`);
    setPayTotal();
  } catch (e) {
    toastError(e);
  } finally {
    payLoading.value = false;
  }
}

async function submitPay() {
  if (!payCanSubmit.value || !payTarget.value || !payQuote.value) return;
  paySubmitting.value = true;
  try {
    const totalCents = Number(payQuote.value.total_cents || 0);
    const pays = totalCents > 0
      ? payPayments.value.map((p) => ({ method_name: p.method_name, amount_cents: parseYuan(p.amount) }))
      : [];
    await post(`/api/goods-orders/${payTarget.value.id}/pay`, { payments: pays, remark: payRemark.value || undefined });
    toast('收款成功，已生成收银订单');
    const paidId = payTarget.value.id;
    payTarget.value = null;
    await load(page.value);
    if (detailOpen.value && detail.value?.id === paidId) {
      await refreshDetail(paidId);
    }
  } catch (e) {
    toastError(e);
  } finally {
    paySubmitting.value = false;
  }
}

// ---------- 取消 ----------
const cancelTarget = ref<any>(null);
const cancelReason = ref('');

function openCancel(o: any) {
  cancelTarget.value = o;
  cancelReason.value = '';
}

async function submitCancel() {
  if (!cancelTarget.value) return;
  const ok = await confirmDialog(`确认取消商品订单 ${cancelTarget.value.order_no || '#' + cancelTarget.value.id}？`, { danger: true, confirmText: '确认取消' });
  if (!ok) return;
  saving.value = true;
  try {
    await post(`/api/goods-orders/${cancelTarget.value.id}/cancel`, { reason: cancelReason.value || undefined });
    toast('商品订单已取消');
    cancelTarget.value = null;
    await load(page.value);
    if (detailOpen.value && detail.value) await refreshDetail(detail.value.id);
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

// ---------- 指派送货员工 ----------
const assignTarget = ref<any>(null);
const assignStaffId = ref<number | ''>('');

async function loadErrandStaff() {
  if (errandStaff.value.length) return;
  try {
    errandStaff.value = await get('/api/errand-staff');
  } catch {
    errandStaff.value = [];
  }
}

async function openAssign(o: any) {
  assignTarget.value = o;
  assignStaffId.value = o.errand_staff_id ? Number(o.errand_staff_id) : '';
  await loadErrandStaff();
}

async function submitAssign() {
  if (!assignTarget.value) return;
  saving.value = true;
  try {
    await post(`/api/errands/goods/${assignTarget.value.id}/assign`, {
      kind: 'delivery',
      staff_id: assignStaffId.value === '' ? null : Number(assignStaffId.value),
    });
    toast(assignStaffId.value === '' ? '已取消送货指派' : '已指派送货员工');
    const id = assignTarget.value.id;
    assignTarget.value = null;
    await load(page.value);
    if (detailOpen.value && detail.value?.id === id) await refreshDetail(id);
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  try {
    methods.value = (await get('/api/payment-methods')) || [];
  } catch {
    methods.value = [];
  }
  await load(1);
});
</script>
