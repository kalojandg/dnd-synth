/*
  Service worker — само колкото приложението да е ИНСТАЛИРУЕМО (като другите апове) и да
  отваря черупката си без мрежа. Стратегия: МРЕЖАТА ПЪРВА, кешът е резерва — така нов деплой
  се вижда при следващото отваряне, а не след ръчно чистене на кеша.
  Spotify заявките (accounts.spotify.com, api.spotify.com) НЕ минават оттук.
*/
const CACHE = 'dnd-synth-v1';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './src/styles.css',
  './src/app.js',
  './src/config.js',
  './src/auth.js',
  './src/spotify.js',
  './src/scenes.js',
  './src/scene-grid.js',
  './src/player-panel.js',
  './src/settings-panel.js',
  './src/ambience-engine.js',
  './src/ambience-panel.js',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true })),
  );
});
