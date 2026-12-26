export type PronunciationSource = { url: string; referrerPolicy?: 'no-referrer' }

// Online voices are only requested after the learner taps a speaker button.
// Personal single-file editions keep using their embedded audio before this list.
export function pronunciationSources(text: string): PronunciationSource[] {
  const spoken = text.replace(/\s+/g, ' ').trim()
  if (!spoken || spoken.length > 220) return []
  const encoded = encodeURIComponent(spoken)
  const youdao = `https://dict.youdao.com/dictvoice?audio=${encoded}&type=2`
  // Baidu's endpoint rejects a third-party Referer header, so playback must omit it.
  const baidu = { url: `https://fanyi.baidu.com/gettts?lan=en&text=${encoded}&spd=3&source=web`, referrerPolicy: 'no-referrer' as const }
  // Baidu answers in ~0.2s here and returns Cache-Control: max-age=3600, and is
  // the voice used for example sentences. Youdao's dictionary endpoint is only
  // a backup for single words: it answers 500 for full sentences, so retrying it
  // there would only add a pointless wait before the local-voice fallback.
  return spoken.includes(' ') ? [baidu] : [baidu, { url: youdao }]
}
