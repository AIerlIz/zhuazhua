<template>
  <div class="login-wrap">
    <div class="login-hero">
      <svg class="paw-bg" width="180" height="180" viewBox="0 0 64 64" fill="#fff" aria-hidden="true">
        <ellipse cx="32" cy="43" rx="15.5" ry="12.5" />
        <ellipse cx="13.5" cy="27.5" rx="6.8" ry="8.8" transform="rotate(-18 13.5 27.5)" />
        <ellipse cx="24.5" cy="15" rx="6.8" ry="9.2" transform="rotate(-6 24.5 15)" />
        <ellipse cx="39.5" cy="15" rx="6.8" ry="9.2" transform="rotate(6 39.5 15)" />
        <ellipse cx="50.5" cy="27.5" rx="6.8" ry="8.8" transform="rotate(18 50.5 27.5)" />
      </svg>
      <div class="brand">
        <span class="logo"><Paw :size="30" /></span>
        <div>
          <div style="font-weight: 800; font-size: 19px; letter-spacing: 0.02em">{{ storeName || '爪爪宠物' }}</div>
          <div style="font-size: 12px; color: #b9d4ce">爱宠生活 · 线上服务</div>
        </div>
      </div>
      <h1>把毛孩子的小事，<br />都放在心上。</h1>
      <p>在线预约洗护美容、申请寄养并查看每日护理、会员卡开卡续费、积分兑换好礼。</p>
    </div>

    <div class="login-card">
      <div class="seg mb16">
        <button type="button" :class="{ active: mode === 'login' }" @click="mode = 'login'">登录</button>
        <button type="button" :class="{ active: mode === 'register' }" @click="mode = 'register'">新用户注册</button>
      </div>

      <form v-if="mode === 'login'" class="col gap12" @submit.prevent="submitLogin">
        <div class="field">
          <label>手机号</label>
          <input v-model.trim="loginForm.phone" class="input" type="tel" inputmode="tel" maxlength="11" autocomplete="tel" placeholder="在门店登记的手机号" />
        </div>
        <div class="field">
          <label>密码</label>
          <input v-model="loginForm.password" class="input" type="password" autocomplete="current-password" placeholder="请输入密码" />
        </div>
        <button class="btn btn-primary btn-lg btn-block mt4" :disabled="loading" type="submit">{{ loading ? '登录中…' : '登录' }}</button>
        <p class="hint center">还没有账号？到门店登记手机号后，请前台为您开通 App 账号（获取初始密码）。</p>
      </form>

      <form v-else class="col gap12" @submit.prevent="submitRegister">
        <div class="field">
          <label>怎么称呼您</label>
          <input v-model.trim="regForm.name" class="input" maxlength="40" autocomplete="name" placeholder="如 王女士（选填）" />
        </div>
        <div class="field">
          <label>手机号 <span class="req">*</span></label>
          <input v-model.trim="regForm.phone" class="input" type="tel" inputmode="tel" maxlength="11" autocomplete="tel" placeholder="11 位手机号" />
        </div>
        <div class="field">
          <label>设置密码 <span class="req">*</span></label>
          <input v-model="regForm.password" class="input" type="password" autocomplete="new-password" placeholder="至少 6 位" />
        </div>
        <div class="field">
          <label>确认密码 <span class="req">*</span></label>
          <input v-model="regForm.password2" class="input" type="password" autocomplete="new-password" placeholder="再次输入密码" />
        </div>
        <button class="btn btn-primary btn-lg btn-block mt4" :disabled="loading" type="submit">{{ loading ? '注册中…' : '注册并登录' }}</button>
        <p class="hint center">如果手机号已在门店登记过，系统会提示您到店开通 App 账号，届时使用门店发放的初始密码登录即可。</p>
      </form>
    </div>

    <div class="login-foot">
      <template v-if="storeInfo?.phone">门店电话 {{ storeInfo.phone }} · </template>
      爪爪宠物 · 用心照顾每一只毛孩子
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { get, post } from '../api';
import { store, toast, toastError } from '../store';
import Paw from '../components/Paw.vue';

const route = useRoute();
const router = useRouter();
const mode = ref<'login' | 'register'>('login');
const loading = ref(false);
const storeName = ref('');
const storeInfo = ref<any>(null);
const loginForm = reactive({ phone: '', password: '' });
const regForm = reactive({ name: '', phone: '', password: '', password2: '' });

onMounted(async () => {
  try {
    const s = await get('/api/pwa/store');
    storeInfo.value = s;
    storeName.value = s.name;
    store.storeInfo = s;
  } catch {
    /* ignore */
  }
  if (store.customer && !store.customer.must_change_password) {
    // 已登录则直接进入
    router.replace('/');
  }
});

async function afterAuth(customer: any) {
  store.customer = customer;
  try {
    const me = await get('/api/pwa/auth/me');
    store.customer = me.customer;
    store.unread = me.unread;
    store.storeInfo = me.store;
  } catch {
    /* ignore */
  }
  if (store.customer?.must_change_password) {
    toast('请先修改初始密码', 'info');
    router.replace('/change-password');
    return;
  }
  const redirect = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') ? route.query.redirect : '/';
  router.replace(redirect);
}

async function submitLogin() {
  if (!/^1\d{10}$/.test(loginForm.phone)) return toast('请输入正确的 11 位手机号', 'error');
  if (!loginForm.password) return toast('请输入密码', 'error');
  loading.value = true;
  try {
    const r = await post('/api/pwa/auth/login', { phone: loginForm.phone, password: loginForm.password });
    toast('登录成功');
    await afterAuth(r.customer);
  } catch (e) {
    toastError(e);
  } finally {
    loading.value = false;
  }
}

async function submitRegister() {
  if (!/^1\d{10}$/.test(regForm.phone)) return toast('请输入正确的 11 位手机号', 'error');
  if (regForm.password.length < 6) return toast('密码至少 6 位', 'error');
  if (regForm.password !== regForm.password2) return toast('两次输入的密码不一致', 'error');
  loading.value = true;
  try {
    const r = await post('/api/pwa/auth/register', { phone: regForm.phone, password: regForm.password, name: regForm.name || undefined });
    toast('注册成功，欢迎加入爪爪宠物');
    await afterAuth(r.customer);
  } catch (e) {
    toastError(e);
  } finally {
    loading.value = false;
  }
}
</script>
