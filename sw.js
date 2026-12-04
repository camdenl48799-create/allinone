/* ALLINONE offline helper (service worker).
 * Saves the app's own files on the phone so it opens fast and works with no internet.
 * Change VERSION when you want every phone to grab fresh files right away. */
var VERSION = 'v2';
var SHELL = 'allinone-shell-' + VERSION;
var FILES = [
  '/', '/index.html', '/manifest.webmanifest',
  '/css/styles.css', '/css/bob.css',
  '/js/config.js', '/js/engine-catalog.js', '/js/storage.js', '/js/safety.js', '/js/brain.js',
  '/js/modules.js', '/js/smalltalk.js', '/js/bob.js', '/js/ai-engine.js', '/js/ui.js', '/js/app.js',
  '/js/setup-accessibility.js', '/js/install.js', '/js/pro.js', '/js/usage.js', '/js/one-runtime.js', '/js/one-worker.js',
  '/img/bob-icon.svg', '/img/bob-180.png', '/img/icon-192.png', '/img/icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(SHELL).then(function (cache) {
    // One missing file shouldn't stop the rest from being saved.
    return Promise.all(FILES.map(function (f) {
      return cache.add(new Request(f, { cache: 'reload' })).catch(function () {});
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) {
      // Only clean up old copies of the app. Never touch downloaded AI models.
      if (k.indexOf('allinone-shell-') === 0 && k !== SHELL) return caches.delete(k);
    }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Big model files and server routes handle themselves.
  if (/^\/(models|api|one)\//.test(url.pathname)) return;

  if (req.mode === 'navigate') {
    // Pages: try the internet first (newest version), use the saved copy when offline.
    event.respondWith(fetch(req).then(function (res) {
      var copy = res.clone();
      if (res.ok) caches.open(SHELL).then(function (c) { c.put(req, copy); });
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) { return hit || caches.match('/index.html'); });
    }));
    return;
  }

  // Everything else: show the saved copy instantly, and quietly update it for next time.
  event.respondWith(caches.open(SHELL).then(function (cache) {
    return cache.match(req).then(function (hit) {
      var fresh = fetch(req).then(function (res) {
        if (res.ok) cache.put(req, res.clone());
        return res;
      }).catch(function () { return hit; });
      return hit || fresh;
    });
  }));
});
