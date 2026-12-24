import { validReason, type RelayReason } from './lan-reason.ts'
import type { Peer } from './host.ts'

// One in-memory directory per invite. Each socket belongs to exactly one
// guest or the host. A direct peer leaves the directory after setup.
export type Introduction =
  | { t: 'host'; key: string; bridge?: boolean; rtc?: boolean; trickle?: boolean }
  | { t: 'ready' | 'guest' | 'waiting' }
  | { t: 'found'; id?: number; bridge: boolean; rtc: boolean; trickle?: boolean }
  | { t: 'offer'; sdp: string; id?: number; trickle?: boolean }
  | { t: 'answer'; sdp: string; id: number }
  | { t: 'candidate'; id?: number; candidate: string }
  | { t: 'blocked' | 'detach'; id?: number }
  | { t: 'relay'; id?: number; reason?: RelayReason }
  | { t: 'packet'; id?: number; data: string }

export function dataOffer(sdp: unknown): sdp is string {
  return typeof sdp === 'string' && sdp.length < 14000 && sdp.startsWith('v=0') &&
    /^m=application /m.test(sdp) && !/^m=(?!application )/m.test(sdp)
}

type Guest = {
  socket: Peer
  stage: 'new' | 'waiting' | 'found' | 'offered' | 'answered' | 'relay'
  timer?: ReturnType<typeof setTimeout>
  credit: number
  last: number
  trickle?: boolean
  fromHost?: number
  fromGuest?: number
}

function directCandidate(candidate: unknown): candidate is string {
  return typeof candidate === 'string' && candidate.length <= 768 &&
    (candidate === '' || (/^candidate:[^\r\n]+$/.test(candidate) && / typ (?:host|srflx|prflx)(?: |$)/.test(candidate)))
}

function send(socket: Peer, message: Introduction) {
  if (socket.readyState === 1) socket.send(JSON.stringify(message))
}

export class Introductions {
  private owner?: Peer
  private key = ''
  private bridge = false
  private rtc = true
  private trickle = false
  private guests = new Map<number, Guest>()
  private ids = new Map<Peer, number>()
  private legacy = new WeakSet<Peer>()
  private serial = 0

  open(socket: Peer) {
    if (this.guests.size >= 14) return socket.close(4004, 'Too many introductions')
    const id = ++this.serial
    this.ids.set(socket, id)
    this.guests.set(id, { socket, stage: 'new', credit: 150, last: Date.now() })
    this.expire(id, 18000)
  }
  private expire(id: number, ms: number) {
    const guest = this.guests.get(id)!
    if (guest.timer !== undefined) clearTimeout(guest.timer)
    guest.timer = setTimeout(() => {
      const missing = guest.stage === 'waiting'
      this.release(id)
      if (guest.socket.readyState === 1)
        guest.socket.close(missing ? 4005 : 4000, missing ? 'No host' : 'Introduction timed out')
    }, ms)
  }
  private release(id: number) {
    const guest = this.guests.get(id)
    if (!guest) return
    if (guest.timer !== undefined) clearTimeout(guest.timer)
    this.ids.delete(guest.socket)
    this.guests.delete(id)
  }
  private found(id: number, guest: Guest) {
    guest.stage = 'found'
    this.expire(id, 22000)
    send(guest.socket, { t: 'found', bridge: this.bridge, rtc: this.rtc, ...(this.trickle && { trickle: true, id }) })
  }
  close(socket: Peer) {
    if (socket === this.owner) {
      this.owner = undefined
      // Established LAN peers are independent of this socket. Relayed
      // peers reconnect with their existing 12-second seat reservation.
      for (const [id, guest] of this.guests) {
        if (guest.stage === 'new' || guest.stage === 'waiting') continue
        this.release(id)
        if (guest.socket.readyState === 1) guest.socket.close(4006, 'Host reconnecting')
      }
      return
    }
    const id = this.ids.get(socket)
    if (!id) return
    if (this.owner && this.guests.get(id)?.stage === 'relay') send(this.owner, { t: 'detach', id })
    this.release(id)
  }

  private fromHost(m: Introduction) {
    if (!('id' in m) || !m.id) return
    const guest = this.guests.get(m.id)
    if (!guest || guest.socket.readyState !== 1) return
    if (m.t === 'candidate' && guest.stage === 'answered' && guest.trickle && directCandidate(m.candidate)) {
      const count = guest.fromHost ?? 0
      if (count < 32) send(guest.socket, { t: 'candidate', candidate: m.candidate })
      guest.fromHost = count + 1
      return
    }
    if (guest.stage === 'relay') {
      if (m.t === 'packet' && typeof m.data === 'string' && m.data.length <= 12000) {
        send(guest.socket, { t: 'packet', data: m.data })
      } else if (m.t === 'detach') {
        this.release(m.id)
        guest.socket.close(4000, 'Seat closed')
      }
      return
    }
    if (guest.stage !== 'offered') return
    if (m.t === 'blocked') {
      send(guest.socket, { t: 'blocked' })
    } else if (m.t === 'answer' && dataOffer(m.sdp)) {
      guest.stage = 'answered'
      send(guest.socket, { t: 'answer', id: m.id, sdp: m.sdp })
      // Older clients expect an immediate close. New ones retain the
      // socket until a real ping/pong succeeds on the direct data channel.
      if (this.legacy.has(guest.socket)) {
        this.release(m.id)
        guest.socket.close(1000, 'Introduced')
      }
    }
  }
  message(socket: Peer, data: unknown) {
    if (socket.readyState !== 1) return
    if (data === 'ping' && this.owner === socket) { socket.send('pong'); return }
    if (typeof data !== 'string' || data.length > 20000) return socket.close(1009, 'Bad length')
    let m: Introduction
    try { m = JSON.parse(data) } catch { return socket.close(1007, 'Bad introduction') }
    if (!m || typeof m.t !== 'string') return socket.close(4001, 'Bad introduction')
    if (socket === this.owner) return this.fromHost(m)
    const id = this.ids.get(socket)
    if (!id) return
    const guest = this.guests.get(id)!
    if (guest.stage === 'new' && m.t === 'host' && typeof m.key === 'string' && /^[a-f0-9-]{36}$/.test(m.key)) {
      if (this.key && this.key !== m.key) return socket.close(4004, 'Code in use')
      this.release(id)
      if (this.owner) {
        const old = this.owner
        this.close(old)
        if (old.readyState === 1) old.close(4002, 'Replaced')
      }
      this.owner = socket
      this.key = m.key
      this.bridge = m.bridge === true
      this.rtc = m.rtc !== false
      this.trickle = m.trickle === true
      send(socket, { t: 'ready' })
      for (const [n, g] of this.guests) if (g.stage === 'waiting') this.found(n, g)
      return
    }
    if (m.t === 'guest' && guest.stage === 'new') {
      if (this.owner?.readyState === 1) return this.found(id, guest)
      guest.stage = 'waiting'
      this.expire(id, 7500)
      send(socket, { t: 'waiting' })
      return
    }
    if (m.t === 'offer' && (guest.stage === 'new' || guest.stage === 'found') && dataOffer(m.sdp)) {
      if (this.owner?.readyState !== 1) return socket.close(4005, 'No host')
      if (guest.stage === 'new') this.legacy.add(socket)
      guest.trickle = this.trickle && m.trickle === true && guest.stage === 'found'
      guest.stage = 'offered'
      send(this.owner, { t: 'offer', id, sdp: m.sdp, ...(guest.trickle && { trickle: true }) })
      return
    }
    if (m.t === 'candidate') {
      if (this.owner && guest.trickle && (guest.stage === 'offered' || guest.stage === 'answered') && directCandidate(m.candidate)) {
        const count = guest.fromGuest ?? 0
        if (count < 32) send(this.owner, { t: 'candidate', id, candidate: m.candidate })
        guest.fromGuest = count + 1
      }
      return
    }
    if (this.owner?.readyState === 1 && this.bridge) {
      if (m.t === 'relay' && ['found', 'offered', 'answered'].includes(guest.stage)) {
        if (guest.timer !== undefined) clearTimeout(guest.timer)
        guest.stage = 'relay'
        send(this.owner, { t: 'relay', id, ...(validReason(m.reason) && { reason: m.reason }) })
        send(socket, { t: 'relay' })
        return
      }
      if (guest.stage === 'relay' && m.t === 'packet' && typeof m.data === 'string' && m.data.length <= 1500) {
        const now = Date.now()
        guest.credit = Math.min(150, guest.credit + Math.max(0, now - guest.last) * .128) - 1
        guest.last = now
        if (guest.credit < 0) return socket.close(4003, 'Rate limit')
        // Never take a destination ID from a guest. The local ArenaHost
        // still validates every command and is the only authority on seats.
        send(this.owner, { t: 'packet', id, data: m.data })
        return
      }
    }
    socket.close(4001, 'Invalid introduction')
  }
}
