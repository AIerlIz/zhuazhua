<template>
  <div class="page nobar">
    <div class="subbar">
      <button class="back-btn" type="button" aria-label="返回" @click="goBack"><Icon name="back" :size="19" /></button>
      <h1>积分兑换</h1>
      <span class="side-btn"></span>
    </div>

    <!-- 积分余额 -->
    <div class="points-card" style="margin-top: 4px">
      <span class="pc-ico"><Icon name="coins" :size="24" /></span>
      <div class="grow">
        <div class="pc-label">我的可用积分</div>
        <div class="pc-num">{{ points }} <span style="font-size: 13px; font-weight: 600; color: var(--muted); font-family: var(--font)">分</span></div>
      </div>
      <button class="btn btn-soft btn-sm" type="button" @click="router.push('/points')">积分明细</button>
    </div>

    <div class="seg mt16 mb12">
      <button type="button" :class="{ active: tab === 'list' }" @click="tab = 'list'">兑换好礼</button>
      <button type="button" :class="{ active: tab === 'mine' }" @click="switchMine">我的兑换</button>
    </div>

    <!-- ============ 兑换好礼 ============ -->
    <template v-if="tab === 'list'">
      <Skeleton v-if="loadingRewards" type="cards" :cards="3" />
      <div v-else-if="rewards.length === 0" class="card empty">
        <div class="big-ico">🎁</div>
        门店暂未上架兑换项目
      </div>
      <div v-else class="col gap12">
        <div v-for="r in rewards" :key="r.id" class="card">
          <div class="reward-item">
            <span class="reward-ico" :class="'t-' + r.type"><Icon :name="rewardIcon(r.type)" :size="24" /></span>
            <div class="grow">
              <div class="reward-name">{{ r.name }}</div>
              <div class="reward-meta">{{ REWARD_TYPE_LABELS[r.type] || '礼品' }} · {{ r.unlimited ? '不限量' : r.stock > 0 ? '剩余 ' + r.stock + ' 份' : '已兑完' }}</div>
              <div v-if="r.description" class="small muted" style="margin-top: 3px">{{ r.description }}</div>
            </div>
            <div class="right">
              <div class="reward-pts">{{ r.points_cost }}<span class="small" style="font-weight: 600"> 分</span></div>
            </div>
          </div>
          <div style="padding: 0 14px 14px">
            <button
              class="btn btn-primary btn-sm btn-block"
              type="button"
              :disabled="!canRedeem(r)"
              @click="askRedeem(r)"
            >{{ redeemBtnText(r) }}</button>
          </div>
        </div>
      </div>
      <div class="hint mt12">积分获取：到店消费每满 1 元积 1 分（会员卡费用、积分兑换商品不积分）。兑换成功后凭核销码到店领取，核销码有效期 {{ validDays }} 天，逾期未核销积分自动退回。</div>
    </template>

    <!-- ============ 我的兑换 ============ -->
    <template v-else>
      <Skeleton v-if="loadingMine" type="list" :rows="3" />
      <div v-else-if="mine.length === 0" class="card empty">
        <div class="big-ico">🎫</div>
        还没有兑换记录
        <div class="mt12"><button class="btn btn-primary btn-sm" type="button" @click="tab = 'list'">去看看好礼</button></div>
      </div>
      <div v-else class="col gap12">
        <div v-for="d in mine" :key="d.id" class="card card-pad">
          <div class="between" style="align-items: flex-start">
            <div>
              <div class="bold">{{ d.reward_name }}</div>
              <div class="small muted mt4">消耗 {{ d.points_cost }} 积分 · {{ shortTime(d.created_at) }} 兑换</div>
            </div>
            <span class="badge" :class="stateBadge(d.state)">{{ stateLabel(d.state) }}</span>
          </div>

          <template v-if="d.state === 'pending'">
            <div class="code-box mt12">
              <svg class="cb-paw" width="110" height="110" viewBox="0 0 64 64" fill="#fff" aria-hidden="true">
                <ellipse cx="32" cy="43" rx="15.5" ry="12.5" /><ellipse cx="13.5" cy="27.5" rx="6.8" ry="8.8" transform="rotate(-18 13.5 27.5)" /><ellipse cx="24.5" cy="15" rx="6.8" ry="9.2" transform="rotate(-6 24.5 15)" /><ellipse cx="39.5" cy="15" rx="6.8" ry="9.2" transform="rotate(6 39.5 15)" /><ellipse cx="50.5" cy="27.5" rx="6.8" ry="8.8" transform="rotate(18 50.5 27.5)" />
              </svg>
              <div class="cb-label">核销码 · 到店出示给店员</div>
              <div class="cb-code">{{ d.code }}</div>
              <div class="cb-meta">有效期至 {{ d.expires_at ? d.expires_at.slice(0, 16) : '—' }}</div>
            </div>
            <div class="row gap8 mt12" style="justify-content: flex-end">
              <button class="btn btn-danger-ghost btn-sm" type="button" @click="cancelRedeem(d)">取消兑换并退回积分</button>
            </div>
          </template>
          <template v-else-if="d.state === 'completed'">
            <div class="small mt8 text-ok">已于门店核销领取<template v-if="d.redeemed_at">（{{ shortTime(d.redeemed_at) }}）</template></div>
          </template>
          <template v-else-if="d.state === 'cancelled'">
            <div class="small mt8 muted">已取消，{{ d.points_cost }} 积分已退回<template v-if="d.cancelled_at">（{{ shortTime(d.cancelled_at) }}）</template></div>
          </template>
          <template v-else-if="d.state === 'expired'">
            <div class="small mt8 muted">核销码已过期，{{ d.points_cost }} 积分已自动退回</div>
          </template>
        </div>
      </div>
    </template>

    <!-- 确认兑换 Sheet -->
    <Sheet v-if="confirmTarget" title="确认兑换" @close="confirmTarget = null">
      <div class="row gap12 mb12">
        <span class="reward-ico" :class="'t-' + confirmTarget.type"><Icon :name="rewardIcon(confirmTarget.type)" :size="24" /></span>
        <div class="grow">
          <div class="reward-name">{{ confirmTarget.name }}</div>
          <div class="reward-meta">{{ REWARD_TYPE_LABELS[confirmTarget.type] || '礼品' }} · 需 {{ confirmTarget.points_cost }} 积分</div>
        </div>
      </div>
      <div class="receipt">
        <div class="sum-row"><span>当前积分</span><span class="v">{{ points }}</span></div>
        <div class="sum-row minus"><span>本次消耗</span><span class="v">-{{ confirmTarget.points_cost }}</span></div>
        <hr class="dashed" />
        <div class="sum-row"><span class="bold">兑换后剩余</span><span class="v bold">{{ points - confirmTarget.points_cost }} 分</span></div>
      </div>
      <div class="hint mt12">确认后将立即扣除积分并生成核销码，请在 {{ validDays }} 天内到店出示核销码领取。逾期未核销或取消兑换，积分将自动退回账户。</div>
      <template #foot>
        <button class="btn" type="button" @click="confirmTarget = null">再想想</button>
        <button class="btn btn-primary" type="button" :disabled="redeeming" @click="doRedeem">{{ redeeming ? '兑换中…' : '确认兑换' }}</button>
      </template>
    </Sheet>

    <!-- 兑换成功 Sheet -->
    <Sheet v-if="successItem" title="兑换成功" @close="successItem = null">
      <div class="center mb12">
        <span class="badge badge-ok badge-lg"><Icon name="checkcircle" :size="15" /> 已成功兑换「{{ successItem.reward_name }}」</span>
      </div>
      <div class="code-box">
        <svg class="cb-paw" width="110" height="110" viewBox="0 0 64 64" fill="#fff" aria-hidden="true">
          <ellipse cx="32" cy="43" rx="15.5" ry="12.5" /><ellipse cx="13.5" cy="27.5" rx="6.8" ry="8.8" transform="rotate(-18 13.5 27.5)" /><ellipse cx="24.5" cy="15" rx="6.8" ry="9.2" transform="rotate(-6 24.5 15)" /><ellipse cx="39.5" cy="15" rx="6.8" ry="9.2" transform="rotate(6 39.5 15)" /><ellipse cx="50.5" cy="27.5" rx="6.8" ry="8.8" transform="rotate(18 50.5 27.5)" />
        </svg>
        <div class="cb-label">核销码 · 到店出示给店员</div>
        <div class="cb-code">{{ successItem.code }}</div>
        <div class="cb-meta">有效期至 {{ successItem.expires_at ? successItem.expires_at.slice(0, 16) : '—' }}</div>
      </div>
      <div class="hint mt12 center">请到店向店员出示以上核销码领取「{{ successItem.reward_name }}」；<br />也可在「我的兑换」中随时查看或取消。</div>
      <template #foot>
        <button class="btn" type="button" @click="goMine">查看我的兑换</button>
        <button class="btn btn-primary" type="button" @click="successItem = null">完成</button>
      </template>
    </Sheet>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { get, post } from '../api';
import { store, toast, toastError, confirmDialog } from '../store';
import { shortTime, REWARD_TYPE_LABELS } from '../utils/format';
import Icon from '../components/Icon.vue';
import Sheet from '../components/Sheet.vue';
import Skeleton from '../components/Skeleton.vue';

const router = useRouter();
const tab = ref<'list' | 'mine'>('list');
const validDays = ref(30);

const points = computed(() => Number(store.customer?.points_balance ?? 0));

function goBack() {
  if (window.history.length > 1) router.back();
  else router.push('/me');
}
function rewardIcon(type: string) {
  return type === 'product' ? 'star' : type === 'service' ? 'paw' : 'gift';
}

const rewards = ref<any[]>([]);
const loadingRewards = ref(false);
const mine = ref<any[]>([]);
const loadingMine = ref(false);
const confirmTarget = ref<any>(null);
const redeeming = ref(false);
const successItem = ref<any>(null);

function canRedeem(r: any) {
  if (r.stock !== null && r.stock !== undefined && r.stock <= 0) return false;
  return points.value >= r.points_cost;
}
function redeemBtnText(r: any) {
  if (r.stock !== null && r.stock !== undefined && r.stock <= 0) return '已兑完';
  if (points.value < r.points_cost) return `还差 ${r.points_cost - points.value} 积分`;
  return '立即兑换';
}
function stateLabel(s: string) {
  return { pending: '待核销', completed: '已核销', cancelled: '已取消', expired: '已过期' }[s] || s;
}
function stateBadge(s: string) {
  return { pending: 'badge-warn', completed: 'badge-ok', cancelled: 'badge-muted', expired: 'badge-muted' }[s] || 'badge-muted';
}

async function loadPoints() {
  try {
    const me = await get('/api/pwa/auth/me');
    store.customer = me.customer;
    store.unread = me.unread;
    if (me.store) store.storeInfo = me.store;
  } catch { /* ignore */ }
}

async function loadRewards() {
  loadingRewards.value = true;
  try {
    rewards.value = await get('/api/pwa/rewards');
  } catch (e) {
    toastError(e);
  } finally {
    loadingRewards.value = false;
  }
}

async function loadMine() {
  loadingMine.value = true;
  try {
    mine.value = await get('/api/pwa/redemptions');
  } catch (e) {
    toastError(e);
  } finally {
    loadingMine.value = false;
  }
}

function switchMine() {
  tab.value = 'mine';
  loadMine();
}

function goMine() {
  successItem.value = null;
  tab.value = 'mine';
  loadMine();
}

function askRedeem(r: any) {
  if (!canRedeem(r)) return;
  confirmTarget.value = r;
}

async function doRedeem() {
  const r = confirmTarget.value;
  if (!r || redeeming.value) return;
  redeeming.value = true;
  try {
    const detail = await post('/api/pwa/redemptions', { reward_id: r.id });
    confirmTarget.value = null;
    successItem.value = detail;
    await Promise.all([loadPoints(), loadRewards(), loadMine()]);
  } catch (e) {
    toastError(e);
  } finally {
    redeeming.value = false;
  }
}

async function cancelRedeem(d: any) {
  const ok = await confirmDialog(`确认取消兑换「${d.reward_name}」？取消后 ${d.points_cost} 积分将退回账户。`, { danger: true, confirmText: '取消兑换', cancelText: '不取消' });
  if (!ok) return;
  try {
    await post(`/api/pwa/redemptions/${d.id}/cancel`, {});
    toast('已取消兑换，积分已退回');
    await Promise.all([loadPoints(), loadRewards(), loadMine()]);
  } catch (e) {
    toastError(e);
  }
}

onMounted(async () => {
  await loadPoints();
  await loadRewards();
});
</script>
