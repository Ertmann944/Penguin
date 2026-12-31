// Offline worker. It only ever touches app files and map tiles.
// Trip data and tickets live in IndexedDB, which this file never opens.
const VERSION = "d87d6bf52365"
const FILES = ["./apple-touch-icon.png","./assets/MapCanvas-Bp8PX4d-.css","./assets/MapCanvas-YPpCaeTQ.js","./assets/barlow-condensed-latin-500-normal-DLARx6nb.woff2","./assets/barlow-condensed-latin-700-normal-BiX1y-Li.woff2","./assets/full-kgfja8ii.js","./assets/index-CRKqbPwH.css","./assets/index-DU-HnoGO.js","./assets/josefin-sans-latin-wght-normal-BxkcKb3K.woff2","./assets/lobster-two-latin-700-normal-CWjW0fVI.woff2","./assets/maplibre-gl-worker-nLUNR9hF.js","./assets/outfit-latin-wght-normal-DvKvCyLK.woff2","./assets/pdf-Dtn7RWci.js","./assets/pdf.worker.min-B5Yc7dP4.mjs","./assets/rubik-latin-ext-wght-normal-CdgcdyM0.woff2","./assets/rubik-latin-wght-normal-BGr5iPY7.woff2","./assets/space-mono-latin-400-normal-DbPo8vEW.woff2","./assets/space-mono-latin-700-normal-FE94wTUT.woff2","./assets/zxing_full-Dqvh9ZaH.wasm","./events/boat.jpg","./events/bus.jpg","./events/drinks.jpg","./events/event.jpg","./events/flight.jpg","./events/food.jpg","./events/free.jpg","./events/hotel.jpg","./events/museum.jpg","./events/shopping.jpg","./events/show.jpg","./events/sight.jpg","./events/tour.jpg","./events/train.jpg","./events/transfer.jpg","./icon-192.png","./icon-512.png","./icon-maskable.png","./index.html","./logo.png","./looks/bill.jpg","./looks/rail.jpg","./looks/tin.jpg","./manifest.webmanifest","./pdfjs/standard_fonts/FoxitDingbats.pfb","./pdfjs/standard_fonts/FoxitFixed.pfb","./pdfjs/standard_fonts/FoxitFixedBold.pfb","./pdfjs/standard_fonts/FoxitFixedBoldItalic.pfb","./pdfjs/standard_fonts/FoxitFixedItalic.pfb","./pdfjs/standard_fonts/FoxitSerif.pfb","./pdfjs/standard_fonts/FoxitSerifBold.pfb","./pdfjs/standard_fonts/FoxitSerifBoldItalic.pfb","./pdfjs/standard_fonts/FoxitSerifItalic.pfb","./pdfjs/standard_fonts/FoxitSymbol.pfb","./pdfjs/standard_fonts/LiberationSans-Bold.ttf","./pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf","./pdfjs/standard_fonts/LiberationSans-Italic.ttf","./pdfjs/standard_fonts/LiberationSans-Regular.ttf","./pdfjs/wasm/jbig2.wasm","./pdfjs/wasm/openjpeg.wasm","./pdfjs/wasm/qcms_bg.wasm","./penguin.png"]
const APP_CACHE = `app-${VERSION}`
const TILE_CACHE = 'map-viewed'
const TILE_HOSTS = ['tiles.openfreemap.org', 'api.maptiler.com']
const MAX_TILES = 800
/** With a weak signal, a saved copy is better than waiting. */
const PATIENCE = 6000

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' })))),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('app-') && key !== APP_CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'activate-update') self.skipWaiting()
})

// Tapping a “time to leave” message brings the app forward.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((open) => (open[0] ? open[0].focus() : self.clients.openWindow('./#today'))),
  )
})

async function trimTiles(cache) {
  const keys = await cache.keys()
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_TILES)).map((key) => cache.delete(key)))
}

// Keeps only map pieces the person actually looked at. Nothing is downloaded in advance.
async function viewedMap(event) {
  const cache = await caches.open(TILE_CACHE)
  const saved = await cache.match(event.request)
  const isTile = /\.(pbf|png|webp|jpg)$/.test(new URL(event.request.url).pathname)
  if (saved && isTile) return saved
  const stop = new AbortController()
  const timer = saved && setTimeout(() => stop.abort(), PATIENCE)
  try {
    const response = await fetch(event.request, { signal: stop.signal })
    clearTimeout(timer)
    if (response.ok) {
      event.waitUntil(cache.put(event.request, response.clone()).then(() => trimTiles(cache)).catch(() => undefined))
    }
    return response
  } catch (error) {
    if (saved) return saved
    throw error
  }
}

async function appFile(request) {
  const cache = await caches.open(APP_CACHE)
  const key = request.mode === 'navigate' ? './index.html' : request
  const saved = await cache.match(key, { ignoreSearch: true })
  return saved ?? fetch(request)
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (TILE_HOSTS.includes(url.hostname)) event.respondWith(viewedMap(event))
  else if (url.origin === self.location.origin) event.respondWith(appFile(request))
})
