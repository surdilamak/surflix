/**
 * Surflix service worker — Web Push receiver.
 *
 * Server kirim push payload (JSON: { title, body, url?, tag? }) via /api/push.
 * Service worker terima 'push' event, panggil showNotification.
 * 'notificationclick' navigate ke URL (default /requests).
 * When a Surflix tab is focused, the page is asked first and shows an in-tab toast instead (see push handler).
 */

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: 'Surflix', body: event.data ? event.data.text() : '' };
  }

  const title = payload.title || 'Surflix';
  const options = {
    body: payload.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: payload.tag || 'surflix-status',
    data: { url: payload.url || '/requests' },
    renotify: true,
  };

  // A focused Surflix tab shows its own toast + chime (components/notify-bell.tsx) instead of a duplicate
  // OS notification. The page answers `handled: true` only after it actually showed something; no answer
  // within 3 s (no bell, signed out, old page) means the OS notification is shown as before.
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((list) => {
        const focused = list.filter((c) => c.focused && c.visibilityState === 'visible');
        return Promise.all(focused.map((c) => askPage(c, { type: 'surflix:push', url: options.data.url, tag: options.tag })));
      })
      .then((answers) => {
        if (answers.some(Boolean)) return;
        return self.registration.showNotification(title, options);
      })
      .catch(() => self.registration.showNotification(title, options))
  );
});

function askPage(client, data) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(false), 3000);
    channel.port1.onmessage = (e) => {
      clearTimeout(timer);
      resolve(!!(e.data && e.data.handled));
    };
    try {
      client.postMessage(data, [channel.port2]);
    } catch {
      clearTimeout(timer);
      resolve(false);
    }
  });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/requests';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Kalau udah ada window Surflix yang kebuka, fokus ke situ + navigate
      for (const client of clientList) {
        try {
          const url = new URL(client.url);
          if (url.origin === self.location.origin && 'focus' in client) {
            client.focus();
            if ('navigate' in client) {
              return client.navigate(target);
            }
            return;
          }
        } catch {}
      }
      // Belum ada window, buka baru
      if (self.clients.openWindow) {
        return self.clients.openWindow(target);
      }
    })
  );
});
