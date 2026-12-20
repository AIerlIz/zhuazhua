import { reactive } from 'vue';

export interface ToastItem {
  id: number;
  text: string;
  type: 'ok' | 'error' | 'info';
}
export interface ConfirmState {
  title: string;
  message: string;
  danger: boolean;
  confirmText: string;
  cancelText: string;
  resolve: (v: boolean) => void;
}

export const store = reactive({
  customer: null as null | { id: number; name: string; phone: string; points_balance: number; must_change_password: boolean; created_at?: string },
  storeInfo: null as any,
  unread: 0,
  installPrompt: null as any,
  toasts: [] as ToastItem[],
  confirmState: null as ConfirmState | null,
});

let toastSeq = 1;
export function toast(text: string, type: ToastItem['type'] = 'ok') {
  const id = toastSeq++;
  store.toasts.push({ id, text, type });
  setTimeout(
    () => {
      const i = store.toasts.findIndex((t) => t.id === id);
      if (i >= 0) store.toasts.splice(i, 1);
    },
    type === 'error' ? 4200 : 2400
  );
}
export function toastError(e: any) {
  toast(e?.message || '操作失败，请稍后重试', 'error');
}

export function confirmDialog(message: string, opts: { title?: string; danger?: boolean; confirmText?: string; cancelText?: string } = {}): Promise<boolean> {
  return new Promise((resolve) => {
    store.confirmState = {
      title: opts.title || '请确认',
      message,
      danger: !!opts.danger,
      confirmText: opts.confirmText || '确定',
      cancelText: opts.cancelText || '取消',
      resolve: (v: boolean) => {
        store.confirmState = null;
        resolve(v);
      },
    };
  });
}

export function refreshUnread(n?: number) {
  if (typeof n === 'number') store.unread = n;
}
