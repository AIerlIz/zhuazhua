<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">{{ isGroomer ? '我的预约' : '预约管理' }}</div>
        <div class="page-sub">
          {{ date }} · {{ dateInfoText }}
          <template v-if="countsText"> · {{ countsText }}</template>
        </div>
      </div>
      <div class="row gap8">
        <div class="row nowrap gap4">
          <button class="btn btn-icon btn-sm" aria-label="前一天" @click="shiftDate(-1)"><Icon name="back" :size="15" /></button>
          <input v-model="date" class="input input-sm" type="date" style="width: 148px" @change="load" />
          <button class="btn btn-icon btn-sm" aria-label="后一天" style="transform: rotate(180deg)" @click="shiftDate(1)"><Icon name="back" :size="15" /></button>
        </div>
        <button class="btn btn-sm" @click="goToday">今天</button>
        <button class="btn btn-sm" @click="goTomorrow">明天</button>
        <button v-if="canWrite" class="btn btn-primary" @click="openCreate"><Icon name="plus" :size="15" /> 新建预约</button>
      </div>
    </div>

    <!-- 状态筛选 -->
    <div class="row gap6 mb16">
      <span class="chip" :class="{ active: statusFilter === '' }" @click="statusFilter = ''">全部 {{ list.length }}</span>
      <span v-for="s in STATUS_ORDER" :key="s" class="chip" :class="{ active: statusFilter === s }" @click="statusFilter = s">
        {{ APPT_STATUS_LABELS[s] }} {{ countOf(s) }}
      </span>
    </div>

    <Skeleton v-if="loading" type="list" :rows="6" />
    <div v-else-if="filtered.length === 0" class="card card-pad empty">
      <div class="big-ico">📅</div>
      {{ date }} 没有{{ statusFilter ? APPT_STATUS_LABELS[statusFilter] : '' }}的预约
    </div>
    <div v-else class="col gap10">
      <div v-for="a in filtered" :key="a.id" class="appt-card" style="padding: 14px 16px">
        <div class="appt-time" style="width: 58px; flex-basis: 58px">
          {{ timeOnly(a.start_at) }}
          <div class="small muted" style="font-weight: 400">{{ a.duration_minutes }} 分钟</div>
        </div>
        <div class="grow">
          <div class="row gap6 mb4">
            <span class="bold" style="font-size: 15px">{{ a.pet_name }}</span>
            <span class="small muted">{{ SPECIES_LABELS[a.pet_species] || '' }} {{ a.pet_breed || '' }}</span>
            <span class="badge" :class="statusBadge(a.status)">{{ a.status_label }}</span>
            <span v-if="!a.groomer_id" class="badge badge-warn">待分配美容师</span>
            <span v-if="a.converted_order_id" class="badge badge-ok">已开单 {{ a.converted_order_no }}</span>
            <span v-if="a.pickup_required" class="badge" :class="errandBadge(a.pickup_status)">上门接宠 · {{ ERRAND_STATUS_LABELS[a.pickup_status] || a.pickup_status }}</span>
            <span v-if="a.dropoff_required" class="badge" :class="errandBadge(a.dropoff_status)">上门送宠 · {{ ERRAND_STATUS_LABELS[a.dropoff_status] || a.dropoff_status }}</span>
          </div>
          <div class="sm muted">
            {{ a.customer_name }} · <span class="num">{{ a.customer_phone }}</span> · 美容师：{{ a.groomer_name || '未分配' }} · 预估 {{ yuan(a.estimated_price_cents) }}
          </div>
          <div v-if="a.pickup_required || a.dropoff_required" class="small muted mt4">
            <span v-if="a.pickup_required">上门接宠 {{ a.pickup_at }} · {{ a.pickup_address_text }} · 费用 {{ yuan(a.pickup_fee_cents) }}（{{ ERRAND_STATUS_LABELS[a.pickup_status] || a.pickup_status }}）</span>
            <span v-if="a.pickup_required && a.dropoff_required">；</span>
            <span v-if="a.dropoff_required">上门送宠 {{ a.dropoff_at }} · {{ a.dropoff_address_text }} · 费用 {{ yuan(a.dropoff_fee_cents) }}（{{ ERRAND_STATUS_LABELS[a.dropoff_status] || a.dropoff_status }}）</span>
            <template v-if="a.errand_staff_name"> · 上门员工：{{ a.errand_staff_name }}</template>
          </div>
          <div class="row gap6 mt4">
            <span v-for="it in a.items" :key="it.id" class="pill-tag">{{ it.service_name }} · {{ it.variant_name }} {{ yuan(it.price_cents) }}</span>
          </div>
          <div v-if="a.notes" class="small muted mt4">备注：{{ a.notes }}</div>
          <div v-if="a.cancel_reason" class="small muted mt4">取消原因：{{ a.cancel_reason }}</div>
        </div>
        <div class="row gap6 nowrap" style="align-self: center">
          <template v-if="a.status === 'pending'"><button class="btn btn-primary btn-sm" @click="openDetail(a)">确认</button></template>
          <template v-else-if="a.status === 'booked'"><button class="btn btn-soft btn-sm" @click="quickStatus(a, 'arrived')">到店</button></template>
          <template v-else-if="a.status === 'arrived'"><button class="btn btn-soft btn-sm" @click="quickStatus(a, 'in_service')">开始服务</button></template>
          <template v-else-if="a.status === 'in_service' && !a.converted_order_id"><button class="btn btn-soft btn-sm" @click="quickStatus(a, 'completed')">完成</button></template>
          <button class="btn btn-sm" @click="openDetail(a)">详情</button>
        </div>
      </div>
    </div>

    <!-- 详情/操作 -->
    <Modal v-if="detail" :title="`预约 #${detail.id} · ${detail.pet_name}`" size="lg" @close="detail = null">
      <div class="grid-2" style="align-items: start">
        <div>
          <div class="row gap6 mb8">
            <span class="badge badge-lg" :class="statusBadge(detail.status)">{{ detail.status_label }}</span>
            <span v-if="detail.converted_order_id" class="badge badge-lg badge-ok">已开单 {{ detail.converted_order_no }}</span>
          </div>
          <dl class="kv">
            <dt>预约时间</dt><dd class="num">{{ detail.start_at }}（约 {{ detail.duration_minutes }} 分钟）</dd>
            <dt>宠物</dt><dd>{{ detail.pet_name }}（{{ SPECIES_LABELS[detail.pet_species] || '' }} {{ detail.pet_breed || '' }}）</dd>
            <dt>客户</dt><dd>{{ detail.customer_name }} · <span class="num">{{ detail.customer_phone }}</span></dd>
            <dt>美容师</dt><dd>{{ detail.groomer_name || '未分配' }}</dd>
            <dt>预估金额</dt><dd class="num">{{ yuan(detail.estimated_price_cents) }}<span v-if="detail.pickup_required || detail.dropoff_required" class="small muted">（已含上门取送费）</span></dd>
            <template v-if="detail.pickup_required">
              <dt>上门接宠</dt>
              <dd>时间 <span class="num">{{ detail.pickup_at }}</span> · 状态
                <span class="badge" :class="errandBadge(detail.pickup_status)">{{ ERRAND_STATUS_LABELS[detail.pickup_status] || detail.pickup_status }}</span>
                · 费用 <span class="num">{{ yuan(detail.pickup_fee_cents) }}</span>
                <div class="small muted">{{ detail.pickup_address_text }}<template v-if="detail.pickup_done_at"> · 完成于 <span class="num">{{ detail.pickup_done_at }}</span></template></div>
              </dd>
            </template>
            <template v-if="detail.dropoff_required">
              <dt>上门送宠</dt>
              <dd>时间 <span class="num">{{ detail.dropoff_at }}</span> · 状态
                <span class="badge" :class="errandBadge(detail.dropoff_status)">{{ ERRAND_STATUS_LABELS[detail.dropoff_status] || detail.dropoff_status }}</span>
                · 费用 <span class="num">{{ yuan(detail.dropoff_fee_cents) }}</span>
                <div class="small muted">{{ detail.dropoff_address_text }}<template v-if="detail.dropoff_done_at"> · 完成于 <span class="num">{{ detail.dropoff_done_at }}</span></template></div>
              </dd>
            </template>
            <template v-if="detail.errand_staff_id">
              <dt>上门员工</dt><dd>{{ detail.errand_staff_name || '—' }}</dd>
            </template>
            <dt>来源</dt><dd>{{ sourceLabel(detail.source) }}</dd>
            <dt v-if="detail.notes">备注</dt><dd v-if="detail.notes">{{ detail.notes }}</dd>
            <dt v-if="detail.cancel_reason">取消原因</dt><dd v-if="detail.cancel_reason">{{ detail.cancel_reason }}（{{ detail.cancelled_by || '' }}）</dd>
            <dt>创建时间</dt><dd class="num">{{ detail.created_at }}</dd>
          </dl>
          <div class="mt12">
            <div class="label mb4">服务项目</div>
            <div v-for="it in detail.items" :key="it.id" class="list-row">
              <span>{{ it.service_name }} · {{ it.variant_name }} <span class="small muted">{{ it.duration_minutes }} 分钟{{ it.discount_eligible ? ' · 参与会员折扣' : '' }}</span></span>
              <span class="num">{{ yuan(it.price_cents) }}</span>
            </div>
          </div>
        </div>
        <div class="col gap10">
          <div class="card card-pad" style="box-shadow: none; background: var(--surface-2)">
            <div class="label mb8">可执行操作</div>
            <div v-if="detail.status === 'pending'" class="col gap8">
              <div class="field">
                <label>分配美容师 <span class="req">*</span></label>
                <select v-model="confirmGroomerId" class="select select-sm">
                  <option value="">请选择美容师</option>
                  <option v-for="g in groomers" :key="g.id" :value="g.id">{{ g.name }}</option>
                </select>
              </div>
              <button class="btn btn-primary" @click="confirmAppt">确认预约</button>
            </div>
            <div class="row gap6">
              <button v-if="['pending', 'booked'].includes(detail.status)" class="btn btn-soft btn-sm" @click="quickStatus(detail, 'arrived')">标记到店</button>
              <button v-if="['arrived', 'booked'].includes(detail.status)" class="btn btn-soft btn-sm" @click="quickStatus(detail, 'in_service')">开始服务</button>
              <button v-if="['arrived', 'in_service'].includes(detail.status)" class="btn btn-soft btn-sm" @click="quickStatus(detail, 'completed')">完成服务</button>
            </div>
            <div class="row gap6 mt8">
              <button v-if="['pending', 'booked'].includes(detail.status) && canWrite" class="btn btn-sm" @click="openReschedule(detail)">改期</button>
              <button v-if="['pending', 'booked', 'arrived', 'in_service'].includes(detail.status)" class="btn btn-danger-ghost btn-sm" @click="openCancel(detail)">取消预约</button>
              <button v-if="['pending', 'booked', 'arrived'].includes(detail.status)" class="btn btn-danger-ghost btn-sm" @click="quickStatus(detail, 'no_show')">标记爽约</button>
            </div>
            <div v-if="canWrite && !detail.converted_order_id && !['cancelled', 'completed', 'no_show'].includes(detail.status)" class="mt12">
              <button class="btn btn-accent btn-block" @click="goOrder(detail)"><Icon name="pos" :size="15" /> 去收银台开单</button>
              <div class="hint mt4">开单完成后，预约会自动标记为已完成。</div>
            </div>
            <div v-if="detail.converted_order_id" class="mt8">
              <router-link class="btn btn-primary btn-block" :to="{ path: '/pos', query: {} }" @click.prevent="viewOrder(detail)">查看关联订单</router-link>
            </div>
          </div>
          <div v-if="isGroomer" class="hint">美容师仅可操作自己名下的预约状态。</div>
        </div>
      </div>
      <div v-if="detail && (groomingRecord || ['in_service', 'completed'].includes(detail.status))" class="card card-pad mt16" style="box-shadow: none; background: var(--surface-2)">
        <GroomingRecordPanel
          :record="groomingRecord"
          :editable="canEditGrooming"
          :saving="groomingSaving"
          @save="saveGrooming"
          @remove-photo="removeGroomingPhoto"
          @remove-video="removeGroomingVideo"
        />
      </div>
    </Modal>

    <!-- 取消 -->
    <Modal v-if="cancelTarget" :title="`取消预约 · ${cancelTarget.pet_name}`" size="sm" @close="cancelTarget = null">
      <div class="field">
        <label>取消原因</label>
        <textarea v-model.trim="cancelReason" class="textarea" placeholder="如：客户临时有事 / 门店安排调整" />
      </div>
      <template #foot>
        <button class="btn" @click="cancelTarget = null">再想想</button>
        <button class="btn btn-danger" @click="doCancel">确认取消</button>
      </template>
    </Modal>

    <!-- 新建 / 改期 -->
    <Modal v-if="formOpen" :title="formMode === 'create' ? '新建预约' : `改期 · ${editTarget?.pet_name}`" size="lg" @close="formOpen = false">
      <div class="col gap12">
        <template v-if="formMode === 'create'">
          <div v-if="!form.customer" class="card card-pad" style="box-shadow: none; background: var(--surface-2)">
            <div class="row gap8 mb8">
              <input v-model.trim="custQuery" class="input input-sm grow" placeholder="输入姓名或手机号搜索客户" @input="searchCustomers" />
              <button class="btn btn-sm btn-soft" @click="showNewCust = !showNewCust"><Icon name="plus" :size="14" /> 新客户</button>
            </div>
            <div v-if="showNewCust" class="row gap6 mb8">
              <input v-model.trim="newCust.name" class="input input-sm grow" placeholder="客户姓名" />
              <input v-model.trim="newCust.phone" class="input input-sm grow" placeholder="手机号" inputmode="tel" />
              <button class="btn btn-sm btn-primary" @click="createCustomer">保存</button>
            </div>
            <div class="row gap6">
              <button v-for="c in custResults" :key="c.id" type="button" class="chip" @click="pickCustomer(c)">
                {{ c.name }} <span class="muted num">{{ c.phone }}</span>
              </button>
              <span v-if="custResults.length === 0" class="small muted">未找到客户，可新建客户档案</span>
            </div>
          </div>
          <div v-else class="card card-pad" style="box-shadow: none; background: var(--surface-2)">
            <div class="between">
              <span class="sm">客户：<b>{{ form.customer.name }}</b> <span class="num muted">{{ form.customer.phone }}</span> · 宠物：{{ form.customer.pets.map((p: any) => p.name).join('、') || '暂无' }}</span>
              <button class="btn btn-ghost btn-xs" @click="form.customer = null">更换客户</button>
            </div>
          </div>
          <div v-if="form.customer" class="form-grid">
            <div class="field">
              <label>服务宠物 <span class="req">*</span></label>
              <select v-model="form.pet_id" class="select">
                <option :value="null">请选择宠物</option>
                <option v-for="p in form.customer.pets" :key="p.id" :value="p.id">{{ p.name }}（{{ SPECIES_LABELS[p.species] || '' }} {{ p.breed || '' }}）</option>
              </select>
            </div>
            <div class="field">
              <label>指定美容师</label>
              <select v-model="form.groomer_id" class="select">
                <option value="">不指定（提交后待确认）</option>
                <option v-for="g in groomers" :key="g.id" :value="g.id">{{ g.name }}</option>
              </select>
            </div>
          </div>
          <div v-if="form.customer" class="field">
            <label>服务项目 <span class="req">*</span>（可多选）</label>
            <div class="card" style="box-shadow: none; max-height: 190px; overflow-y: auto; padding: 6px 12px">
              <template v-for="svc in services" :key="svc.id">
                <div v-for="v in svc.variants" :key="v.id" class="list-row" style="padding: 7px 0">
                  <label class="check">
                    <input type="checkbox" :value="v.id" v-model="form.variant_ids" @change="onVariantsChange" />
                    <span>{{ svc.name }} · {{ v.name }} <span class="muted small">{{ v.duration_minutes }} 分钟</span></span>
                  </label>
                  <span class="num sm">{{ yuan(v.price_cents) }}</span>
                </div>
              </template>
            </div>
          </div>
          <div v-if="form.customer" class="card card-pad" style="box-shadow: none; background: var(--surface-2)">
            <div class="label mb8">上门取送（选填）</div>
            <div class="row gap16">
              <label class="check"><input type="checkbox" v-model="form.pickup_required" /><span>上门接宠</span></label>
              <label class="check"><input type="checkbox" v-model="form.dropoff_required" /><span>上门送宠</span></label>
            </div>
            <div v-if="form.pickup_required || form.dropoff_required" class="hint mt8">
              取送时间需在营业时间内；接宠时间不晚于预约开始时间，送宠时间不早于预约开始时间，费用按设置自动计入预估金额。
              <template v-if="customerAddresses.length === 0"> 该客户暂无地址，请先到「客户档案 → 地址簿」添加。</template>
            </div>
            <div v-if="form.pickup_required" class="form-grid mt8">
              <div class="field">
                <label>接宠时间 <span class="req">*</span></label>
                <input v-model="form.pickup_at_dt" class="input" type="datetime-local" />
              </div>
              <div class="field">
                <label>接宠地址 <span class="req">*</span></label>
                <select v-model="form.pickup_address_id" class="select">
                  <option value="">请选择地址</option>
                  <option v-for="ad in customerAddresses" :key="ad.id" :value="ad.id">{{ ad.contact_name }} {{ ad.contact_phone }} · {{ ad.address }}{{ ad.is_default ? '（默认）' : '' }}</option>
                </select>
              </div>
            </div>
            <div v-if="form.dropoff_required" class="form-grid mt8">
              <div class="field">
                <label>送宠时间 <span class="req">*</span></label>
                <input v-model="form.dropoff_at_dt" class="input" type="datetime-local" />
              </div>
              <div class="field">
                <label>送宠地址 <span class="req">*</span></label>
                <select v-model="form.dropoff_address_id" class="select">
                  <option value="">请选择地址</option>
                  <option v-for="ad in customerAddresses" :key="ad.id" :value="ad.id">{{ ad.contact_name }} {{ ad.contact_phone }} · {{ ad.address }}{{ ad.is_default ? '（默认）' : '' }}</option>
                </select>
              </div>
            </div>
            <div v-if="form.pickup_required || form.dropoff_required" class="field mt8">
              <label>上门员工（选填）</label>
              <select v-model="form.errand_staff_id" class="select">
                <option value="">暂不指派</option>
                <option v-for="e in errandStaff" :key="e.id" :value="e.id">{{ e.name }}（{{ ROLE_LABELS[e.role] || e.role }}）</option>
              </select>
            </div>
          </div>
        </template>
        <div v-else class="sm muted">原时间：<span class="num">{{ editTarget?.start_at }}</span>，选择新的时间后确定（状态保持不变）。</div>

        <div class="form-grid">
          <div class="field">
            <label>预约日期 <span class="req">*</span></label>
            <input v-model="form.date" class="input" type="date" @change="loadAvailability" />
          </div>
          <div v-if="formMode === 'reschedule'" class="field">
            <label>美容师</label>
            <select v-model="form.groomer_id" class="select">
              <option value="">保持原美容师</option>
              <option v-for="g in groomers" :key="g.id" :value="g.id">{{ g.name }}</option>
            </select>
          </div>
        </div>

        <div>
          <div class="between mb8">
            <span class="label">选择时段 <span class="req">*</span></span>
            <span class="small muted">
              {{ avail ? (avail.closed ? avail.closed_reason : `${avail.open_time}–${avail.close_time} · 预计 ${avail.duration_minutes} 分钟 · 每 ${avail.slot_minutes} 分钟一档`) : '' }}
            </span>
          </div>
          <div v-if="availLoading" class="sm muted">正在查询可预约时段…</div>
          <div v-else-if="avail?.closed" class="sm" style="color: var(--danger)">{{ form.date }} 为{{ avail.closed_reason || '休息日' }}，仍可选择时间但需谨慎（将提示警告）。</div>
          <div v-if="!avail?.closed" class="slot-grid">
            <button
              v-for="s in avail?.slots || []"
              :key="s.time"
              type="button"
              class="slot-btn"
              :class="{ active: form.time === s.time, busy: s.busy_count > 0, past: s.past }"
              :title="s.hint || ''"
              @click="form.time = s.time"
            >{{ s.time }}</button>
          </div>
          <div v-if="avail && !avail.closed && avail.slots.length === 0" class="sm muted">当天没有可预约时段</div>
          <div v-if="selectedSlot?.hint" class="hint mt8 text-warning">⚠ {{ selectedSlot.hint }}（可继续预约）</div>
          <div v-if="avail && !avail.closed && avail.slots.length > 0" class="hint mt4">黄色时段表示已有预约，可能需要等待；灰色表示已过时间，店员仍可强制选择。</div>
        </div>

        <div v-if="formMode === 'create'" class="field">
          <label>备注</label>
          <input v-model.trim="form.notes" class="input" maxlength="300" placeholder="选填，如宠物的特殊要求" />
        </div>
      </div>
      <template #foot>
        <button class="btn" @click="formOpen = false">取消</button>
        <button class="btn btn-primary" :disabled="saving || !formValid" @click="submitForm">{{ saving ? '保存中…' : formMode === 'create' ? '提交预约' : '确认改期' }}</button>
      </template>
    </Modal>

    <OrderHistoryModal v-if="historyOrderId" :initial-order-id="historyOrderId" @close="historyOrderId = null" @refunded="load" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { get, post, put, del } from '../api';
import { store, toast, toastError, confirmDialog } from '../store';
import { yuan, timeOnly, addDaysStr, todayStr, APPT_STATUS_LABELS, SPECIES_LABELS, ERRAND_STATUS_LABELS, ROLE_LABELS } from '../utils/format';
import Modal from '../components/Modal.vue';
import Icon from '../components/Icon.vue';
import Skeleton from '../components/Skeleton.vue';
import OrderHistoryModal from '../components/OrderHistoryModal.vue';
import GroomingRecordPanel from '../components/GroomingRecordPanel.vue';
import { buildCareFormData } from '../utils/careUpload';

const route = useRoute();
const router = useRouter();

const STATUS_ORDER = ['pending', 'booked', 'arrived', 'in_service', 'completed', 'cancelled', 'no_show'];

const date = ref(typeof route.query.date === 'string' ? route.query.date : todayStr());
const list = ref<any[]>([]);
const loading = ref(false);
const statusFilter = ref('');
const groomers = ref<any[]>([]);
const services = ref<any[]>([]);
const allGroomers = ref<any[]>([]); // 仅用于显示美容师姓名（groomer 无法读 /api/groomers 以外？可读）

const detail = ref<any>(null);
const confirmGroomerId = ref<number | ''>('');
const cancelTarget = ref<any>(null);
const cancelReason = ref('');
const historyOrderId = ref<number | null>(null);

const isGroomer = computed(() => store.user?.role === 'groomer');
const canWrite = computed(() => store.user?.role === 'owner' || store.user?.role === 'frontdesk');

const formOpen = ref(false);
const formMode = ref<'create' | 'reschedule'>('create');
const editTarget = ref<any>(null);
const saving = ref(false);
const form = reactive({
  customer: null as any,
  pet_id: null as number | null,
  variant_ids: [] as number[],
  groomer_id: '' as number | '',
  date: todayStr(),
  time: '',
  notes: '',
  pickup_required: false,
  pickup_at_dt: '',
  pickup_address_id: '' as number | '',
  dropoff_required: false,
  dropoff_at_dt: '',
  dropoff_address_id: '' as number | '',
  errand_staff_id: '' as number | '',
});
const customerAddresses = ref<any[]>([]);
const errandStaff = ref<any[]>([]);

function dtLocalToStr(v: string) {
  return String(v || '').replace('T', ' ').slice(0, 16);
}

async function loadCustomerAddresses(customerId: number | null | undefined) {
  customerAddresses.value = [];
  form.pickup_address_id = '';
  form.dropoff_address_id = '';
  if (!customerId) return;
  try {
    const list = await get(`/api/customers/${customerId}/addresses`);
    customerAddresses.value = list || [];
    const def = customerAddresses.value.find((a: any) => a.is_default) || customerAddresses.value[0];
    if (def) {
      form.pickup_address_id = def.id;
      form.dropoff_address_id = def.id;
    }
  } catch {
    customerAddresses.value = [];
  }
}

async function loadErrandStaff() {
  if (errandStaff.value.length) return;
  try {
    errandStaff.value = await get('/api/errand-staff');
  } catch {
    errandStaff.value = [];
  }
}
const custQuery = ref('');
const custResults = ref<any[]>([]);
const showNewCust = ref(false);
const newCust = reactive({ name: '', phone: '' });
const avail = ref<any>(null);
const availLoading = ref(false);

const filtered = computed(() => (statusFilter.value ? list.value.filter((a) => a.status === statusFilter.value) : list.value));

const dateInfoText = computed(() => {
  const d = new Date(`${date.value}T00:00:00`);
  const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
  return wd;
});

const countsText = computed(() => {
  const active = list.value.filter((a) => ['pending', 'booked', 'arrived', 'in_service'].includes(a.status)).length;
  return `待到店及服务中 ${active} 个`;
});

const selectedSlot = computed(() => (avail.value?.slots || []).find((s: any) => s.time === form.time) || null);

const formValid = computed(() => {
  if (!form.date || !form.time) return false;
  if (formMode.value === 'create') {
    if (!form.customer || !form.pet_id || form.variant_ids.length === 0) return false;
    if (form.pickup_required && (!form.pickup_at_dt || !form.pickup_address_id)) return false;
    if (form.dropoff_required && (!form.dropoff_at_dt || !form.dropoff_address_id)) return false;
  }
  return true;
});

function countOf(s: string) {
  return list.value.filter((a) => a.status === s).length;
}

function statusBadge(status: string) {
  return {
    pending: 'badge-warn',
    booked: 'badge-soft',
    arrived: 'badge-accent',
    in_service: 'badge-ok',
    completed: 'badge-muted',
    cancelled: 'badge-muted',
    no_show: 'badge-danger',
  }[status] || 'badge-muted';
}

function sourceLabel(s: string) {
  return { store: '门店登记', phone: '电话预约', pwa: '客户线上预约' }[s] || s;
}

function errandBadge(status: string) {
  return { pending: 'badge-warn', done: 'badge-ok', none: 'badge-muted' }[status] || 'badge-muted';
}

async function load() {
  loading.value = true;
  try {
    list.value = await get('/api/appointments', { date: date.value });
  } catch (e) {
    toastError(e);
  } finally {
    loading.value = false;
  }
  const openId = Number(route.query.open);
  if (openId > 0) {
    const target = list.value.find((a) => a.id === openId);
    if (target) openDetail(target);
    router.replace({ path: '/appointments', query: { date: date.value } });
  }
}

function shiftDate(n: number) {
  date.value = addDaysStr(date.value, n);
  load();
}
function goToday() {
  date.value = todayStr();
  load();
}
function goTomorrow() {
  date.value = addDaysStr(todayStr(), 1);
  load();
}

async function openDetail(a: any) {
  try {
    detail.value = await get(`/api/appointments/${a.id}`);
    confirmGroomerId.value = detail.value.groomer_id || '';
    cancelTarget.value = null;
    await loadGrooming(detail.value.id);
    if (!confirmGroomerId.value && detail.value.status === 'pending') {
      // 待确认且未指定美容师：默认带出宠物默认 / 全局默认美容师
      try {
        const d = await get('/api/booking-defaults', { pet_id: detail.value.pet_id });
        if (!confirmGroomerId.value && d.default_groomer_id) confirmGroomerId.value = d.default_groomer_id;
      } catch { /* ignore */ }
    }
  } catch (e) {
    toastError(e);
  }
}

// ---------- 洗护记录（每次预约一条） ----------
const groomingRecord = ref<any>(null);
const groomingSaving = ref(false);
const canEditGrooming = computed(() => {
  const d = detail.value;
  if (!d || !['in_service', 'completed'].includes(d.status)) return false;
  if (canWrite.value) return true;
  return isGroomer.value && Boolean(store.user) && d.groomer_id === store.user.id;
});

async function loadGrooming(id: number) {
  groomingRecord.value = null;
  try {
    const r = await get(`/api/appointments/${id}/grooming-record`);
    groomingRecord.value = r.record || null;
  } catch {
    /* 无权查看或加载失败时保持空 */
  }
}
async function saveGrooming(payload: { meta: Record<string, any>; photos: File[]; videos: File[] }) {
  if (!detail.value) return;
  groomingSaving.value = true;
  try {
    const fd = buildCareFormData(payload.meta, payload.photos, payload.videos);
    const r = await put(`/api/appointments/${detail.value.id}/grooming-record`, fd);
    groomingRecord.value = r.record;
    toast('洗护记录已保存');
    await load();
  } catch (e) {
    toastError(e);
  } finally {
    groomingSaving.value = false;
  }
}
async function removeGroomingPhoto(pid: number) {
  if (!detail.value) return;
  const ok = await confirmDialog('确认删除这张洗护照片？', { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/grooming-photos/${pid}`);
    toast('照片已删除');
    await loadGrooming(detail.value.id);
  } catch (e) {
    toastError(e);
  }
}
async function removeGroomingVideo(vid: number) {
  if (!detail.value) return;
  const ok = await confirmDialog('确认删除这个洗护视频？', { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/grooming-videos/${vid}`);
    toast('视频已删除');
    await loadGrooming(detail.value.id);
  } catch (e) {
    toastError(e);
  }
}

async function confirmAppt() {
  if (!detail.value) return;
  if (!confirmGroomerId.value) return toast('请先选择美容师', 'error');
  await doStatus(detail.value, 'confirm', { groomer_id: confirmGroomerId.value });
}

async function quickStatus(a: any, action: string) {
  if (action === 'cancel') return openCancel(a);
  if (action === 'no_show') {
    const ok = await confirmDialog(`确认将 ${a.pet_name}（${timeOnly(a.start_at)}）的预约标记为「爽约」？`, { danger: true, confirmText: '标记爽约' });
    if (!ok) return;
  }
  await doStatus(a, action, {});
}

async function doStatus(a: any, action: string, extra: any) {
  try {
    const updated = await post(`/api/appointments/${a.id}/status`, { action, ...extra });
    toast(`已${action === 'confirm' ? '确认预约' : action === 'arrived' ? '标记到店' : action === 'in_service' ? '开始服务' : action === 'completed' ? '完成服务' : action === 'no_show' ? '标记爽约' : '更新状态'}` + (updated.warnings?.length ? `（提示：${updated.warnings.join('；')}）` : ''));
    if (detail.value?.id === a.id) detail.value = updated;
    await load();
    window.dispatchEvent(new Event('zz:badges'));
  } catch (e) {
    toastError(e);
  }
}

function openCancel(a: any) {
  cancelTarget.value = a;
  cancelReason.value = '';
}
async function doCancel() {
  if (!cancelTarget.value) return;
  try {
    const updated = await post(`/api/appointments/${cancelTarget.value.id}/status`, { action: 'cancel', cancel_reason: cancelReason.value || undefined });
    toast('预约已取消');
    cancelTarget.value = null;
    if (detail.value?.id === updated.id) detail.value = updated;
    await load();
    window.dispatchEvent(new Event('zz:badges'));
  } catch (e) {
    toastError(e);
  }
}

function goOrder(a: any) {
  detail.value = null;
  router.push({ path: '/pos', query: { appointment_id: a.id } });
}

function viewOrder(a: any) {
  historyOrderId.value = a.converted_order_id;
}

// ---------- 新建 / 改期 ----------
async function openCreate() {
  formMode.value = 'create';
  editTarget.value = null;
  form.customer = null;
  form.pet_id = null;
  form.variant_ids = [];
  form.groomer_id = '';
  form.date = date.value;
  form.time = '';
  form.notes = '';
  form.pickup_required = false;
  form.pickup_at_dt = '';
  form.pickup_address_id = '';
  form.dropoff_required = false;
  form.dropoff_at_dt = '';
  form.dropoff_address_id = '';
  form.errand_staff_id = '';
  customerAddresses.value = [];
  custQuery.value = '';
  showNewCust.value = false;
  formOpen.value = true;
  await searchCustomers();
  if (!groomers.value.length) {
    try {
      groomers.value = await get('/api/groomers');
    } catch { /* ignore */ }
  }
  loadErrandStaff();
  loadAvailability();
}

async function searchCustomers() {
  try {
    custResults.value = await get('/api/customers/search', { q: custQuery.value });
  } catch (e) {
    toastError(e);
  }
}

function pickCustomer(c: any) {
  form.customer = c;
  form.groomer_id = '';
  form.pet_id = c.pets.length === 1 ? c.pets[0].id : null;
  if (form.pet_id) applyDefaultGroomer(form.pet_id);
}

let defaultSeq = 0;
async function applyDefaultGroomer(petId: number | null) {
  const seq = ++defaultSeq;
  if (!petId) {
    form.groomer_id = '';
    return;
  }
  try {
    const d = await get('/api/booking-defaults', { pet_id: petId });
    if (seq !== defaultSeq) return;
    form.groomer_id = d.default_groomer_id || '';
    loadAvailability();
  } catch { /* ignore */ }
}

watch(
  () => form.pet_id,
  (pid) => {
    if (formMode.value === 'create' && formOpen.value) applyDefaultGroomer(pid);
  }
);

watch(
  () => form.customer?.id,
  (cid) => {
    if (formMode.value === 'create' && formOpen.value) loadCustomerAddresses(cid);
  }
);

async function createCustomer() {
  if (!newCust.name) return toast('请输入客户姓名', 'error');
  if (!/^1\d{10}$/.test(newCust.phone)) return toast('请输入正确的 11 位手机号', 'error');
  try {
    const c = await post('/api/customers', { name: newCust.name, phone: newCust.phone });
    newCust.name = '';
    newCust.phone = '';
    showNewCust.value = false;
    form.customer = { ...c, pets: [] };
    toast('客户已创建，请到「客户」中为其添加宠物后再预约', 'info');
    await searchCustomers();
  } catch (e) {
    toastError(e);
  }
}

function onVariantsChange() {
  loadAvailability();
}

function openReschedule(a: any) {
  formMode.value = 'reschedule';
  editTarget.value = a;
  form.customer = { name: a.customer_name, phone: a.customer_phone, pets: [] };
  form.pet_id = a.pet_id;
  form.variant_ids = [];
  form.groomer_id = '';
  form.date = a.start_at.slice(0, 10);
  form.time = '';
  form.notes = '';
  formOpen.value = true;
  loadAvailability();
}

let availSeq = 0;
async function loadAvailability() {
  const seq = ++availSeq;
  availLoading.value = true;
  try {
    const params: any = { date: form.date };
    if (formMode.value === 'create' && form.variant_ids.length > 0) params.variant_ids = form.variant_ids.join(',');
    else if (formMode.value === 'reschedule' && editTarget.value) params.duration_minutes = Math.max(5, Number(editTarget.value.duration_minutes));
    if (form.groomer_id) params.groomer_id = form.groomer_id;
    const r = await get('/api/availability', params);
    if (seq === availSeq) avail.value = r;
  } catch (e) {
    if (seq === availSeq) avail.value = null;
  } finally {
    if (seq === availSeq) availLoading.value = false;
  }
}

async function submitForm() {
  if (!formValid.value) return;
  saving.value = true;
  try {
    const start_at = `${form.date} ${form.time}`;
    if (formMode.value === 'create') {
      const body: any = {
        customer_id: form.customer.id,
        pet_id: form.pet_id,
        items: form.variant_ids.map((id) => ({ variant_id: id })),
        start_at,
        source: 'store',
        notes: form.notes || undefined,
      };
      body.groomer_id = form.groomer_id || null;
      if (form.pickup_required) {
        body.pickup = { required: true, at: dtLocalToStr(form.pickup_at_dt), address_id: Number(form.pickup_address_id) };
      }
      if (form.dropoff_required) {
        body.dropoff = { required: true, at: dtLocalToStr(form.dropoff_at_dt), address_id: Number(form.dropoff_address_id) };
      }
      if (form.errand_staff_id) body.errand_staff_id = Number(form.errand_staff_id);
      const r = await post('/api/appointments', body);
      toast(r.warnings?.length ? `预约已提交。提示：${r.warnings.join('；')}` : '预约已提交');
      date.value = form.date;
    } else {
      const body: any = { start_at };
      if (form.groomer_id) body.groomer_id = form.groomer_id;
      const r = await post(`/api/appointments/${editTarget.value.id}/reschedule`, body);
      toast(r.warnings?.length ? `已改期。提示：${r.warnings.join('；')}` : '已改期');
      date.value = form.date;
    }
    formOpen.value = false;
    await load();
    window.dispatchEvent(new Event('zz:badges'));
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  try {
    const [g, s] = await Promise.all([get('/api/groomers'), get('/api/services')]);
    groomers.value = g;
    allGroomers.value = g;
    services.value = s;
  } catch {
    /* ignore */
  }
  await load();
});
</script>
