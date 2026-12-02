/* 智物精管·视忆 PWA 通知点击处理 */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (event) { event.waitUntil(self.clients.claim()); });
self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var target = new URL('./index.html#expiry', self.registration.scope).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
    for (var i = 0; i < clients.length; i++) {
      if ('focus' in clients[i]) {
        clients[i].navigate(target);
        return clients[i].focus();
      }
    }
    return self.clients.openWindow(target);
  }));
});