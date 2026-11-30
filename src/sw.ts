/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { CacheFirst, NetworkFirst } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'

declare const self: ServiceWorkerGlobalScope

// App shell, fonts, pdf.js decoders: available offline after the first visit.
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')))

// pdf.js data files that are not precached (CMaps for Asian fonts, fallbacks).
registerRoute(
  ({ url }) => url.origin === self.location.origin && url.pathname.includes('/pdfjs/'),
  new CacheFirst({ cacheName: 'pdfjs-data', plugins: [new ExpirationPlugin({ maxEntries: 300 })] }),
)

// Trombone sound samples for playing back tunes (abcjs soundfont).
registerRoute(
  ({ url }) => url.origin === 'https://paulrosen.github.io' && url.pathname.startsWith('/midi-js-soundfonts/'),
  new CacheFirst({
    cacheName: 'soundfont',
    plugins: [new ExpirationPlugin({ maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 365 })],
  }),
)

// Tunes looked at before stay available offline.
registerRoute(
  ({ url }) => url.origin === 'https://thesession.org' && url.searchParams.get('format') === 'json',
  new NetworkFirst({
    cacheName: 'thesession',
    networkTimeoutSeconds: 6,
    plugins: [new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 60 })],
  }),
)

// Files shared to the app (Web Share Target, e.g. "Share → trve notes" on Android).
const SHARE_CACHE = 'trve-shared-files'

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'POST' || !url.pathname.endsWith('/share-target')) return
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData()
        const files = form.getAll('files').filter((f): f is File => f instanceof File)
        const cache = await caches.open(SHARE_CACHE)
        await Promise.all(
          files.map((file, i) =>
            cache.put(
              new Request(`${self.registration.scope}__shared__/${Date.now()}-${i}`),
              new Response(file, {
                headers: {
                  'content-type': file.type || 'application/octet-stream',
                  'x-file-name': encodeURIComponent(file.name || `Datei ${i + 1}`),
                },
              }),
            ),
          ),
        )
      } catch (err) {
        console.error('Share target failed', err)
      }
      return Response.redirect(`${self.registration.scope}#/import-shared`, 303)
    })(),
  )
})

self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting()
})
