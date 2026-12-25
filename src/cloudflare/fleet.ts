import type { Mode, RosterClient } from '../client/net.ts'
import type { Action, ChatMessage, Join, Effect, Frame } from '../shared/protocol.ts'
import { roomCode } from '../shared/protocol.ts'
import { Decoder } from '../shared/wire.ts'
import { Match } from '../server/match.ts'
import { Practice } from '../server/practice.ts'
import { TICK, angle, type Input } from '../shared/world.ts'
import { VERSION, type Command, type Message } from '../shared/socket.ts'
import { packet } from '../edge/packet.ts'
import { findPublicRace, findRace, raceSocket } from './routes.ts'
import { ConnectionTiming } from './timing.ts'

const invitation = roomCode(new URLSearchParams(location.search).get('sea'))

// Frequent changes travel at up to 30 Hz. A key press, release or station
// action always goes immediately. Holding still does not flood the connection.
export class Fleet implements RosterClient {
  findRace = findRace
  timing = new ConnectionTiming()
  mode: Mode = 'live'
  connected = false
  room = false
  latency = 0
  invited = invitation
  current?: Frame
  onFrame: (f: Frame) => void = () => {}
  onNotice: (e: Effect[]) => void = () => {}
  onRefusal: (s: string) => void = () => {}
  onStatus: (s: string) => void = () => {}
  onError: (s: string) => void = () => {}
  private socket?: WebSocket
  private sea = invitation
  private finding?: AbortController
  private timer = 0
  private retry = 0
  private generation = 0
  private resume = ''
  private lostAt = 0
  private inflight?: Promise<void>
  private sim?: Match
  private local?: Practice
  private decoder = new Decoder()
  private lastInput?: Input
  private lastSent = 0
  private pending?: Join
  private pings = 0

  constructor() {
    window.addEventListener('pagehide', () => this.leave())
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) location.reload()
    })
  }
  private send(msg: Command) {
    const s = this.socket
    if (s?.readyState === WebSocket.OPEN) {
      if ((msg.t === 'in' || msg.t === 'do') && msg.i) this.timing.record(msg.i.seq, performance.now())
      s.send(JSON.stringify(msg))
    }
  }
  private leave() {
    this.generation++
    this.finding?.abort()
    this.finding = undefined
    clearInterval(this.timer)
    clearTimeout(this.retry)
    this.send({ t: 'bye' })
    this.socket?.close(1000, 'Harbor')
    this.socket = undefined
    this.connected = false
    this.room = false
    this.inflight = undefined
    this.resume = ''
    this.current = undefined
    this.pending = undefined
    this.lostAt = 0
    this.sim = undefined
    this.local = undefined
    this.lastInput = undefined
    this.latency = 0
    this.pings = 0
  }
  private fail(why: string) {
    this.leave()
    this.onStatus('Disconnected')
    this.onError(why)
  }
  // The harbor socket is usually connected before a player signs in. Pick
  // up the new cookie on the same sea without moving a seated player.
  refreshAccount() {
    if (this.mode !== 'live' || this.pending || this.current?.players.some(p => p.id === this.current?.self)) return
    const sea = this.sea
    this.leave()
    if (!sea) { void this.connect(); return }
    this.onStatus('Connecting…')
    const task = this.inflight = this.open(this.generation)
    void task.then(() => { if (this.inflight === task) this.inflight = undefined })
  }
  async connect(mode: Mode = 'live') {
    if (mode === 'live' && this.inflight) return this.inflight
    this.leave()
    this.mode = mode
    this.decoder = new Decoder()
    if (mode === 'practice') {
      this.practice()
      return
    }
    this.onStatus('Connecting…')
    const task = this.inflight = this.startLive(this.generation)
    await task
    if (this.inflight === task) this.inflight = undefined
  }
  private async startLive(gen: number) {
    if (invitation) return this.open(gen)
    const check = this.finding = new AbortController()
    const selected = await findPublicRace(check.signal, () => this.onStatus('Checking Asia-Pacific routes…'))
    if (this.generation !== gen || check.signal.aborted) {
      selected.socket?.close()
      return
    }
    this.finding = undefined
    this.sea = selected.code
    this.onStatus('Joining open sea…')
    return this.open(gen, selected.socket)
  }
  private open(gen: number, probeSocket?: WebSocket): Promise<void> {
    return new Promise<void>((resolve) => {
      const ws = this.socket = probeSocket?.readyState === WebSocket.OPEN ? probeSocket : raceSocket(this.sea)
      const alive = () => this.generation === gen && ws === this.socket
      const stalled = () => {
        // A dead connection may never finish its closing handshake. Resume
        // on a new socket while the server is still holding the seat.
        ws.onclose = ws.onmessage = ws.onopen = null
        ws.close(4000, 'Timeout')
        disconnected(4000)
      }
      const timeout = setTimeout(() => {
        if (alive() && !this.connected) stalled()
      }, 6500)
      let last = performance.now(),
        ping = 0
      const hello = () => {
        if (!alive()) {
          ws.close()
          return
        }
        this.send({ t: 'hello', v: VERSION, compact: true, resume: this.resume || undefined })
      }
      const probe = () => {
        if (!alive()) return
        const now = performance.now()
        const playing = this.current && this.decoder.people.has(this.current.self)
        if (!document.hidden && now - last > (playing ? 4500 : 9000)) return stalled()
        if (ws.readyState !== WebSocket.OPEN) return
        if (!ping || now - ping > 6500) {
          ping = now
          ws.send('ping')
          if (!document.hidden && this.current && !playing) this.send({ t: 'watch' })
        }
      }
      ws.onmessage = (e) => {
        if (!alive()) return
        last = performance.now()
        if (e.data === 'pong') {
          const sample = last - ping
          if (ping && sample < 4000) {
            this.latency = this.pings++ ? Math.round(0.67 * this.latency + 0.33 * sample) : Math.round(sample)
          }
          ping = 0
          return
        }
        const msg = JSON.parse(e.data) as Message
        if (msg.t === 'hello') {
          clearTimeout(timeout)
          const playing = this.current?.players.some((p) => p.id === this.current?.self)
          if (playing && !msg.resumed) {
            this.fail('Your ship left the race while you were offline. Rejoin from the harbor.')
            resolve()
            return
          }
          const reconnect = !!this.lostAt
          this.timing = new ConnectionTiming()
          this.latency = this.pings = 0
          this.decoder = new Decoder()
          this.resume = msg.resume
          this.connected = true
          this.room = true
          this.lostAt = 0
          this.lastInput = undefined
          this.onStatus('Connected')
          if (reconnect && playing) this.onNotice([{ type: 'toast', text: 'Back online' }])
          if (this.pending && !msg.resumed) this.send({ t: 'crew', join: this.pending })
          this.timer = window.setInterval(probe, 3000)
          probe()
          resolve()
        } else if (msg.t === 'no') {
          this.pending = undefined
          this.onRefusal(msg.error)
        } else if (msg.t === 'world') {
          const f = this.decoder.read(msg.f)
          if (this.decoder.people.has(f.self)) {
            this.pending = undefined
            f.replayMs = this.timing.receive(last, f.ack, msg.f.me[6], this.latency)
          }
          this.current = f
          this.onFrame(f)
          if (msg.fx?.length) this.onNotice(msg.fx)
        }
      }
      const disconnected = (code: number) => {
        clearTimeout(timeout)
        if (!alive()) {
          resolve()
          return
        }
        clearInterval(this.timer)
        this.connected = false
        this.room = false
        this.lostAt ||= performance.now()
        if (code === 4001 || code === 4002 || code === 4003 || performance.now() - this.lostAt > 9500) {
          this.fail(
            code === 4001
              ? 'The game was updated. Refresh this tab.'
              : 'Lost the connection to the race. Rejoin from the harbor.',
          )
          resolve()
          return
        }
        this.onStatus('Reconnecting…')
        this.retry = window.setTimeout(
          () => {
            if (!alive()) {
              resolve()
              return
            }
            void this.open(gen).then(resolve)
          },
          Math.min(1500, 250 + (performance.now() - this.lostAt) * 0.28),
        )
      }
      ws.onclose = e => disconnected(e.code)
      if (ws.readyState === WebSocket.OPEN) hello()
      else ws.onopen = hello
    })
  }
  private practice() {
    const m = (this.sim = new Match(crypto.getRandomValues(new Uint32Array(1))[0])),
      practice = this.local = new Practice(m)
    this.connected = this.room = true
    this.onStatus('Practice')
    let last = performance.now(),
      carry = 0,
      rev = -1
    this.timer = window.setInterval(() => {
      const now = performance.now()
      carry += Math.min((now - last) / 1000, 0.25)
      last = now
      if (!m.players.has(1)) return
      while (carry >= TICK) {
        practice.think()
        m.step()
        carry -= TICK
      }
      this.current = this.decoder.read(packet(m, 1, rev))
      rev = m.lootRevision
      this.onFrame(this.current)
      const fx = m.events.splice(0).filter((e) => m.visible(e, 1))
      if (fx.length) this.onNotice(fx)
    }, 1000 / 30)
  }
  crew(join: Join) {
    if (this.sim) {
      const error = this.local!.join(1, join)
      if (error) this.onRefusal(error)
      return
    }
    this.pending = join
    if (this.connected) this.send({ t: 'crew', join })
  }
  chat(message: ChatMessage) {
    if (this.sim) this.sim.chat(1, message)
    else if (this.connected) this.send({ t: 'chat', message })
  }
  controls(i: Input) {
    if (this.sim) {
      this.sim.input(1, i)
      return
    }
    if (!this.connected || !this.socket || this.socket.bufferedAmount > 32768) return
    const old = this.lastInput,
      now = performance.now(),
      gap = now - this.lastSent
    const digital =
      !old ||
      !old.forward !== !i.forward ||
      !old.right !== !i.right ||
      old.forward * i.forward < 0 ||
      old.right * i.right < 0 ||
      old.run !== i.run ||
      old.aim !== i.aim ||
      old.deck !== i.deck ||
      old.station !== i.station
    const changed =
      !old ||
      Math.abs(angle(i.yaw - old.yaw)) > 0.001 ||
      Math.abs(i.pitch - old.pitch) > 0.001 ||
      i.forward !== old.forward ||
      i.right !== old.right
    if (!digital && gap < (changed ? 32 : i.forward || i.right ? 100 : 2000)) return
    this.send({ t: 'in', i })
    this.lastSent = now
    this.lastInput = i
  }
  act(kind: Action, arg?: number, input?: Input) {
    if (this.sim) {
      if (input) this.sim.input(1, input)
      this.sim.act(1, kind, arg)
      return
    }
    if (!this.connected) return
    this.send({ t: 'do', kind, arg, i: input })
    this.lastInput = input
    if (input) this.lastSent = performance.now()
  }
  link() {
    const url = new URL(location.origin)
    if (this.sea) url.searchParams.set('sea', this.sea)
    return url.href
  }
}
