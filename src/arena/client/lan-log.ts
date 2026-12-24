import type { RelayReason } from '../lan-reason.ts'
import { privateIPv4 } from './lan-address.ts'

// Never log the raw user agent, ICE candidates, SDP, error text, WebSocket
// payloads or URLs. These can include addresses, chat and credentials.
function browser(ua: string) {
  const match = /\b(Edg)\/(\d{1,3})\b/.exec(ua) ?? /\b(Firefox|FxiOS|CriOS|HeadlessChrome|Chrome|Version)\/(\d{1,3})\b/.exec(ua)
  return match ? (match[1] === 'Version' ? 'Safari' : match[1]) + ' ' + match[2] : 'Browser unknown'
}
export function errorName(error: unknown) {
  const name = error instanceof Error || error instanceof DOMException ? error.name : ''
  return ['OperationError', 'InvalidStateError', 'InvalidAccessError', 'NotSupportedError', 'NotAllowedError',
    'SecurityError', 'NetworkError', 'AbortError', 'SyntaxError', 'TypeError', 'RTCError'].includes(name) ? name : 'Error'
}

export class LanLog {
  private start = performance.now()
  private header: string
  private lines: string[] = []
  private dropped = 0
  private nextSample = 0
  private maxWait = 0
  private maxCorrection = 0
  constructor(hosting: boolean) {
    this.header = 'Goldwake LAN log v1 · ' + (hosting ? 'Host' : 'Guest') + ' · ' +
      browser(globalThis.navigator?.userAgent ?? '') + (globalThis.isSecureContext ? ' · secure context' : ' · insecure context')
  }
  add(message: string, id?: number) {
    const elapsed = ((performance.now() - this.start) / 1000).toFixed(2)
    const guest = Number.isSafeInteger(id) ? 'Guest #' + id + ' · ' : ''
    this.lines.push('+' + elapsed + 's  ' + guest + message)
    if (this.lines.length > 320) { this.lines.shift(); this.dropped++ }
  }
  correction(meters: number) {
    this.maxCorrection = Math.max(this.maxCorrection, meters)
  }
  frame(now: number, ping: number, wait: number, timing: { confirmationMs: number; gapMs: number }) {
    this.maxWait = Math.max(this.maxWait, wait)
    if (!this.nextSample) this.nextSample = now + 3000
    if (now < this.nextSample) return
    this.nextSample = now + 8000
    const ms = (n: number) => n ? n + ' ms' : '–'
    this.add('Game ping ' + ms(ping) + ' · input median ' + ms(timing.confirmationMs) +
      ' · peak input wait ' + Math.round(this.maxWait) + ' ms · update gap p95 ' + ms(timing.gapMs) +
      ' · max correction ' + Math.round(this.maxCorrection * 100) + ' cm')
    this.maxWait = this.maxCorrection = 0
  }
  report() {
    return [this.header, ...(this.dropped ? [this.dropped + ' earlier events omitted'] : []), ...this.lines].join('\n')
  }
}

function candidateType(value: unknown) {
  return value === 'host' || value === 'srflx' || value === 'prflx' || value === 'relay' ? value : 'other'
}
function candidateKind(candidate: string) {
  const parts = candidate.trim().split(/\s+/)
  const ip = parts[4] ?? ''
  const family = /\.local\.?$/i.test(ip) ? 'mDNS' : privateIPv4(ip) ? 'private IPv4' : ip.includes(':') ? 'IPv6' : 'other'
  return [candidateType(parts[7]), parts[2]?.toLowerCase() === 'udp' ? 'UDP' : 'other transport', family].join(' ')
}

// Missing counters must stay unknown. Some browsers omit them entirely.
export function pairSummary(stats: RTCStatsReport) {
  const entries = [...stats.values()]
  const pairs = entries.filter(v => v.type === 'candidate-pair')
  const total = (field: string) => pairs.length && pairs.every(p => Number.isSafeInteger(p[field]))
    ? pairs.reduce((sum, p) => sum + p[field], 0) as number : undefined
  const sent = total('requestsSent'), replies = total('responsesReceived'), received = total('requestsReceived')
  const succeeded = pairs.some(p => p.state === 'succeeded')
  const hostPairs = pairs.filter(p => stats.get(p.localCandidateId)?.candidateType === 'host' &&
    stats.get(p.remoteCandidateId)?.candidateType === 'host').length
  const transport = entries.find(v => v.type === 'transport' && v.selectedCandidatePairId)
  const pair = transport ? stats.get(transport.selectedCandidatePairId) : pairs.find(p => p.selected === true)
  const local = stats.get(pair?.localCandidateId), remote = stats.get(pair?.remoteCandidateId)
  const selected = pair ? ' · selected ' + candidateType(local?.candidateType) + ' → ' + candidateType(remote?.candidateType) : ''
  const rtt = Number.isFinite(pair?.currentRoundTripTime) && pair.currentRoundTripTime >= 0
    ? ' · ICE RTT ' + Math.round(pair.currentRoundTripTime * 1000) + ' ms' : ''
  const checks = pairs.length ? ' · sent ' + (sent ?? '?') + ' · replies ' + (replies ?? '?') + ' · incoming ' + (received ?? '?') : ''
  return {
    line: 'ICE pairs ' + pairs.length + checks + (pairs.length ? ' · host-to-host ' + hostPairs : '') + selected + rtt,
    noPair: pairs.length === 0 && entries.some(v => v.type === 'local-candidate'),
    noReply: !!sent && replies === 0 && !succeeded && !pair,
    connected: succeeded || !!pair,
  }
}

export class IceTrace {
  private log: LanLog
  private id?: number
  private local = 0
  private remote = 0
  private manual = 0
  private offered = false
  private answered = false
  private applied = false
  private connected = false
  private failed = false
  private noPair = false
  private noReply = false
  private opened = false
  private probes = 0
  private sampling?: ReturnType<typeof setTimeout>

  constructor(log: LanLog, id?: number) {
    this.log = log
    this.id = id
  }
  note(message: string) { this.log.add(message, this.id) }
  watch(pc: RTCPeerConnection) {
    pc.addEventListener('icegatheringstatechange', () => this.note('ICE discovery · ' + pc.iceGatheringState))
    pc.addEventListener('icecandidateerror', e => {
      if (Number.isInteger(e.errorCode)) this.note('STUN error ' + e.errorCode +
        (e.errorCode === 701 ? ' · server unreachable during discovery' : ''))
    })
    pc.addEventListener('iceconnectionstatechange', () => {
      const state = pc.iceConnectionState
      if (state === 'connected' || state === 'completed') this.connected = true
      if (state === 'failed') this.failed = true
      if (state !== 'closed') this.note('ICE ' + state)
    })
  }
  description(direction: 'Local' | 'Remote', type: 'offer' | 'answer', sdp: string) {
    if (direction === 'Local' && type === 'offer') this.offered = true
    if (direction === 'Remote' && type === 'answer') this.answered = true
    const lines = sdp.split(/\r?\n/).filter(l => l.startsWith('a=candidate:'))
    this.note(direction + ' ' + type + ' · ' + lines.length + ' candidates')
    for (const line of lines) this.candidate(direction, line.slice(2), false)
  }
  candidate(direction: 'Local' | 'Remote', candidate: string, trickle = true) {
    if (!candidate) return
    if (direction === 'Local') this.local++
    else this.remote++
    this.note(direction + (trickle ? ' trickle ' : ' ') + candidateKind(candidate))
  }
  remoteReady(pc: RTCPeerConnection, wait?: number) {
    this.applied = true
    this.note('Remote description applied')
    // Sample stalled checks before the browser discards them on close.
    // Never wait for a stats call before falling back or sending game data.
    this.sampling = setTimeout(() => {
      void this.sample(pc)
      if (wait && wait > 3000) this.sampling = setTimeout(() => this.sample(pc), wait - 2500)
    }, 2000)
  }
  manualAttempt() { this.manual++ }
  channelOpen() {
    this.opened = true
    clearTimeout(this.sampling)
    this.note('Game channel open')
  }
  probe() {
    if (++this.probes === 1) this.note('Testing host game with ping')
  }
  stats(report: RTCStatsReport) {
    const summary = pairSummary(report)
    this.connected ||= summary.connected
    this.noPair = summary.noPair
    this.noReply = summary.noReply
    this.note(summary.line)
  }
  async sample(pc: RTCPeerConnection) {
    try { this.stats(await pc.getStats()) }
    catch { this.note('ICE statistics unavailable') }
  }
  end(pc: RTCPeerConnection, manual: boolean) {
    clearTimeout(this.sampling)
    if (manual && !this.manual) this.note(this.applied ? 'Host IPv4 already offered or no compatible UDP address' :
      'Host IPv4 unused · no answer applied')
    this.note('Direct link ending · ICE ' + pc.iceConnectionState + ' · peer ' + pc.connectionState +
      ' · DTLS ' + (pc.sctp?.transport?.state ?? '?') + ' · SCTP ' + (pc.sctp?.state ?? '?') +
      ' · local ' + this.local + ' · remote ' + this.remote + ' · manual ' + this.manual + ' · probes ' + this.probes)
    if (!this.opened && this.applied) void this.sample(pc)
  }
  failure(): RelayReason {
    if (this.probes) return 'NO_PONG'
    if (this.opened || this.connected) return 'CHANNEL'
    if (!this.answered) return this.offered ? 'NO_ANSWER' : 'OFFER'
    if (!this.applied) return 'ANSWER'
    if (!this.local && !this.remote) return 'NO_ROUTES'
    if (!this.local) return 'NO_LOCAL'
    if (!this.remote) return 'NO_REMOTE'
    if (this.noPair) return 'NO_PAIR'
    if (this.noReply) return 'NO_REPLY'
    return this.failed ? 'ICE_FAILED' : 'ICE_TIMEOUT'
  }
}
