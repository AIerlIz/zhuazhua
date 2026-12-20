<template>
  <div class="page nobar">
    <div class="subbar">
      <button class="back-btn" type="button" aria-label="返回" @click="goBack"><Icon name="back" :size="19" /></button>
      <h1>消息通知</h1>
      <button class="back-btn" type="button" aria-label="全部已读" title="全部已读" :disabled="store.unread === 0 || markingAll" @click="markAll"><Icon name="check" :size="18" /></button>
    </div>

    <div class="between mb8" style="padding: 0 2px">
      <span class="small muted">共 {{ total }} 条<template v-if="store.unread > 0"> · {{ store.unread }} 条未读</template></span>
      <button v-if="store.unread > 0" class="btn btn-soft btn-xs" type="button" :disabled="markingAll" @click="markAll">全部标为已读</button>
    </div>

    <Skeleton v-if="loading && items.length === 0" type="list" :rows="4" />
    <div v-else-if="items.length === 0" class="card empty">
      <div class="big-ico">🔔</div>
      暂时没有消息
    </div>
    <div v-else class="card card-pad" style="padding-top: 4px; padding-bottom: 4px">
      <div v-for="n in items" :key="n.id" class="notif" @click="markRead(n)">
        <span class="n-dot" :class="{ read: !!n.read_at }"></span>
        <div class="grow">
          <div class="row between" style="align-items: flex-start">
            <div class="n-title">{{ n.title }}</div>
            <span v-if="!n.read_at" class="badge badge-soft" style="flex: 0 0 auto; margin-left: 8px">未读</span>
          </div>
          <div class="n-body">{{ n.body }}</div>
          <div class="row between mt4">
            <span class="n-time">{{ shortTime(n.created_at) }}</span>
            <button v-if="refLink(n)" class="btn btn-soft btn-xs" type="button" @click.stop="openRef(n)">查看详情</button>
          </div>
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
import { get, post } from '../api';
import { store, toast, toastError } from '../store';
import { shortTime } from '../utils/format';
import Icon from '../components/Icon.vue';
import Skeleton from '../components/Skeleton.vue';

const router = useRouter();
const items = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const markingAll = ref(false);
const PAGE = 30;

function goBack() {
  if (window.history.length > 1) router.back();
  else router.push('/');
}

async function load(reset = true) {
  if (loading.value) return;
  loading.value = true;
  try {
    const offset = reset ? 0 : items.value.length;
    const r = await get(`/api/pwa/notifications?limit=${PAGE}&offset=${offset}`);
    if (reset) items.value = r.items;
    else items.value = items.value.concat(r.items);
    total.value = r.total;
    if (typeof r.unread === 'number') store.unread = r.unread;
  } catch (e) {
    toastError(e);
  } finally {
    loading.value = false;
  }
}
function loadMore() {
  load(false);
}

function refLink(n: any): string | null {
  const t = n.ref_type;
  if (!t) return null;
  if (t === 'appointment') return '/appointments';
  if (t === 'boarding') return '/boardings';
  if (t === 'membership' || t === 'member_order' || t === 'member_card_order') return '/memberships';
  if (t === 'redemption') return '/rewards';
  if (t === 'goods_order') return '/goods?tab=orders';
  if (t === 'order' && n.ref_id) return '/orders/' + n.ref_id;
  if (t === 'order') return '/orders';
  return null;
}

async function openRef(n: any) {
  const link = refLink(n);
  if (!link) return;
  if (!n.read_at) await markRead(n);
  router.push(link);
}

async function markRead(n: any) {
  if (n.read_at) return;
  try {
    await post(`/api/pwa/notifications/${n.id}/read`, {});
    n.read_at = new Date().toISOString();
    store.unread = Math.max(0, store.unread - 1);
  } catch (e) {
    toastError(e);
  }
}

async function markAll() {
  if (store.unread === 0 || markingAll.value) return;
  markingAll.value = true;
  try {
    await post('/api/pwa/notifications/read-all', {});
    items.value.forEach((n) => { if (!n.read_at) n.read_at = new Date().toISOString(); });
    store.unread = 0;
    toast('已全部标为已读');
  } catch (e) {
    toastError(e);
  } finally {
    markingAll.value = false;
  }
}

onMounted(() => load(true));
</script>
