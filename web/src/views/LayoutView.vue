<template>
  <div class="app-shell">
    <div class="sidebar-mask" :class="{ open: store.sidebarOpen }" @click="store.sidebarOpen = false"></div>
    <aside class="sidebar" :class="{ open: store.sidebarOpen }">
      <div class="brand">
        <span class="brand-paw"><Paw :size="22" /></span>
        <div>
          <div class="brand-name">{{ store.storeInfo?.name || '爪爪宠物' }}</div>
          <div class="brand-sub">门店管理后台</div>
        </div>
      </div>
      <nav class="nav">
        <router-link
          v-for="item in menus"
          :key="item.path"
          :to="item.path"
          class="nav-item"
          :class="{ active: isActive(item) }"
          @click="store.sidebarOpen = false"
        >
          <span class="ico"><Icon :name="item.icon" :size="17" /></span>
          <span>{{ item.label }}</span>
          <span v-if="item.badge && store.badges[item.badge] > 0" class="nbadge">{{ store.badges[item.badge] }}</span>
        </router-link>
      </nav>
      <div class="sidebar-foot">
        <div class="side-user">
          <div class="avatar">{{ (store.user?.name || '?').slice(0, 1) }}</div>
          <div class="grow">
            <div class="nm">{{ store.user?.name }}</div>
            <div class="rl">{{ roleText }}</div>
          </div>
        </div>
        <button class="btn-logout" @click="logout">退出登录</button>
      </div>
    </aside>

    <div class="main">
      <div v-if="needRefresh" class="pwa-banner pwa-update">
        <span>发现新版本，点击刷新</span>
        <button class="btn btn-sm btn-primary" type="button" @click="applyUpdate">立即刷新</button>
        <button class="pwa-banner-x" type="button" aria-label="关闭" @click="needRefresh = false">×</button>
      </div>
      <div v-if="offline" class="pwa-banner pwa-offline">当前无网络，需要联网后才能继续操作</div>
      <header class="topbar">
        <button class="hamburger" aria-label="打开菜单" @click="store.sidebarOpen = !store.sidebarOpen">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
        <div class="topbar-title">{{ route.meta.title || '' }}</div>
        <div class="grow"></div>
        <div class="avatar" style="width: 30px; height: 30px; flex-basis: 30px; font-size: 12px">{{ (store.user?.name || '?').slice(0, 1) }}</div>
      </header>
      <router-view />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { get, post } from '../api';
import { store } from '../store';
import { ROLE_LABELS } from '../utils/format';
import Paw from '../components/Paw.vue';
import Icon from '../components/Icon.vue';

const route = useRoute();
const router = useRouter();

interface MenuItem {
  path: string;
  label: string;
  icon: string;
  roles: string[];
  badge?: string;
  groomerOk?: boolean;
}

const ALL_MENUS: MenuItem[] = [
  { path: '/', label: '工作台', icon: 'dashboard', roles: ['owner', 'frontdesk'] },
  { path: '/pos', label: '收银台', icon: 'pos', roles: ['owner', 'frontdesk'] },
  { path: '/appointments', label: '预约', icon: 'calendar', roles: ['owner', 'frontdesk', 'groomer'], badge: 'appointments' },
  { path: '/boardings', label: '寄养', icon: 'boarding', roles: ['owner', 'frontdesk', 'groomer'], badge: 'boardings' },
  { path: '/errands', label: '上门任务', icon: 'clock', roles: ['owner', 'frontdesk', 'groomer'] },
  { path: '/customers', label: '客户', icon: 'users', roles: ['owner', 'frontdesk'] },
  { path: '/memberships', label: '会员卡', icon: 'card', roles: ['owner', 'frontdesk'], badge: 'card_orders' },
  { path: '/products', label: '商品库存', icon: 'box', roles: ['owner', 'frontdesk'] },
  { path: '/goods-orders', label: '线上商品订单', icon: 'pos', roles: ['owner', 'frontdesk'] },
  { path: '/redemptions', label: '积分兑换', icon: 'gift', roles: ['owner', 'frontdesk'], badge: 'redemptions' },
  { path: '/performance', label: '我的绩效', icon: 'star', roles: ['owner', 'frontdesk', 'groomer'] },
  { path: '/reports', label: '报表', icon: 'chart', roles: ['owner'] },
  { path: '/settings', label: '设置', icon: 'settings', roles: ['owner'] },
];

const menus = computed(() => {
  const u = store.user;
  if (!u) return [];
  if (u.role === 'groomer') return ALL_MENUS.filter((m) => m.path === '/appointments' || m.path === '/boardings' || m.path === '/errands' || m.path === '/performance');
  const list = ALL_MENUS.filter((m) => m.roles.includes(u.role));
  if (!u.is_groomer) return list.filter((m) => m.path !== '/performance');
  return list;
});

const roleText = computed(() => {
  const u = store.user;
  if (!u) return '';
  const base = ROLE_LABELS[u.role] || u.role;
  return u.role !== 'groomer' && u.is_groomer ? `${base} · 可接单` : base;
});

function isActive(item: MenuItem) {
  if (item.path === '/') return route.path === '/';
  return route.path === item.path || route.path.startsWith(item.path + '/');
}

async function loadMe() {
  try {
    const r = await get<{ user: any; store: any }>('/api/auth/me');
    store.user = r.user;
    store.storeInfo = r.store;
  } catch {
    /* 401 由 api 层统一处理 */
  }
}

async function loadBadges() {
  if (!store.user || store.user.role === 'groomer') return;
  try {
    const d = await get<any>('/api/dashboard');
    store.badges = {
      appointments: d.todos.pending_appointments || 0,
      boardings: d.todos.pending_boardings || 0,
      card_orders: d.todos.pending_card_orders || 0,
      redemptions: d.todos.pending_redemptions || 0,
    };
  } catch {
    /* ignore */
  }
}

async function logout() {
  try {
    await post('/api/auth/logout');
  } catch {
    /* ignore */
  }
  store.user = null;
  router.replace('/login');
}

// ---------- PWA：新版本提示（手动刷新）与离线提示 ----------
const needRefresh = ref(false);
const offline = ref(typeof navigator !== 'undefined' && navigator.onLine === false);
let swReg: ServiceWorkerRegistration | null = null;
let reloading = false;

function onOnline() { offline.value = false; }
function onOffline() { offline.value = true; }
function onVisibility() {
  if (document.visibilityState === 'visible' && swReg) swReg.update().catch(() => {});
}

async function setupServiceWorker() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    swReg = reg;
    if (reg.waiting) needRefresh.value = true;
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) needRefresh.value = true;
      });
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      location.reload();
    });
    // 回到前台时检查一次是否有新版本（不轮询）
    reg.update().catch(() => {});
  } catch {
    /* ignore */
  }
}
function applyUpdate() {
  if (swReg && swReg.waiting) swReg.waiting.postMessage({ type: 'SKIP_WAITING' });
  else location.reload();
}

onMounted(() => {
  loadMe();
  loadBadges();
  window.addEventListener('zz:badges', loadBadges);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisibility);
  setupServiceWorker();
});
onUnmounted(() => {
  window.removeEventListener('zz:badges', loadBadges);
  window.removeEventListener('online', onOnline);
  window.removeEventListener('offline', onOffline);
  document.removeEventListener('visibilitychange', onVisibility);
});
watch(() => route.path, () => {
  store.sidebarOpen = false;
  loadBadges();
});
</script>
