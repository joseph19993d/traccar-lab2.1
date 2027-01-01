/* Service Worker mínimo y seguro para instalación PWA y notificaciones en vivo */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

/* Passthrough de red para no cachear respuestas viejas de API o index.html */
self.addEventListener('fetch', () => {
  // Dejar que el navegador resuelva normalmente la red (evita caché obsoleto tras auto-deploys)
});

/* Abrir o enfocar la app al tocar una notificación del sistema */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('/');
      }
      return undefined;
    })
  );
});
