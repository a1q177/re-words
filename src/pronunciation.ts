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
  // Baidu answers in ~0.2s here and returns Cache-Control: max-age=3600; Youdao's
  // dictionary voice often needs ~2.4s before the first byte, so it is the backup.
  // Both cover full sentences, which are used for example-sentence playback.
  return [baidu, { url: youdao }]
}
