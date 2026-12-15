// Babysøvn service worker: gør appen hurtig og brugbar uden net.
//
// Appens egne filer hentes fra nettet først (med en kort tidsgrænse), så en ny version altid
// indlæses samlet: HTML og JavaScript kommer fra samme udgivelse. Uden net bruges den gemte kopi.
// Firebase-biblioteket og skrifttyper har faste versioner i adressen og hentes fra cachen først.
//
// Versionen hentes fra js/version.js. Et nyt nummer dér giver en ny cache, så gamle filer ryddes op.
importScripts('./js/version.js');
const VERSION = 'babysovn-v' + self.BABYSOVN_VERSION;
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './firebase-config.js',
  './js/actions.js',
  './js/acts-days.js',
  './js/acts-editor.js',
  './js/acts-insights.js',
  './js/acts-now.js',
  './js/acts-plans.js',
  './js/acts-settings.js',
  './js/adjust.js',
  './js/backup-ui.js',
  './js/back.js',
  './js/backup.js',
  './js/render.js',
  './js/bus.js',
  './js/orbmotion.js',
  './js/editor-rules.js',
  './js/editor-view.js',
  './js/editor.js',
  './js/gestures.js',
  './js/lists.js',
  './js/main.js',
  './js/model.js',
  './js/metrics.js',
  './js/forecast.js',
  './js/history-sheet.js',
  './js/history.js',
  './js/forecast-sheet.js',
  './js/picker.js',
  './js/plans.js',
  './js/report-html.js',
  './js/report.js',
  './js/report-opts.js',
  './js/screen-days.js',
  './js/screen-insights.js',
  './js/screen-now.js',
  './js/screen-settings.js',
  './js/screen-start.js',
  './js/state.js',
  './js/tiles.js',
  './js/stats.js',
  './js/sync.js',
  './js/util.js',
  './js/version.js',
  './js/views.js',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];
const NETWORK_TIMEOUT = 3000;

self.addEventListener('install', e => {
  e.waitUntil(
    caches
      .open(VERSION)
      .then(c => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function networkFirst(req, cacheKey) {
  return caches.open(VERSION).then(cache => {
    const fromNet = fetch(req).then(res => {
      if (res && res.ok) cache.put(cacheKey || req, res.clone());
      return res;
    });
    const timeout = new Promise(resolve => setTimeout(resolve, NETWORK_TIMEOUT));
    const fallback = () => cache.match(cacheKey || req, { ignoreSearch: true });
    // Langsomt net: brug cachen efter tidsgrænsen, men lad netværkssvaret opdatere cachen bagefter.
    return Promise.race([fromNet, timeout.then(() => fallback().then(hit => hit || fromNet))]).catch(() =>
      fallback().then(hit => hit || Response.error()),
    );
  });
}

function cacheFirst(req) {
  return caches.open(VERSION).then(async cache => {
    const hit = await cache.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
    return res;
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    e.respondWith(networkFirst(req, req.mode === 'navigate' ? './index.html' : undefined));
    return;
  }
  const versionedCdn =
    (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) ||
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com';
  if (versionedCdn) e.respondWith(cacheFirst(req));
  // Alt andet (Firestore, login) går direkte på nettet.
});
