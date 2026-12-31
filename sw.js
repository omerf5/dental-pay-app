self.addEventListener('push', e => {
  const m = e.data ? e.data.json() : {};
  for (const k of ['title', 'body']) if (m[k]) m[k] = m[k].replace(/✅/g, '').trim();
  e.waitUntil(self.registration.showNotification(m.title || 'إشعار جديد', {
    body: m.body, icon: 'icon-192.png', dir: 'rtl', lang: 'ar', data: m.url || 'index.html', tag: m.tag, renotify: !!m.tag
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.openWindow(new URL(e.notification.data, self.registration.scope).href));
});
