import { randomBytes } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import type { Action, Effect, Frame } from '../src/shared/protocol.ts'
import { Decoder } from '../src/shared/wire.ts'
import { neutral, type Input } from '../src/shared/world.ts'
import { VERSION, type Message, type Command } from '../src/shared/socket.ts'
export { wait }
export const seaCode = () => randomBytes(5).toString('hex').toUpperCase()
export const host = process.env.GAME_URL || 'http://127.0.0.1:8787'
export async function until(fn: () => unknown, name: string, timeout = 7500) {
  const t = performance.now()
  while (!fn()) {
    if (performance.now() - t > timeout) throw Error('Timeout waiting for ' + name)
    await wait(12)
  }
}
export const percentile = (arr: number[], p = 0.5) =>
  Math.round(arr.slice().sort((a, b) => a - b)[Math.floor((arr.length - 1) * p)])
export class SocketPeer {
  compact = true
  deltas = 0
  ws?: WebSocket
  frame?: Frame
  decoder = new Decoder()
  token?: string
  resumed = false
  error = ''
  seq = 0
  roundTrips: number[] = []
  gaps: number[] = []
  confirmed: number[] = []
  pending = new Map<number, number>()
  pingAt = 0
  last = 0
  events: Effect[] = []
  frames = 0
  bytes = 0
  get me() {
    return this.decoder.people.get(this.frame?.self ?? 0)
  }
  get ship() {
    return this.decoder.vessels.get(this.me?.team ?? 0)!
  }
  send(m: Command) {
    this.ws?.send(JSON.stringify(m))
  }
  async connect(sea: string) {
    const url = new URL('/socket', host)
    url.protocol = url.protocol === 'https:' || url.protocol === 'wss:' ? 'wss:' : 'ws:'
    url.searchParams.set('sea', sea)
    this.frame = undefined
    this.pending.clear()
    this.error = ''
    this.decoder = new Decoder()
    const ws = (this.ws = new WebSocket(url))
    ws.onopen = () => this.send({ t: 'hello', v: VERSION, compact: this.compact, resume: this.token })
    ws.onmessage = (event) => {
      if (this.ws !== ws) return
      const now = performance.now()
      this.bytes += event.data.length
      if (event.data === 'pong') {
        this.roundTrips.push(now - this.pingAt)
        this.pingAt = 0
        return
      }
      const obj: Message = JSON.parse(event.data)
      if (obj.t === 'hello') {
        this.token = obj.resume
        this.resumed = obj.resumed
        return
      }
      if (obj.t === 'no') {
        this.error = obj.error
        return
      }
      if (!obj.f) throw Error('No frame returned')
      if (obj.f.d) this.deltas++
      this.frame = this.decoder.read(obj.f)
      this.frames++
      for (const [seq, sent] of this.pending) {
        if (seq > this.frame.ack) break
        if (seq === this.frame.ack) this.confirmed.push(now - sent)
        this.pending.delete(seq)
      }
      if (obj.fx) this.events.push(...obj.fx)
      if (this.last && this.me) this.gaps.push(now - this.last)
      this.last = now
    }
    ws.onerror = (e) => {
      if (ws === this.ws) this.error = 'Socket error ' + String((e as ErrorEvent).message ?? '')
    }
    ws.onclose = (e) => {
      if (ws === this.ws && e.code !== 1000) this.error = 'Closed ' + e.code + ' ' + e.reason
    }
    await until(() => this.frame || this.error, 'socket welcome', 14000)
    if (this.error) throw Error(this.error)
  }
  async join(n: number, ship = 0, helpers = false) {
    const last = this.me?.team
    this.send({ t: 'crew', join: { name: 'Guest ' + n, ship, flag: n % 8, helpers } })
    await until(
      () => this.error || (this.me && (ship ? this.me.team === ship : this.me.team !== last)),
      'joining a ship',
    )
    if (this.error) throw Error(this.error)
  }
  ping() {
    if (!this.pingAt) {
      this.pingAt = performance.now()
      this.ws?.send('ping')
    }
  }
  drive(data: Partial<Input> = {}) {
    this.pending.set(this.seq + 1, performance.now())
    this.send({ t: 'in', i: { ...neutral(), ...data, seq: ++this.seq } })
  }
  action(kind: Action = 'use', arg?: number, input: Partial<Input> = {}) {
    this.send({ t: 'do', kind, arg, i: { ...neutral(), ...input, seq: ++this.seq } })
  }
  close(interrupt = false) {
    const ws = this.ws
    if (ws?.readyState === 1) {
      if (!interrupt) this.send({ t: 'bye' })
      ws.close(interrupt ? 4000 : 1000)
    }
    this.ws = undefined
  }
}
