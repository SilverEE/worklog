/* =====================================================================
   工时记录 PWA · Service Worker
   策略：
   - install：预缓存应用外壳（离线可用）
   - activate：清理旧版本缓存
   - fetch：导航请求走「网络优先 + 缓存兜底」，静态资源走「缓存优先 + 后台更新」
   更新：不自动 skipWaiting，由页面提示条通知用户后 postMessage 触发
   ===================================================================== */

const CACHE = 'worklog-v1.0.3';
const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png'
];

/* 安装：预缓存 */
self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return cache.addAll(PRECACHE).catch(function () {
        /* 单个资源失败不阻断安装 */
        return Promise.all(PRECACHE.map(function (u) {
          return cache.add(u).catch(function () { });
        }));
      });
    })
  );
});

/* 激活：清理旧缓存 */
self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

/* 页面点击「有新版本，点击更新」后跳过等待 */
self.addEventListener('message', function (event) {
  const d = event.data;
  if (d && (d.type === 'SKIP_WAITING' || d === 'skipWaiting')) {
    self.skipWaiting();
  }
});

/* 取缓存（忽略 querystring 差异） */
function matchCache(req) {
  return caches.match(req, { ignoreSearch: true });
}

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; /* 只处理同源请求 */

  /* 导航请求：网络优先，离线回缓存 index */
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        const copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put('./index.html', copy); });
        return res;
      }).catch(function () {
        return matchCache(req).then(function (hit) {
          return hit || caches.match('./index.html') || caches.match('./');
        });
      })
    );
    return;
  }

  /* 其它同源资源：缓存优先 */
  event.respondWith(
    matchCache(req).then(function (hit) {
      if (hit) {
        fetch(req).then(function (res) {
          if (res && res.status === 200) {
            caches.open(CACHE).then(function (c) { c.put(req, res.clone()); });
          }
        }).catch(function () { });
        return hit;
      }
      return fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        return matchCache(req);
      });
    })
  );
});
