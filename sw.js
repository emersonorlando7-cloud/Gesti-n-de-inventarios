/* Guarda la app para abrirla sin internet. Con internet siempre usa la versión más nueva. */
const CACHE = 'cuadre-v4';
const ARCHIVOS = ['./', 'index.html', 'css/estilos.css', 'js/nucleo.js', 'js/red.js', 'js/app.js', 'js/cuentas.js', 'manifest.webmanifest', 'icons/icono.svg', 'icons/icono-192.png', 'icons/icono-512.png'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('cuadre-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const red = fetch(e.request).then((r) => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    red.catch(() => {});
    const guardado = await cache.match(e.request, { ignoreSearch: true });
    if (!guardado) return red;
    // Con señal mala no se espera más de 2.5 segundos.
    return Promise.race([red, new Promise((ok) => setTimeout(ok, 2500, guardado))]).then((r) => (r.ok ? r : guardado)).catch(() => guardado);
  })());
});
