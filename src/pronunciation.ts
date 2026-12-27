export type PronunciationSource = { url: string; referrerPolicy?: 'no-referrer' }

// Keep textbook notation on the card, but read the phrase as it would be spoken.
function spokenText(text: string) {
  return text.trim()
    .replace(/\bsb\b\.?/g, 'somebody').replace(/\bsth\b\.?/g, 'something')
    .replace(/\b(somebody|something)\/\s*(?=somebody|something)/g, '$1 or ')
    .replace(/\b(get|be|become|train|great)\/(stay|become|be|bus|good)\b/g, '$1 or $2')
    .replace('answer the/a phone', 'answer the phone').replace('come up (to)', 'come up to')
    .replace(/\bFrancis I\b/g, 'Francis the First')
    .replace(/\b(UPS|PDA|AOL|AI|PR|US)\b/g, letters => letters.split('').join(' '))
    .replace(/…|\.\.\./g, ' ').replace(/\s+/g, ' ').trim()
}

// Sources are shared by on-demand playback and the small rolling prefetch cache.
// Embedded audio and local-only mode bypass this list.
export function pronunciationSources(text: string): PronunciationSource[] {
  const spoken = spokenText(text)
  if (!spoken || spoken.length > 220) return []
  const encoded = encodeURIComponent(spoken)
  const youdao = `https://dict.youdao.com/dictvoice?audio=${encoded}&type=2`
  // Baidu's endpoint rejects a third-party Referer header, so playback must omit it.
  const baidu = { url: `https://fanyi.baidu.com/gettts?lan=en&text=${encoded}&spd=3&source=web`, referrerPolicy: 'no-referrer' as const }
  // Baidu answers in ~0.2s here and returns Cache-Control: max-age=3600, and is
  // the voice used for example sentences. Youdao's dictionary endpoint is only
  // a backup for single words: it answers 500 for full sentences, so retrying it
  // there would only add a pointless wait before the local-voice fallback.
  return spoken.includes(' ') ? [baidu] : [baidu, { url: youdao, referrerPolicy: 'no-referrer' }]
}

// The OS may publish its voices asynchronously. Never select a cloud-backed
// voice: the local-only setting must also apply when there is no connection.
export function localEnglish(voices: SpeechSynthesisVoice[]) {
  const available = voices.filter(v => v.localService && /^en(?:[-_]|$)/i.test(v.lang))
  return available.find(v => /^en[-_]GB$/i.test(v.lang)) ?? available[0]
}

type SpeechEvents = { start: () => void; end: (error?: string) => void }

export function speakOnDevice(text: string, events: SpeechEvents, unavailable: string) {
  const synth = window.speechSynthesis
  let utterance: SpeechSynthesisUtterance | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  function stop() {
    if (stopped) return
    stopped = true
    clearTimeout(timer)
    synth?.removeEventListener?.('voiceschanged', attempt)
    if (utterance) {
      utterance.onstart = utterance.onerror = utterance.onend = null
      synth.cancel()
    }
  }
  function finish(error?: string) {
    if (stopped) return
    stop()
    events.end(error)
  }
  function attempt() {
    if (stopped || utterance) return
    try {
      const voice = localEnglish(synth.getVoices())
      if (!voice) return
      clearTimeout(timer)
      synth.removeEventListener?.('voiceschanged', attempt)
      utterance = new SpeechSynthesisUtterance(spokenText(text))
      utterance.voice = voice
      utterance.lang = voice.lang
      utterance.rate = .9
      timer = setTimeout(() => finish('本机朗读未启动，请检查系统英语语音。'), 3000)
      utterance.onstart = () => {
        clearTimeout(timer)
        events.start()
      }
      utterance.onend = () => finish()
      utterance.onerror = event => finish(['interrupted','canceled'].includes(event.error)
        ? undefined : '朗读未成功，请检查系统英语语音。')
      synth.speak(utterance)
    } catch { finish(unavailable) }
  }
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') finish(unavailable)
  else {
    synth.addEventListener?.('voiceschanged', attempt)
    timer = setTimeout(() => {
      attempt()
      if (!utterance) finish(unavailable)
    }, 850)
    attempt()
  }
  return stop
}
