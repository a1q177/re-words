import { pronunciationSources, type PronunciationSource } from './pronunciation.ts'

// Cross-origin dictionary clips have no CORS headers, so they are stored as
// opaque responses in Cache Storage and read back through the service worker.
// The cache is separate from the versioned application-shell cache and survives upgrades.
export const AUDIO_CACHE = 'ci-ye-audio-v1'
// Chrome/Safari count each opaque response as roughly 7 MB against the origin
// quota even though the MP3 is only ~15 KB. Keep a small rolling offline set
// (about 20–30 recently heard clips) instead of exhausting the whole quota.
export const AUDIO_CACHE_LIMIT = 24
const storing = new Map<string, Promise<boolean>>()

function withReferrerPolicy(audio: HTMLAudioElement, policy?: string) {
  try {
    const value = policy ?? 'strict-origin-when-cross-origin'
    ;(audio as HTMLAudioElement & { referrerPolicy?: string }).referrerPolicy = value
    audio.setAttribute('referrerpolicy', value)
  } catch { /* The cached-request path below does not depend on the audio attribute. */ }
}

export async function isAudioCached(url: string): Promise<boolean> {
  if (typeof caches === 'undefined' || typeof window === 'undefined' || !window.isSecureContext) return false
  try { return Boolean(await (await caches.open(AUDIO_CACHE)).match(url)) } catch { return false }
}

// Baidu rejects requests carrying a third-party Referer with an empty 200 reply,
// and some mobile browsers do not apply referrerPolicy to a media element. The
// Request created by fetch(no-referrer) is reliable, so every remote clip first
// goes through that request into Cache Storage; the audio element then plays
// the cached response through the service worker.
async function persistSource(source: PronunciationSource): Promise<boolean> {
  if (typeof caches === 'undefined' || typeof window === 'undefined' || !window.isSecureContext) return false
  try {
    const opened = await caches.open(AUDIO_CACHE)
    if (await opened.match(source.url)) return true
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false
    const running = storing.get(source.url)
    if (running) return running
    const pending = (async () => {
      try {
        const response = await fetch(source.url, {
          mode: 'no-cors', referrerPolicy: source.referrerPolicy ?? 'strict-origin-when-cross-origin',
        })
        if (response.type !== 'opaque' && !response.ok) return false
        const cache = await caches.open(AUDIO_CACHE)
        if (!(await cache.match(source.url))) await cache.put(source.url, response)
        const keys = await cache.keys()
        for (let i = 0; i < keys.length - AUDIO_CACHE_LIMIT; i++) await cache.delete(keys[i])
        return true
      } catch { return false }
      finally { storing.delete(source.url) }
    })()
    storing.set(source.url, pending)
    return pending
  } catch { return false }
}

// The window may not yet be controlled on the very first visit. Give the
// just-installed worker a brief chance to claim it before choosing the direct
// (referrer-policy-dependent) fallback.
async function cacheRouteReady(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false
  if (navigator.serviceWorker.controller) return true
  try {
    const ready = await Promise.race([
      navigator.serviceWorker.ready.then(() => true),
      new Promise<boolean>(resolve => setTimeout(() => resolve(false), 1500)),
    ])
    if (!ready) return false
    if (navigator.serviceWorker.controller) return true
    return await new Promise<boolean>(resolve => {
      const changed = () => done(true)
      const timer = setTimeout(() => done(Boolean(navigator.serviceWorker.controller)), 1000)
      const done = (value: boolean) => {
        clearTimeout(timer)
        navigator.serviceWorker.removeEventListener('controllerchange', changed)
        resolve(value)
      }
      navigator.serviceWorker.addEventListener('controllerchange', changed, { once: true })
    })
  } catch { return false }
}

function freshAudio(source: PronunciationSource) {
  const audio = new Audio()
  audio.preload = 'auto'
  withReferrerPolicy(audio, source.referrerPolicy)
  audio.src = source.url
  audio.load()
  return audio
}

/**
 * Resolve to an audio element whose URL can be played now. When persistent
 * caching is available we wait for the no-referrer fetch (the correct mobile
 * path for Baidu); direct media requests remain only a best-effort fallback.
 */
export async function acquireAudio(source: PronunciationSource): Promise<HTMLAudioElement | null> {
  const persistent = typeof caches !== 'undefined' && typeof window !== 'undefined' && window.isSecureContext
  if (persistent) {
    const prepared = await persistSource(source)
    if (prepared && await cacheRouteReady()) return freshAudio(source)
  }
  if (typeof navigator === 'undefined' || navigator.onLine !== false) return freshAudio(source)
  return null
}

// Called when a word appears (or is about to appear). Filling the cache through
// the no-referrer request is also the mobile-safe preload; decoding is started
// only after tapping so page load does not create many idle media elements.
export function prewarmPronunciation(text: string) {
  const source = pronunciationSources(text)[0]
  if (source) void persistSource(source)
}

export function prefetchPronunciations(texts: Iterable<string>) {
  const seen = new Set<string>()
  for (const text of texts) {
    const spoken = text.replace(/\s+/g, ' ').trim()
    if (!spoken || seen.has(spoken)) continue
    seen.add(spoken)
    prewarmPronunciation(text)
  }
}

export function rememberPronunciationSource(source: PronunciationSource) {
  void persistSource(source)
}

// A media error can mean the opaque cache entry itself is bad (for example an
// upstream 500 hidden inside no-cors). Drop that entry so a retry fetches fresh.
export function forgetAudio(url: string, audio?: HTMLAudioElement) {
  if (audio) {
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  }
  if (typeof caches !== 'undefined' && typeof window !== 'undefined' && window.isSecureContext) {
    void caches.open(AUDIO_CACHE).then(cache => cache.delete(url)).catch(() => {})
  }
}
