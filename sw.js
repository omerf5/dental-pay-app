self.addEventListener('push', e => {
  const m = e.data ? e.data.json() : {};
  for (const k of ['title', 'body']) if (m[k]) m[k] = m[k].replace(/✅/g, '').trim();
  e.waitUntil(self.registration.showNotification(m.title || 'إشعار جديد', {
    body: m.body,
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    dir: 'rtl',
    lang: 'ar',
    data: m.url || 'index.html',
    tag: m.tag,
    renotify: !!m.tag
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const targetUrl = new URL(e.notification.data || 'index.html', self.registration.scope).href;
  e.waitUntil((async () => {
    const allClients = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of allClients) {
      if (client.url.startsWith(self.registration.scope) && 'focus' in client) {
        await client.focus();
        if ('navigate' in client && client.url !== targetUrl) {
          await client.navigate(targetUrl);
        }
        return;
      }
    }
    if (clients.openWindow) return clients.openWindow(targetUrl);
  })());
});
