import { dataOffer, type Introduction } from '../introductions.ts'
import { relayReasons, validReason, type RelayReason } from '../lan-reason.ts'
import { errorName, IceTrace, type LanLog } from './lan-log.ts'
import { tabChannel } from './tabs.ts'
import { Direct } from './direct.ts'
import type { LocalCommand, LocalReply } from './local-worker.ts'

type Port = { send(data: string, motion?: boolean): void; close(): void }
const post = (ws: WebSocket, message: Introduction) => {
  if (ws.readyState === 1) ws.send(JSON.stringify(message))
}

// One simulation runs on the creator's device, even with a mix of direct
// and relayed friends. Directory IDs never double as game seats.
export class LocalHost {
  private worker = new Worker('/fps/local-worker.js', { type: 'module' })
  private ports = new Map<number, Port>()
  private pending = new Map<number, Direct>()
  private log: LanLog
  private routes = new Map<number, { id: number; detail: string }>()
  private lobby?: BroadcastChannel
  private tabs = new Set<string>()
  get tabCount() { return this.tabs.size }
  private serial = 0
  private room: string
  private command(m: LocalCommand) { this.worker.postMessage(m) }
  get relays() { return this.routes.size }

  get relayDetail() {
    return [...this.routes].map(([guest, route]) => 'Guest #' + guest + ' · ' + route.detail).join('\n')
  }

  constructor(log: LanLog, room: string, receive: (data: string) => void, fail: (code: number, reason: string) => void) {
    this.log = log
    this.room = room
    this.worker.onerror = () => {
      log.add('Host game worker failed')
      fail(4004, 'Local host failed. Refresh and try again.')
    }
    this.worker.onmessage = ({ data: m }: MessageEvent<LocalReply>) => {
      if (m.id === 0) {
        if (m.t === 'send') receive(m.data)
        else fail(m.code, m.reason)
        return
      }
      const peer = this.ports.get(m.id)
      if (m.t === 'close') peer?.close()
      else peer?.send(m.data, m.motion)
    }
  }
  open() {
    this.command({ t: 'open', id: 0, room: this.room })
    this.lobby = tabChannel(this.room)
    if (this.lobby) this.lobby.onmessage = e => this.openTab(e.data)
  }
  private openTab(key: unknown) {
    if (typeof key !== 'string' || !/^[a-f0-9-]{36}$/.test(key) || this.tabs.has(key) || this.ports.size >= 14) return
    const seat = tabChannel(this.room, key)
    if (!seat) return
    const id = ++this.serial
    this.tabs.add(key)
    this.log.add('Same device · opening tab ' + id)
    const close = () => {
      if (!this.ports.delete(id)) return
      this.tabs.delete(key)
      seat.postMessage(null)
      seat.close()
      this.command({ t: 'close', id })
      this.log.add('Same device · closed tab ' + id)
    }
    this.ports.set(id, { send: data => seat.postMessage(data), close })
    seat.onmessage = ({ data }) => {
      if (typeof data !== 'string' || data.length > 1500) return close()
      this.command({ t: 'packet', id, data })
    }
    this.command({ t: 'open', id, room: this.room })
    // Confirm the worker is ready before the tab commits to this path.
    this.command({ t: 'packet', id, data: 'ping' })
  }
  send(data: string) { this.command({ t: 'packet', id: 0, data }) }

  private async answer(ws: WebSocket, guest: number, sdp: string, trickle: boolean) {
    const trace = new IceTrace(this.log, guest)
    if (!dataOffer(sdp) || this.ports.size >= 14) {
      trace.note(this.ports.size >= 14 ? 'Direct connections at capacity' : 'Invalid offer')
      return post(ws, { t: 'blocked', id: guest })
    }
    const id = ++this.serial
    let pingReceived = false
    let peer: Direct | undefined
    try {
      peer = new Direct(trace,
        () => {
          this.pending.delete(guest)
          this.command({ t: 'open', id, room: this.room, direct: true })
        },
        data => {
          if (!pingReceived && data === 'ping') { pingReceived = true; trace.note('Guest ping received') }
          this.command({ t: 'packet', id, data })
        },
        () => {
          if (this.pending.get(guest) === peer) this.pending.delete(guest)
          this.ports.delete(id)
          this.command({ t: 'close', id })
        }, false)
      this.ports.set(id, peer)
      this.pending.set(guest, peer)
      const answer = await peer.description(sdp, trickle ? {
        description: sdp => post(ws, { t: 'answer', id: guest, sdp }),
        candidate: candidate => post(ws, { t: 'candidate', id: guest, candidate }),
      } : undefined)
      if (ws.readyState !== 1) { peer.close(); return }
      if (!trickle) post(ws, { t: 'answer', id: guest, sdp: answer })
      trace.note('Answer sent')
    } catch (error) {
      trace.note('Answer preparation failed · ' + errorName(error))
      peer?.close()
      post(ws, { t: 'blocked', id: guest })
    }
  }

  private relay(ws: WebSocket, guest: number, reason?: RelayReason) {
    this.pending.get(guest)?.close()
    if (this.routes.has(guest)) return
    const id = ++this.serial
    let last = -Infinity
    const detail = validReason(reason) ? relayReasons[reason] : 'No reason supplied by guest.'
    this.log.add('Relay · ' + (validReason(reason) ? reason + ' · ' : '') + detail, guest)
    this.routes.set(guest, { id, detail })
    this.ports.set(id, {
      send(data, motion) {
        // Cap replaceable motion at ~32 Hz on a cellular uplink. Never
        // delay shots, inventory, team changes or authoritative events.
        if (motion) {
          const now = performance.now()
          if (now - last < 28 || ws.bufferedAmount > 12288) return
          last = now
        }
        post(ws, { t: 'packet', id: guest, data })
      },
      close: () => {
        post(ws, { t: 'detach', id: guest })
        this.detach(guest)
      },
    })
    this.command({ t: 'open', id, room: this.room })
  }
  private detach(guest: number) {
    const id = this.routes.get(guest)?.id
    if (!id) return
    this.log.add('Relay disconnected', guest)
    this.routes.delete(guest)
    this.ports.delete(id)
    this.command({ t: 'close', id })
  }
  message(ws: WebSocket, m: Introduction) {
    if (!('id' in m) || !m.id) return
    const guest = m.id
    if (m.t === 'offer') void this.answer(ws, guest, m.sdp, m.trickle === true)
    if (m.t === 'candidate') this.pending.get(guest)?.addCandidate(m.candidate)
    if (m.t === 'relay') this.relay(ws, guest, m.reason)
    if (m.t === 'detach') this.detach(guest)
    if (m.t === 'packet') {
      const id = this.routes.get(guest)?.id
      if (id) this.command({ t: 'packet', id, data: m.data })
    }
  }
  offline() {
    for (const guest of this.routes.keys()) this.detach(guest)
    for (const peer of this.pending.values()) peer.close()
  }
  close() {
    this.lobby?.close()
    for (const peer of this.ports.values()) {
      peer.send('ended')
      peer.close()
    }
    this.worker.terminate()
  }
}
