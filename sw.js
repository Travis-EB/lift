/**
 * sw.js — service worker: offline support for the installed app.
 *
 * Strategy: stale-while-revalidate. Cached files are served instantly
 * (so the app opens with no signal at the gym) while a background fetch
 * refreshes the cache — app updates appear on the next visit.
 *
 * Bump CACHE_VERSION when shipping a change you want picked up eagerly.
 */

const CACHE_VERSION = 'lift-v1';

const APP_SHELL = [
  './',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'js/app.js', 'js/storage.js', 'js/workout.js', 'js/analytics.js',
  'js/charts.js', 'js/settings.js', 'js/timer.js', 'js/ui.js', 'js/seed.js',
  'js/views/dashboard.js', 'js/views/log.js', 'js/views/templates.js',
  'js/views/progress.js', 'js/views/exercise.js', 'js/views/history.js',
  'js/views/calendar.js',
  'icons/icon-192.png', 'icons/icon-512.png',
  'https://cdn.jsdelivr.net/npm/chart.js@4.5.0/dist/chart.umd.min.js',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      // Cache files one by one so a single failure (e.g. CDN offline)
      // doesn't abort the whole install.
      .then(cache => Promise.allSettled(APP_SHELL.map(url => cache.add(url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const cacheable = url.origin === self.location.origin || url.hostname === 'cdn.jsdelivr.net';
  if (!cacheable) return;

  event.respondWith((async () => {
    const cached = await caches.match(request, { ignoreSearch: true });
    const refresh = fetch(request).then(res => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE_VERSION).then(c => c.put(request, copy));
      }
      return res;
    }).catch(() => null);

    if (cached) {
      event.waitUntil(refresh); // background revalidate
      return cached;
    }
    const net = await refresh;
    if (net) return net;
    // Offline and uncached: fall back to the shell for navigations.
    if (request.mode === 'navigate') {
      const shell = await caches.match('index.html');
      if (shell) return shell;
    }
    return new Response('Offline', { status: 503, statusText: 'Offline' });
  })());
});
