<template>
  <div class="page nobar">
    <div class="subbar">
      <button class="back-btn" type="button" aria-label="返回" @click="goBack"><Icon name="back" :size="19" /></button>
      <h1>积分明细</h1>
      <span class="side-btn"></span>
    </div>

    <div class="points-card" style="margin-top: 4px">
      <span class="pc-ico"><Icon name="coins" :size="24" /></span>
      <div class="grow">
        <div class="pc-label">当前积分余额</div>
        <div class="pc-num">{{ balance }} <span style="font-size: 13px; font-weight: 600; color: var(--muted); font-family: var(--font)">分</span></div>
      </div>
      <button class="btn btn-soft btn-sm" type="button" @click="router.push('/rewards')">去兑换</button>
    </div>

    <div class="hint mt12 mb12" style="padding: 0 4px">积分归主人所有，名下所有宠物通用；消费每满 1 元积 1 分（会员卡费用、积分兑换项目不积分）。退单会扣回已得积分，若积分已用于兑换则余额可能为负。</div>

    <Skeleton v-if="loading && items.length === 0" type="list" :rows="4" />
    <div v-else-if="items.length === 0" class="card empty">
      <div class="big-ico">🪙</div>
      还没有积分流水
    </div>
    <div v-else class="card card-pad" style="padding-top: 4px; padding-bottom: 4px">
      <div v-for="it in items" :key="it.id" class="list-row">
        <div class="grow">
          <div class="sm bold">{{ TYPE_LABELS[it.type] || it.type }}</div>
          <div v-if="it.note" class="small muted">{{ it.note }}</div>
          <div class="small muted num">{{ shortTime(it.created_at) }}</div>
        </div>
        <div class="right">
          <div class="num bold" :class="it.delta >= 0 ? 'text-ok' : 'text-danger'" style="font-size: 17px">{{ it.delta >= 0 ? '+' : '' }}{{ it.delta }}</div>
          <div class="small muted num">余 {{ it.balance_after }}</div>
        </div>
      </div>
    </div>

    <div v-if="items.length < total" class="mt12">
      <button class="btn btn-block" type="button" :disabled="loading" @click="loadMore">{{ loading ? '加载中…' : '加载更多' }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { get } from '../api';
import { store, toastError } from '../store';
import { shortTime, SOURCE_TYPE_LABELS } from '../utils/format';
import Icon from '../components/Icon.vue';
import Skeleton from '../components/Skeleton.vue';

const router = useRouter();
const TYPE_LABELS = SOURCE_TYPE_LABELS;
const items = ref<any[]>([]);
const total = ref(0);
const balance = ref<number>(Number(store.customer?.points_balance ?? 0));
const loading = ref(false);
const PAGE = 30;

function goBack() {
  if (window.history.length > 1) router.back();
  else router.push('/me');
}

async function load(reset = true) {
  if (loading.value) return;
  loading.value = true;
  try {
    const offset = reset ? 0 : items.value.length;
    const r = await get(`/api/pwa/points?limit=${PAGE}&offset=${offset}`);
    if (reset) items.value = r.items;
    else items.value = items.value.concat(r.items);
    total.value = r.total;
    balance.value = r.balance;
    if (store.customer) store.customer.points_balance = r.balance;
  } catch (e) {
    toastError(e);
  } finally {
    loading.value = false;
  }
}
function loadMore() {
  load(false);
}

onMounted(() => load(true));
</script>
