// Runs on the phone in the background, also while the app is closed. It shows notifications, and a message when the app
// is opened without internet.
// The text comes from worker/notifications.ts, so there is no Danish text here.

/** Made by src/offlinePage.ts. Cloudflare leaves out .html in the address. */
const offlinePage = '/offline'

/** Without a connection it is saved the next time. Notifications must work either way. */
const saveOfflinePage = async () => {
  try {
    await (await caches.open('offline')).add(new Request(offlinePage, { cache: 'reload' }))
  } catch {}
}

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(saveOfflinePage())
})

// NEVER save the app itself here. It must always come from the server, or phones would keep an old version after a
// release, or after going back to the previous one.
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return
  event.respondWith(openPage(event))
})

async function openPage(event) {
  try {
    const answer = await fetch(event.request)
    // Also here, so that new wording reaches phones that already have this file.
    event.waitUntil(saveOfflinePage())
    return answer
  } catch {
    return (await caches.match(offlinePage)) ?? Response.error()
  }
}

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
