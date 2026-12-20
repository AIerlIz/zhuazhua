<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">经营报表</div>
        <div class="page-sub">{{ range.from }} 至 {{ range.to }} · 仅统计已支付订单；已退单在退单日期单独体现，不计入营收</div>
      </div>
      <div class="row gap8">
        <input v-model="range.from" class="input input-sm" type="date" style="width: 140px" @change="load" />
        <span class="muted">至</span>
        <input v-model="range.to" class="input input-sm" type="date" style="width: 140px" @change="load" />
        <button class="btn btn-primary btn-sm" :disabled="loading" @click="load">{{ loading ? '统计中…' : '查询' }}</button>
      </div>
    </div>

    <div class="row gap6 mb16">
      <span v-for="p in presets" :key="p.key" class="chip" :class="{ active: activePreset === p.key }" @click="applyPreset(p.key)">{{ p.label }}</span>
    </div>

    <Skeleton v-if="!summary" type="dashboard" :rows="6" />
    <template v-else>
      <!-- 概览 -->
      <div class="dash-hero mb16">
        <div>
          <h2>总营收（订单收入 + 会员卡费）</h2>
          <p>订单 {{ summary.order_count }} 单收入 {{ yuan(summary.order_total_cents) }}；会员卡 {{ summary.member_order_count }} 张收入 {{ yuan(summary.member_fee_cents) }}<template v-if="summary.refund_count > 0">；退单 {{ summary.refund_count }} 单 {{ yuan(summary.refund_amount_cents) }}（不计入营收）</template></p>
        </div>
        <div class="right">
          <div class="hero-num">{{ yuan(summary.total_revenue_cents) }}</div>
          <div class="small" style="color: #b9d4ce">{{ range.from }} 至 {{ range.to }}</div>
        </div>
      </div>

      <div class="grid-4 mb16">
        <div class="stat-card">
          <div class="stat-label">洗护美容</div>
          <div class="stat-value">{{ yuan(summary.by_type.service.amount_cents) }}</div>
          <div class="stat-sub">{{ summary.by_type.service.qty }} 项 · 折后净额</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">用品零售</div>
          <div class="stat-value">{{ yuan(summary.by_type.product.amount_cents) }}</div>
          <div class="stat-sub">{{ summary.by_type.product.qty }} 件 · 折后净额</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">宠物寄养</div>
          <div class="stat-value">{{ yuan(summary.by_type.boarding.amount_cents) }}</div>
          <div class="stat-sub">{{ summary.by_type.boarding.qty }} 天 · 折后净额</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">会员卡费</div>
          <div class="stat-value">{{ yuan(summary.member_fee_cents) }}</div>
          <div class="stat-sub">{{ summary.member_order_count }} 张 · 开卡折扣 {{ yuan(summary.member_opening_discount_cents) }}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">上门/配送费</div>
          <div class="stat-value">{{ yuan(summary.by_type.fee?.amount_cents || 0) }}</div>
          <div class="stat-sub">{{ summary.by_type.fee?.qty || 0 }} 项 · 取送与商品配送费</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">会员优惠金额</div>
          <div class="stat-value">{{ yuan(summary.member_discount_cents) }}</div>
          <div class="stat-sub">含寄养逐日会员折扣</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">手动优惠 / 抹零</div>
          <div class="stat-value">{{ yuan(summary.manual_discount_cents) }}</div>
          <div class="stat-sub">原价合计 {{ yuan(summary.subtotal_cents) }}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">新增积分</div>
          <div class="stat-value" style="color: var(--accent-2)">{{ summary.points_earned }}</div>
          <div class="stat-sub">按实收每满 1 元累积</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">退单</div>
          <div class="stat-value" :class="summary.refund_count ? 'text-danger' : ''">{{ summary.refund_count }} 单</div>
          <div class="stat-sub">{{ yuan(summary.refund_amount_cents) }}（退单日统计）</div>
        </div>
      </div>

      <!-- 趋势 -->
      <div class="card card-pad mb16">
        <div class="card-title-row">
          <h2>每日营收趋势</h2>
          <span class="small muted">按日堆叠：洗护美容 / 用品零售 / 宠物寄养 / 上门/配送费 / 会员卡费</span>
        </div>
        <div ref="chartEl" class="chart-box"></div>
      </div>

      <!-- 排行 -->
      <div class="grid-3 mb16" style="align-items: start">
        <div class="card card-pad">
          <div class="card-title-row"><h2>服务排行</h2></div>
          <div v-if="rankings && rankings.services.length === 0" class="empty">暂无数据</div>
          <div v-for="(r, i) in rankings?.services || []" :key="i" class="list-row">
            <div class="row gap8" style="flex-wrap: nowrap">
              <span class="badge" :class="i < 3 ? 'badge-accent' : 'badge-muted'">{{ i + 1 }}</span>
              <div>
                <div class="bold sm">{{ r.name }}</div>
                <div class="small muted">{{ r.spec }} · {{ r.qty }} 次</div>
              </div>
            </div>
            <span class="num bold">{{ yuan(r.amount_cents) }}</span>
          </div>
        </div>
        <div class="card card-pad">
          <div class="card-title-row"><h2>商品排行</h2></div>
          <div v-if="rankings && rankings.products.length === 0" class="empty">暂无数据</div>
          <div v-for="(r, i) in rankings?.products || []" :key="i" class="list-row">
            <div class="row gap8" style="flex-wrap: nowrap">
              <span class="badge" :class="i < 3 ? 'badge-accent' : 'badge-muted'">{{ i + 1 }}</span>
              <div>
                <div class="bold sm">{{ r.name }}</div>
                <div class="small muted">{{ r.spec }} · 销量 {{ r.qty }}</div>
              </div>
            </div>
            <span class="num bold">{{ yuan(r.amount_cents) }}</span>
          </div>
        </div>
        <div class="card card-pad">
          <div class="card-title-row"><h2>客户消费排行</h2></div>
          <div v-if="rankings && rankings.customers.length === 0" class="empty">暂无数据</div>
          <div v-for="(r, i) in rankings?.customers || []" :key="i" class="list-row">
            <div class="row gap8" style="flex-wrap: nowrap">
              <span class="badge" :class="i < 3 ? 'badge-accent' : 'badge-muted'">{{ i + 1 }}</span>
              <div>
                <div class="bold sm">{{ r.name }}</div>
                <div class="small muted num">{{ r.phone }} · {{ r.order_count }} 单</div>
              </div>
            </div>
            <span class="num bold">{{ yuan(r.amount_cents) }}</span>
          </div>
        </div>
      </div>

      <div class="grid-2 mb16" style="align-items: start">
        <!-- 提成 -->
        <div class="card card-pad">
          <div class="card-title-row">
            <h2>员工提成汇总</h2>
            <span class="small muted">合计 <b class="text-primary">{{ yuan(commission?.total_commission_cents || 0) }}</b></span>
          </div>
          <div v-if="!commission || commission.rows.length === 0" class="empty">暂无提成数据</div>
          <div v-else class="table-wrap">
            <table class="tbl tbl-compact">
              <thead><tr><th>员工</th><th class="right">服务次数</th><th class="right">服务实收</th><th class="right">服务提成</th><th class="right">商品件数</th><th class="right">商品实收</th><th class="right">商品提成</th><th class="right">提成合计</th></tr></thead>
              <tbody>
                <tr v-for="r in commission.rows" :key="r.user_id">
                  <td class="bold">{{ r.name }} <span class="small muted" style="font-weight: 400">{{ ROLE_LABELS[r.role] || '' }}</span></td>
                  <td class="right num">{{ r.service_count }}</td>
                  <td class="right num">{{ yuan(r.service_net_cents) }}</td>
                  <td class="right num">{{ yuan(r.service_commission_cents) }}</td>
                  <td class="right num">{{ r.product_qty }}</td>
                  <td class="right num">{{ yuan(r.product_net_cents) }}</td>
                  <td class="right num">{{ yuan(r.product_commission_cents) }}</td>
                  <td class="right num bold">{{ yuan(r.total_commission_cents) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <!-- 商品毛利 -->
        <div class="card card-pad">
          <div class="card-title-row">
            <h2>商品毛利（按批次成本）</h2>
            <span v-if="profit" class="small muted">毛利 <b class="text-primary">{{ yuan(profit.totals.profit_cents) }}</b> · 毛利率 {{ pctText(profit.totals.margin_bp) }}</span>
          </div>
          <div v-if="!profit || profit.items.length === 0" class="empty">暂无商品销售数据</div>
          <div v-else class="table-wrap">
            <table class="tbl tbl-compact">
              <thead><tr><th>商品</th><th class="right">销量</th><th class="right">销售收入</th><th class="right">批次成本</th><th class="right">毛利</th><th class="right">毛利率</th></tr></thead>
              <tbody>
                <tr v-for="r in profit.items" :key="r.sku_id">
                  <td><span class="bold">{{ r.name }}</span> <span class="small muted">{{ r.spec }}</span></td>
                  <td class="right num">{{ r.qty_sold }}</td>
                  <td class="right num">{{ yuan(r.revenue_cents) }}</td>
                  <td class="right num">{{ yuan(r.cost_cents) }}</td>
                  <td class="right num bold" :class="r.profit_cents >= 0 ? '' : 'text-danger'">{{ yuan(r.profit_cents) }}</td>
                  <td class="right num">{{ pctText(r.margin_bp) }}</td>
                </tr>
              </tbody>
              <tfoot>
                <tr style="background: var(--surface-2)">
                  <td class="bold">合计</td>
                  <td class="right num bold">{{ profit.totals.qty_sold }}</td>
                  <td class="right num bold">{{ yuan(profit.totals.revenue_cents) }}</td>
                  <td class="right num bold">{{ yuan(profit.totals.cost_cents) }}</td>
                  <td class="right num bold">{{ yuan(profit.totals.profit_cents) }}</td>
                  <td class="right num bold">{{ pctText(profit.totals.margin_bp) }}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>

      <!-- 导出 -->
      <div class="card card-pad">
        <div class="card-title-row">
          <h2>数据导出</h2>
          <span class="small muted">CSV 为 UTF-8（带 BOM），可直接用 Excel / WPS 打开</span>
        </div>
        <div class="row gap8">
          <a class="btn btn-sm" :href="exportUrl('orders')"><Icon name="download" :size="14" /> 订单明细 CSV</a>
          <a class="btn btn-sm" :href="exportUrl('revenue')"><Icon name="download" :size="14" /> 营收日报 CSV</a>
          <a class="btn btn-sm" :href="exportUrl('commission')"><Icon name="download" :size="14" /> 提成报表 CSV</a>
          <a class="btn btn-sm" :href="exportUrl('product-profit')"><Icon name="download" :size="14" /> 商品毛利 CSV</a>
          <a class="btn btn-sm" href="/api/reports/export/members"><Icon name="download" :size="14" /> 会员卡列表 CSV</a>
          <a class="btn btn-soft btn-sm" href="/api/backups/export-json"><Icon name="download" :size="14" /> 全量 JSON 备份</a>
        </div>
        <div class="hint mt8">「订单明细」与「会员卡列表」导出当前全部/区间数据；全量 JSON 备份包含除密码哈希与 R2 密钥外的所有数据表。</div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import * as echarts from 'echarts/core';
import { BarChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { get } from '../api';
import { toastError } from '../store';
import { yuan, pctText, todayStr, addDaysStr, ROLE_LABELS } from '../utils/format';
import Icon from '../components/Icon.vue';
import Skeleton from '../components/Skeleton.vue';

echarts.use([BarChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer]);

const today = todayStr();
const monthStart = today.slice(0, 8) + '01';
const range = reactive({ from: addDaysStr(today, -6), to: today });
const activePreset = ref('7d');
const loading = ref(false);
const summary = ref<any>(null);
const trend = ref<any[]>([]);
const rankings = ref<any>(null);
const commission = ref<any>(null);
const profit = ref<any>(null);
const chartEl = ref<HTMLDivElement | null>(null);
let chart: any = null;

const presets = [
  { key: 'today', label: '今天' },
  { key: '7d', label: '近 7 天' },
  { key: '30d', label: '近 30 天' },
  { key: 'month', label: '本月' },
  { key: 'last_month', label: '上月' },
];

function applyPreset(key: string) {
  activePreset.value = key;
  const t = todayStr();
  if (key === 'today') {
    range.from = t;
    range.to = t;
  } else if (key === '7d') {
    range.from = addDaysStr(t, -6);
    range.to = t;
  } else if (key === '30d') {
    range.from = addDaysStr(t, -29);
    range.to = t;
  } else if (key === 'month') {
    range.from = t.slice(0, 8) + '01';
    range.to = t;
  } else if (key === 'last_month') {
    const first = t.slice(0, 8) + '01';
    const lastPrev = addDaysStr(first, -1);
    range.from = lastPrev.slice(0, 8) + '01';
    range.to = lastPrev;
  }
  load();
}

function exportUrl(type: string) {
  return `/api/reports/export/${type}?from=${range.from}&to=${range.to}`;
}

async function load() {
  activePreset.value = activePreset.value && isPresetRange() ? activePreset.value : '';
  loading.value = true;
  try {
    const params = { from: range.from, to: range.to };
    const [s, t, r, c, p] = await Promise.all([
      get('/api/reports/summary', params),
      get('/api/reports/trend', params),
      get('/api/reports/rankings', { ...params, limit: 10 }),
      get('/api/reports/commission', params),
      get('/api/reports/product-profit', params),
    ]);
    summary.value = s;
    trend.value = t.days;
    rankings.value = r;
    commission.value = c;
    profit.value = p;
    await nextTick();
    renderChart();
  } catch (e) {
    toastError(e);
  } finally {
    loading.value = false;
  }
}

function isPresetRange() {
  return true;
}

function renderChart() {
  if (!chartEl.value) return;
  if (!chart) chart = echarts.init(chartEl.value);
  const days = trend.value || [];
  const series = [
    { name: '洗护美容', key: 'service_cents', color: '#167A6D' },
    { name: '用品零售', key: 'product_cents', color: '#EE8A3C' },
    { name: '宠物寄养', key: 'boarding_cents', color: '#4F8FA8' },
    { name: '上门/配送费', key: 'fee_cents', color: '#C98A3C' },
    { name: '会员卡费', key: 'member_fee_cents', color: '#7D6BC9' },
  ];
  chart.setOption({
    color: series.map((s) => s.color),
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: '#12332f',
      borderWidth: 0,
      textStyle: { color: '#fff', fontSize: 12 },
      valueFormatter: (v: number) => yuan(v),
    },
    legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 10, icon: 'roundRect', textStyle: { color: '#3d4f4d', fontSize: 12 } },
    grid: { left: 8, right: 12, top: 36, bottom: 4, containLabel: true },
    xAxis: {
      type: 'category',
      data: days.map((d: any) => d.date.slice(5)),
      axisLine: { lineStyle: { color: '#dde6e1' } },
      axisTick: { show: false },
      axisLabel: { color: '#667875', fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#edf2ef' } },
      axisLabel: { color: '#667875', fontSize: 11, formatter: (v: number) => (v >= 100 ? `¥${Math.round(v / 100)}` : '') },
    },
    series: series.map((s) => ({
      name: s.name,
      type: 'bar',
      stack: 'rev',
      barMaxWidth: 28,
      itemStyle: { borderRadius: [0, 0, 0, 0] },
      emphasis: { focus: 'series' },
      data: days.map((d: any) => Number(d[s.key] || 0)),
    })),
  });
  chart.resize();
}

function onResize() {
  if (chart) chart.resize();
}

onMounted(() => {
  load();
  window.addEventListener('resize', onResize);
});
onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize);
  if (chart) {
    chart.dispose();
    chart = null;
  }
});
</script>
