const CACHE_NAME = 'abc-computer-pos-v20-pwa';
const ICON_VER = '?v=20261105c';
const APP_SHELL = [
  './',
  './index.html',
  './js/utils.js',
  './js/firebase-service.js',
  './js/auth.js',
  './js/dashboard.js',
  './js/pos.js',
  './js/finance.js',
  './js/partner.js',
  './js/app.js',
  './manifest.json' + ICON_VER,
  './abclogo.svg' + ICON_VER,
  './app-icon-180.png' + ICON_VER,
  './app-icon-192.png' + ICON_VER,
  './app-icon-512.png' + ICON_VER,
  './QR.PNG'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(names => Promise.all(names
        .filter(name => name.startsWith('abc-computer-pos-') && name !== CACHE_NAME)
        .map(name => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const requestUrl = new URL(event.request.url);
  if (event.request.method !== 'GET' || requestUrl.origin !== self.location.origin) return;

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // নেটওয়ার্ক-ফার্স্ট: নতুন কোড প্রকাশের সঙ্গে সঙ্গে লোড হয়, ইন্টারনেট না থাকলে ক্যাশ থেকে চলে
  event.respondWith(
    fetch(event.request)
      .then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then(cached => cached || caches.match('./index.html')))
  );
});
