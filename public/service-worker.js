// Runs on the phone in the background, also while the app is closed. It only shows notifications.
// The text comes from worker/notifications.ts, so there is no Danish text here.

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('push', (event) => {
  const { title, body, open, tag } = event.data.json()
  // iPhones stop the notifications of an app that receives one without showing it. So always show it.
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      lang: 'da',
      icon: '/icon-live-192.png',
      badge: '/badge.png',
      data: { open },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(show(event.notification.data.open))
})

/** Opens the app at this address. If it is already open, it is told where to go (src/useNotificationTaps.ts). */
async function show(address) {
  const [app] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  if (!app) return self.clients.openWindow(address)
  app.postMessage({ open: address })
  await app.focus()
}
