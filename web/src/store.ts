import { reactive } from 'vue';

export interface StaffUser {
  id: number;
  username: string;
  name: string;
  role: 'owner' | 'frontdesk' | 'groomer';
  phone?: string | null;
  commission_bp?: number | null;
  is_groomer: boolean;
}

export interface ToastItem {
  id: number;
  text: string;
  type: 'ok' | 'error' | 'info';
}

interface ConfirmState {
  title: string;
  message: string;
  danger: boolean;
  confirmText: string;
  resolve: (v: boolean) => void;
}

export const store = reactive({
  user: null as StaffUser | null,
  storeInfo: null as any,
  toasts: [] as ToastItem[],
  confirmState: null as ConfirmState | null,
  sidebarOpen: false,
  badges: { appointments: 0, boardings: 0, card_orders: 0, redemptions: 0 } as Record<string, number>,
});

export function refreshBadges() {
  window.dispatchEvent(new Event('zz:badges'));
}

let toastSeq = 1;
export function toast(text: string, type: ToastItem['type'] = 'ok') {
  const id = toastSeq++;
  store.toasts.push({ id, text, type });
  setTimeout(
    () => {
      const i = store.toasts.findIndex((t) => t.id === id);
      if (i >= 0) store.toasts.splice(i, 1);
    },
    type === 'error' ? 4600 : 2600
  );
}
export function toastError(e: any) {
  toast(e?.message || '操作失败', 'error');
}

export function confirmDialog(message: string, opts: { title?: string; danger?: boolean; confirmText?: string } = {}): Promise<boolean> {
  return new Promise((resolve) => {
    store.confirmState = {
      title: opts.title || '请确认',
      message,
      danger: !!opts.danger,
      confirmText: opts.confirmText || '确定',
      resolve: (v: boolean) => {
        store.confirmState = null;
        resolve(v);
      },
    };
  });
}

export const isOwner = () => store.user?.role === 'owner';
export const isFront = () => store.user?.role === 'owner' || store.user?.role === 'frontdesk';
