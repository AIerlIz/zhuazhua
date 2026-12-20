<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">我的绩效</div>
        <div class="page-sub">{{ store.user?.name }}（{{ ROLE_LABELS[store.user?.role || ''] }}）· 服务提成与商品提成按折后实收金额计算，不含积分兑换；已退单的订单不计入。</div>
      </div>
      <div class="row gap8">
        <input v-model="month" class="input input-sm" type="month" style="width: 150px" @change="load" />
        <button class="btn btn-sm" @click="load"><Icon name="refresh" :size="14" /> 刷新</button>
      </div>
    </div>

    <Skeleton v-if="!d" type="dashboard" :rows="4" />
    <template v-else>
      <div class="dash-hero mb16">
        <div>
          <h2>{{ d.month }} 本月提成</h2>
          <p>服务 {{ d.month_stats.service_count }} 项（实收 {{ yuan(d.month_stats.service_net_cents) }}）· 商品 {{ d.month_stats.product_qty }} 件（实收 {{ yuan(d.month_stats.product_net_cents) }}）</p>
        </div>
        <div class="right">
          <div class="hero-num">{{ yuan(d.month_stats.total_commission_cents) }}</div>
          <div class="small" style="color: #b9d4ce">服务 {{ yuan(d.month_stats.service_commission_cents) }} + 商品 {{ yuan(d.month_stats.product_commission_cents) }}</div>
        </div>
      </div>

      <div class="grid-4 mb16">
        <div class="stat-card">
          <div class="stat-label">今日服务</div>
          <div class="stat-value">{{ d.today.service_count }}</div>
          <div class="stat-sub">服务实收 {{ yuan(d.today.service_net_cents) }}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">今日服务提成</div>
          <div class="stat-value">{{ yuan(d.today.service_commission_cents) }}</div>
          <div class="stat-sub">按每单折后净额 × 提成比例</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">今日商品提成</div>
          <div class="stat-value">{{ yuan(d.today.product_commission_cents) }}</div>
          <div class="stat-sub">商品 {{ d.today.product_qty }} 件 · 实收 {{ yuan(d.today.product_net_cents) }}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">今日提成合计</div>
          <div class="stat-value text-primary">{{ yuan(d.today.total_commission_cents) }}</div>
          <div class="stat-sub">{{ d.date }}</div>
        </div>
      </div>

      <div class="card card-pad">
        <div class="card-title-row"><h2>本月每日明细</h2></div>
        <div v-if="d.daily.length === 0" class="empty">本月还没有业绩记录</div>
        <div v-else class="table-wrap">
          <table class="tbl">
            <thead>
              <tr><th>日期</th><th class="right">服务次数</th><th class="right">服务实收</th><th class="right">服务提成</th><th class="right">商品件数</th><th class="right">商品实收</th><th class="right">商品提成</th><th class="right">提成合计</th></tr>
            </thead>
            <tbody>
              <tr v-for="row in [...d.daily].reverse()" :key="row.date">
                <td class="num">{{ row.date }}<span v-if="row.date === d.date" class="badge badge-accent" style="margin-left: 6px">今天</span></td>
                <td class="right num">{{ row.service_count }}</td>
                <td class="right num">{{ yuan(row.service_net_cents) }}</td>
                <td class="right num">{{ yuan(row.service_commission_cents) }}</td>
                <td class="right num">{{ row.product_qty }}</td>
                <td class="right num">{{ yuan(row.product_net_cents) }}</td>
                <td class="right num">{{ yuan(row.product_commission_cents) }}</td>
                <td class="right num bold">{{ yuan(row.total_commission_cents) }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr style="background: var(--surface-2)">
                <td class="bold">本月合计</td>
                <td class="right num bold">{{ d.month_stats.service_count }}</td>
                <td class="right num bold">{{ yuan(d.month_stats.service_net_cents) }}</td>
                <td class="right num bold">{{ yuan(d.month_stats.service_commission_cents) }}</td>
                <td class="right num bold">{{ d.month_stats.product_qty }}</td>
                <td class="right num bold">{{ yuan(d.month_stats.product_net_cents) }}</td>
                <td class="right num bold">{{ yuan(d.month_stats.product_commission_cents) }}</td>
                <td class="right num bold text-primary">{{ yuan(d.month_stats.total_commission_cents) }}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      <div class="hint mt12">说明：服务提成比例优先取员工个人提成比例，未设置时取服务项目默认比例；商品提成默认归属收银操作员，可在收银台逐行改给指定美容师；若员工设置了个人提成比例则以其为准。</div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { get } from '../api';
import { store, toastError } from '../store';
import { yuan, todayStr, ROLE_LABELS } from '../utils/format';
import Icon from '../components/Icon.vue';
import Skeleton from '../components/Skeleton.vue';

const month = ref(todayStr().slice(0, 7));
const d = ref<any>(null);

async function load() {
  try {
    d.value = await get('/api/app/me/performance', { month: month.value });
  } catch (e) {
    toastError(e);
  }
}

onMounted(load);
</script>
