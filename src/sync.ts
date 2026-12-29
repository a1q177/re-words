import { readBackup } from './backup.ts'
import { checkDigits, decodeTicket, gather, ticketLifetime } from './pairing.ts'
import { mergeData, resolveDifferences, transferPayload } from './merge.ts'
import type { MergeResult, Restore } from './merge.ts'
import type { Data } from './model.ts'

export type Step = 'start' | 'building' | 'offer' | 'answer' | 'connecting' | 'verify' | 'sending' | 'preview' | 'saving' | 'done' | 'error'
export type SyncView = {
  step: Step; code?: string; digits?: string; expiresAt?: number
  consent?: boolean; approved?: boolean; peerConsent?: boolean; peerApproved?: boolean
  sent?: number; received?: number; saved?: boolean
  summary?: Omit<MergeResult, 'data'> & { total: number }; message?: string
}
type Signal = 'consent' | 'begin' | 'end' | 'approve' | 'saved'
const limit = 64_000_000
const linkHelp = '请连接同一 Wi-Fi，允许本地网络访问，避开访客网络。仍无法直连时，可改用文件同步。'
const expired = '配对码已过期，请重新配对。'
export const problem = (e: unknown) => e instanceof Error && /[\u4e00-\u9fff]/.test(e.message) ? e.message : linkHelp

export function pairingProblem() {
  if (!window.isSecureContext) return '扫码同步需要安全连接，请通过 HTTPS 打开词页。'
  if (!window.RTCPeerConnection || !window.crypto?.subtle || !window.CompressionStream || !window.DecompressionStream)
    return '当前浏览器缺少扫码同步所需的功能。请更新浏览器，或使用文件同步。'
  return ''
}

// A single-use, ordered WebRTC channel. QR codes convey signaling only.
// Both parties authorize transmission, then independently approve the resulting merge.
export class Pair {
  private local: Data
  private save: Restore
  private render: (view: SyncView) => void
  private view: SyncView = { step: 'start' }
  private pc?: RTCPeerConnection
  private channel?: RTCDataChannel
  private offer?: Awaited<ReturnType<typeof gather>>
  private timer?: number
  private closed = false
  private received = 0
  private length = 0
  private bytes?: Uint8Array<ArrayBuffer>
  private pending?: Data
  private sent = false
  private peerSaved = false
  private sending = false

  constructor(data: Data, save: Restore, change: (view: SyncView) => void) {
    this.local = data
    this.save = save
    this.render = change
  }

  private show(update: Partial<SyncView>) {
    if (this.closed) return
    this.view = { ...this.view, ...update }
    this.render(this.view)
  }

  private timeout(ms: number, message: string) {
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => this.fail(message), ms)
  }

  close() {
    this.closed = true
    window.clearTimeout(this.timer)
    this.channel?.close()
    this.pc?.close()
    this.bytes = undefined
    this.pending = undefined
  }

  private fail(message: string) {
    if (this.closed || this.view.step === 'done') return
    if (this.view.step === 'saving') message = (this.view.saved ? '本机已保存，未确认另一端。' : '未确认两端均已保存。') +
      '请核对两端记录后重新同步，重复的作答会自动跳过。' + message
    this.show({ step: 'error', message })
    this.close()
  }

  private setup() {
    const issue = pairingProblem()
    if (issue) throw new Error(issue)
    const pc = new RTCPeerConnection({ iceServers: [] })
    this.pc = pc
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') this.fail(linkHelp)
    }
    this.timeout(30000, linkHelp)
    return pc
  }

  private displayCode({ code, ticket }: Awaited<ReturnType<typeof gather>>, digits?: string) {
    if (this.closed) return
    // Both codes expire with the original offer, including time spent scanning.
    const expiresAt = Math.min(ticket.at, Date.now()) + ticketLifetime
    if (expiresAt <= Date.now()) { this.fail(expired); return }
    this.timeout(expiresAt - Date.now(), expired)
    this.show({ step: ticket.type, expiresAt, code, digits })
  }

  async create() {
    if (this.closed || this.view.step !== 'start') return
    this.show({ step: 'building' })
    try {
      const pc = this.setup()
      this.attach(pc.createDataChannel('ciye-1'))
      this.offer = await gather(pc)
      this.displayCode(this.offer)
    } catch (e) { this.fail(problem(e)) }
  }

  async scan(raw: string) {
    if (this.closed || !['offer', 'start'].includes(this.view.step)) return
    const prev = this.view.step
    this.show({ step: 'building', message: '' })
    const issue = pairingProblem()
    if (issue) { this.fail(issue); return }
    const code = raw.trim()
    let ticket
    try { ticket = await decodeTicket(code, this.offer?.ticket) }
    catch (e) { this.show({ step: prev, message: problem(e) }); return }
    if (this.closed) return
    try {
      if (this.offer && this.pc) {
        const digits = await checkDigits(this.offer.code, code)
        if (this.closed) return
        this.show({ step: 'connecting', digits, code: undefined })
        this.timeout(30000, linkHelp)
        await this.pc.setRemoteDescription({ type: ticket.type, sdp: ticket.sdp })
      } else {
        const pc = this.setup()
        pc.ondatachannel = event => {
          if (event.channel.label !== 'ciye-1' || this.channel) { event.channel.close(); return }
          this.attach(event.channel)
        }
        await pc.setRemoteDescription({ type: ticket.type, sdp: ticket.sdp })
        const reply = await gather(pc, ticket)
        const digits = await checkDigits(code, reply.code)
        this.displayCode(reply, digits)
      }
    } catch (e) { this.fail(problem(e)) }
  }

  private attach(channel: RTCDataChannel) {
    this.channel = channel
    channel.binaryType = 'arraybuffer'
    channel.onclose = () => this.fail('连接已断开。请让两台设备都保持页面打开，再重新配对。')
    channel.onerror = () => this.fail(linkHelp)
    channel.onmessage = event => {
      if (this.closed) return
      try { this.receive(event.data) } catch (error) { this.fail(problem(error)) }
    }
    const ready = () => {
      if (this.closed || !['answer', 'connecting'].includes(this.view.step)) return
      this.show({ step: 'verify', code: undefined })
      this.timeout(300000, '等待确认超时，请重新配对。')
    }
    channel.onopen = ready
    if (channel.readyState === 'open') ready()
  }

  private signal(type: Signal, size?: number) {
    if (this.channel?.readyState !== 'open') throw new Error('连接已断开。')
    this.channel.send(JSON.stringify({ type, size }))
  }

  allow() {
    if (this.closed || this.view.step !== 'verify' || this.view.consent) return
    try {
      this.signal('consent')
      this.show({ consent: true })
      void this.send()
    } catch (e) { this.fail(problem(e)) }
  }

  private progress(key: 'sent' | 'received', bytes: number, size: number) {
    const percent = Math.floor(100 * bytes / size)
    if (percent === this.view[key]) return
    this.timeout(180000, '传输长时间没有进展，请重新配对。')
    this.show({ [key]: percent })
  }

  private async send() {
    if (!this.view.peerConsent || !this.view.consent || this.sending || this.closed) return
    this.sending = true
    this.show({ step: 'sending', sent: 0, received: 0 })
    this.timeout(180000, '传输超时，请重新配对。')
    try {
      const buffer = new TextEncoder().encode(transferPayload(this.local))
      if (buffer.length > limit) throw new Error('本机词书与记录已超过 64 MB 传输上限。')
      const channel = this.channel!
      this.signal('begin', buffer.length)
      const step = Math.min(this.pc?.sctp?.maxMessageSize || 12288, 12288)
      for (let i = 0; i < buffer.length; i += step) {
        while (!this.closed && channel.bufferedAmount > 384 * 1024) await new Promise(resolve => setTimeout(resolve, 20))
        if (this.closed) return
        const chunk = buffer.subarray(i, i + step)
        channel.send(chunk)
        this.progress('sent', i + chunk.byteLength, buffer.length)
      }
      this.signal('end')
      this.sent = true
      this.preview()
    } catch (e) { this.fail(problem(e)) }
  }

  private receive(packet: unknown) {
    const invalid = new Error('对方发来的数据不完整或步骤不一致，已停止传输。')
    if (packet instanceof ArrayBuffer) {
      if (!this.bytes || this.received + packet.byteLength > this.length || !packet.byteLength) throw invalid
      this.bytes.set(new Uint8Array(packet), this.received)
      this.received += packet.byteLength
      this.progress('received', this.received, this.length)
      return
    }
    if (typeof packet !== 'string' || packet.length > 150) throw invalid
    const { type, size } = JSON.parse(packet)
    if (type === 'consent' && !this.view.peerConsent && this.view.step === 'verify') {
      this.show({ peerConsent: true })
      void this.send()
    } else if (type === 'begin' && this.sending && !this.length && Number.isSafeInteger(size) && size > 0 && size <= limit) {
      this.length = size
      this.bytes = new Uint8Array(size)
    } else if (type === 'end' && this.bytes && this.received === this.length) {
      const remote = readBackup(new TextDecoder('utf-8', { fatal: true }).decode(this.bytes))
      this.bytes = undefined
      const { data, ...summary } = mergeData(this.local, remote)
      this.pending = data
      this.show({ summary: { ...summary, total: data.events.length } })
      this.preview()
    } else if (type === 'approve' && this.view.step === 'preview' && !this.view.peerApproved) {
      this.show({ peerApproved: true })
      void this.commit()
    } else if (type === 'saved' && this.view.step === 'saving' && !this.peerSaved) {
      this.peerSaved = true
      this.finish()
    } else throw invalid
  }

  private preview() {
    if (!this.sent || !this.pending) return
    this.timeout(300000, '合并确认超时，请重新配对。')
    this.show({ step: 'preview' })
  }

  approve(selected: ReadonlySet<string> = new Set()) {
    if (this.closed || this.view.step !== 'preview' || this.view.approved) return
    try {
      if (this.pending && this.view.summary) {
        this.pending = resolveDifferences(this.pending, this.view.summary.differences, selected)
      }
      this.signal('approve')
      this.show({ approved: true })
      void this.commit()
    } catch (e) { this.fail(problem(e)) }
  }

  private async commit() {
    if (!this.view.peerApproved || !this.view.approved || !this.pending || this.closed) return
    this.show({ step: 'saving' })
    this.timeout(60000, '等待保存超时。')
    try {
      await this.save(this.pending, '合并前', this.local)
      if (this.closed) return
      this.show({ saved: true })
      this.signal('saved')
      this.finish()
    } catch (e) { this.fail(problem(e)) }
  }

  private finish() {
    if (!this.view.saved || !this.peerSaved) return
    window.clearTimeout(this.timer)
    this.show({ step: 'done' })
    this.pending = undefined
  }
}
