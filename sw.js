/* Сервис-воркер MISHA BANK: мгновенный повторный запуск и установка на телефон.
   Стратегия — network-first: свежие данные всегда важнее кэша, кэш только
   подхватывает, если сети нет. */
const CACHE = 'misha-bank-shell-v1';
const SHELL = [
  './',
  'index.html',
  'css/styles.css',
  'js/skins.js',
  'js/store.js',
  'js/work.js',
  'js/app.js',
  'manifest.webmanifest',
  'icon.svg'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Общая база всегда идёт в сеть, без кэша.
  if (url.hostname === 'textdb.online') return;

  event.respondWith(
    fetch(request)
      .then(response => {
        if (response && response.ok && url.origin === self.location.origin) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(request).then(hit => hit || caches.match('index.html')))
  );
});
