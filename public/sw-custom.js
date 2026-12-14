// Background Service Worker notification handling for Comfort Property Listings
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = data.actionUrl || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && 'focus' in client) {
          client.postMessage({ type: 'NOTIFICATION_CLICKED', actionUrl: targetUrl });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  try {
    const payload = event.data.json();
    if (self.navigator && 'setAppBadge' in self.navigator) {
      const badgeVal = typeof payload.badgeCount === 'number' && payload.badgeCount > 0 ? payload.badgeCount : 1;
      self.navigator.setAppBadge(badgeVal).catch(() => {});
    }
    const title = payload.title || 'Comfort Property Listings Alert';
    const options = {
      body: payload.message || payload.body || 'New alert for you on Comfort Property Listings.',
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      vibrate: payload.silent ? [] : [300, 150, 300, 150, 450],
      requireInteraction: payload.wakeDevice !== false,
      tag: payload.id || 'comfort-notif',
      renotify: true,
      data: { actionUrl: payload.actionUrl || '/' },
    };
    event.waitUntil(self.registration.showNotification(title, options));
  } catch (err) {
    console.error('Error handling push event in SW:', err);
  }
});
