import { createRouter, createWebHistory } from 'vue-router';
import { get } from './api';
import { store } from './store';

export async function ensureCustomer(): Promise<void> {
  if (store.customer) return;
  try {
    const r = await get<{ customer: any; unread: number; store: any }>('/api/pwa/auth/me');
    store.customer = r.customer;
    store.unread = r.unread;
    store.storeInfo = r.store;
  } catch {
    store.customer = null;
  }
}

const router = createRouter({
  history: createWebHistory('/app/'),
  scrollBehavior() {
    return { top: 0 };
  },
  routes: [
    { path: '/login', component: () => import('./views/LoginView.vue'), meta: { public: true, title: '登录' } },
    {
      path: '/',
      component: () => import('./views/LayoutView.vue'),
      children: [
        { path: '', name: 'home', component: () => import('./views/HomeView.vue'), meta: { title: '首页' } },
        { path: 'appointments', name: 'appointments', component: () => import('./views/AppointmentsView.vue'), meta: { title: '预约' } },
        { path: 'boardings', name: 'boardings', component: () => import('./views/BoardingsView.vue'), meta: { title: '寄养' } },
        { path: 'goods', name: 'goods', component: () => import('./views/GoodsView.vue'), meta: { title: '商品' } },
        { path: 'me', name: 'me', component: () => import('./views/MeView.vue'), meta: { title: '我的' } },
      ],
    },
    { path: '/addresses', component: () => import('./views/AddressesView.vue'), meta: { title: '地址簿' } },
    { path: '/memberships', component: () => import('./views/MembershipsView.vue'), meta: { title: '会员卡' } },
    { path: '/rewards', component: () => import('./views/RewardsView.vue'), meta: { title: '积分兑换' } },
    { path: '/notifications', component: () => import('./views/NotificationsView.vue'), meta: { title: '消息通知' } },
    { path: '/orders', component: () => import('./views/OrdersView.vue'), meta: { title: '消费记录' } },
    { path: '/orders/:id', component: () => import('./views/OrderDetailView.vue'), meta: { title: '订单详情' } },
    { path: '/points', component: () => import('./views/PointsView.vue'), meta: { title: '积分明细' } },
    { path: '/change-password', component: () => import('./views/ChangePasswordView.vue'), meta: { title: '修改密码' } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});

router.beforeEach(async (to) => {
  document.title = `${(to.meta.title as string) || ''} · 爪爪宠物`;
  if (to.meta.public) return true;
  await ensureCustomer();
  if (!store.customer) {
    return { path: '/login', query: to.fullPath && to.fullPath !== '/' ? { redirect: to.fullPath } : undefined };
  }
  if (store.customer.must_change_password && to.path !== '/change-password') {
    return '/change-password';
  }
  return true;
});

export { router };
