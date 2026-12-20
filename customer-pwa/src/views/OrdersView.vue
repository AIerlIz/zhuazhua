<template>
  <div class="page nobar">
    <div class="subbar">
      <button class="back-btn" type="button" aria-label="返回" @click="goBack"><Icon name="back" :size="19" /></button>
      <h1>消费记录</h1>
      <span class="side-btn"></span>
    </div>

    <Skeleton v-if="loading && items.length === 0" type="list" :rows="4" />
    <div v-else-if="items.length === 0" class="card empty">
      <div class="big-ico">🧾</div>
      还没有消费记录
    </div>
    <div v-else class="col gap12">
      <div v-for="o in items" :key="o.id" class="card card-pad" style="cursor: pointer" @click="router.push('/orders/' + o.id)">
        <div class="between" style="align-items: flex-start">
          <div>
            <div class="row wrap gap6">
              <span class="bold">{{ SOURCE_LABELS[o.source] || '消费' }}</span>
              <span class="badge" :class="o.status === 'refunded' ? 'badge-muted' : 'badge-ok'">{{ ORDER_STATUS_LABELS[o.status] || o.status }}</span>
            </div>
            <div class="small muted num mt4">{{ o.order_no }} · {{ shortTime(o.created_at) }}</div>
          </div>
          <div class="right">
            <div class="num bold" style="font-size: 19px" :class="{ 'text-primary': o.status === 'paid' }">{{ yuan(o.total_cents) }}</div>
            <div v-if="o.points_earned > 0 && o.status === 'paid'" class="small muted">+{{ o.points_earned }} 积分</div>
          </div>
        </div>
        <div class="sm muted mt8" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
          {{ (o.items || []).map((it: any) => it.name + ' ×' + it.qty).join('、') }}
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
import { toastError } from '../store';
import { yuan, shortTime, SOURCE_LABELS, ORDER_STATUS_LABELS } from '../utils/format';
import Icon from '../components/Icon.vue';
import Skeleton from '../components/Skeleton.vue';

const router = useRouter();
const items = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const PAGE = 20;

function goBack() {
  if (window.history.length > 1) router.back();
  else router.push('/me');
}

async function load(reset = true) {
  if (loading.value) return;
  loading.value = true;
  try {
    const offset = reset ? 0 : items.value.length;
    const r = await get(`/api/pwa/orders?limit=${PAGE}&offset=${offset}`);
    if (reset) items.value = r.items;
    else items.value = items.value.concat(r.items);
    total.value = r.total;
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
