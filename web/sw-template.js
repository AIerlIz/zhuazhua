/* 爪爪宠物 · 门店管理 PWA Service Worker（由构建生成，请勿手改缓存版本号） */
const CACHE_PREFIX = 'zz-admin-';
const CACHE_VERSION = '__CACHE_VERSION__';
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;
const SHELL_URL = '/admin/';
const OFFLINE_HTML =
  '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>需要联网</title></head>' +
  '<body style="margin:0;font-family:system-ui,sans-serif;background:#f5f1ea;color:#3d2f25;display:flex;min-height:100vh;align-items:center;justify-content:center">' +
  '<div style="text-align:center;padding:24px"><div style="font-size:44px">🐾</div><h2 style="margin:12px 0 6px">当前无网络</h2><p style="color:#7a6b5f">爪爪门店管理需要联网后才能使用，请检查网络后重试。</p></div></body></html>';

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        await cache.add(new Request(SHELL_URL, { cache: 'reload' }));
      } catch {
        /* 离线安装时忽略，联网后首次导航会写入应用壳 */
      }
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // 业务接口一律不缓存（同机多账号不串数据）
  if (url.pathname.startsWith('/api/')) return;
  if (!url.pathname.startsWith('/admin/')) return;

  // 内容哈希静态资源：缓存优先，首次联网后缓存
  if (url.pathname.startsWith('/admin/assets/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const hit = await cache.match(req);
        if (hit) return hit;
        try {
          const res = await fetch(req);
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        } catch {
          return new Response('', { status: 504, statusText: 'offline' });
        }
      })()
    );
    return;
  }

  // 页面导航：先返回缓存的应用壳（加速打开），同时后台拉取新壳以便下次打开即为新版
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(SHELL_URL);
        if (cached) {
          fetch(SHELL_URL)
            .then((res) => {
              if (res && res.ok) cache.put(SHELL_URL, res.clone());
            })
            .catch(() => {});
          return cached;
        }
        try {
          const res = await fetch(req);
          if (res && res.ok) cache.put(SHELL_URL, res.clone());
          return res;
        } catch {
          return new Response(OFFLINE_HTML, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }
      })()
    );
  }
});
