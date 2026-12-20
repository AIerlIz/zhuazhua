<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">{{ greeting }}，{{ store.user?.name }}</div>
        <div class="page-sub">{{ d?.date }} · {{ dayInfoText }}<span v-if="d?.day_info?.name">（{{ d.day_info.name }}）</span></div>
      </div>
      <div class="row gap8">
        <button class="btn btn-ghost btn-sm" @click="load"><Icon name="refresh" :size="15" /> 刷新</button>
        <router-link class="btn btn-primary" to="/pos"><Icon name="pos" :size="16" /> 去收银</router-link>
      </div>
    </div>

    <Skeleton v-if="!d" type="dashboard" :rows="5" />
    <template v-else>
      <!-- 今日营收 hero -->
      <div class="dash-hero mb16">
        <svg class="paw-bg" width="180" height="180" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">
          <ellipse cx="32" cy="43" rx="15.5" ry="12.5" /><ellipse cx="13.5" cy="27.5" rx="6.8" ry="8.8" transform="rotate(-18 13.5 27.5)" />
          <ellipse cx="24.5" cy="15" rx="6.8" ry="9.2" transform="rotate(-6 24.5 15)" /><ellipse cx="39.5" cy="15" rx="6.8" ry="9.2" transform="rotate(6 39.5 15)" />
          <ellipse cx="50.5" cy="27.5" rx="6.8" ry="8.8" transform="rotate(18 50.5 27.5)" />
        </svg>
        <div>
          <h2>今日营业额</h2>
          <p>
            订单收入 {{ yuan(d.today_revenue.order_total_cents) }}（{{ d.today_revenue.order_count }} 单）
            + 会员卡费 {{ yuan(d.today_revenue.member_fee_cents) }}（{{ d.today_revenue.member_order_count }} 张）
            <template v-if="d.today_revenue.refund_count > 0"> · 今日退单 {{ d.today_revenue.refund_count }} 单 {{ yuan(d.today_revenue.refund_amount_cents) }}</template>
          </p>
        </div>
        <div class="right">
          <div class="hero-num">{{ yuan(d.today_revenue.total_cents) }}</div>
          <div class="small" style="color: #b9d4ce">今日合计（不含退单）</div>
        </div>
      </div>

      <!-- 关键指标 -->
      <div class="grid-4 mb16">
        <div class="stat-card">
          <div class="stat-label">今日预约</div>
          <div class="stat-value">{{ d.appointments.total }}</div>
          <div class="stat-sub">待确认 {{ d.todos.pending_appointments }} · 待到店及服务中 {{ activeApptCount }}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">在住寄养</div>
          <div class="stat-value">{{ d.boarding.in_house_count }}</div>
          <div class="stat-sub">今日应退房 {{ d.boarding.checkouts_today.length }}<span v-if="d.boarding.overdue_count" class="text-danger"> · 超期 {{ d.boarding.overdue_count }}</span></div>
        </div>
        <div class="stat-card">
          <div class="stat-label">待处理会员卡订单</div>
          <div class="stat-value">{{ d.todos.pending_card_orders }}</div>
          <div class="stat-sub">客户线上下单后待门店确认收款</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">待核销兑换</div>
          <div class="stat-value">{{ d.todos.pending_redemptions }}</div>
          <div class="stat-sub">客户凭核销码到店领取</div>
        </div>
      </div>

      <div v-if="todos.length" class="card card-pad mb16">
        <div class="card-title-row"><h2>待处理事项</h2></div>
        <div class="grid-4">
          <router-link v-for="t in todos" :key="t.label" :to="t.to" class="todo-item" style="color: inherit; text-decoration: none">
            <span class="t-ico" :class="t.tone"><Icon :name="t.icon" :size="15" /></span>
            <span class="sm">{{ t.label }}</span>
            <span class="t-cnt">{{ t.count }}</span>
          </router-link>
        </div>
      </div>

      <div class="grid-2 mb16" style="align-items: start">
        <!-- 今日预约 -->
        <div class="card card-pad">
          <div class="card-title-row">
            <h2>今日预约</h2>
            <div class="row gap6">
              <router-link class="btn btn-ghost btn-sm" to="/appointments">全部预约</router-link>
            </div>
          </div>
          <div v-if="d.appointments.list.length === 0" class="empty">
            <div class="big-ico">🐾</div>
            今天还没有待到店的预约
          </div>
          <div v-else class="col gap8">
            <div v-for="a in d.appointments.list.slice(0, 8)" :key="a.id" class="appt-card">
              <div class="appt-time">{{ timeOnly(a.start_at) }}</div>
              <div class="grow">
                <div class="row gap6" style="margin-bottom: 2px">
                  <span class="bold">{{ a.pet_name }}</span>
                  <span class="badge" :class="apptBadge(a.status)">{{ a.status_label }}</span>
                  <span v-if="!a.groomer_id" class="badge badge-warn">待分配美容师</span>
                </div>
                <div class="sm muted">{{ a.customer_name }} · {{ a.customer_phone }} · {{ a.items_text || '洗护服务' }}</div>
                <div class="sm muted">美容师：{{ a.groomer_name || '未分配' }}</div>
              </div>
              <router-link class="btn btn-soft btn-sm" :to="{ path: '/appointments', query: { date: d.date, open: a.id } }">处理</router-link>
            </div>
          </div>
        </div>

        <!-- 今日寄养 -->
        <div class="card card-pad">
          <div class="card-title-row">
            <h2>今日寄养动态</h2>
            <router-link class="btn btn-ghost btn-sm" to="/boardings">寄养管理</router-link>
          </div>
          <h3 class="sm muted mb8">今日入住（{{ d.boarding.checkins_today.length }}）</h3>
          <div v-if="d.boarding.checkins_today.length === 0" class="sm muted mb12">今日没有待入住的寄养单</div>
          <div v-for="b in d.boarding.checkins_today" :key="'in' + b.id" class="list-row">
            <div>
              <div class="bold sm">{{ b.pet_name }} <span class="pill-tag">{{ b.room_type_name }}</span></div>
              <div class="small muted">{{ b.customer_name }} · {{ b.boarding_no }} · {{ b.cage_code ? '笼位 ' + b.cage_code : '未分配笼位' }}</div>
            </div>
            <span class="badge" :class="b.status === 'pending' ? 'badge-warn' : 'badge-soft'">{{ b.status === 'pending' ? '待确认' : '已确认' }}</span>
          </div>
          <h3 class="sm muted mb8 mt16">今日应退房（{{ d.boarding.checkouts_today.length }}）</h3>
          <div v-if="d.boarding.checkouts_today.length === 0" class="sm muted">今日没有应退房的在住宠物</div>
          <div v-for="b in d.boarding.checkouts_today" :key="'out' + b.id" class="list-row">
            <div>
              <div class="bold sm">{{ b.pet_name }} <span class="pill-tag">{{ b.room_type_name }}</span></div>
              <div class="small muted">{{ b.customer_name }} · {{ b.checkin_date }} 入住 · 预计 {{ b.expected_checkout_date }} 退房</div>
            </div>
            <span v-if="b.expected_checkout_date < d.date" class="badge badge-danger">已超期</span>
            <span v-else class="badge badge-warn">今日退房</span>
          </div>
          <template v-if="d.boarding.care_missing.length > 0">
            <h3 class="sm muted mb8 mt16">今日尚未记录护理（{{ d.boarding.care_missing.length }}）</h3>
            <div class="row gap6">
              <router-link v-for="b in d.boarding.care_missing" :key="'care' + b.id" class="chip" :to="{ path: '/boardings', query: { tab: 'in_house', open: b.id } }">
                {{ b.pet_name }}<span class="muted">· {{ b.cage_code || '—' }}</span>
              </router-link>
            </div>
          </template>
        </div>
      </div>

      <!-- 提醒 -->
      <div class="grid-2" style="align-items: start">
        <div class="card card-pad">
          <div class="card-title-row">
            <h2>库存提醒</h2>
            <router-link class="btn btn-ghost btn-sm" to="/products">商品库存</router-link>
          </div>
          <div v-if="d.alerts.low_stock.length === 0 && d.alerts.expiring_batches.length === 0" class="empty">库存充足，没有需要处理的批次</div>
          <div v-for="s in d.alerts.low_stock" :key="'ls' + s.sku_id" class="list-row">
            <div>
              <div class="bold sm">{{ s.product_name }} <span class="muted">{{ s.spec }}</span></div>
              <div class="small muted">低库存预警值 {{ s.low_stock_threshold }} {{ s.unit }}</div>
            </div>
            <span class="badge badge-danger">仅剩 {{ s.stock }} {{ s.unit }}</span>
          </div>
          <div v-for="b in d.alerts.expiring_batches" :key="'ex' + b.batch_id" class="list-row">
            <div>
              <div class="bold sm">{{ b.product_name }} <span class="muted">{{ b.spec }}</span></div>
              <div class="small muted">批次余量 {{ b.qty_remaining }} · 有效期至 {{ b.expiry_date }}</div>
            </div>
            <span class="badge" :class="b.expired ? 'badge-danger' : 'badge-warn'">{{ b.expired ? `已过期 ${-b.days_left} 天` : `剩 ${b.days_left} 天` }}</span>
          </div>
        </div>
        <div class="card card-pad">
          <div class="card-title-row">
            <h2>会员与疫苗提醒</h2>
            <router-link class="btn btn-ghost btn-sm" to="/memberships">会员卡</router-link>
          </div>
          <div v-if="d.alerts.expiring_memberships.length === 0 && d.alerts.vaccine_due.length === 0" class="empty">近期没有到期的会员卡或疫苗</div>
          <div v-for="m in d.alerts.expiring_memberships" :key="'m' + m.id" class="list-row">
            <div>
              <div class="bold sm">{{ m.pet_name }} 的{{ m.plan_name }} <span class="muted">{{ m.member_no }}</span></div>
              <div class="small muted">{{ m.customer_name }} · {{ m.customer_phone }}</div>
            </div>
            <span class="badge badge-warn">{{ m.expires_at }} 到期</span>
          </div>
          <div v-for="v in d.alerts.vaccine_due" :key="'v' + v.id" class="list-row">
            <div>
              <div class="bold sm">{{ v.pet_name }} · {{ v.name }}</div>
              <div class="small muted">{{ VACCINE_TYPE_LABELS[v.type] || v.type }} · 下次 {{ v.next_due_date }}</div>
            </div>
            <span class="badge badge-soft">疫苗提醒</span>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { get } from '../api';
import { store, toastError } from '../store';
import { yuan, timeOnly, VACCINE_TYPE_LABELS } from '../utils/format';
import Icon from '../components/Icon.vue';
import Skeleton from '../components/Skeleton.vue';

const d = ref<any>(null);

const greeting = computed(() => {
  const h = new Date().getHours();
  if (h < 6) return '夜深了';
  if (h < 12) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
});

const dayInfoText = computed(() => {
  const di = d.value?.day_info;
  if (!di) return '';
  return di.day_type === 'holiday' ? '节假日' : '工作日';
});

const activeApptCount = computed(() => {
  if (!d.value) return 0;
  const c = d.value.appointments.counts || {};
  return (c.arrived || 0) + (c.in_service || 0);
});

const todos = computed(() => {
  if (!d.value) return [];
  const t = d.value.todos;
  const list: any[] = [];
  if (t.pending_appointments) list.push({ label: '预约待确认', count: t.pending_appointments, to: '/appointments', icon: 'calendar', tone: 'soft' });
  if (t.pending_boardings) list.push({ label: '寄养待确认', count: t.pending_boardings, to: '/boardings', icon: 'boarding', tone: 'accent' });
  if (t.pending_card_orders) list.push({ label: '会员卡订单待收款', count: t.pending_card_orders, to: '/memberships', icon: 'card', tone: 'warn' });
  if (t.pending_redemptions) list.push({ label: '兑换待核销', count: t.pending_redemptions, to: '/redemptions', icon: 'gift', tone: 'danger' });
  return list;
});

function apptBadge(status: string) {
  return { pending: 'badge-warn', booked: 'badge-soft', arrived: 'badge-accent', in_service: 'badge-ok' }[status] || 'badge-muted';
}

async function load() {
  try {
    d.value = await get('/api/dashboard');
  } catch (e) {
    toastError(e);
  }
}

onMounted(load);
</script>
