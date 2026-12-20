<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">积分兑换</div>
        <div class="page-sub">客户在 App 线上兑换后会生成 8 位核销码（有效期默认 {{ codeValidText }}），凭码到店核销；收银台的兑换则直接扣积分与库存并立即完成。</div>
      </div>
      <div class="row gap8">
        <button class="btn btn-ghost btn-sm" @click="load"><Icon name="refresh" :size="15" /> 刷新</button>
        <button v-if="isOwner" class="btn btn-primary" @click="openRewardForm()"><Icon name="plus" :size="15" /> 新增兑换项目</button>
      </div>
    </div>

    <!-- 核销 -->
    <div class="card card-pad mb16" style="background: linear-gradient(135deg, #12332f, #1b4a44); color: #fff; border: none">
      <div class="between">
        <div>
          <h2 class="mb4">核销码核销</h2>
          <p class="sm" style="color: #b9d4ce">请客户出示 App 中的核销码，输入后点击核销。核销成功后不可撤销（可整单退单的情形除外）。</p>
        </div>
        <div class="row gap8 nowrap">
          <input
            v-model.trim="code"
            class="input"
            style="width: 200px; text-transform: uppercase; letter-spacing: 0.12em; font-family: var(--font-num); font-weight: 700"
            maxlength="8"
            placeholder="输入 8 位核销码"
            @keyup.enter="verify"
          />
          <button class="btn btn-accent" :disabled="verifying || code.length < 4" @click="verify">{{ verifying ? '核销中…' : '核销' }}</button>
        </div>
      </div>
      <div v-if="lastVerified" class="mt12" style="background: rgba(255,255,255,0.1); border-radius: 10px; padding: 10px 14px">
        <span class="badge badge-ok">核销成功</span>
        <span class="sm" style="margin-left: 8px">{{ lastVerified.reward_name }} · {{ lastVerified.customer_name }}（{{ lastVerified.customer_phone }}）· {{ lastVerified.points_cost }} 积分 · 核销码 {{ lastVerified.code }}</span>
      </div>
    </div>

    <!-- 筛选 -->
    <div class="row gap6 mb12">
      <span v-for="t in statusTabs" :key="t.key" class="chip" :class="{ active: statusFilter === t.key }" @click="statusFilter = t.key">
        {{ t.label }} {{ t.count }}
      </span>
      <div class="grow"></div>
      <div class="input-group" style="width: 260px">
        <input v-model.trim="q" class="input input-sm" placeholder="核销码 / 项目 / 客户 / 手机号" />
        <span class="addon"><Icon name="search" :size="14" /></span>
      </div>
    </div>

    <!-- 列表 -->
    <Skeleton v-if="loading" type="table" :rows="6" />
    <div v-else-if="filtered.length === 0" class="card card-pad empty">
      <div class="big-ico">🎁</div>
      没有符合条件的兑换记录
    </div>
    <div v-else class="table-wrap card">
      <table class="tbl">
        <thead>
          <tr><th>核销码</th><th>兑换项目</th><th>客户</th><th class="right">数量</th><th class="right">积分</th><th>来源</th><th>状态</th><th>时间</th><th></th></tr>
        </thead>
        <tbody>
          <tr v-for="r in filtered" :key="r.id">
            <td class="num bold" style="letter-spacing: 0.06em">{{ r.code || '—' }}<div class="small muted" style="letter-spacing: 0; font-weight: 400">#{{ r.id }}</div></td>
            <td>
              {{ r.reward_name }} <span class="pill-tag">{{ REWARD_TYPE_LABELS[r.reward_type] || r.reward_type }}</span>
              <div class="small muted">{{ r.note || '' }}</div>
            </td>
            <td>{{ r.customer_name }}<div class="small muted num">{{ r.customer_phone }}</div></td>
            <td class="right num">{{ r.qty }}</td>
            <td class="right num bold text-accent">{{ r.points_cost }}</td>
            <td><span class="badge" :class="r.source === 'pos' ? 'badge-muted' : 'badge-soft'">{{ r.source === 'pos' ? '收银台' : '客户 App' }}</span></td>
            <td><span class="badge" :class="stateBadge(r.state)">{{ stateLabel(r.state) }}</span></td>
            <td class="small muted num">
              下单 {{ shortTime(r.created_at) }}
              <template v-if="r.expires_at && r.state === 'pending'"><br />有效期至 {{ shortTime(r.expires_at) }}</template>
              <template v-if="r.redeemed_at"><br />核销 {{ shortTime(r.redeemed_at) }}{{ r.verifier_name ? ' · ' + r.verifier_name : '' }}</template>
              <template v-if="r.cancelled_at"><br />取消 {{ shortTime(r.cancelled_at) }}</template>
            </td>
            <td class="right nowrap">
              <template v-if="r.state === 'pending'">
                <button class="btn btn-primary btn-xs" @click="verifyCode(r)">核销</button>
                <button v-if="canFront" class="btn btn-danger-ghost btn-xs" style="margin-left: 4px" @click="cancelRedemption(r)">取消</button>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 兑换项目管理 -->
    <div v-if="isOwner" class="card card-pad mt20">
      <div class="card-title-row">
        <h2>兑换项目管理</h2>
        <span class="small muted">库存留空表示不限量；有兑换记录的项目不能删除，可停用</span>
      </div>
      <div class="table-wrap">
        <table class="tbl tbl-compact">
          <thead><tr><th>项目</th><th>类型</th><th class="right">所需积分</th><th class="right">库存</th><th>状态</th><th>说明</th><th></th></tr></thead>
          <tbody>
            <tr v-for="r in rewards" :key="r.id">
              <td class="bold">{{ r.name }}</td>
              <td>{{ REWARD_TYPE_LABELS[r.type] || r.type }}</td>
              <td class="right num bold text-accent">{{ r.points_cost }}</td>
              <td class="right num">{{ r.stock === null ? '不限量' : r.stock }}</td>
              <td><span class="badge" :class="r.active ? 'badge-ok' : 'badge-muted'">{{ r.active ? '上架' : '停用' }}</span></td>
              <td class="small muted">{{ r.description || '—' }}</td>
              <td class="right nowrap">
                <button class="btn btn-ghost btn-xs" @click="openRewardForm(r)">编辑</button>
                <button class="btn btn-danger-ghost btn-xs" @click="deleteReward(r)">删除</button>
              </td>
            </tr>
            <tr v-if="rewards.length === 0"><td colspan="7" class="small muted">还没有兑换项目</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 兑换项目表单 -->
    <Modal v-if="rewardForm" :title="rewardForm.id ? '编辑兑换项目' : '新增兑换项目'" size="md" @close="rewardForm = null">
      <div class="form-grid">
        <div class="field span2"><label>项目名称 <span class="req">*</span></label><input v-model.trim="rewardForm.name" class="input" maxlength="60" placeholder="如 宠物玩具球 / 免费剪指甲" /></div>
        <div class="field">
          <label>类型</label>
          <select v-model="rewardForm.type" class="select">
            <option value="gift">礼品</option><option value="product">商品</option><option value="service">服务</option>
          </select>
        </div>
        <div class="field"><label>所需积分 <span class="req">*</span></label><input v-model="rewardForm.points_cost" class="input" inputmode="numeric" placeholder="如 100" /></div>
        <div class="field"><label>库存</label><input v-model="rewardForm.stock" class="input" inputmode="numeric" placeholder="留空 = 不限量" /></div>
        <div class="field"><label>排序</label><input v-model="rewardForm.sort_order" class="input" inputmode="numeric" placeholder="0" /></div>
        <div class="field span2"><label>说明</label><input v-model.trim="rewardForm.description" class="input" maxlength="500" placeholder="选填" /></div>
        <div class="field"><label class="check"><input type="checkbox" v-model="rewardForm.active" /><span>上架启用</span></label></div>
      </div>
      <template #foot>
        <button class="btn" @click="rewardForm = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitRewardForm">保存</button>
      </template>
    </Modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { get, post, put, del } from '../api';
import { store, toast, toastError, confirmDialog } from '../store';
import { shortTime, REWARD_TYPE_LABELS, parseYuan } from '../utils/format';
import Modal from '../components/Modal.vue';
import Icon from '../components/Icon.vue';
import Skeleton from '../components/Skeleton.vue';

const isOwner = computed(() => store.user?.role === 'owner');
const canFront = computed(() => store.user?.role === 'owner' || store.user?.role === 'frontdesk');

const list = ref<any[]>([]);
const rewards = ref<any[]>([]);
const loading = ref(false);
const code = ref('');
const verifying = ref(false);
const lastVerified = ref<any>(null);
const statusFilter = ref('all');
const q = ref('');
const saving = ref(false);
const storeRules = ref<any>(null);
const codeValidText = computed(() => (storeRules.value ? `${storeRules.value.redeem_code_valid_days} 天` : '30 天'));

const statusTabs = computed(() => {
  const c = (s: string) => list.value.filter((r) => r.state === s).length;
  return [
    { key: 'pending', label: '待核销', count: c('pending') },
    { key: 'completed', label: '已完成', count: c('completed') },
    { key: 'cancelled', label: '已取消', count: c('cancelled') },
    { key: 'expired', label: '已过期', count: c('expired') },
    { key: 'all', label: '全部', count: list.value.length },
  ];
});

const filtered = computed(() => {
  let rows = list.value;
  if (statusFilter.value !== 'all') rows = rows.filter((r) => r.state === statusFilter.value);
  const kw = q.value.trim().toLowerCase();
  if (kw) {
    rows = rows.filter((r) =>
      [r.code, r.reward_name, r.customer_name, r.customer_phone].some((v) => String(v || '').toLowerCase().includes(kw))
    );
  }
  return rows;
});

function stateLabel(s: string) {
  return { pending: '待核销', completed: '已完成', cancelled: '已取消', expired: '已过期' }[s] || s;
}
function stateBadge(s: string) {
  return { pending: 'badge-warn', completed: 'badge-ok', cancelled: 'badge-muted', expired: 'badge-muted' }[s] || 'badge-muted';
}

async function load() {
  loading.value = true;
  try {
    // 始终拉取全量列表，页签按返回的 state 在前端过滤与计数（包含惰性判定的“已过期”）
    list.value = await get('/api/redemptions', {});
    if (isOwner.value) rewards.value = await get('/api/rewards', { include_inactive: 1 });
    if (!storeRules.value) {
      try {
        storeRules.value = (await get('/api/settings')).rules;
      } catch { /* ignore */ }
    }
  } catch (e) {
    toastError(e);
  } finally {
    loading.value = false;
  }
}

async function verify() {
  const c = code.value.trim().toUpperCase();
  if (!c) return toast('请输入核销码', 'error');
  verifying.value = true;
  try {
    const r = await post('/api/redemptions/verify', { code: c });
    lastVerified.value = r;
    code.value = '';
    toast(`核销成功：${r.reward_name}`);
    await load();
    window.dispatchEvent(new Event('zz:badges'));
  } catch (e) {
    toastError(e);
  } finally {
    verifying.value = false;
  }
}

async function verifyCode(r: any) {
  if (!r.code) return;
  const ok = await confirmDialog(`确认核销「${r.reward_name}」？\n客户：${r.customer_name}（${r.customer_phone}）\n核销码：${r.code}`, { confirmText: '确认核销' });
  if (!ok) return;
  code.value = r.code;
  await verify();
}

async function cancelRedemption(r: any) {
  const ok = await confirmDialog(`确认取消「${r.customer_name}」的兑换「${r.reward_name}」？取消后 ${r.points_cost} 积分与库存将退回。`, { danger: true, confirmText: '取消兑换' });
  if (!ok) return;
  try {
    await post(`/api/redemptions/${r.id}/cancel`, { reason: '门店取消' });
    toast('已取消，积分与库存已退回');
    await load();
    window.dispatchEvent(new Event('zz:badges'));
  } catch (e) {
    toastError(e);
  }
}

// ---------- 兑换项目 ----------
const rewardForm = ref<any>(null);
function openRewardForm(r?: any) {
  rewardForm.value = r
    ? { id: r.id, name: r.name, type: r.type, points_cost: String(r.points_cost), stock: r.stock === null ? '' : String(r.stock), description: r.description || '', sort_order: String(r.sort_order ?? 0), active: r.active }
    : { id: null, name: '', type: 'gift', points_cost: '', stock: '', description: '', sort_order: '0', active: true };
}
async function submitRewardForm() {
  const f = rewardForm.value;
  if (!f.name) return toast('请输入项目名称', 'error');
  const pts = Number(f.points_cost);
  if (!Number.isInteger(pts) || pts < 1) return toast('所需积分需为正整数', 'error');
  const stock = f.stock === '' ? null : Number(f.stock);
  if (stock !== null && (!Number.isInteger(stock) || stock < 0)) return toast('库存需为非负整数，留空表示不限量', 'error');
  saving.value = true;
  try {
    const body = { name: f.name, type: f.type, points_cost: pts, stock, description: f.description || undefined, sort_order: Number(f.sort_order) || 0, active: f.active };
    if (f.id) await put(`/api/rewards/${f.id}`, body);
    else await post('/api/rewards', body);
    toast('兑换项目已保存');
    rewardForm.value = null;
    await load();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}
async function deleteReward(r: any) {
  const ok = await confirmDialog(`确认删除兑换项目「${r.name}」？已有兑换记录的项目不能删除，可改为停用。`, { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/rewards/${r.id}`);
    toast('兑换项目已删除');
    await load();
  } catch (e) {
    toastError(e);
  }
}

onMounted(load);
</script>
