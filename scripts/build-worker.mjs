import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'

const output = new URL('../dist/', import.meta.url)
// Use root-relative paths inside this directory with POSIX separators, even on Windows.
const relativeAssets = (await readdir(output, { recursive: true }))
  .filter((name) => /\.(html|js|css|svg|ico|png|webmanifest|json|txt)$/i.test(name) && name !== 'sw.js')
  .map((name) => name.replaceAll('\\', '/')).sort()
if (!relativeAssets.includes('index.html')) throw new Error('Build output is missing index.html')
const hash = createHash('sha256')
for (const asset of relativeAssets) hash.update(await readFile(new URL(asset, output)))
const version = hash.digest('hex').slice(0, 14)
const worker = `
const scope = self.registration.scope
const cachePrefix = 'ci-ye-shell:' + scope + ':'
const cacheName = cachePrefix + '${version}'
const audioCacheName = 'ci-ye-audio-v1'
const audioHosts = new Set(['fanyi.baidu.com', 'dict.youdao.com'])
// Opaque cross-origin responses are padded to ~7MB each against browser quota,
// so this is a small rolling offline set even though the MP3 bytes are tiny.
const audioLimit = 24
const shell = new Map(${JSON.stringify(relativeAssets)}.map((asset) => [new URL(asset, scope).pathname, new URL(asset, scope).href]))
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll([...shell.values()])))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName).map((key) => caches.delete(key))
  )).then(() => self.clients.claim()))
})
function cachedAudio(request, cache) {
  return cache.match(request.url, { ignoreVary: true }).then((hit) => hit || fetch(request).then((response) => {
    if (response.type !== 'opaque' && !response.ok) return response
    const copy = response.clone()
    return cache.put(request.url, copy).then(() => cache.keys()).then((keys) => {
      const excess = keys.length - audioLimit
      return excess > 0 ? Promise.all(keys.slice(0, excess).map((key) => cache.delete(key))) : undefined
    }).catch(() => undefined).then(() => response)
  }))
}
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  let requested
  try { requested = new URL(event.request.url) } catch { return }
  if (audioHosts.has(requested.hostname)) {
    // Range requests cannot be stored as partial entries. Cached full clips can be
    // replayed for them; uncached ones go straight to the media element.
    if (event.request.headers.has('range')) {
      event.respondWith(caches.open(audioCacheName).then((cache) => cache.match(event.request.url, { ignoreVary: true })).then((hit) => hit || fetch(event.request)))
    } else {
      event.respondWith(caches.open(audioCacheName).then((cache) => cachedAudio(event.request, cache)))
    }
    return
  }
  if (!event.request.url.startsWith(scope)) return
  const asset = shell.get(requested.pathname)
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.open(cacheName).then((cache) => cache.match(new URL('index.html', scope)))))
  } else if (asset) {
    event.respondWith(caches.open(cacheName).then((cache) => cache.match(asset)).then((response) => response || fetch(event.request)))
  }
})
`
await writeFile(new URL('sw.js', output), worker)
