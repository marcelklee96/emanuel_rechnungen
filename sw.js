// Macht das Programm auch ohne Internet nutzbar. Neue Versionen kommen beim nächsten Öffnen mit Internet von selbst.
const CACHE = 'rechnungen', DATEIEN = ['./', 'style.css', 'fonts.js', 'rechnung.js', 'pdf.js', 'daten.js', 'belege.js', 'config.js', 'app.js', 'manifest.webmanifest', 'icon-192.png'];
addEventListener('install', e => { skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: 'no-cache' }))))); });
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), alt = await c.match(e.request, { ignoreSearch: true });
    const netz = fetch(e.request.url, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request.url.split(/[?#]/)[0], r.clone()); return r; });
    if (!alt) return netz;
    netz.catch(() => {}); // bei schlechtem Netz nach 3 Sekunden die gespeicherte Fassung nehmen
    return Promise.race([netz.then(r => r.ok ? r : alt, () => alt), new Promise(ok => setTimeout(() => ok(alt), 3000))]);
  })());
});
