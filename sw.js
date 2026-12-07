// Service Worker(NFR-01 オフライン動作)。installで全ファイルをprecache、fetchはcache-first、
// ナビゲーションはindex.htmlへフォールバック、activateで旧版キャッシュを削除。外部オリジンへは一切触れない。
// 更新: ファイルを変更したら CACHE_VERSION を上げる。新SWは待機し、アプリを全て閉じて開き直した次回起動から反映される。
const CACHE_VERSION = 'v3';
const CACHE_PREFIX = 'tennis-gym-log-';
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;

// precache一覧。app/ の実ファイル(sw.js自身・tests/・tools/ を除く)と一致させる(tests/cases.js が照合する)
const PRECACHE = [
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'js/main.js',
  'js/master.js',
  'js/store.js',
  'js/util.js',
  'js/validate.js',
  'js/suggest.js',
  'js/logic.js',
  'js/exporter.js',
  'js/importer.js',
  'js/plan.js',
  'js/planner.js',
  'js/ui.js',
  'js/views/today.js',
  'js/views/entry.js',
  'js/views/entryedit.js',
  'js/views/exform.js',
  'js/views/history.js',
  'js/views/recordrow.js',
  'js/views/settings.js',
  'js/views/planner.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE.map((p) => new Request(p, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 外部オリジンには介入しない
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const shell = await cache.match('index.html');
      if (shell) return shell;
    }
    try { return await fetch(req); } catch (e) { return Response.error(); }
  })());
});
