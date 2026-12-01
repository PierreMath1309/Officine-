/* Service worker : l'app fonctionne hors-ligne (sauf calculs routiers en ligne).
   Change CACHE quand tu publies une nouvelle version. */
const CACHE = 'officine-1.1.0';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/app.js', './js/config.js', './js/store.js', './js/geo.js', './js/planner.js', './js/ui.js', './js/seed.js', './js/hours.js', './js/ai.js',
  './js/views/onboarding.js', './js/views/tournee.js', './js/views/carte.js', './js/views/officines.js',
  './js/views/fiche.js', './js/views/forms.js', './js/views/missions.js', './js/views/reglages.js', './js/views/lock.js', './js/views/assistant.js', './js/views/charge.js',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css', 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // API (routes, adresses, OSM) : toujours en ligne
  if (/project-osrm|nominatim|overpass|mail\.ru/.test(url.host)) return;
  // Tuiles de carte + polices : cache au fil de l'eau
  if (/arcgisonline|fonts\.(googleapis|gstatic)/.test(url.host)) {
    e.respondWith(caches.open(CACHE + '-rt').then(async (c) => {
      const hit = await c.match(e.request);
      const net = fetch(e.request).then((r) => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  // Fichiers de l'app : réseau d'abord (mises à jour immédiates), cache si hors-ligne
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then((r) => {
      if (r.ok && url.origin === location.origin) caches.open(CACHE).then((c) => c.put(e.request, r.clone()));
      return r;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html'))),
  );
});
