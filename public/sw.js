self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SHOW_NOTIFICATION') {
    self.registration.showNotification(event.data.title || 'INBLOOM', {
      body: event.data.body || 'Новая заявка',
      icon: '/icon-512.png',
      badge: '/favicon-32x32.png',
      tag: 'inbloom-booking',
      renotify: true
    });
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow('/bloom-room-20'));
});
