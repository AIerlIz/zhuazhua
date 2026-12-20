<template>
  <div class="auth-wrap">
    <div class="auth-art">
      <div class="auth-logo"><span class="brand-paw"><Paw :size="26" /></span>爪爪宠物</div>
      <div class="auth-hero">
        <h1>第一次使用？<br />先完成门店初始化</h1>
        <p>填好门店信息和店长账号，系统会自动准备好收款方式与三档示例会员卡，之后可在「设置」中随时调整。</p>
        <div class="auth-features">
          <div class="auth-feature"><span class="fi">1</span><span>需要服务器启动时配置的 <b>INIT_TOKEN</b> 初始化令牌</span></div>
          <div class="auth-feature"><span class="fi">2</span><span>创建店长账号后即可登录后台，再添加前台与美容师</span></div>
          <div class="auth-feature"><span class="fi">3</span><span>初始化只能执行一次，请妥善保管店长密码</span></div>
        </div>
      </div>
      <div class="auth-foot">爪爪宠物 · 门店管理后台</div>
    </div>
    <div class="auth-panel">
      <div class="auth-card">
        <h2>初始化门店</h2>
        <p class="sub">填写以下信息完成首次启动</p>
        <form class="col gap12" @submit.prevent="submit">
          <div class="field">
            <label>初始化令牌 <span class="req">*</span></label>
            <input v-model.trim="form.init_token" class="input" type="password" autocomplete="off" placeholder="服务器环境变量 INIT_TOKEN 的值" />
          </div>
          <div class="form-grid">
            <div class="field span2">
              <label>门店名称 <span class="req">*</span></label>
              <input v-model.trim="form.store_name" class="input" maxlength="40" placeholder="爪爪宠物" />
            </div>
            <div class="field">
              <label>门店电话</label>
              <input v-model.trim="form.store_phone" class="input" placeholder="选填" />
            </div>
            <div class="field">
              <label>营业时间</label>
              <div class="row nowrap gap4">
                <input v-model="form.open_time" class="input" type="time" />
                <span class="muted">至</span>
                <input v-model="form.close_time" class="input" type="time" />
              </div>
            </div>
            <div class="field span2">
              <label>门店地址</label>
              <input v-model.trim="form.store_address" class="input" placeholder="选填，会显示在小票上" />
            </div>
          </div>
          <hr class="divider" />
          <div class="form-grid">
            <div class="field">
              <label>店长用户名 <span class="req">*</span></label>
              <input v-model.trim="form.username" class="input" autocomplete="username" placeholder="如 boss" />
            </div>
            <div class="field">
              <label>店长姓名 <span class="req">*</span></label>
              <input v-model.trim="form.name" class="input" placeholder="如 陈店长" />
            </div>
            <div class="field">
              <label>登录密码 <span class="req">*</span></label>
              <input v-model="form.password" class="input" type="password" autocomplete="new-password" placeholder="至少 6 位" />
            </div>
            <div class="field">
              <label>确认密码 <span class="req">*</span></label>
              <input v-model="form.password2" class="input" type="password" autocomplete="new-password" placeholder="再次输入密码" />
            </div>
          </div>
          <button class="btn btn-primary btn-lg btn-block mt8" :disabled="loading">
            {{ loading ? '正在初始化…' : '完成初始化，进入系统' }}
          </button>
        </form>
        <p class="hint mt12">已初始化过？<router-link to="/login">直接登录</router-link></p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { get, post } from '../api';
import { toast, toastError } from '../store';
import Paw from '../components/Paw.vue';

const route = useRoute();
const router = useRouter();
const loading = ref(false);
function redirectQuery(): Record<string, string> {
  const r = route.query.redirect;
  return typeof r === 'string' && r && r !== '/' && r !== '/setup' ? { redirect: r } : {};
}
const form = reactive({
  init_token: '',
  store_name: '爪爪宠物',
  store_phone: '',
  store_address: '',
  open_time: '09:00',
  close_time: '20:00',
  username: '',
  name: '',
  password: '',
  password2: '',
});

onMounted(async () => {
  try {
    const s = await get<{ initialized: boolean }>('/api/setup/status');
    if (s.initialized) router.replace({ path: '/login', query: redirectQuery() });
  } catch {
    /* ignore */
  }
});

async function submit() {
  if (!form.init_token) return toast('请输入初始化令牌', 'error');
  if (!form.store_name) return toast('请输入门店名称', 'error');
  if (!/^[a-zA-Z0-9_.-]{2,30}$/.test(form.username)) return toast('用户名需为 2~30 位字母、数字、下划线、点或短横线', 'error');
  if (!form.name) return toast('请输入店长姓名', 'error');
  if (form.password.length < 6) return toast('密码至少 6 位', 'error');
  if (form.password !== form.password2) return toast('两次输入的密码不一致', 'error');
  loading.value = true;
  try {
    await post('/api/setup/init', {
      init_token: form.init_token,
      store: {
        name: form.store_name,
        phone: form.store_phone,
        address: form.store_address,
        open_time: form.open_time,
        close_time: form.close_time,
      },
      owner: { username: form.username, name: form.name, password: form.password },
    });
    toast('初始化完成，请使用店长账号登录');
    router.replace({ path: '/login', query: { username: form.username, ...redirectQuery() } });
  } catch (e) {
    toastError(e);
  } finally {
    loading.value = false;
  }
}
</script>
