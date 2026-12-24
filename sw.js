// Service worker: precaches the app shell, then network-first for same-origin GETs with the
// cache as the offline fallback. API calls (another origin) are never cached.
// Bump CACHE whenever SHELL or a precached file changes.
var CACHE_PREFIX = 'alex-shell-';
var CACHE = CACHE_PREFIX + 'v61';
var SHELL = [
  './',
  './approvals.html',
  './club-accounts.html',
  './club-settings.html',
  './competitions.html',
  './feedback.html',
  './fixtures.html',
  './handicaps.html',
  './index.html',
  './manage-fixtures.html',
  './master-accounts.html',
  './master-clubs.html',
  './player.html',
  './fees.html',
  './players.html',
  './results.html',
  './rules.html',
  './standings.html',
  './top-breaks.html',
  './manifest.json',
  './assets/css/brief-message.css',
  './assets/css/confirm-dialog.css',
  './assets/css/contextual-help.css',
  './assets/css/feedback-report.css',
  './assets/css/hat-tip.css',
  './assets/css/jp-logo.css',
  './assets/css/style.css',
  './assets/css/working-indicator.css',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon.svg',
  './assets/icons/jpLogo-animated.svg',
  './assets/icons/jpLogo-white-rotated-2000.png',
  './assets/images/alex-hat-tip.svg',
  './assets/images/heroes/baize.svg',
  './assets/images/heroes/eight-ball.svg',
  './assets/images/heroes/lights.svg',
  './assets/images/heroes/nine-ball.svg',
  './assets/images/heroes/pack.svg',
  './assets/images/heroes/pocket.svg',
  './assets/js/components/bracket.js',
  './assets/js/components/code-dialog.js',
  './assets/js/components/contextual-help.js',
  './assets/js/components/feedback-report.js',
  './assets/js/components/find-time.js',
  './assets/js/components/hat-tip.js',
  './assets/js/components/jp-logo.js',
  './assets/js/components/ladder-view.js',
  './assets/js/components/result-dialog.js',
  './assets/js/components/site-nav.js',
  './assets/js/config/app-config.js',
  './assets/js/config/feedback-config.js',
  './assets/js/main.js',
  './assets/js/pages/approvals.js',
  './assets/js/pages/club-accounts.js',
  './assets/js/pages/club-settings.js',
  './assets/js/pages/competitions.js',
  './assets/js/pages/feedback.js',
  './assets/js/pages/fixtures.js',
  './assets/js/pages/handicaps.js',
  './assets/js/pages/home.js',
  './assets/js/pages/master-accounts.js',
  './assets/js/pages/master-clubs.js',
  './assets/js/pages/player.js',
  './assets/js/pages/fees.js',
  './assets/js/pages/players.js',
  './assets/js/pages/results.js',
  './assets/js/pages/rules.js',
  './assets/js/pages/standings.js',
  './assets/js/pages/top-breaks.js',
  './assets/js/utils/account-session.js',
  './assets/js/utils/api-client.js',
  './assets/js/utils/brief-message.js',
  './assets/js/utils/confirm-dialog.js',
  './assets/js/utils/formatters.js',
  './assets/js/utils/help-catalog.js',
  './assets/js/utils/hero-library.js',
  './assets/js/utils/image-compress.js',
  './assets/js/utils/league.js',
  './assets/js/components/fixture-admin.js',
  './assets/js/utils/preserve-club-param.js',
  './assets/js/utils/require-club.js',
  './assets/js/utils/working-indicator.js'
];

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    // Straight from the server, not the browser's own stored copies.
    return cache.addAll(SHELL.map(function (path) { return new Request(path, { cache: 'reload' }); }));
  }));
  self.skipWaiting();
});

// Other CursorSites apps share this origin (zarleyltd.github.io), so only
// delete this app's own old caches.
self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (key) {
      return key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE;
    }).map(function (key) {
      return caches.delete(key);
    }));
  }));
  self.clients.claim();
});

self.addEventListener('fetch', function (event) {
  var url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== 'GET') return;
  // no-cache: ask the server whether each file has changed. GitHub Pages lets browsers reuse files for
  // 10 minutes, so a new release would otherwise show up late, or half old and half new.
  event.respondWith(fetch(event.request, { cache: 'no-cache' }).then(function (response) {
    var copy = response.clone();
    caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
    return response;
  }).catch(function () {
    return caches.match(event.request, { ignoreSearch: true });
  }));
});
