<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">上门任务</div>
        <div class="page-sub">预约上门取送、到店寄养上门取送与线上商品配送任务{{ isGroomer ? '（仅显示指派给我的任务）' : '' }}</div>
      </div>
      <button class="btn btn-ghost btn-sm" :disabled="loading" @click="load"><Icon name="refresh" :size="15" /> 刷新</button>
    </div>

    <div class="card card-pad">
      <div class="row gap8 mb12">
        <div class="row gap6">
          <span
            v-for="s in STATUS_CHIPS"
            :key="s.key"
            class="chip"
            :class="{ active: statusFilter === s.key }"
            @click="setStatus(s.key)"
          >{{ s.label }}</span>
        </div>
        <div class="grow"></div>
        <select v-model="kindFilter" class="select select-sm" style="width: 130px" @change="load">
          <option value="">全部类型</option>
          <option value="pickup">上门接宠</option>
          <option value="dropoff">上门送宠</option>
          <option value="delivery">商品配送</option>
        </select>
        <input v-model="dateFilter" class="input input-sm" type="date" style="width: 145px" @change="load" />
        <button v-if="dateFilter" class="btn btn-sm" @click="dateFilter = ''; load()">清空日期</button>
        <span class="small muted">共 {{ tasks.length }} 条</span>
      </div>

      <Skeleton v-if="loading" type="list" :rows="5" />
      <div v-else-if="tasks.length === 0" class="card card-pad empty">
        <div class="big-ico">🛵</div>
        暂无符合条件的上门任务
      </div>
      <div v-else class="col gap10">
        <div v-for="t in tasks" :key="t.id" class="card card-pad" style="padding: 14px 16px; box-shadow: none">
          <div class="between" style="align-items: flex-start">
            <div class="grow">
              <div class="row gap6 mb4">
                <span class="bold" style="font-size: 15px">{{ t.pet_name || t.customer_name }}</span>
                <span class="badge" :class="kindBadge(t.kind)">{{ t.kind_label || ERRAND_KIND_LABELS[t.kind] || t.kind }}</span>
                <span class="badge" :class="t.status === 'done' ? 'badge-ok' : 'badge-warn'">{{ t.status === 'done' ? '已完成' : '待完成' }}</span>
                <span class="pill-tag">{{ t.source_label || t.source }}</span>
                <span v-if="t.ref_no" class="small muted num">{{ t.ref_no }}</span>
              </div>
              <div class="sm muted">
                客户：{{ t.customer_name }} · <span class="num">{{ t.customer_phone }}</span>
                <template v-if="t.pet_name"> · 宠物：{{ t.pet_name }}</template>
                <template v-if="t.fee_cents !== undefined"> · 费用 <span class="num">{{ yuan(t.fee_cents) }}</span></template>
              </div>
              <div class="sm mt4">
                <span class="muted">时间：</span><span class="num">{{ t.at || '—' }}</span>
                <span class="muted" style="margin-left: 8px">地址：</span>{{ t.address_text || '—' }}
              </div>
              <div class="sm muted mt4">
                负责员工：<span :class="t.errand_staff_name ? 'bold' : 'text-warning'">{{ t.errand_staff_name || '未指派' }}</span>
                <template v-if="t.extra"> · {{ t.extra }}</template>
                <template v-if="t.status === 'done' && t.done_at"> · 完成于 <span class="num">{{ t.done_at }}</span></template>
              </div>
            </div>
            <div class="row gap6 nowrap" style="align-self: center">
              <button v-if="t.status !== 'done'" class="btn btn-primary btn-sm" :disabled="busyId === t.id" @click="completeTask(t)">
                <Icon name="check" :size="14" /> {{ busyId === t.id ? '提交中…' : '完成' }}
              </button>
              <button v-if="canWrite" class="btn btn-sm" @click="openAssign(t)">
                {{ t.errand_staff_name ? '改派' : '指派' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 指派 / 改派 -->
    <Modal v-if="assignTarget" :title="`${assignTarget.errand_staff_name ? '改派' : '指派'}上门任务 · ${assignTarget.kind_label || assignTarget.kind}`" size="sm" @close="assignTarget = null">
      <div class="col gap12">
        <div class="sm muted">
          {{ assignTarget.source_label || assignTarget.source }}<template v-if="assignTarget.ref_no">（{{ assignTarget.ref_no }}）</template>
          · {{ assignTarget.at || '—' }} · {{ assignTarget.address_text || '—' }}
        </div>
        <div class="field">
          <label>上门员工</label>
          <select v-model="assignStaffId" class="select">
            <option value="">不指派（取消指派）</option>
            <option v-for="e in errandStaff" :key="e.id" :value="e.id">{{ e.name }}（{{ ROLE_LABELS[e.role] || e.role }}）</option>
          </select>
        </div>
      </div>
      <template #foot>
        <button class="btn" @click="assignTarget = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitAssign">{{ saving ? '保存中…' : '保存' }}</button>
      </template>
    </Modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { get, post } from '../api';
import { store, toast, toastError } from '../store';
import { yuan, ERRAND_KIND_LABELS, ROLE_LABELS } from '../utils/format';
import Modal from '../components/Modal.vue';
import Icon from '../components/Icon.vue';
import Skeleton from '../components/Skeleton.vue';

const STATUS_CHIPS = [
  { key: 'pending', label: '待完成' },
  { key: 'done', label: '已完成' },
  { key: '', label: '全部' },
];

const canWrite = computed(() => store.user?.role === 'owner' || store.user?.role === 'frontdesk');
const isGroomer = computed(() => store.user?.role === 'groomer');

const statusFilter = ref('pending');
const kindFilter = ref('');
const dateFilter = ref('');
const loading = ref(false);
const tasks = ref<any[]>([]);
const busyId = ref<string | null>(null);
const saving = ref(false);
const errandStaff = ref<any[]>([]);

function kindBadge(kind: string) {
  return { pickup: 'badge-accent', dropoff: 'badge-soft', delivery: 'badge-ok' }[kind] || 'badge-muted';
}

async function load() {
  loading.value = true;
  try {
    const r = await get('/api/errands', {
      status: statusFilter.value || undefined,
      kind: kindFilter.value || undefined,
      date: dateFilter.value || undefined,
    });
    tasks.value = Array.isArray(r) ? r : [];
  } catch (e) {
    toastError(e);
  } finally {
    loading.value = false;
  }
}

function setStatus(s: string) {
  statusFilter.value = s;
  load();
}

async function completeTask(t: any) {
  busyId.value = t.id;
  try {
    await post(`/api/errands/${t.source}/${t.ref_id}/complete`, { kind: t.kind });
    toast('上门任务已完成');
    await load();
  } catch (e) {
    toastError(e);
  } finally {
    busyId.value = null;
  }
}

// ---------- 指派 ----------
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

async function openAssign(t: any) {
  assignTarget.value = t;
  assignStaffId.value = t.errand_staff_id ? Number(t.errand_staff_id) : '';
  await loadErrandStaff();
}

async function submitAssign() {
  if (!assignTarget.value) return;
  saving.value = true;
  try {
    await post(`/api/errands/${assignTarget.value.source}/${assignTarget.value.ref_id}/assign`, {
      kind: assignTarget.value.kind,
      staff_id: assignStaffId.value === '' ? null : Number(assignStaffId.value),
    });
    toast(assignStaffId.value === '' ? '已取消指派' : '已保存指派');
    assignTarget.value = null;
    await load();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>
