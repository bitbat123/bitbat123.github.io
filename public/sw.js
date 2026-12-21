/* 站点缓存：让重复访问几乎瞬时打开
 * 策略：
 *   - 带 hash 的静态资源（/assets/*）：cache-first，永久缓存
 *   - 页面导航：network-first，失败回退缓存
 *   - 其它（脚本/字体）：stale-while-revalidate
 */
const VERSION = 'site-v1';
const ASSET = VERSION + '-assets';
const PAGE = VERSION + '-pages';

self.addEventListener('install', (e) => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 1) 带内容哈希的构建产物 → 缓存优先
  if (/\/assets\//.test(url.pathname)) {
    e.respondWith((async () => {
      const cache = await caches.open(ASSET);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  // 2) 页面导航 → 网络优先，断网回退
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res && res.ok) {
          const cache = await caches.open(PAGE);
          cache.put(req, res.clone());
        }
        return res;
      } catch {
        const cache = await caches.open(PAGE);
        const hit = await cache.match(req);
        if (hit) return hit;
        throw new Error('offline');
      }
    })());
    return;
  }

  // 3) 其它同源资源 → 先给缓存，再后台更新
  e.respondWith((async () => {
    const cache = await caches.open(ASSET);
    const hit = await cache.match(req);
    const network = fetch(req).then((res) => {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => hit);
    return hit || network;
  })());
});
