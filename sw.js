// Retirar el caché del prototipo. Nunca guardar cotizaciones ni servir datos sin conexión.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await caches.delete('pipsforever-neon-v1');
    await self.clients.claim();
    await self.registration.unregister();
  })());
});
