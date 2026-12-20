<template>
  <div class="page nobar">
    <div class="subbar">
      <button class="back-btn" type="button" aria-label="返回" @click="goBack"><Icon name="back" :size="19" /></button>
      <h1>修改密码</h1>
      <span class="side-btn"></span>
    </div>

    <div v-if="forced" class="alert-banner" style="margin-top: 0; cursor: default">
      <Icon name="lock" :size="18" />
      <span class="grow">这是您首次登录，请先修改初始密码后再使用。</span>
    </div>

    <div class="card card-pad mt12">
      <form class="col gap12" @submit.prevent="submit">
        <div class="field">
          <label>{{ forced ? '初始密码' : '原密码' }} <span class="req">*</span></label>
          <input v-model="form.oldPw" class="input" type="password" autocomplete="current-password" placeholder="请输入当前密码" />
        </div>
        <div class="field">
          <label>新密码 <span class="req">*</span></label>
          <input v-model="form.newPw" class="input" type="password" autocomplete="new-password" placeholder="至少 6 位，建议包含字母和数字" />
        </div>
        <div class="field">
          <label>确认新密码 <span class="req">*</span></label>
          <input v-model="form.newPw2" class="input" type="password" autocomplete="new-password" placeholder="再次输入新密码" />
        </div>
        <button class="btn btn-primary btn-lg btn-block mt4" type="submit" :disabled="saving">{{ saving ? '保存中…' : '确认修改' }}</button>
      </form>
    </div>
    <div class="hint center mt12">修改密码后，其他设备上的登录状态将失效</div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { get, post } from '../api';
import { store, toast, toastError } from '../store';
import Icon from '../components/Icon.vue';

const router = useRouter();
const forced = computed(() => !!store.customer?.must_change_password);
const saving = ref(false);
const form = reactive({ oldPw: '', newPw: '', newPw2: '' });

function goBack() {
  if (forced.value) return;
  if (window.history.length > 1) router.back();
  else router.push('/me');
}

async function submit() {
  if (saving.value) return;
  if (!form.oldPw) return toast(forced.value ? '请输入初始密码' : '请输入原密码', 'error');
  if (form.newPw.length < 6) return toast('新密码至少 6 位', 'error');
  if (form.newPw !== form.newPw2) return toast('两次输入的新密码不一致', 'error');
  if (form.newPw === form.oldPw) return toast('新密码不能与原密码相同', 'error');
  saving.value = true;
  try {
    await post('/api/pwa/auth/password', { old_password: form.oldPw, new_password: form.newPw });
    try {
      const me = await get('/api/pwa/auth/me');
      store.customer = me.customer;
      store.unread = me.unread;
      store.storeInfo = me.store;
    } catch { /* ignore */ }
    toast('密码已修改');
    router.replace('/');
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}
</script>
