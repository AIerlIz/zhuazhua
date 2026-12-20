import { createApp } from 'vue';
import App from './App.vue';
import { router } from './router';
import { setAuthErrorHandler } from './api';
import { store } from './store';
import './styles.css';

setAuthErrorHandler(() => {
  store.customer = null;
  const cur = router.currentRoute.value;
  if (cur.path !== '/login') router.replace({ path: '/login', query: cur.path && cur.path !== '/' ? { redirect: cur.fullPath } : undefined });
});

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  store.installPrompt = e;
});
window.addEventListener('appinstalled', () => {
  store.installPrompt = null;
});

createApp(App).use(router).mount('#app');
