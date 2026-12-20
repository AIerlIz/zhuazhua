<template>
  <div class="page">
    <div class="me-head">
      <svg class="paw-bg" width="160" height="160" viewBox="0 0 64 64" fill="#fff" aria-hidden="true">
        <ellipse cx="32" cy="43" rx="15.5" ry="12.5" />
        <ellipse cx="13.5" cy="27.5" rx="6.8" ry="8.8" transform="rotate(-18 13.5 27.5)" />
        <ellipse cx="24.5" cy="15" rx="6.8" ry="9.2" transform="rotate(-6 24.5 15)" />
        <ellipse cx="39.5" cy="15" rx="6.8" ry="9.2" transform="rotate(6 39.5 15)" />
        <ellipse cx="50.5" cy="27.5" rx="6.8" ry="8.8" transform="rotate(18 50.5 27.5)" />
      </svg>
      <div class="row gap12" style="position: relative">
        <div class="me-avatar">{{ (customer?.name || '宠').slice(0, 1) }}</div>
        <div class="grow">
          <div style="font-size: 20px; font-weight: 800">{{ customer?.name || '宠物主人' }}</div>
          <div style="font-size: 13px; color: #b9d4ce; margin-top: 2px" class="num">{{ customer?.phone || '' }}</div>
        </div>
        <div class="right">
          <div class="num" style="font-size: 24px; font-weight: 800; line-height: 1.1">{{ customer?.points_balance ?? '—' }}</div>
          <div style="font-size: 12px; color: #b9d4ce">可用积分</div>
        </div>
      </div>
    </div>

    <div class="card me-menu">
      <div class="menu-item" @click="router.push('/memberships')">
        <span class="mi-ico c2"><Icon name="card" :size="18" /></span>
        <span class="mi-label">会员卡</span>
        <Icon name="chevron" :size="17" class="mi-arrow" />
      </div>
      <div class="menu-item" @click="router.push('/rewards')">
        <span class="mi-ico c1"><Icon name="gift" :size="18" /></span>
        <span class="mi-label">积分兑换</span>
        <Icon name="chevron" :size="17" class="mi-arrow" />
      </div>
      <div class="menu-item" @click="router.push('/orders')">
        <span class="mi-ico c5"><Icon name="receipt" :size="18" /></span>
        <span class="mi-label">消费记录</span>
        <Icon name="chevron" :size="17" class="mi-arrow" />
      </div>
      <div class="menu-item" @click="router.push('/addresses')">
        <span class="mi-ico c2"><Icon name="map" :size="18" /></span>
        <span class="mi-label">地址簿</span>
        <Icon name="chevron" :size="17" class="mi-arrow" />
      </div>
      <div class="menu-item" @click="router.push('/points')">
        <span class="mi-ico c3"><Icon name="coins" :size="18" /></span>
        <span class="mi-label">积分明细</span>
        <Icon name="chevron" :size="17" class="mi-arrow" />
      </div>
      <div class="menu-item" @click="router.push('/notifications')">
        <span class="mi-ico c4"><Icon name="bell" :size="18" /></span>
        <span class="mi-label">消息通知</span>
        <span v-if="store.unread > 0" class="badge badge-danger">{{ store.unread > 99 ? '99+' : store.unread }}</span>
        <Icon name="chevron" :size="17" class="mi-arrow" />
      </div>
      <div class="menu-item" @click="router.push('/change-password')">
        <span class="mi-ico c6"><Icon name="lock" :size="18" /></span>
        <span class="mi-label">修改密码</span>
        <Icon name="chevron" :size="17" class="mi-arrow" />
      </div>
      <div v-if="store.installPrompt" class="menu-item" @click="installApp">
        <span class="mi-ico c1"><Icon name="plus" :size="18" /></span>
        <span class="mi-label">安装到手机桌面</span>
        <Icon name="chevron" :size="17" class="mi-arrow" />
      </div>
    </div>

    <div class="section-title"><h2>门店信息</h2></div>
    <div class="card store-card">
      <div class="sc-row">
        <span class="si"><Icon name="home" :size="17" /></span>
        <div class="grow">
          <div class="bold" style="color: var(--ink)">{{ storeInfo?.name || '爪爪宠物' }}</div>
        </div>
      </div>
      <div v-if="storeInfo?.phone" class="sc-row">
        <span class="si"><Icon name="phone" :size="17" /></span>
        <div class="grow">预约电话：<a :href="'tel:' + storeInfo.phone" class="num">{{ storeInfo.phone }}</a></div>
      </div>
      <div v-if="storeInfo?.address" class="sc-row">
        <span class="si"><Icon name="map" :size="17" /></span>
        <div class="grow">{{ storeInfo.address }}</div>
      </div>
      <div class="sc-row">
        <span class="si"><Icon name="clock" :size="17" /></span>
        <div class="grow">营业时间：{{ storeInfo?.open_time || '09:00' }}–{{ storeInfo?.close_time || '20:00' }}</div>
      </div>
      <div v-if="storeInfo?.announcement" class="sc-row">
        <span class="si"><Icon name="info" :size="17" /></span>
        <div class="grow">门店公告：{{ storeInfo.announcement }}</div>
      </div>
    </div>

    <button class="btn btn-danger-ghost btn-block mt20" type="button" :disabled="loggingOut" @click="logout">
      <Icon name="logout" :size="17" /> {{ loggingOut ? '正在退出…' : '退出登录' }}
    </button>

    <div class="hint center mt16">{{ storeInfo?.name || '爪爪宠物' }} · 会员卡绑定在宠物身上，积分归主人所有</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { get, post } from '../api';
import { store, toastError, confirmDialog } from '../store';
import Icon from '../components/Icon.vue';

const router = useRouter();
const customer = computed(() => store.customer);
const storeInfo = computed(() => store.storeInfo);
const loggingOut = ref(false);

async function load() {
  try {
    const me = await get('/api/pwa/auth/me');
    store.customer = me.customer;
    store.unread = me.unread;
    store.storeInfo = me.store;
  } catch {
    /* 401 会由统一处理跳转登录 */
  }
}

async function installApp() {
  const p = store.installPrompt;
  if (!p) return;
  try {
    p.prompt();
    await p.userChoice;
  } catch {
    /* ignore */
  }
  store.installPrompt = null;
}

async function logout() {
  const ok = await confirmDialog('确认退出当前账号？', { confirmText: '退出登录', danger: true });
  if (!ok) return;
  loggingOut.value = true;
  try {
    await post('/api/pwa/auth/logout', {});
  } catch {
    /* ignore */
  }
  store.customer = null;
  store.unread = 0;
  loggingOut.value = false;
  router.replace('/login');
}

onMounted(load);
</script>
