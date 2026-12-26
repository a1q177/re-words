import { pronunciationSources, type PronunciationSource } from './pronunciation.ts'

// Cross-origin dictionary clips have no CORS headers, so they are stored as opaque
// responses in Cache Storage and read back through the service worker. The cache is
// separate from the versioned application-shell cache and survives upgrades.
export const AUDIO_CACHE = 'ci-ye-audio-v1'
// Chrome/Safari count each opaque response as roughly 7 MB against the origin
// quota even though the MP3 is only ~15 KB. Keep a small rolling offline set
// (about 20–30 recently seen words) instead of exhausting the whole quota.
export const AUDIO_CACHE_LIMIT = 24
const WARM_LIMIT = 24
const warmAudio = new Map<string, HTMLAudioElement>()
const storing = new Map<string, Promise<boolean>>()

function withReferrerPolicy(audio: HTMLAudioElement, policy?: string) {
  try {
    const value = policy ?? 'strict-origin-when-cross-origin'
    ;(audio as HTMLAudioElement & { referrerPolicy?: string }).referrerPolicy = value
    audio.setAttribute('referrerpolicy', value)
  } catch { /* Older browsers use their default policy. */ }
}

export function acquireAudio(url: string, referrerPolicy?: string) {
  let audio = warmAudio.get(url)
  if (audio) { warmAudio.delete(url); warmAudio.set(url, audio); return audio }
  audio = new Audio()
  audio.preload = 'auto'
  withReferrerPolicy(audio, referrerPolicy)
  audio.src = url
  audio.load()
  warmAudio.set(url, audio)
  for (const [key, item] of warmAudio) {
    if (warmAudio.size <= WARM_LIMIT) break
    if (!item.paused) continue
    warmAudio.delete(key)
    item.removeAttribute('src')
    item.load()
  }
  return audio
}

function persistentAudio() {
  return typeof caches !== 'undefined' && typeof window !== 'undefined' && window.isSecureContext
}

async function trimAudioCache(cache: Cache) {
  const keys = await cache.keys()
  for (let i = 0; i < keys.length - AUDIO_CACHE_LIMIT; i++) await cache.delete(keys[i])
}

async function persistSource(source: PronunciationSource) {
  if (!persistentAudio() || (typeof navigator !== 'undefined' && navigator.onLine === false)) return false
  try {
    const opened = await caches.open(AUDIO_CACHE)
    if (await opened.match(source.url)) return true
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
        await trimAudioCache(cache)
        return true
      } catch { return false }
      finally { storing.delete(source.url) }
    })()
    storing.set(source.url, pending)
    return pending
  } catch { return false }
}

export async function isAudioCached(url: string): Promise<boolean> {
  if (!persistentAudio()) return false
  try { return Boolean(await (await caches.open(AUDIO_CACHE)).match(url)) } catch { return false }
}

// Called when a word appears (or is about to appear). It warms the playable Audio
// element immediately and writes the same clip to persistent Cache Storage in the
// background so a later visit can play it offline or without waiting again.
export function prewarmPronunciation(text: string) {
  const source = pronunciationSources(text)[0]
  if (!source) return
  acquireAudio(source.url, source.referrerPolicy)
  void persistSource(source)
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

export function forgetAudio(url: string, audio: HTMLAudioElement) {
  if (warmAudio.get(url) === audio) warmAudio.delete(url)
  audio.removeAttribute('src')
  audio.load()
  if (persistentAudio()) void caches.open(AUDIO_CACHE).then(cache => cache.delete(url)).catch(() => {})
}
