<template>
  <Modal :title="detail ? '订单详情 ' + detail.order_no : '订单记录'" size="xl" @close="emit('close')">
    <!-- 列表 -->
    <template v-if="!detail">
      <div class="row gap8 mb12">
        <input v-model.trim="filters.q" class="input input-sm" style="max-width: 220px" placeholder="订单号 / 客户姓名 / 手机号" @keyup.enter="load(1)" />
        <select v-model="filters.status" class="select select-sm" style="width: 120px" @change="load(1)">
          <option value="">全部状态</option>
          <option value="paid">已完成</option>
          <option value="refunded">已退单</option>
        </select>
        <select v-model="filters.source" class="select select-sm" style="width: 130px" @change="load(1)">
          <option value="">全部来源</option>
          <option value="pos">收银台</option>
          <option value="appointment">预约开单</option>
          <option value="boarding">寄养结算</option>
        </select>
        <input v-model="filters.from" class="input input-sm" type="date" style="width: 140px" @change="load(1)" />
        <span class="muted">至</span>
        <input v-model="filters.to" class="input input-sm" type="date" style="width: 140px" @change="load(1)" />
        <button class="btn btn-primary btn-sm" @click="load(1)"><Icon name="search" :size="14" /> 查询</button>
      </div>
      <div v-if="loading" class="empty">加载中…</div>
      <div v-else-if="items.length === 0" class="empty">没有符合条件的订单</div>
      <div v-else class="table-wrap">
        <table class="tbl">
          <thead>
            <tr>
              <th>订单号</th><th>时间</th><th>客户</th><th>来源</th><th>明细</th><th class="right">实收</th><th>状态</th><th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="o in items" :key="o.id">
              <td class="num">{{ o.order_no }}</td>
              <td class="num nowrap">{{ shortTime(o.created_at) }}</td>
              <td>{{ o.customer_name }}<div class="small muted num">{{ o.customer_phone }}</div></td>
              <td>{{ SOURCE_LABELS[o.source] || o.source }}</td>
              <td class="sm" style="max-width: 220px">{{ o.items_summary }}</td>
              <td class="right num bold">{{ yuan(o.total_cents) }}</td>
              <td>
                <span class="badge" :class="o.status === 'paid' ? 'badge-ok' : 'badge-muted'">{{ ORDER_STATUS_LABELS[o.status] || o.status }}</span>
              </td>
              <td class="right"><button class="btn btn-soft btn-xs" @click="openDetail(o.id)">详情</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="row between mt12">
        <span class="small muted">共 {{ total }} 单</span>
        <div class="row gap6">
          <button class="btn btn-sm" :disabled="page <= 1" @click="load(page - 1)">上一页</button>
          <span class="small muted num">第 {{ page }} / {{ totalPages }} 页</span>
          <button class="btn btn-sm" :disabled="page >= totalPages" @click="load(page + 1)">下一页</button>
        </div>
      </div>
    </template>

    <!-- 详情 -->
    <template v-else>
      <div class="between mb12">
        <div class="row gap8">
          <span class="badge badge-lg" :class="detail.status === 'paid' ? 'badge-ok' : 'badge-muted'">{{ ORDER_STATUS_LABELS[detail.status] || detail.status }}</span>
          <span class="badge badge-lg badge-soft">{{ SOURCE_LABELS[detail.source] || detail.source }}</span>
          <span class="badge badge-lg" :class="detail.day_type === 'holiday' ? 'badge-accent' : 'badge-muted'">{{ detail.day_type === 'holiday' ? '节假日价' : '工作日价' }}</span>
        </div>
        <button class="btn btn-ghost btn-sm" @click="detail = null"><Icon name="back" :size="14" /> 返回列表</button>
      </div>
      <div class="grid-2" style="align-items: start">
        <div class="col gap12">
          <div class="card card-pad" style="box-shadow: none">
            <dl class="kv">
              <dt>订单号</dt><dd class="num">{{ detail.order_no }}</dd>
              <dt>下单时间</dt><dd class="num">{{ detail.created_at }}</dd>
              <dt>客户</dt><dd>{{ detail.customer_name }} · <span class="num">{{ detail.customer_phone }}</span></dd>
              <dt>收银员</dt><dd>{{ detail.cashier_name || '—' }}</dd>
              <dt v-if="detail.appointment">关联预约</dt><dd v-if="detail.appointment" class="num">#{{ detail.appointment.id }} · {{ shortTime(detail.appointment.start_at) }}</dd>
              <dt v-if="detail.boarding">关联寄养</dt><dd v-if="detail.boarding" class="num">{{ detail.boarding.boarding_no }}（{{ detail.boarding.checkin_date }} 至 {{ (detail.boarding.actual_checkout_at || '').slice(0, 10) }}）</dd>
              <dt v-if="detail.remark">备注</dt><dd v-if="detail.remark">{{ detail.remark }}</dd>
              <template v-if="detail.status === 'refunded'">
                <dt>退单时间</dt><dd class="num">{{ detail.refunded_at }}</dd>
                <dt>退单原因</dt><dd>{{ detail.refund_reason }}（{{ detail.refunder_name || '—' }}）</dd>
              </template>
            </dl>
          </div>
          <div v-if="detail.boarding && Number(detail.boarding.deposit_cents) > 0" class="card card-pad" style="box-shadow: none">
            <h3 class="mb8">押金</h3>
            <dl class="kv">
              <dt>已收押金</dt><dd>{{ yuan(detail.boarding.deposit_cents) }}（{{ detail.boarding.deposit_method }}）</dd>
              <dt>押金抵扣</dt><dd>-{{ yuan(detail.boarding.deposit_used_cents) }}</dd>
              <dt>退还押金</dt><dd>{{ yuan(detail.boarding.deposit_refunded_cents) }}<template v-if="Number(detail.boarding.deposit_refunded_cents) > 0">（{{ detail.boarding.deposit_refund_method }}）</template></dd>
            </dl>
          </div>
        </div>
        <div class="col gap12">
          <div class="table-wrap card">
            <table class="tbl tbl-compact">
              <thead><tr><th>项目</th><th class="right">数量</th><th class="right">小计</th></tr></thead>
              <tbody>
                <tr v-for="it in detail.items" :key="it.id">
                  <td>
                    <div class="bold">{{ it.name }}<span v-if="it.spec" class="muted"> · {{ it.spec }}</span></div>
                    <div class="small muted">
                      {{ ITEM_TYPE_LABELS[it.item_type] || it.item_type }}
                      <template v-if="it.pet_name"> · {{ it.pet_name }}</template>
                      <template v-if="it.commission_user_name"> · 提成 {{ it.commission_user_name }} {{ yuan(it.commission_cents) }}</template>
                      <template v-if="it.item_type === 'reward'"> · 兑换 {{ it.points_cost }} 分</template>
                    </div>
                    <div v-if="Number(it.member_discount_cents) > 0" class="small text-accent">会员优惠 -{{ yuan(it.member_discount_cents) }}（{{ bpLabel(it.member_bp_applied) }}）</div>
                    <div v-if="Number(it.order_discount_alloc_cents) > 0" class="small text-accent">整单优惠分摊 -{{ yuan(it.order_discount_alloc_cents) }}</div>
                  </td>
                  <td class="right num">{{ it.qty }}<div class="small muted">{{ yuan(it.unit_price_cents) }}</div></td>
                  <td class="right num bold">{{ yuan(it.net_amount_cents) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="card card-pad" style="box-shadow: none">
            <div class="sum-row"><span>原价合计</span><span class="v">{{ yuan(detail.subtotal_cents) }}</span></div>
            <div v-if="Number(detail.member_discount_total_cents) > 0" class="sum-row minus"><span>会员优惠</span><span class="v">-{{ yuan(detail.member_discount_total_cents) }}</span></div>
            <div v-if="Number(detail.manual_discount_cents) > 0" class="sum-row minus"><span>手动优惠 / 抹零</span><span class="v">-{{ yuan(detail.manual_discount_cents) }}</span></div>
            <div class="dashed"></div>
            <div class="sum-total"><span class="lbl">实收</span><span class="amt">{{ yuan(detail.total_cents) }}</span></div>
            <div class="sum-row mt8"><span>获得积分</span><span class="v text-ok">+{{ detail.points_earned }}</span></div>
            <div v-for="p in detail.payments" :key="p.id" class="sum-row small"><span class="muted">{{ p.method_name }}</span><span class="v">{{ yuan(p.amount_cents) }}</span></div>
          </div>
          <div class="row gap8">
            <button class="btn" @click="reprint"><Icon name="print" :size="15" /> 补打小票</button>
            <button v-if="canRefund && detail.status === 'paid'" class="btn btn-danger-ghost" @click="doRefund">整单退单</button>
            <span v-if="detail.status === 'paid' && !canRefund" class="small muted">仅店长可退单</span>
          </div>
        </div>
      </div>

      <!-- 洗护记录：预约开单或直接收银的服务行都可在此查看/补填 -->
      <div v-if="canGrooming && groomingItems.length" class="mt16">
        <div class="label mb8">洗护记录（保存后同步到客户 App 并发送消息提醒）</div>
        <div v-if="detail.appointment_id" class="card card-pad" style="box-shadow: none; background: var(--surface-2)">
          <div class="small muted mb4">{{ groomingItems[0].name }}<template v-if="groomingItems[0].spec"> · {{ groomingItems[0].spec }}</template> · 关联预约 #{{ detail.appointment_id }}</div>
          <GroomingRecordPanel
            :record="groomingItems[0].grooming_record"
            editable
            :saving="groomingSavingId === groomingItems[0].order_item_id"
            @save="saveGroomingFor(groomingItems[0], $event)"
            @remove-photo="removeGroomingPhotoFor(groomingItems[0], $event)"
            @remove-video="removeGroomingVideoFor(groomingItems[0], $event)"
          />
        </div>
        <template v-else>
          <div v-for="gi in groomingItems" :key="gi.order_item_id" class="card card-pad mb8" style="box-shadow: none; background: var(--surface-2)">
            <div class="small muted mb4">{{ gi.name }}<template v-if="gi.spec"> · {{ gi.spec }}</template><template v-if="gi.pet_name"> · 宠物 {{ gi.pet_name }}</template></div>
            <GroomingRecordPanel
              :record="gi.grooming_record"
              editable
              :saving="groomingSavingId === gi.order_item_id"
              @save="saveGroomingFor(gi, $event)"
              @remove-photo="removeGroomingPhotoFor(gi, $event)"
              @remove-video="removeGroomingVideoFor(gi, $event)"
            />
          </div>
        </template>
      </div>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import Modal from './Modal.vue';
import Icon from './Icon.vue';
import { get, post, put, del } from '../api';
import { confirmDialog, store, toast, toastError } from '../store';
import { yuan, shortTime, SOURCE_LABELS, ORDER_STATUS_LABELS, ITEM_TYPE_LABELS, bpLabel } from '../utils/format';
import { buildOrderReceipt, printHtml } from '../utils/print';
import GroomingRecordPanel from './GroomingRecordPanel.vue';
import { buildCareFormData } from '../utils/careUpload';

const props = defineProps<{ initialOrderId?: number | null }>();
const emit = defineEmits<{ (e: 'close'): void; (e: 'refunded'): void }>();

const filters = reactive({ q: '', status: '', source: '', from: '', to: '' });
const items = ref<any[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = 10;
const loading = ref(false);
const detail = ref<any>(null);
const canRefund = computed(() => store.user?.role === 'owner');
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)));

async function load(p = 1) {
  page.value = p;
  loading.value = true;
  try {
    const r = await get('/api/orders', { ...filters, page: p, page_size: pageSize });
    items.value = r.items;
    total.value = r.total;
  } catch (e) {
    toastError(e);
  } finally {
    loading.value = false;
  }
}

async function openDetail(id: number) {
  try {
    detail.value = await get(`/api/orders/${id}`);
    await loadGrooming();
  } catch (e) {
    toastError(e);
  }
}

// ---------- 订单服务行洗护记录（直接收银无预约也可补填） ----------
const canGrooming = computed(() => Boolean(store.user) && store.user.role !== 'groomer');
const groomingItems = ref<any[]>([]);
const groomingSavingId = ref<number | null>(null);

async function loadGrooming() {
  groomingItems.value = [];
  if (!detail.value || !canGrooming.value) return;
  try {
    const r = await get(`/api/orders/${detail.value.id}/grooming-records`);
    groomingItems.value = r.items || [];
  } catch {
    groomingItems.value = [];
  }
}

async function saveGroomingFor(gi: any, payload: { meta: Record<string, any>; photos: File[]; videos: File[] }) {
  groomingSavingId.value = gi.order_item_id;
  try {
    const fd = buildCareFormData(payload.meta, payload.photos, payload.videos);
    await put(`/api/order-items/${gi.order_item_id}/grooming-record`, fd);
    toast('洗护记录已保存');
    await loadGrooming();
  } catch (e) {
    toastError(e);
  } finally {
    groomingSavingId.value = null;
  }
}

async function removeGroomingPhotoFor(gi: any, pid: number) {
  const ok = await confirmDialog('确认删除这张洗护照片？', { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/grooming-photos/${pid}`);
    toast('照片已删除');
    await loadGrooming();
  } catch (e) {
    toastError(e);
  }
}

async function removeGroomingVideoFor(gi: any, vid: number) {
  const ok = await confirmDialog('确认删除这个洗护视频？', { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/grooming-videos/${vid}`);
    toast('视频已删除');
    await loadGrooming();
  } catch (e) {
    toastError(e);
  }
}

function reprint() {
  const { title, html } = buildOrderReceipt(store.storeInfo || {}, detail.value);
  printHtml(title, html);
}

async function doRefund() {
  const ok = await confirmDialog(`确认对订单 ${detail.value.order_no} 办理整单退单？\n\n退单后将：原路退回全部实收 ${yuan(detail.value.total_cents)}；商品按原批次回库；兑换项目恢复库存并返还兑换积分；扣回本单获得的 ${detail.value.points_earned} 积分（可能产生负积分）。`, {
    title: '整单退单',
    danger: true,
    confirmText: '确认退单',
  });
  if (!ok) return;
  const reason = window.prompt('请输入退单原因（选填）', '门店退单');
  if (reason === null) return;
  try {
    detail.value = await post(`/api/orders/${detail.value.id}/refund`, { reason });
    toast('退单已完成');
    load(page.value);
    emit('refunded');
  } catch (e) {
    toastError(e);
  }
}

onMounted(async () => {
  if (props.initialOrderId) {
    await openDetail(props.initialOrderId);
  }
  await load(1);
});
</script>
