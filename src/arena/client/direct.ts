import { errorName, type IceTrace } from './lan-log.ts'
import { initialRoutes, lanCandidate } from './lan-address.ts'
import { dataOffer } from '../introductions.ts'

type Signals = { description(sdp: string): void; candidate(candidate: string): void }

// Use host candidates where available. STUN also lets the browser try a
// peer path on networks where devices cannot resolve each other's mDNS names.
export class Direct {
  pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] })
  reliable = this.pc.createDataChannel('game', { negotiated: true, id: 0 })
  motion = this.pc.createDataChannel('motion', {
    negotiated: true, id: 1, ordered: false, maxRetransmits: 0,
  })
  private timer: number
  private probe = 0
  private replied = false
  private closed = false
  private onEnd: () => void
  private remoteCandidates: string[] = []
  private routes?: ReturnType<typeof initialRoutes>
  private release = 0
  private manual = new Set<string>()
  private remoteReady = false
  private remoteEnded = false
  get emptyGathering() {
    return this.pc.iceGatheringState === 'complete' && this.remoteEnded && this.remoteReady &&
      this.pc.iceConnectionState === 'new' && this.trace.failure() === 'NO_ROUTES'
  }
  private hostIP: string
  trace: IceTrace
  constructor(trace: IceTrace, ready: () => void, incoming: (data: string) => void, ended: () => void, guest: boolean, hostIP = '') {
    this.trace = trace
    trace.watch(this.pc)
    this.hostIP = hostIP
    this.onEnd = ended
    this.timer = window.setTimeout(() => { trace.note('Game channel timed out after 18s'); this.close() }, 18000)
    this.reliable.onopen = () => {
      clearTimeout(this.timer)
      trace.channelOpen()
      if (!guest) void trace.sample(this.pc)
      ready()
    }
    this.reliable.onclose = this.reliable.onerror = (event: Event) => {
      if (!this.closed) trace.note(event.type === 'error' ? 'Game channel error' : 'Game channel closed')
      this.close()
    }
    this.pc.onconnectionstatechange = () => {
      if (!this.closed) trace.note('Peer ' + this.pc.connectionState)
      if (this.pc.connectionState === 'failed' || this.pc.connectionState === 'closed') this.close()
    }
    this.reliable.onmessage = e => {
      if (typeof e.data !== 'string' || e.data.length > (guest ? 32768 : 1500)) return this.close()
      incoming(e.data)
    }
    // Both sides use this channel. Guests receive snapshots and the host
    // receives independently decodable, sequenced input windows.
    this.motion.onmessage = this.reliable.onmessage
  }
  probeHost() {
    const ping = () => { this.trace.probe(); this.send('ping') }
    this.probe = window.setInterval(ping, 400)
    ping()
  }
  stopProbe() { clearInterval(this.probe) }

  async isLocal() {
    try {
      const stats = await this.pc.getStats()
      this.trace.stats(stats)
      for (const item of stats.values()) {
        if (item.type !== 'transport' || !item.selectedCandidatePairId) continue
        const pair = stats.get(item.selectedCandidatePairId)
        if (!pair) continue
        const local = stats.get(pair.localCandidateId), remote = stats.get(pair.remoteCandidateId)
        if (remote?.candidateType !== 'host') continue
        if (local?.candidateType === 'host') return true
        // A host reached at its private address may report our source
        // as peer-reflexive when our own .local name didn't resolve.
        if (this.hostIP && remote.address === this.hostIP && local?.candidateType === 'prflx') return true
      }
    } catch { this.trace.note('Selected route unavailable') }
    return false
  }

  async remote(type: 'offer' | 'answer', sdp: string, wait?: number) {
    this.trace.description('Remote', type, sdp)
    const routes = initialRoutes(sdp, this.hostIP)
    await this.pc.setRemoteDescription({ type, sdp: routes.sdp })
    if (this.closed) return
    this.routes = routes
    if (routes.manual) this.trace.note('Trying the supplied Wi-Fi address first')
    // The host also needs time to send its answer through the directory.
    // Keep all alternatives, including the end marker, for isolated Wi-Fi.
    this.release = window.setTimeout(() => {
      this.routes = undefined
      const later = new Set(routes.later)
      const end = later.delete('')
      for (const candidate of later) this.install(candidate)
      if (end) this.install('')
    }, type === 'offer' ? 1700 : 900)
    this.trace.remoteReady(this.pc, wait)
    this.remoteReady = true
    this.remoteEnded ||= /^a=end-of-candidates$/m.test(sdp)
    if (this.hostIP) {
      for (const line of sdp.split(/\r?\n/)) {
        if (line.startsWith('a=candidate:')) this.tryAddress(line.slice(2))
      }
    }
    for (const candidate of this.remoteCandidates.splice(0)) this.addCandidate(candidate)
  }
  private tryAddress(candidate: string) {
    const extra = lanCandidate(candidate, this.hostIP)
    if (!extra) return
    // SDP and trickle can advertise the same port with different optional
    // fields. Only try the guest-supplied address once per port.
    const port = extra.split(' ')[5]
    if (this.manual.has(port)) return
    this.manual.add(port)
    this.trace.manualAttempt()
    this.trace.note('Trying supplied Host IPv4')
    void this.pc.addIceCandidate({ candidate: extra, sdpMLineIndex: 0 }).then(
      () => this.trace.note('Browser accepted manual candidate'),
      error => this.trace.note('Manual candidate rejected · ' + errorName(error)))
  }
  addCandidate(candidate: string) {
    if (this.closed) return
    if (candidate === '') this.remoteEnded = true
    if (!this.remoteReady) {
      if (this.remoteCandidates.length < 32) this.remoteCandidates.push(candidate)
      return
    }
    if (this.hostIP) this.tryAddress(candidate)
    // There is one application stream. Ignore candidates for interfaces
    // the browser can no longer use and let ICE try the remaining paths.
    this.trace.candidate('Remote', candidate)
    if (this.routes?.defer(candidate)) {
      this.routes.later.push(candidate)
      return
    }
    this.install(candidate)
  }
  private install(candidate: string) {
    void this.pc.addIceCandidate({ candidate, sdpMLineIndex: 0 }).catch(error => {
      this.trace.note((candidate ? 'Remote candidate' : 'End of candidates') + ' rejected · ' + errorName(error))
    })
  }

  async description(offer?: string, signals?: Signals) {
    const pc = this.pc
    let published: string | undefined
    const queued: string[] = []
    const publish = (value: string) => {
      this.trace.candidate('Local', value)
      signals?.candidate(value)
    }
    if (signals) pc.onicecandidate = ({ candidate }) => {
      if (this.closed) return
      const value = candidate?.candidate ?? ''
      if (published === undefined) { queued.push(value); return }
      if (!value || !published.includes('a=' + value)) publish(value)
    }
    if (offer) await this.remote('offer', offer)
    await pc.setLocalDescription(offer ? await pc.createAnswer() : await pc.createOffer())
    // Include early host candidates in the description. Later candidates
    // still travel separately. Older guests have only the description.
    if (pc.iceGatheringState !== 'complete') await new Promise<void>(resolve => {
      const finish = () => { clearTimeout(timeout); pc.onicegatheringstatechange = null; resolve() }
      const timeout = window.setTimeout(finish, signals ? 500 : 2500)
      pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') finish() }
    })
    const sdp = pc.localDescription?.sdp
    if (this.closed || !dataOffer(sdp) || (!signals && !/^a=candidate:/m.test(sdp))) throw Error('No local candidates')
    this.trace.description('Local', offer ? 'answer' : 'offer', sdp)
    if (signals) {
      signals.description(sdp)
      published = sdp
      for (const candidate of queued) {
        if (!candidate || !sdp.includes('a=' + candidate)) publish(candidate)
      }
    }
    return sdp
  }
  send(data: string, motion = false) {
    const channel = motion && this.motion.readyState === 'open' ? this.motion : this.reliable
    if (channel.readyState !== 'open' || (motion && channel.bufferedAmount > 4096)) return
    try {
      channel.send(data)
      if (!this.replied && data === 'pong') {
        this.replied = true
        this.trace.note('Host game sent test reply')
      }
    } catch (error) { this.trace.note('Send failed · ' + errorName(error)); this.close() }
  }
  close() {
    if (this.closed) return
    this.closed = true
    clearTimeout(this.timer)
    clearTimeout(this.release)
    this.stopProbe()
    this.trace.end(this.pc, !!this.hostIP)
    this.pc.close()
    this.onEnd()
  }
}
