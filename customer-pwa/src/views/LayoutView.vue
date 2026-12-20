<template>
  <div>
    <router-view />
    <nav class="tabbar" aria-label="主导航">
      <button v-for="t in tabs" :key="t.name" class="tb" :class="{ active: isActive(t.name) }" type="button" @click="go(t)">
        <span class="tb-ico"><Icon :name="t.icon" :size="22" /></span>
        <span>{{ t.label }}</span>
        <span v-if="t.name === 'home' && store.unread > 0" class="tb-dot">{{ store.unread > 99 ? '99+' : store.unread }}</span>
      </button>
    </nav>
  </div>
</template>

<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router';
import { store } from '../store';
import Icon from '../components/Icon.vue';

const route = useRoute();
const router = useRouter();

const tabs = [
  { name: 'home', label: '首页', icon: 'home', path: '/' },
  { name: 'appointments', label: '预约', icon: 'calendar', path: '/appointments' },
  { name: 'boardings', label: '寄养', icon: 'boarding', path: '/boardings' },
  { name: 'goods', label: '商品', icon: 'bag', path: '/goods' },
  { name: 'me', label: '我的', icon: 'user', path: '/me' },
];

function isActive(name: string) {
  if (name === 'home') return route.name === 'home';
  return route.name === name;
}

function go(t: { path: string }) {
  if (route.path !== t.path) router.push(t.path);
}
</script>
