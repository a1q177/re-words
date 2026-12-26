import test from 'node:test'
import assert from 'node:assert/strict'
import { pronunciationSources } from '../src/pronunciation.ts'

test('remote clips are fetched without a Referer before an audio element is created', async () => {
  const g = globalThis as any
  const saved = Object.fromEntries(['caches','window','navigator','Audio','fetch'].map(key => [key, Object.getOwnPropertyDescriptor(g, key)]))
  const restore = (key: string) => {
    const descriptor = saved[key]
    if (descriptor) Object.defineProperty(g, key, descriptor)
    else delete g[key]
  }
  try {
    const stores = new Map<string, Map<string, any>>()
    g.caches = { open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map())
      const store = stores.get(name)!
      return {
        match: async (url: string) => store.get(url),
        put: async (url: string, response: any) => { store.set(url, response) },
        keys: async () => [...store.keys()].map(url => ({ url })),
        delete: async (url: string) => store.delete(url),
      }
    } }
    g.window = { isSecureContext: true }
    Object.defineProperty(g, 'navigator', { configurable: true, writable: true, value: {
      onLine: true,
      serviceWorker: { controller: {}, ready: Promise.resolve({}), addEventListener() {}, removeEventListener() {} },
    } })
    const created: any[] = []
    class FakeAudio {
      preload = ''; src = ''; paused = true; attrs: Record<string, string> = {}
      constructor() { created.push(this) }
      setAttribute(name: string, value: string) { this.attrs[name] = value }
      removeAttribute(name: string) { if (name === 'src') this.src = '' }
      load() {}
      pause() { this.paused = true }
    }
    g.Audio = FakeAudio
    const fetched: { url: string; init: any }[] = []
    g.fetch = async (url: string, init: any) => {
      fetched.push({ url, init })
      return { type: 'opaque', ok: false, status: 0 }
    }
    const mod = await import('../src/audioCache.ts')
    const wait = () => new Promise(resolve => setTimeout(resolve, 0))
    const word = pronunciationSources('adapt')[0]
    const sentence = pronunciationSources('We do aerobics on Fridays.')[0]

    // Prewarm fills Cache Storage through fetch(no-referrer); it must not make a
    // fragile media-element request or duplicate work for the same word.
    mod.prefetchPronunciations(['adapt', 'adapt'])
    await wait()
    assert.equal(created.length, 0, 'prefetch no longer creates media elements that can fail by Referer')
    assert.equal(fetched.length, 1)
    assert.equal(fetched[0].url, word.url)
    assert.equal(fetched[0].init.mode, 'no-cors')
    assert.equal(fetched[0].init.referrerPolicy, 'no-referrer')
    assert.equal(await mod.isAudioCached(word.url), true)

    // A tap waits for that cache preparation, then creates the element from the
    // cached URL. No additional network fetch is necessary.
    const audio = await mod.acquireAudio(word)
    assert.ok(audio instanceof FakeAudio)
    assert.equal(audio?.src, word.url)
    assert.equal(fetched.length, 1)
    mod.rememberPronunciationSource(word)
    await wait()
    assert.equal(fetched.length, 1)

    // Full sentences use Baidu only and follow the same cache-before-audio path.
    assert.equal(sentence.referrerPolicy, 'no-referrer')
    assert.equal(pronunciationSources('We do aerobics on Fridays.').length, 1)
    const sentenceAudio = await mod.acquireAudio(sentence)
    assert.ok(sentenceAudio instanceof FakeAudio)
    assert.equal(fetched.at(-1)?.url, sentence.url)
    assert.equal(fetched.at(-1)?.init.mode, 'no-cors')
    assert.equal(fetched.at(-1)?.init.referrerPolicy, 'no-referrer')

    // Offline can replay an already cached example without fetching; uncached
    // offline clips resolve to null so the caller can fall back immediately.
    g.navigator.onLine = false
    const offlineHits = fetched.length
    const replay = await mod.acquireAudio(sentence)
    assert.ok(replay instanceof FakeAudio)
    assert.equal(fetched.length, offlineHits)
    const absent = pronunciationSources('not-cached-offline')[0]
    assert.equal(await mod.acquireAudio(absent), null)
    assert.equal(fetched.length, offlineHits)

    // Existing cache storage remains readable after a failed clip is evicted.
    await mod.forgetAudio(sentence.url, sentenceAudio)
    await wait()
    assert.equal(await mod.isAudioCached(sentence.url), false)
    assert.equal(audio?.src, word.url)
  } finally {
    for (const key of ['caches', 'window', 'navigator', 'Audio', 'fetch']) restore(key)
  }
})
