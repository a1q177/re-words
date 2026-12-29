import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { makeInitialData } from '../src/demo.ts'
import { Pair, pairingProblem, type SyncView } from '../src/sync.ts'
import { decodeTicket, encodeTicket, ticketLifetime } from '../src/pairing.ts'
import { transferPayload, type Restore } from '../src/merge.ts'

const sdp = ['v=0', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
  'a=fingerprint:sha-256 00:BB', 'a=candidate:1 1 udp 20 192.168.0.9 55555 typ host generation 0', ''].join('\r\n')

// Exercise the actual pairing codes, progress and two-party commit with a controlled
// channel so slow saves and interrupted connections don't depend on a local network.
function client(t: TestContext, save: Restore) {
  const sent: (string | Uint8Array)[] = []
  const channel = {
    readyState: 'connecting', bufferedAmount: 0,
    send(data: string | Uint8Array) { sent.push(data) },
    close() {}, onopen() {}, onclose() {}, onmessage(_event: { data: string | ArrayBuffer }) {},
  }
  class Connection {
    sctp = { maxMessageSize: 512 }
    iceGatheringState = 'complete'
    localDescription = { type: 'offer', sdp }
    createDataChannel() { return channel }
    createOffer() { return this.localDescription }
    setLocalDescription() {}
    setRemoteDescription() { channel.readyState = 'open'; channel.onopen() }
    close() {}
  }
  const g = globalThis as any
  const browser = { isSecureContext: true, RTCPeerConnection: Connection, crypto, CompressionStream, DecompressionStream, clearTimeout, setTimeout }
  g.window = browser
  g.RTCPeerConnection = Connection
  const views: SyncView[] = []
  const local = makeInitialData()
  const pair = new Pair(local, save, view => views.push(view))
  t.after(() => { pair.close(); delete g.window; delete g.RTCPeerConnection })
  const view = () => views.at(-1)!
  async function connect() {
    await pair.create()
    const offer = await decodeTicket(view().code!)
    assert.equal(view().expiresAt, offer.at + ticketLifetime)
    await pair.scan('bad code')
    assert.equal(view().step, 'offer')
    assert.match(view().message!, /重新扫描/)
    const answer = await encodeTicket({ type: 'answer', sdp }, offer)
    await pair.scan(answer.code)
    assert.equal(view().step, 'verify')
    assert.match(view().digits!, /^\d{6}$/)
    assert.equal(view().code, undefined)
  }
  function signal(type: string, size?: number) {
    channel.onmessage({ data: JSON.stringify({ type, size }) })
  }
  return { pair, browser, sent, views, view, channel, connect, signal, local }
}

test('insecure or incomplete browsers are directed to file sync before decoding a QR code', async t => {
  const c = client(t, async () => assert.fail('unexpected write'))
  c.browser.isSecureContext = false
  assert.match(pairingProblem(), /HTTPS/)
  c.browser.isSecureContext = true
  Reflect.deleteProperty(c.browser, 'DecompressionStream')
  await c.pair.scan('invalid')
  assert.equal(c.view().step, 'error')
  assert.match(c.view().message!, /文件同步/)
  assert.deepEqual(c.sent, [])
})

test('pairing honors the channel size and requires both approvals and save acknowledgements', async t => {
  const writes: Parameters<Restore>[] = []
  const c = client(t, async (...args) => { writes.push(args) })
  await c.connect()
  c.signal('consent')
  assert.equal(c.view().peerConsent, true)
  assert.equal(c.sent.length, 0)
  c.pair.allow()
  const packets = c.sent.filter(p => typeof p !== 'string')
  assert.ok(packets.length > 1 && packets.every(p => p.byteLength <= 512))
  assert.equal(c.view().sent, 100)
  assert.equal(c.view().received, 0)
  const bytes = new TextEncoder().encode(transferPayload(c.local))
  c.signal('begin', bytes.length)
  for (let i = 0; i < bytes.length; i += 30) c.channel.onmessage({ data: bytes.slice(i, i + 30).buffer })
  c.signal('end')
  assert.equal(c.view().received, 100)
  assert.ok(c.views.filter(v => v.step === 'sending').length <= 203)
  assert.equal(c.view().step, 'preview')
  c.signal('approve')
  assert.equal(c.view().peerApproved, true)
  assert.equal(writes.length, 0)
  c.pair.approve()
  await Promise.resolve()
  assert.equal(c.view().step, 'saving')
  assert.equal(c.view().saved, true)
  assert.equal(writes.length, 1)
  assert.equal(writes[0][1], '合并前')
  assert.equal(writes[0][2], c.local)
  c.signal('saved')
  assert.equal(c.view().step, 'done')
})

test('an interrupted transfer never reaches the preview or writes local data', async t => {
  const c = client(t, async () => assert.fail('unexpected write'))
  await c.connect()
  c.pair.allow()
  c.signal('consent')
  c.signal('begin', 100)
  c.channel.onmessage({ data: new ArrayBuffer(30) })
  assert.equal(c.view().received, 30)
  c.signal('end')
  c.pair.approve()
  assert.equal(c.view().step, 'error')
  assert.match(c.view().message!, /不完整/)
  assert.equal(c.view().summary, undefined)
})
