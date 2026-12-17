import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'

const output = new URL('../dist/', import.meta.url)
// Use root-relative paths inside this directory with POSIX separators, even on Windows.
const relativeAssets = (await readdir(output, { recursive: true }))
  .filter((name) => /\.(html|js|css|svg|png|webmanifest|json)$/i.test(name) && name !== 'sw.js')
  .map((name) => name.replaceAll('\\', '/')).sort()
if (!relativeAssets.includes('index.html')) throw new Error('Build output is missing index.html')
const hash = createHash('sha256')
for (const asset of relativeAssets) hash.update(await readFile(new URL(asset, output)))
const version = hash.digest('hex').slice(0, 14)
const worker = `
const scope = self.registration.scope
const cachePrefix = 'ci-ye-shell:' + scope + ':'
const cacheName = cachePrefix + '${version}'
const shell = new Map(${JSON.stringify(relativeAssets)}.map((asset) => [new URL(asset, scope).pathname, new URL(asset, scope).href]))
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll([...shell.values()])))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName).map((key) => caches.delete(key))
  )).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(scope)) return
  const asset = shell.get(new URL(event.request.url).pathname)
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.open(cacheName).then((cache) => cache.match(new URL('index.html', scope)))))
  } else if (asset) {
    event.respondWith(caches.open(cacheName).then((cache) => cache.match(asset)).then((response) => response || fetch(event.request)))
  }
})
`
await writeFile(new URL('sw.js', output), worker)
