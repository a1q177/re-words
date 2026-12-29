import { makeId } from './model.ts'

type Ticket = { type: 'offer' | 'answer'; room: string; at: number; sdp: string }
const prefix = 'CIYE1.'
export const ticketLifetime = 5 * 60_000

// Substitute common SDP phrases before compression so a phone can use a coarser QR grid.
// Only exact matches are replaced. A different browser's extensions round-trip unchanged.
const phrases = [
  'v=0\r\no=- ', ' 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n', 'a=group:BUNDLE 0\r\n',
  'a=extmap-allow-mixed\r\n', 'a=msid-semantic: WMS\r\n',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n', 'c=IN IP4 0.0.0.0\r\n',
  'a=candidate:', ' 1 udp ', ' typ host generation 0', ' network-cost 999', '.local ',
  'a=ice-ufrag:', 'a=ice-pwd:', 'a=ice-options:trickle\r\n', 'a=fingerprint:sha-256 ',
  'a=setup:actpass', 'a=setup:active', 'a=mid:0\r\n', 'a=sctp-port:5000\r\n',
  'a=max-message-size:262144\r\n', '\r\n',
]
function pack(sdp: string) {
  return phrases.reduce((text, part, i) => text.replaceAll(part, '~' + String.fromCharCode(65+i)), sdp.replaceAll('~', '~~'))
}
function unpack(sdp: string) {
  return sdp.replace(/~([A-V~])/g, (_, c: string) => c === '~' ? '~' : phrases[c.charCodeAt(0)-65])
}

async function transform(bytes: Uint8Array<ArrayBuffer>, compress: boolean) {
  const stream = new Blob([bytes]).stream().pipeThrough(
    compress ? new CompressionStream('deflate') : new DecompressionStream('deflate'))
  const reader = stream.getReader()
  const chunks = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > 16000) {
      await reader.cancel()
      throw new Error('配对内容过长。')
    }
    chunks.push(value)
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer())
}

export async function encodeTicket(description: RTCSessionDescriptionInit, offer?: Ticket) {
  const ticket: Ticket = {
    room: offer?.room ?? makeId(), at: offer?.at ?? Date.now(),
    type: offer ? 'answer' : 'offer', sdp: description.sdp ?? '',
  }
  const wire = [ticket.room, ticket.at, ticket.type, pack(ticket.sdp)]
  const bytes = await transform(new TextEncoder().encode(JSON.stringify(wire)), true)
  const code = prefix + btoa(String.fromCharCode(...bytes))
  if (code.length > 2100) throw new Error('当前网络生成的连接码太长。请断开多余的网络连接后再试。')
  return { code, ticket }
}

export async function decodeTicket(text: string, offer?: Ticket): Promise<Ticket> {
  const code = text.trim()
  const invalid = new Error('这不是有效的词页配对码，请重新扫描。')
  if (!code.startsWith(prefix) || code.length > 2100) throw invalid
  let t: Ticket
  try {
    const bytes = Uint8Array.from(atob(code.slice(prefix.length)), c => c.charCodeAt(0))
    const [room, at, type, sdp] = JSON.parse(new TextDecoder().decode(await transform(bytes, false)))
    t = { room, at, type, sdp: unpack(sdp) }
  } catch { throw invalid }
  if (!t || t.sdp.length > 16000 || typeof t.room !== 'string' || !/^[a-f0-9-]{32,36}$/i.test(t.room) ||
    !Number.isSafeInteger(t.at) || (t.type !== 'offer' && t.type !== 'answer')) throw invalid
  if (Math.abs(Date.now() - t.at) >= ticketLifetime) throw new Error('配对码过期或两台设备时间不一致，请检查系统时间并重新配对。')
  if (offer && (offer.room !== t.room || offer.at !== t.at || t.type !== 'answer')) throw new Error('请扫描对方本次生成的回传码。')
  if (!offer && t.type !== 'offer') throw new Error('请先扫描发起设备的配对码。')
  const lines = t.sdp.split(/\r?\n/)
  const media = lines.filter(line => line.startsWith('m='))
  if (media.length !== 1 || !/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel$/.test(media[0]) ||
    !lines.some(line => line.startsWith('a=fingerprint:sha-256 ')) ||
    !lines.some(line => line.startsWith('a=candidate:')) ||
    lines.some(line => line.startsWith('a=candidate:') && !line.includes(' typ host'))) throw invalid
  return t
}

export async function checkDigits(offer: string, answer: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(offer + '|' + answer))
  return String(new DataView(digest).getUint32(0) % 1_000_000).padStart(6, '0')
}

export async function gather(pc: RTCPeerConnection, offer?: Ticket) {
  await pc.setLocalDescription(offer ? await pc.createAnswer() : await pc.createOffer())
  if (pc.iceGatheringState !== 'complete') {
    await new Promise<void>(resolve => {
      const finish = () => {
        clearTimeout(timer)
        pc.removeEventListener('icegatheringstatechange', changed)
        resolve()
      }
      const timer = setTimeout(finish, 4500)
      const changed = () => { if (pc.iceGatheringState === 'complete') finish() }
      pc.addEventListener('icegatheringstatechange', changed)
    })
  }
  if (!pc.localDescription?.sdp.includes('a=candidate:')) throw new Error('没有可用的局域网地址，请连接 Wi-Fi 并允许浏览器访问本地网络。')
  return encodeTicket(pc.localDescription, offer)
}
