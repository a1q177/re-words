// The build prepends a version and an asset path → byte size map.
const scope = self.registration.scope
const cachePrefix = 'ci-ye-shell:' + scope + ':'
const cacheName = cachePrefix + version
const audioCacheName = 'ci-ye-audio-v1'
const audioHosts = new Set(['fanyi.baidu.com', 'dict.youdao.com'])
// Cross-origin opaque responses can consume megabytes of padded quota each.
const audioLimit = 24
const assets = Object.keys(sizes)
const urlFor = path => new URL(path, scope).href
const shell = new Map(assets.map(path=>[new URL(path,scope).pathname,path]))
const core = assets.filter(path=>/\.(html|css|js)$/.test(path) && !path.startsWith('assets/jsQR-'))
const volumes = {
  '精读词汇':['college'], 'B 版教材':['textbookB'],
  '四级':['cet4','cetExamples','cetHints'], '六级':['cet6','cetExamples','cetHints']
}
async function inspect(cache) {
  const keys = new Set((await cache.keys()).map(request=>request.url))
  const present = assets.filter(path=>keys.has(urlFor(path)))
  const missing = assets.filter(path=>!keys.has(urlFor(path)))
  const books = Object.entries(volumes).map(([title,parts])=>({
    title, ready:parts.every(name=>present.some(path=>path.startsWith('assets/'+name+'-') && path.endsWith('.json')))
  }))
  return { books, core:core.every(path=>keys.has(urlFor(path))), missing:missing.length,
    bytes:present.reduce((n,path)=>n+sizes[path],0) }
}

async function store(cache,path) {
  const controller = new AbortController()
  const timeout = setTimeout(()=>controller.abort(),12000)
  try {
    const response = await fetch(urlFor(path),{signal:controller.signal})
    if (response.ok) await cache.put(urlFor(path), response)
  } finally { clearTimeout(timeout) }
}
// Share one retry between tabs. A failed textbook can be retried independently.
let pending
function fill(cache) {
  if (!pending) pending = cache.keys().then(async requests=>{
    const known = new Set(requests.map(request=>request.url))
    await Promise.allSettled(assets.filter(path=>!known.has(urlFor(path))).map(path=>store(cache,path)))
  }).finally(()=>{pending=undefined})
  return pending
}
self.addEventListener('install', event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(
    core.map(path=>new Request(urlFor(path),{cache:'reload'})))))
})
self.addEventListener('activate', event=>{
  event.waitUntil((async()=>{
    const cache = await caches.open(cacheName)
    // Reuse unchanged, fingerprinted dictionaries even if the update activates offline.
    const old = (await caches.keys()).filter(key=>key.startsWith(cachePrefix) && key!==cacheName)
    if (old.length) {
      const previous = await Promise.all(old.map(key=>caches.open(key)))
      await Promise.allSettled(assets.filter(path=>path.startsWith('assets/') && !core.includes(path)).map(async path=>{
        for (const source of previous) {
          const copy = await source.match(urlFor(path))
          if (copy) return cache.put(urlFor(path),copy)
        }
      }))
      await Promise.all(old.map(key=>caches.delete(key)))
    }
    await self.clients.claim()
  })())
})
self.addEventListener('message', event=>{
  if (event.data==='offline-warm') {
    event.waitUntil(caches.open(cacheName).then(fill))
    return
  }
  if (!['offline-check','offline-retry'].includes(event.data) || !event.ports[0]) return
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName)
    if (event.data==='offline-retry' || pending) await fill(cache)
    event.ports[0].postMessage(await inspect(cache))
  })().catch(()=>event.ports[0].postMessage(null)))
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
  if (event.request.mode === 'navigate' && (!asset || asset === 'index.html')) {
    // Keep the HTML paired with this worker's chunks while another version waits.
    event.respondWith(caches.open(cacheName).then(cache=>cache.match(urlFor('index.html')))
      .then(hit=>hit || fetch(event.request)))
  } else if (asset) {
    event.respondWith((async()=>{
      const cache = await caches.open(cacheName)
      const hit = await cache.match(urlFor(asset))
      if (hit) return hit
      const response = await fetch(event.request)
      if (response.ok) await cache.put(urlFor(asset),response.clone()).catch(()=>{})
      return response
    })())
  }
})
