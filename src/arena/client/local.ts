import { dataOffer, type Introduction } from '../introductions.ts'
import { relayReasons, type RelayReason } from '../lan-reason.ts'
import { errorName, IceTrace, type LanLog } from './lan-log.ts'
import { Direct } from './direct.ts'
import { findHostTab } from './tabs.ts'
import { LocalHost } from './local-host.ts'
import { InputWindow } from '../inputs.ts'
import type { Input } from '../sim.ts'

export interface GameSocket {
  readonly readyState: number
  onopen: ((e: Event) => void) | null
  onmessage: ((e: MessageEvent) => void) | null
  onclose: ((e: CloseEvent) => void) | null
  onerror: ((e: Event) => void) | null
  send(data: string): void
  close(code?: number, reason?: string): void
}

export const unavailable = 'Could not reach the room. Keep the host tab visible and retry with the same code.'
const supportsRTC = () => typeof globalThis.RTCPeerConnection === 'function'
const missing = 'Host unavailable. Check the code and ask the host to keep the game open.'
const refresh = 'Ask the host to refresh Goldwake and create a new local room.'

// Choose one transport before sending the game handshake. The host is
// authoritative on both paths. A failed ICE attempt never takes a seat.
export class LocalLink implements GameSocket {
  readyState = 0
  onopen: GameSocket['onopen'] = null
  onmessage: GameSocket['onmessage'] = null
  onclose: GameSocket['onclose'] = null
  onerror: GameSocket['onerror'] = null
  relayed = false
  private reason = ''
  private log: LanLog
  get relayReason() { return this.host?.relayDetail ?? this.reason }
  directRoute: 'LAN' | 'Direct' | 'Same device' = 'Direct'
  private tab?: BroadcastChannel
  get tabCount() { return this.host?.tabCount ?? 0 }
  get relayCount() { return this.host?.relays ?? 0 }
  private room: string
  private host?: LocalHost
  private ownerKey = crypto.randomUUID()
  private peer?: Direct
  private inputs?: InputWindow
  private signal?: WebSocket
  private timer = 0
  private heartbeat = 0
  private retryMs = 750
  private failures = 0
  private bridge = false
  private requesting = false
  private hostIP: string
  private reconnect: boolean
  private onInvite: (available: boolean) => void
  private progress: (message: string) => void

  constructor(log: LanLog, room: string, hosting: boolean, onInvite: (available: boolean) => void,
    progress: (message: string) => void, reconnect = false, hostIP = '') {
    this.log = log
    log.add((reconnect ? 'Reconnecting' : 'Connecting') + ' · WebRTC ' + (supportsRTC() ? 'available' : 'unavailable') +
      (hosting ? '' : ' · Host IPv4 ' + (hostIP ? 'supplied' : 'blank')))
    this.hostIP = hostIP
    this.room = room
    this.onInvite = onInvite
    this.progress = progress
    this.reconnect = reconnect
    if (hosting) this.host = new LocalHost(log, room, data => this.receive(data), (code, why) => this.close(code, why))
    if (!hosting && this.tryTab()) return
    this.connect()
  }

  private tryTab() {
    const seat = findHostTab(this.room)
    if (!seat) return false
    this.tab = seat
    this.log.add('Looking for host in this browser')
    this.timer = window.setTimeout(() => {
      this.closeTab()
      this.connect()
    }, 350)
    seat.onmessage = ({ data }) => {
      if (seat !== this.tab) return
      if (data === null) return this.close(4010, unavailable)
      if (this.readyState === 0 && data === 'pong') {
        this.directRoute = 'Same device'
        this.log.add('Same device · host game replied over BroadcastChannel')
        this.ready()
      } else if (typeof data === 'string' && data !== 'pong') this.receive(data)
    }
    return true
  }
  private closeTab() {
    this.tab?.postMessage(null)
    this.tab?.close()
    this.tab = undefined
  }

  private receive(data: string) {
    if (data === 'ended') { this.close(4004, 'The local host left the game.'); return }
    if (this.readyState === 1) this.onmessage?.(new MessageEvent('message', { data }))
  }
  private ready() {
    if (this.readyState !== 0) return
    this.readyState = 1
    clearTimeout(this.timer)
    this.host?.open()
    this.onopen?.(new Event('open'))
  }
  private post(m: Introduction) {
    if (this.signal?.readyState === 1) this.signal.send(JSON.stringify(m))
  }
  private abandonPeer() {
    const peer = this.peer
    this.peer = undefined
    this.inputs = undefined
    peer?.close()
  }
  enableInputs() {
    if (!this.peer || this.relayed) return
    this.inputs = new InputWindow()
    this.log.add('Direct input recovery enabled')
  }
  acknowledge(n: number) { this.inputs?.acknowledge(n) }
  sendInput(i: Input) {
    if (!this.inputs || !this.peer) return false
    const { data, important } = this.inputs.push(i)
    // Ordinary movement never waits for a retry of an older packet.
    // Also protect one-shot actions on the reliable stream. The host
    // deduplicates them by life and sequence, whichever arrives first.
    if (this.peer.motion.readyState === 'open') {
      this.peer.send(data, true)
      if (important) this.peer.send(data)
    } else this.peer.send(data)
    return true
  }
  private fallback(reason: RelayReason) {
    if (this.readyState !== 0 || this.requesting) return
    if (!this.bridge) return this.close(4004, refresh)
    clearTimeout(this.timer)
    this.requesting = true
    this.reason = relayReasons[reason]
    this.log.add('Relay requested · ' + reason + ' · ' + this.reason)
    this.abandonPeer()
    this.progress('Joining via relay…')
    this.post({ t: 'relay', reason })
  }
  private async tryDirect(trickle: boolean) {
    this.progress('Checking Wi-Fi…')
    const attempt = this.signal
    const trace = new IceTrace(this.log)
    const offer = (sdp: string) => {
      if (attempt !== this.signal || this.requesting) return
      this.post({ t: 'offer', sdp, trickle })
      trace.note('Offer sent')
    }
    try {
      const peer = new Direct(trace,
        () => peer.probeHost(),
        data => {
          if (peer !== this.peer) return
          if (this.readyState === 1) {
            if (data !== 'pong') this.receive(data)
            return
          }
          if (data !== 'pong') return
          // A real reply from the host's worker proves both directions.
          // Only now can the directory go away without losing the guest.
          const ws = this.signal
          this.signal = undefined
          ws?.close(1000)
          peer.stopProbe()
          trace.note('Host game replied · directory released')
          // ICE can switch paths after the first reply. Keep the badge
          // and the diagnostic RTT tied to the selected pair.
          const checkRoute = async (initial: boolean) => {
            const lan = await peer.isLocal()
            if (this.peer !== peer) return
            const route = lan ? 'LAN' : 'Direct'
            if (initial || this.directRoute !== route) trace.note('Playing via ' + route)
            this.directRoute = route
          }
          void checkRoute(true)
          this.heartbeat = window.setInterval(() => void checkRoute(false), 8000)
          this.ready()
        },
        () => {
          if (peer !== this.peer) return
          if (this.readyState === 1) this.close(4010, unavailable)
          else this.fallback(trace.failure())
        }, true, this.hostIP)
      this.peer = peer
      const wait = this.reconnect ? 4500 : 11000
      this.timer = window.setTimeout(() => {
        trace.note('Answer deadline reached · ' + wait + ' ms')
        this.fallback(trace.failure())
      }, wait)
      const sdp = await peer.description(undefined, trickle ? {
        description: offer,
        candidate: candidate => { if (this.peer === peer) this.post({ t: 'candidate', candidate }) },
      } : undefined)
      if (!trickle && this.peer === peer) offer(sdp)
    } catch (error) {
      if (attempt === this.signal && !this.requesting) {
        trace.note('Offer preparation failed · ' + errorName(error))
        this.fallback('OFFER')
      }
    }
  }
  private guestMessage(m: Introduction) {
    if (m.t === 'waiting') { this.log.add('Waiting for host'); this.progress('Waiting for host…') }
    if (m.t === 'found') {
      this.bridge = m.bridge
      this.log.add('Host found · host WebRTC ' + (m.rtc ? 'available' : 'unavailable') +
        ' · trickle ' + (m.trickle ? 'on' : 'off'), m.id)
      if (supportsRTC() && m.rtc) void this.tryDirect(m.trickle === true)
      else this.fallback(supportsRTC() ? 'HOST_RTC' : 'GUEST_RTC')
    } else if (m.t === 'candidate' && this.peer && !this.requesting) {
      this.peer.addCandidate(m.candidate)
    } else if (m.t === 'answer' && this.peer && !this.requesting) {
      if (!dataOffer(m.sdp)) return this.fallback('ANSWER')
      clearTimeout(this.timer)
      const peer = this.peer, wait = this.reconnect ? 3500 : 8500
      this.timer = window.setTimeout(() => {
        peer.trace.note('Direct connection timed out · ' + wait + ' ms after answer')
        this.fallback(peer.trace.failure())
      }, wait)
      // A completed, empty exchange cannot be repaired by entering an IP
      // alone. Leave the full window intact for late or partial discovery.
      window.setTimeout(() => {
        if (peer === this.peer && this.readyState === 0 && peer.emptyGathering) {
          peer.trace.note('Both browsers completed discovery without candidates')
          this.fallback('NO_ROUTES')
        }
      }, 600)
      void peer.remote('answer', m.sdp, wait).catch(error => {
        if (this.peer !== peer) return
        peer.trace.note('Answer rejected · ' + errorName(error))
        this.fallback('ANSWER')
      })
    } else if (m.t === 'blocked') this.fallback('HOST_SETUP')
    else if (m.t === 'relay' && this.requesting) {
      this.log.add('Relay confirmed')
      this.relayed = true
      this.ready()
    } else if (m.t === 'packet' && this.relayed) this.receive(m.data)
  }
  private connect() {
    const url = new URL('/fps-lan', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    url.searchParams.set('room', this.room)
    this.log.add('Opening room directory')
    const ws = this.signal = new WebSocket(url)
    let last = performance.now()
    ws.onopen = () => {
      if (this.signal !== ws) return
      this.log.add('Directory connected')
      if (this.host) this.post({ t: 'host', key: this.ownerKey, bridge: true, rtc: supportsRTC(), trickle: true })
      else this.post({ t: 'guest' })
    }
    ws.onmessage = e => {
      if (this.signal !== ws) return
      last = performance.now()
      if (e.data === 'pong') return
      const m: Introduction = JSON.parse(e.data)
      if (!this.host) return this.guestMessage(m)
      if (m.t !== 'ready') return this.host.message(ws, m)
      this.log.add('Host registered')
      this.onInvite(true)
      this.retryMs = 750
      this.ready()
      clearInterval(this.heartbeat)
      this.heartbeat = window.setInterval(() => {
        if (performance.now() - last > 10500) {
          this.lost(ws, 4000)
          ws.close()
        } else if (ws.readyState === 1) ws.send('ping')
      }, 3000)
    }
    ws.onerror = () => { if (this.signal === ws) this.log.add('Directory connection error') }
    ws.onclose = e => this.lost(ws, e.code)
  }
  private lost(ws: WebSocket, code: number) {
    if (this.signal !== ws) return
    this.log.add('Directory lost · code ' + code)
    this.signal = undefined
    clearInterval(this.heartbeat)
    clearTimeout(this.timer)
    if (this.host && this.readyState === 1) {
      this.host.offline()
      this.onInvite(false)
      this.timer = window.setTimeout(() => this.connect(), this.retryMs)
      this.retryMs = Math.min(this.retryMs * 2, 5000)
      return
    }
    if (code === 4005) return this.close(4005, missing)
    if (code === 4004) return this.close(4004, 'Room unavailable. Ask the host for a fresh code.')
    if (code === 4001) return this.close(4004, refresh)
    if (code === 4003) return this.close(4003, 'Too many commands.')
    // Retry brief cellular outages without asking the guest to retype.
    if (this.readyState === 0 && this.failures++ < 2) {
      this.abandonPeer()
      this.reason = ''
      this.requesting = this.bridge = false
      this.progress('Retrying connection…')
      this.timer = window.setTimeout(() => this.connect(), this.failures * 750)
      return
    }
    this.close(4010, unavailable)
  }
  send(data: string) {
    if (this.host) this.host.send(data)
    else if (this.tab) this.tab.postMessage(data)
    else if (this.relayed) this.post({ t: 'packet', data })
    else this.peer?.send(data)
  }
  close(code = 1000, reason = '') {
    if (this.readyState === 3) return
    this.log.add('Local connection closed · code ' + code)
    this.readyState = 3
    clearTimeout(this.timer)
    clearInterval(this.heartbeat)
    const ws = this.signal
    this.signal = undefined
    this.host?.close()
    this.closeTab()
    ws?.close()
    this.abandonPeer()
    this.onclose?.(new CloseEvent('close', { code, reason }))
  }
}
