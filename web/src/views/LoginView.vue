<template>
  <div class="auth-wrap">
    <div class="auth-art">
      <div class="auth-logo"><span class="brand-paw"><Paw :size="26" /></span>爪爪宠物</div>
      <div class="auth-hero">
        <h1>洗护、寄养、零售，<br />一间店，一套系统。</h1>
        <p>开卡、预约、护理记录、寄养结算、库存与经营报表——店员在电脑前、手机上都能顺畅完成每一天的门店工作。</p>
        <div class="auth-features">
          <div class="auth-feature"><span class="fi">✓</span><span>收银台一单多宠，会员折扣按工作日 / 节假日自动区分</span></div>
          <div class="auth-feature"><span class="fi">✓</span><span>预约排期与美容师提成，一目了然</span></div>
          <div class="auth-feature"><span class="fi">✓</span><span>寄养按天计费、每日护理记录同步给客户</span></div>
          <div class="auth-feature"><span class="fi">✓</span><span>商品批次效期先进先出，低库存自动提醒</span></div>
        </div>
      </div>
      <div class="auth-foot">爪爪宠物 · 门店管理后台</div>
    </div>
    <div class="auth-panel">
      <div class="auth-card">
        <h2>店员登录</h2>
        <p class="sub">使用店长分配的账号登录管理后台</p>
        <form class="col gap12" @submit.prevent="submit">
          <div class="field">
            <label>用户名</label>
            <input v-model.trim="form.username" class="input" autocomplete="username" placeholder="请输入用户名" />
          </div>
          <div class="field">
            <label>密码</label>
            <input v-model="form.password" class="input" type="password" autocomplete="current-password" placeholder="请输入密码" />
          </div>
          <button class="btn btn-primary btn-lg btn-block mt8" :disabled="loading">
            {{ loading ? '登录中…' : '登录' }}
          </button>
        </form>
        <p class="hint mt16">忘记密码请联系店长重置。</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { get, post } from '../api';
import { store, toast, toastError } from '../store';
import { defaultPathFor } from '../router';
import Paw from '../components/Paw.vue';

const route = useRoute();
const router = useRouter();
const loading = ref(false);
const form = reactive({ username: '', password: '' });

onMounted(async () => {
  if (typeof route.query.username === 'string') form.username = route.query.username;
  try {
    const s = await get<{ initialized: boolean }>('/api/setup/status');
    if (!s.initialized) router.replace('/setup');
  } catch {
    /* ignore */
  }
});

async function submit() {
  if (!form.username || !form.password) return toast('请输入用户名和密码', 'error');
  loading.value = true;
  try {
    const r = await post<{ user: any }>('/api/auth/login', { username: form.username, password: form.password });
    store.user = r.user;
    toast(`欢迎回来，${r.user.name}`);
    const redirect = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') ? route.query.redirect : defaultPathFor(r.user.role);
    router.replace(redirect);
  } catch (e) {
    toastError(e);
  } finally {
    loading.value = false;
  }
}
</script>
