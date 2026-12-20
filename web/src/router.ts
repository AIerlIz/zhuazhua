import { createRouter, createWebHistory } from 'vue-router';
import { get } from './api';
import { store } from './store';

export async function ensureUser(): Promise<void> {
  if (store.user) return;
  try {
    const r = await get<{ user: any }>('/api/auth/me');
    store.user = r.user;
  } catch {
    store.user = null;
  }
}

export function defaultPathFor(role?: string): string {
  return role === 'groomer' ? '/appointments' : '/';
}

const router = createRouter({
  history: createWebHistory('/admin/'),
  routes: [
    { path: '/setup', component: () => import('./views/SetupView.vue'), meta: { public: true, title: '初始化门店' } },
    { path: '/login', component: () => import('./views/LoginView.vue'), meta: { public: true, title: '登录' } },
    {
      path: '/',
      component: () => import('./views/LayoutView.vue'),
      children: [
        { path: '', component: () => import('./views/DashboardView.vue'), meta: { title: '工作台', roles: ['owner', 'frontdesk'] } },
        { path: 'pos', component: () => import('./views/PosView.vue'), meta: { title: '收银台', roles: ['owner', 'frontdesk'] } },
        { path: 'appointments', component: () => import('./views/AppointmentsView.vue'), meta: { title: '预约管理' } },
        { path: 'boardings', component: () => import('./views/BoardingsView.vue'), meta: { title: '寄养管理' } },
        { path: 'errands', component: () => import('./views/ErrandsView.vue'), meta: { title: '上门任务' } },
        { path: 'customers', component: () => import('./views/CustomersView.vue'), meta: { title: '客户管理', roles: ['owner', 'frontdesk'] } },
        { path: 'customers/:id', component: () => import('./views/CustomerDetailView.vue'), meta: { title: '客户详情', roles: ['owner', 'frontdesk'] } },
        { path: 'memberships', component: () => import('./views/MembershipsView.vue'), meta: { title: '会员卡', roles: ['owner', 'frontdesk'] } },
        { path: 'products', component: () => import('./views/ProductsView.vue'), meta: { title: '商品与库存', roles: ['owner', 'frontdesk'] } },
        { path: 'goods-orders', component: () => import('./views/GoodsOrdersView.vue'), meta: { title: '线上商品订单', roles: ['owner', 'frontdesk'] } },
        { path: 'redemptions', component: () => import('./views/RedemptionsView.vue'), meta: { title: '积分兑换', roles: ['owner', 'frontdesk'] } },
        { path: 'performance', component: () => import('./views/PerformanceView.vue'), meta: { title: '我的绩效' } },
        { path: 'reports', component: () => import('./views/ReportsView.vue'), meta: { title: '经营报表', roles: ['owner'] } },
        { path: 'settings', component: () => import('./views/SettingsView.vue'), meta: { title: '设置', roles: ['owner'] } },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});

router.beforeEach(async (to) => {
  document.title = `${(to.meta.title as string) || '管理后台'} · 爪爪宠物`;
  if (to.meta.public) return true;
  await ensureUser();
  if (!store.user) {
    try {
      const s = await get<{ initialized: boolean }>('/api/setup/status');
      if (!s.initialized) {
        return { path: '/setup', query: to.fullPath && to.fullPath !== '/' ? { redirect: to.fullPath } : undefined };
      }
    } catch {
      /* ignore */
    }
    return { path: '/login', query: to.fullPath && to.fullPath !== '/' ? { redirect: to.fullPath } : undefined };
  }
  const roles = to.meta.roles as string[] | undefined;
  if (roles && !roles.includes(store.user.role)) return defaultPathFor(store.user.role);
  return true;
});

export { router };
