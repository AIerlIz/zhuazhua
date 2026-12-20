<template>
  <div class="page nobar">
    <div class="subbar">
      <button class="back-btn" type="button" aria-label="返回" @click="goBack"><Icon name="back" :size="19" /></button>
      <h1>会员卡</h1>
      <span class="side-btn"></span>
    </div>

    <div class="seg mb16">
      <button type="button" :class="{ active: tab === 'cards' }" @click="switchTab('cards')">我的会员卡</button>
      <button type="button" :class="{ active: tab === 'buy' }" @click="switchTab('buy')">开卡 · 续费</button>
      <button type="button" :class="{ active: tab === 'orders' }" @click="switchTab('orders')">订单</button>
    </div>

    <!-- ============ 我的会员卡 ============ -->
    <template v-if="tab === 'cards'">
      <div class="hint mb12">会员卡绑定在宠物身上，一宠一卡；消费时按卡面折扣自动享受会员价（工作日 / 节假日折扣不同）。</div>
      <Skeleton v-if="loadingCards" type="cards" :cards="2" />
      <div v-else-if="cards.length === 0" class="card empty">
        <div class="big-ico">💳</div>
        还没有会员卡
        <div class="mt12"><button class="btn btn-primary btn-sm" type="button" @click="switchTab('buy')">为宠物开卡</button></div>
      </div>
      <div v-else class="col gap12">
        <div v-for="m in cards" :key="m.id">
          <MemberCard
            :plan-name="m.plan_name"
            :level="m.plan_level"
            :pet-name="m.pet_name"
            :member-no="m.member_no"
            :weekday-bp="m.weekday_discount_bp"
            :holiday-bp="m.holiday_discount_bp"
            :expires-at="m.expires_at"
            :state="m.state"
          />
          <div class="card card-pad mt8" style="padding: 10px 14px; box-shadow: none">
            <div class="row wrap gap8 small muted">
              <span>宠物：{{ m.pet_name }}</span>
              <span>开卡：{{ String(m.start_at || '').slice(0, 10) }}</span>
              <span v-if="m.expires_at">到期：{{ m.expires_at }}<template v-if="m.days_left !== null">（{{ m.state === 'active' ? '剩余 ' + m.days_left + ' 天' : '已过期' }}）</template></span>
              <span v-else>永久有效</span>
            </div>
            <div v-if="m.state === 'active' && m.days_left !== null && m.days_left <= 30" class="small mt4" style="color: var(--warn-ink)">即将到期，可在「开卡 · 续费」中续费，续费后有效期从到期日顺延</div>
            <div v-if="m.state === 'expired'" class="small mt4 muted">已过期：可续费后继续使用，或到店咨询升级</div>
            <div v-if="m.state === 'disabled'" class="small mt4 muted">已停用：不再享受会员折扣</div>
            <div v-if="m.state === 'upgraded'" class="small mt4 muted">已升级为新卡</div>
          </div>
        </div>
      </div>
    </template>

    <!-- ============ 开卡 · 续费 · 升级 ============ -->
    <template v-else-if="tab === 'buy'">
      <div v-if="pets.length === 0" class="card empty">
        <div class="big-ico">🐾</div>
        还没有登记宠物，先到首页添加宠物吧
        <div class="mt12"><button class="btn btn-primary btn-sm" type="button" @click="router.push('/')">回首页添加宠物</button></div>
      </div>
      <div v-else class="col gap12">
        <!-- 宠物 -->
        <div class="card card-pad">
          <div class="label mb8">为哪只宠物办理</div>
          <div class="chips">
            <button v-for="p in pets" :key="p.id" type="button" class="chip" :class="{ active: buy.petId === p.id }" @click="selectPet(p.id)">{{ p.name }}</button>
          </div>
        </div>

        <!-- 业务类型 -->
        <div class="card card-pad">
          <div class="label mb8">办理业务</div>
          <div class="seg">
            <button type="button" :class="{ active: buy.orderType === 'new' }" @click="setType('new')">新开卡</button>
            <button type="button" :class="{ active: buy.orderType === 'renewal' }" @click="setType('renewal')">续费</button>
            <button type="button" :class="{ active: buy.orderType === 'upgrade' }" @click="setType('upgrade')">升级</button>
          </div>
          <div class="hint mt8">
            <template v-if="buy.orderType === 'new'">新开卡：名下同一卡种的第 2、4、6… 张有效卡可享开卡优惠（以当前有效卡数量为准，下单时锁定）。</template>
            <template v-else-if="buy.orderType === 'renewal'">续费：仅限同一卡种，有效期从原到期日顺延（已过期的从今天起算）；续费不享开卡优惠。</template>
            <template v-else>升级：只能升级到更高档位，应付金额 = 新卡挂牌价 − 原卡挂牌价，立即生效，新卡有效期 = 原到期日 + 新卡时长。</template>
          </div>
        </div>

        <div v-if="buy.orderType !== 'new'">
          <Skeleton v-if="petDetailLoading" type="cards" :cards="1" />
          <div v-else>
            <div class="section-title" style="margin-top: 4px"><h2>{{ buy.orderType === 'renewal' ? '选择要续费的会员卡' : '选择要升级的原会员卡' }}</h2></div>
            <div v-if="sourceCards.length === 0" class="card empty" style="padding: 20px">
              {{ buy.orderType === 'renewal' ? '这只宠物还没有可续费的会员卡，请先新开卡' : '这只宠物没有生效中且未过期的会员卡，无法升级' }}
            </div>
            <div v-else class="col gap8">
              <div v-for="m in sourceCards" :key="m.id" class="room-opt" :class="{ active: buy.fromId === m.id }" @click="selectFrom(m)">
                <div class="grow">
                  <div class="ro-name">{{ m.plan_name }} <span class="small muted" style="font-weight: 400">· {{ m.member_no }}</span></div>
                  <div class="ro-meta">工作日 {{ bpLabel(m.weekday_discount_bp) }} / 节假日 {{ bpLabel(m.holiday_discount_bp) }} · {{ m.expires_at ? '有效期至 ' + m.expires_at : '永久有效' }}</div>
                </div>
                <span v-if="m.expires_at && m.expires_at < today" class="badge badge-danger">已过期</span>
                <span v-else class="badge badge-ok">生效中</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 选择卡种 -->
        <template v-if="buy.orderType === 'new' || buy.fromId">
          <div class="section-title" style="margin-top: 4px"><h2>选择卡种</h2></div>
          <div v-if="planOptions.length === 0" class="card empty" style="padding: 20px">
            {{ buy.orderType === 'upgrade' ? '没有更高档位的卡种可供升级' : '暂无可办理的卡种' }}
          </div>
          <div v-else class="col gap8">
            <div v-for="p in planOptions" :key="p.id" class="room-opt" :class="{ active: buy.planId === p.id }" @click="selectPlan(p.id)">
              <div class="grow">
                <div class="ro-name">{{ p.name }}</div>
                <div class="ro-meta">工作日 {{ bpLabel(p.weekday_discount_bp) }} / 节假日 {{ bpLabel(p.holiday_discount_bp) }} · {{ p.duration_months === null ? '永久有效' : '有效期 ' + p.duration_months + ' 个月' }}</div>
                <div v-if="p.description" class="ro-meta">{{ p.description }}</div>
              </div>
              <div class="ro-price">{{ yuan(p.price_cents) }}</div>
            </div>
          </div>
        </template>

        <!-- 报价单 -->
        <template v-if="quoteError">
          <div class="alert-banner" style="background: var(--danger-soft); border-color: #f6c9d1; color: var(--danger-ink); cursor: default">
            <Icon name="info" :size="18" />
            <span class="grow">{{ quoteError }}</span>
          </div>
        </template>
        <template v-if="quoting && !quote">
          <div class="card empty">正在计算价格…</div>
        </template>
        <template v-if="quote">
          <div class="section-title" style="margin-top: 4px"><h2>费用确认</h2></div>
          <div class="receipt">
            <div class="between mb8">
              <span class="bold">{{ quote.plan_name }}<template v-if="quote.order_type === 'renewal'"> 续费</template><template v-if="quote.order_type === 'upgrade'"> 升级</template><template v-if="quote.order_type === 'new'"> 新开卡</template></span>
              <span class="badge badge-teal">{{ petName }}</span>
            </div>
            <div v-if="quote.order_type === 'upgrade' && quote.from_plan_name" class="sm muted mb8">由「{{ quote.from_plan_name }}」升级为「{{ quote.plan_name }}」</div>
            <div class="sum-row"><span>原价</span><span class="v">{{ yuan(quote.original_price_cents) }}</span></div>
            <div v-if="quote.discount_cents > 0" class="sum-row minus"><span>开卡优惠</span><span class="v">-{{ yuan(quote.discount_cents) }}</span></div>
            <div v-if="quote.order_type === 'upgrade'" class="sum-row"><span>应付（新旧卡挂牌价差额）</span><span class="v">{{ yuan(quote.payable_cents) }}</span></div>
            <hr class="dashed" />
            <div class="sum-total">
              <span class="lbl">应付金额</span>
              <span class="amt text-primary">{{ yuan(quote.payable_cents) }}</span>
            </div>
            <div class="small muted mt8">
              <template v-if="quote.order_type === 'new'">
                会员卡折扣：工作日 {{ bpLabel(quote.weekday_discount_bp) }} / 节假日 {{ bpLabel(quote.holiday_discount_bp) }}
              </template>
              <template v-else-if="quote.order_type === 'renewal'">
                {{ quote.current_expires_at ? '当前到期日 ' + quote.current_expires_at : '当前为永久有效' }} → 续费后有效期至 <span class="bold">{{ quote.expires_preview_text }}</span>
              </template>
              <template v-else>
                {{ quote.current_expires_at ? '原到期日 ' + quote.current_expires_at : '原卡永久有效' }} → 升级后有效期至 <span class="bold">{{ quote.expires_preview_text }}</span>，立即生效
              </template>
            </div>
            <div v-if="quote.order_type === 'new'" class="small muted mt4">生效日期：门店确认收款并激活后起算{{ quote.expires_preview ? '（预计有效期至 ' + quote.expires_preview + '）' : '，永久有效' }}</div>
            <div v-if="quote.opening_discount_applied" class="small mt4" style="color: var(--ok)">已享开卡优惠：{{ yuan(quote.discount_cents) }}</div>
            <div v-for="(w, i) in quote.warnings || []" :key="i" class="small mt4" style="color: var(--warn-ink)">提示：{{ w }}</div>
          </div>
          <div class="hint">提交后订单为「待付款」，请在有效期内到店向前台付款，门店确认收款后会员卡即生效。超时未付款订单将自动取消。</div>
          <button class="btn btn-primary btn-lg btn-block" type="button" :disabled="submitting" @click="submitOrder">{{ submitting ? '提交中…' : '提交订单，到店付款' }}</button>
        </template>
        <div v-else-if="!buy.petId" class="hint center">请先选择宠物</div>
      </div>
    </template>

    <!-- ============ 订单 ============ -->
    <template v-else>
      <Skeleton v-if="loadingOrders" type="list" :rows="3" />
      <div v-else-if="orders.length === 0" class="card empty">
        <div class="big-ico">🧾</div>
        还没有会员卡订单
        <div class="mt12"><button class="btn btn-primary btn-sm" type="button" @click="switchTab('buy')">去办理</button></div>
      </div>
      <div v-else class="col gap12">
        <div v-for="o in orders" :key="o.id" class="card card-pad">
          <div class="row wrap gap6">
            <span class="badge" :class="orderBadge(o.state)">{{ MEMBER_ORDER_STATUS_LABELS[o.state] || o.state }}</span>
            <span class="bold">{{ o.type_label }} · {{ o.plan_name }}</span>
          </div>
          <div class="sm muted mt4">宠物：{{ o.pet_name }} · 订单号 <span class="num">{{ o.order_no }}</span></div>
          <div v-if="o.from_plan_name" class="small muted mt4">原卡：{{ o.from_plan_name }}</div>
          <div class="row between mt8">
            <div class="sm muted num">下单 {{ shortTime(o.created_at) }}</div>
            <div>
              <span v-if="o.discount_cents > 0" class="small muted" style="text-decoration: line-through; margin-right: 6px">{{ yuan(o.original_price_cents) }}</span>
              <span class="num bold text-primary" style="font-size: 18px">{{ yuan(o.payable_cents) }}</span>
            </div>
          </div>
          <template v-if="o.state === 'pending_payment'">
            <hr class="dashed" />
            <div class="small" style="color: var(--warn-ink)">请到店付款，门店确认收款后生效<template v-if="o.expire_at">；{{ o.expire_at.slice(5, 16) }} 前未付款将自动取消</template></div>
            <div class="row gap8 mt8" style="justify-content: flex-end">
              <button class="btn btn-danger-ghost btn-sm" type="button" @click="cancelOrder(o)">取消订单</button>
            </div>
          </template>
          <template v-else-if="o.state === 'paid'">
            <div class="small mt8 text-ok">已付款，会员卡已生效</div>
          </template>
          <template v-else-if="o.state === 'expired'">
            <div class="small mt8 muted">超时未付款，订单已自动取消</div>
          </template>
          <template v-else-if="o.cancel_reason">
            <div class="small mt8 muted">取消原因：{{ o.cancel_reason }}</div>
          </template>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { get, post } from '../api';
import { toast, toastError, confirmDialog } from '../store';
import { yuan, bpLabel, todayStr, shortTime, MEMBER_ORDER_STATUS_LABELS } from '../utils/format';
import Icon from '../components/Icon.vue';
import MemberCard from '../components/MemberCard.vue';
import Skeleton from '../components/Skeleton.vue';

const route = useRoute();
const router = useRouter();
const today = todayStr();

function goBack() {
  if (window.history.length > 1) router.back();
  else router.push('/me');
}

const tab = ref<'cards' | 'buy' | 'orders'>(route.query.tab === 'buy' ? 'buy' : route.query.tab === 'orders' ? 'orders' : 'cards');
function switchTab(t: 'cards' | 'buy' | 'orders') {
  tab.value = t;
  if (t === 'orders') loadOrders();
  if (t === 'cards') loadCards();
}

// ---------- 我的会员卡 ----------
const cards = ref<any[]>([]);
const loadingCards = ref(false);
async function loadCards() {
  loadingCards.value = true;
  try {
    cards.value = await get('/api/pwa/memberships');
  } catch (e) {
    toastError(e);
  } finally {
    loadingCards.value = false;
  }
}

// ---------- 订单 ----------
const orders = ref<any[]>([]);
const loadingOrders = ref(false);
async function loadOrders() {
  loadingOrders.value = true;
  try {
    orders.value = await get('/api/pwa/member-orders');
  } catch (e) {
    toastError(e);
  } finally {
    loadingOrders.value = false;
  }
}
function orderBadge(s: string) {
  return { pending_payment: 'badge-warn', paid: 'badge-ok', cancelled: 'badge-muted', expired: 'badge-muted' }[s] || 'badge-muted';
}
async function cancelOrder(o: any) {
  const ok = await confirmDialog(`确认取消「${o.type_label} · ${o.plan_name}」订单？`, { danger: true, confirmText: '取消订单', cancelText: '再想想' });
  if (!ok) return;
  try {
    await post(`/api/pwa/member-orders/${o.id}/cancel`, {});
    toast('订单已取消');
    await loadOrders();
  } catch (e) {
    toastError(e);
  }
}

// ---------- 办理 ----------
const pets = ref<any[]>([]);
const petDetail = ref<any>(null);
const petDetailLoading = ref(false);
const plans = ref<any[]>([]);
const buy = reactive<{ petId: number | null; orderType: 'new' | 'renewal' | 'upgrade'; fromId: number | null; planId: number | null }>({
  petId: null,
  orderType: 'new',
  fromId: null,
  planId: null,
});

const quote = ref<any>(null);
const quoteError = ref('');
const quoting = ref(false);
let quoteSeq = 0;
let petSeq = 0;
const submitting = ref(false);

const petName = computed(() => pets.value.find((p) => p.id === buy.petId)?.name || '');
const sourceCards = computed(() => {
  const ms = petDetail.value?.memberships || [];
  if (buy.orderType === 'renewal') return ms.filter((m: any) => m.status === 'active');
  if (buy.orderType === 'upgrade') return ms.filter((m: any) => m.status === 'active' && (!m.expires_at || m.expires_at >= today));
  return [];
});
const planOptions = computed(() => {
  if (buy.orderType === 'upgrade') {
    const src = sourceCards.value.find((m: any) => m.id === buy.fromId);
    if (!src) return [];
    return plans.value.filter((p: any) => Number(p.level) > Number(src.plan_level));
  }
  return plans.value;
});

async function loadPetDetail(id: number) {
  const seq = ++petSeq;
  petDetailLoading.value = true;
  try {
    const r = await get(`/api/pwa/pets/${id}`);
    if (seq !== petSeq) return;
    petDetail.value = r;
  } catch (e) {
    if (seq === petSeq) { petDetail.value = null; toastError(e); }
  } finally {
    if (seq === petSeq) petDetailLoading.value = false;
  }
}

// 选择变化时作废仍在途的报价请求，避免旧报价回填到新选择上
function invalidateQuote() {
  quoteSeq += 1;
  quote.value = null;
  quoteError.value = '';
  quoting.value = false;
}

function selectPet(id: number) {
  if (buy.petId === id) return;
  buy.petId = id;
  buy.fromId = null;
  buy.planId = null;
  invalidateQuote();
  loadPetDetail(id);
}

function setType(t: 'new' | 'renewal' | 'upgrade') {
  if (buy.orderType === t) return;
  buy.orderType = t;
  buy.fromId = null;
  buy.planId = null;
  invalidateQuote();
}

function selectFrom(m: any) {
  buy.fromId = m.id;
  invalidateQuote();
  if (buy.orderType === 'renewal') {
    buy.planId = m.plan_id;
    runQuote();
  } else if (buy.orderType === 'upgrade') {
    buy.planId = null;
  }
}

function selectPlan(id: number) {
  buy.planId = id;
  runQuote();
}

async function runQuote() {
  const seq = ++quoteSeq;
  quoteError.value = '';
  if (!buy.petId || !buy.planId || (buy.orderType !== 'new' && !buy.fromId)) {
    quote.value = null;
    quoting.value = false;
    return;
  }
  quoting.value = true;
  try {
    const body: any = { pet_id: buy.petId, order_type: buy.orderType, plan_id: buy.planId };
    if (buy.orderType !== 'new') body.from_membership_id = buy.fromId;
    const r = await post('/api/pwa/member-orders/quote', body);
    if (seq !== quoteSeq) return;
    quote.value = r;
  } catch (e: any) {
    if (seq !== quoteSeq) return;
    quote.value = null;
    quoteError.value = e?.message || '无法计算价格，请检查选择';
  } finally {
    if (seq === quoteSeq) quoting.value = false;
  }
}

async function submitOrder() {
  if (!quote.value || submitting.value) return;
  submitting.value = true;
  try {
    const body: any = { pet_id: buy.petId, order_type: buy.orderType, plan_id: buy.planId };
    if (buy.orderType !== 'new') body.from_membership_id = buy.fromId;
    await post('/api/pwa/member-orders', body);
    toast('订单已提交，请到店付款', 'info');
    buy.planId = null;
    buy.fromId = null;
    quote.value = null;
    tab.value = 'orders';
    await loadOrders();
    await loadCards();
  } catch (e) {
    toastError(e);
  } finally {
    submitting.value = false;
  }
}

onMounted(async () => {
  try {
    const [p, pl] = await Promise.all([get('/api/pwa/pets'), get('/api/pwa/member-plans')]);
    pets.value = p;
    plans.value = pl;
    if (p.length) {
      buy.petId = p[0].id;
      loadPetDetail(p[0].id);
    }
  } catch (e) {
    toastError(e);
  }
  loadCards();
  if (tab.value === 'orders') loadOrders();
});
</script>
