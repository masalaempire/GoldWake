import { Arena } from './game.ts'
import { readInputs } from './inputs.ts'
import { encode, FPS_VERSION, type Order, type Update } from './protocol.ts'
import { TICK, arenaMode, courseForRoom, localRoom, publicRoom, type Size } from './catalog.ts'
import type { Progress } from './progress.ts'
import { readLoadout, type Loadout } from './skins.ts'
import { NAME_UNAVAILABLE, PODIUM_BONUSES, parkourCoins } from '../shared/account.ts'

export interface Peer {
  readyState: number
  bufferedAmount: number
  direct?: boolean
  send(data: string): void
  sendMotion?(data: string): void
  close(code: number, reason: string): void
}
type Connection = {
  id: number; token: string; seen: number; credit: number; updated: number
  ping: number; nonce: number; revision: number
  session?: string; checking?: boolean
}
export const GRACE_MS = 12000

// Shared by the local WebSocket endpoint and one Durable Object per arena.
// Movement is sampled at 64 Hz. A shot is resolved and its results sent in
// the message handler, without waiting for the next movement snapshot.
export class ArenaHost {
  game: Arena
  private peers = new Map<Peer, Connection>()
  private grace = new Map<string, { id: number; expire: number }>()
  private sessions = new Map<number, string>()
  private progress?: Progress
  private serial = 0
  private last = 0
  private next = 0
  private timer?: ReturnType<typeof setTimeout>
  private onEmpty: () => void
  private room: string
  constructor(size: Size, room: string, onEmpty = () => {}, progress?: Progress) {
    this.game = new Arena(size, !publicRoom(room), arenaMode(room), courseForRoom(room))
    this.room = room
    this.onEmpty = onEmpty
    if (progress && !localRoom(room)) {
      this.progress = progress
      this.game.onElimination = (killer, victim, headshot, helper) => {
        void this.saveKill(progress, killer, victim, headshot, helper)
      }
      this.game.onFinish = id => { void this.saveFinish(progress, id) }
    }
  }
  private async saveFinish(progress: Progress, id: number) {
    const player = this.game.players.get(id), session = this.sessions.get(id)
    const run = player?.score.run
    if (!player || !run || run.time === undefined || !session) return
    const elapsedMs = run.time, coins = parkourCoins(elapsedMs)
    player.payout = 'saving'
    let paid = 0
    try {
      paid = await progress.finish?.({ id: crypto.randomUUID(), session, elapsedMs, course: courseForRoom(this.room) }) ?? 0
    } catch { /* The write may have committed even if its reply never arrived. */ }
    // The runner can start again, disconnect or reconnect while a write is in flight.
    const bonus = paid - coins
    const saved = bonus === 0 || PODIUM_BONUSES.some(value => value === bonus)
    if (player.score.run === run) {
      player.payout = saved ? 'saved' : 'unconfirmed'
      if (saved && bonus) player.podiumBonus = bonus
    }
    for (const [peer, seat] of this.peers) if (seat.id === id) {
      if (saved) this.send(peer, { t: 'credit', coins: paid })
      else this.refuse(peer, 'Could not confirm your Parkour reward. Check your account balance.')
    }
  }
  private async saveKill(progress: Progress, id: number, target: number, headshot: boolean, assist?: number) {
    if (this.game.mode === 'parkour') return
    const killer = this.sessions.get(id), victim = this.sessions.get(target)
    const helper = assist ? this.sessions.get(assist) : undefined
    if (!killer && !victim && !helper) return
    try {
      const coins = await progress.record({ id: crypto.randomUUID(), mode: this.game.mode, killer, victim, helper, headshot })
      if (coins && killer) for (const [peer, seat] of this.peers)
        if (seat.id === id) this.send(peer, { t: 'credit', coins })
    } catch {
      for (const [peer, seat] of this.peers)
        if (this.sessions.has(seat.id) && (seat.id === id || seat.id === target || seat.id === assist))
          this.refuse(peer, 'Could not confirm this elimination in your account.')
    }
  }
  get count() { return this.peers.size }
  get seats() {
    return this.game.board.phase === 'end' ? this.game.size * 2 : this.game.players.size
  }
  open(ws: Peer, session?: string) {
    const now = Date.now()
    if (this.count >= 24) return ws.close(4004, 'Arena busy')
    this.peers.set(ws, { id: 0, token: '', seen: now, credit: 150, updated: now, ping: 0, nonce: 0, revision: -1, session })
    if (this.timer === undefined) {
      this.last = now
      this.next = now + TICK
      this.timer = setTimeout(() => this.tick(), TICK)
    }
  }
  private send(ws: Peer, msg: Update) {
    if (ws.readyState !== 1) return
    if (ws.sendMotion && msg.t === 'frame' && !msg.roster) ws.sendMotion(encode(msg))
    else ws.send(encode(msg))
  }
  private refuse(ws: Peer, message: string, fatal = false, full = false) {
    this.send(ws, { t: 'error', message, fatal, full })
    if (fatal) {
      this.close(ws, true)
      ws.close(4004, 'Cannot join')
    }
  }
  private async join(ws: Peer, c: Connection, m: Extract<Order, { t: 'join' }>) {
    // Older clients cannot decode burst state or render the expanded catalog.
    if (m.v !== FPS_VERSION)
      return this.refuse(ws, 'Refresh Goldwake to join this arena.', true)
    const now = Date.now()
    if (typeof m.resume === 'string' && m.resume) {
      const saved = this.grace.get(m.resume)
      if (saved && now < saved.expire) {
        c.id = saved.id
        this.grace.delete(m.resume)
      }
      for (const [other, seat] of this.peers) {
        if (other !== ws && seat.id && seat.token === m.resume) {
          this.peers.delete(other)
          other.close(4002, 'Reconnected')
          c.id = seat.id
          break
        }
      }
    }
    const resumed = !!c.id
    if (!c.id) {
      // Resolve a fresh seat once. A reconnect retains its server-assigned
      // name, guest label and credit session even when changing routes.
      let name = m.name, session: string | undefined, equipped: Loadout | undefined
      if (this.progress) {
        c.checking = true
        c.seen = now
        const ticket = typeof m.ticket === 'string' && this.progress.ticket ? this.progress.ticket(m.ticket) : undefined
        if (m.ticket && this.progress.ticket && !ticket)
          return this.refuse(ws, 'Your play ticket expired. Please rejoin.', true)
        try {
          const result = this.progress.identify(m.name, c.session ?? ticket)
          const identity = result instanceof Promise ? await result : result
          if (this.peers.get(ws) !== c || ws.readyState !== 1) return
          if ('error' in identity) return this.refuse(ws, identity.error, true)
          name = identity.name
          session = identity.session
          if (session) equipped = readLoadout(identity.equipped)
        } catch {
          if (this.peers.get(ws) === c) this.refuse(ws, NAME_UNAVAILABLE, true)
          return
        }
      }
      const id = ++this.serial
      const err = this.game.join(id, name, m.side, m.rules, !session && (!!this.progress || localRoom(this.room)), equipped)
      if (err) return this.refuse(ws, err, true, this.game.players.size >= this.game.size * 2)
      c.id = id
      c.seen = Date.now()
      if (session) this.sessions.set(id, session)
    } else this.game.online(c.id, true)
    this.game.inputRoute(c.id, ws.direct === true)
    c.token = crypto.randomUUID()
    this.send(ws, { t: 'hello', id: c.id, resume: c.token, size: this.game.size, resumed, room: this.room,
      equipped: this.game.players.get(c.id)?.equipped,
      ...(ws.direct && { fastInputs: true }), ...(this.sessions.has(c.id) && { tracking: true }) })
    this.ping(ws, c, Date.now())
    this.send(ws, this.game.sample()(c.id, true))
  }
  private ping(ws: Peer, c: Connection, now: number) {
    c.ping = now
    c.nonce = crypto.getRandomValues(new Uint32Array(1))[0] || 1
    this.send(ws, { t: 'ping', nonce: c.nonce })
  }
  message(ws: Peer, data: unknown) {
    const c = this.peers.get(ws)
    if (!c) return
    if (typeof data !== 'string' || data.length > 1500) return ws.close(1009, 'Bad length')
    const now = Date.now()
    c.credit = Math.min(150, c.credit + Math.max(0, now - c.updated) * .128)
    c.updated = now
    if (--c.credit < 0) return ws.close(4003, 'Rate limit')
    if (data === 'ping') { if (ws.readyState === 1) ws.send('pong'); return }
    let m: Order
    try { m = JSON.parse(data) } catch { return ws.close(1007, 'Bad message') }
    if (!m || typeof m.t !== 'string') return
    if (!c.id) {
      if (m.t === 'join' && !c.checking) void this.join(ws, c, m)
      return
    }
    c.seen = now
    const game = this.game, id = c.id
    switch (m.t) {
      case 'leave':
        this.close(ws, true)
        ws.close(1000, 'Left arena')
        return
      case 'pong': {
        if (c.nonce && c.nonce === m.nonce) {
          c.nonce = 0
          const p = game.players.get(id)!
          p.score.ping = Math.min(9999, Math.max(1, now - c.ping))
          c.revision = -1
        }
        break
      }
      case 'input': game.input(id, m.i); break
      case 'restart': game.restart(id, m.life); break
      case 'spectate': game.spectate(id, m.life, m.enabled); break
      case 'inputs': {
        if (!ws.direct) return
        const inputs = readInputs(m)
        const p = game.players.get(id)!
        if (!inputs || m.life !== p.body.life) return
        // Charge every new command, but only once across overlapping
        // packets. Late copies can never fire again or rewind the player.
        const fresh = inputs.filter(i => i.n > p.ack)
        c.credit -= Math.max(0, fresh.length - 1)
        if (c.credit < 0) return ws.close(4003, 'Rate limit')
        for (const i of fresh) game.input(id, i)
        break
      }
      case 'configure': {
        const err = game.configure(id, m.rules)
        if (err) this.refuse(ws, err)
        break
      }
      case 'start': {
        const err = game.start(id)
        if (err) this.refuse(ws, err)
        break
      }
      case 'chat': game.chat(id, m.text, m.team); break
      case 'side': {
        const err = game.change(id, m.side)
        if (err) this.refuse(ws, err)
        break
      }
      case 'buy': {
        const err = game.buy(id, m.item, m.life)
        if (err) this.refuse(ws, err)
        break
      }
    }
    this.flush()
  }
  close(ws: Peer, intentional = false) {
    const c = this.peers.get(ws)
    if (!c) return
    this.peers.delete(ws)
    if (!c.id) return
    if (intentional) {
      this.sessions.delete(c.id)
      this.game.remove(c.id)
    } else {
      this.game.online(c.id, false)
      this.grace.set(c.token, { id: c.id, expire: Date.now() + GRACE_MS })
    }
  }
  private flush() {
    if (!this.game.events.length) return
    for (const fx of this.game.events.splice(0)) {
      const data = JSON.stringify(fx)
      for (const [ws, c] of this.peers) {
        if (!c.id || ws.readyState !== 1 || ('to' in fx && c.id !== fx.to)) continue
        if (fx.t === 'chat' && fx.team && this.game.players.get(c.id)?.score.side !== fx.sender.side) continue
        ws.send(data)
      }
    }
  }
  private tick() {
    const now = Date.now(), g = this.game
    for (const [token, s] of this.grace) {
      if (s.expire > now) continue
      g.remove(s.id)
      this.sessions.delete(s.id)
      this.grace.delete(token)
    }
    if (!this.count && !this.grace.size) {
      this.timer = undefined
      this.onEmpty()
      return
    }
    g.advance(Math.min(250, Math.max(0, now - this.last)))
    this.last = now
    this.flush()
    const get = g.players.size ? g.sample() : undefined
    for (const [ws, c] of this.peers) {
      if (now - c.seen > (c.id ? 10000 : 6500) || ws.readyState !== 1) {
        this.close(ws)
        if (ws.readyState === 1) ws.close(4000, 'Timed out')
        continue
      }
      if (!c.id || !get) continue
      const due = now - c.ping > (c.nonce ? 4000 : 1500)
      if (due) this.ping(ws, c, now)
      // Never queue a long train of obsolete poses on a slow connection.
      if (ws.bufferedAmount > 16384) { c.revision = -1; continue }
      this.send(ws, get(c.id, due || c.revision !== g.revision))
      c.revision = g.revision
    }
    // Anchor to the previous deadline. Chaining a fresh delay from 'now'
    // adds scheduler overhead to every tick, steadily reducing the send rate.
    this.next = Math.max(now + 1, this.next + TICK)
    this.timer = setTimeout(() => this.tick(), Math.max(1, Math.round(this.next - Date.now())))
  }
}
