import { createApp } from 'vue';
import App from './App.vue';
import { router } from './router';
import { setAuthErrorHandler } from './api';
import { store } from './store';
import './styles.css';

setAuthErrorHandler(() => {
  store.user = null;
  const cur = router.currentRoute.value;
  if (cur.path !== '/login' && cur.path !== '/setup') {
    router.replace({ path: '/login', query: cur.path && cur.path !== '/' ? { redirect: cur.fullPath } : undefined });
  }
});

createApp(App).use(router).mount('#app');

// 管理后台 PWA：仅生产构建注册（应用壳缓存；业务接口不缓存）
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/admin/sw.js', { scope: '/admin/' }).catch(() => {
      /* 不支持或被禁用时忽略 */
    });
  });
}
