export class ApiError extends Error {
  code: string;
  status: number;
  details?: any;
  constructor(message: string, code: string, status: number, details?: any) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

let authErrorHandler: (() => void) | null = null;
export function setAuthErrorHandler(fn: () => void) {
  authErrorHandler = fn;
}

export interface ApiOptions {
  method?: string;
  body?: any;
  query?: Record<string, any>;
}

export function buildQuery(query?: Record<string, any>): string {
  if (!query) return '';
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export async function api<T = any>(path: string, options: ApiOptions = {}): Promise<T> {
  const { method = 'GET', body, query } = options;
  const url = path + buildQuery(query);
  const headers: Record<string, string> = {};
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? (isForm ? body : JSON.stringify(body)) : undefined,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('网络异常，请检查与服务器的连接', 'NETWORK_ERROR', 0);
  }
  const ct = res.headers.get('content-type') || '';
  let data: any = null;
  if (ct.includes('application/json')) {
    data = await res.json().catch(() => null);
  }
  if (!res.ok) {
    const err = new ApiError(data?.error?.message || `请求失败（${res.status}）`, data?.error?.code || 'ERROR', res.status, data?.error?.details);
    if (res.status === 401 && !path.startsWith('/api/auth/login') && !path.startsWith('/api/pwa/')) {
      if (authErrorHandler) authErrorHandler();
    }
    throw err;
  }
  return data as T;
}

export const get = <T = any>(path: string, query?: Record<string, any>) => api<T>(path, { query });
export const post = <T = any>(path: string, body?: any) => api<T>(path, { method: 'POST', body: body ?? {} });
export const put = <T = any>(path: string, body?: any) => api<T>(path, { method: 'PUT', body: body ?? {} });
export const patch = <T = any>(path: string, body?: any) => api<T>(path, { method: 'PATCH', body: body ?? {} });
export const del = <T = any>(path: string) => api<T>(path, { method: 'DELETE' });
