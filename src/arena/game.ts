import { cleanName } from '../shared/protocol.ts'
import { History, MAX_REWIND, trace } from './aim.ts'
import { RECOVERY_MS } from './inputs.ts'
import {
  BUY_TIME, CT, TERRORIST, DEFUSE_HALF, DEFUSE_WIN, DEFUSE_ROUND_TIME, FUSE_TIME, PLANT_TIME, DEFUSE_TIME, LIMIT_CASH, PRIMARY, ROUND_TIME, START_CASH, WEAPONS, WIN_SCORE, clip, isItem,
  type ArenaMode, type Item, type Side, type Size, type WeaponId,
} from './catalog.ts'
import { arenaMap, blocked, distance, siteAt, type ArenaMap, type Vec } from './map.ts'
import {
  pack, unpack, type Board, type BombState, type Effect, type Entry, type Hazard, type Score, type Self, type Snapshot,
} from './protocol.ts'
import { purchase } from './shop.ts'
import { DROP, FIRE, JUMP, RELOAD, USE, copyBody, drive, eyes, fresh, live, load, valid, type Body, type Input } from './sim.ts'
import { fly, toss, type Throwable } from './utility.ts'

const INPUT_MARGIN = 35
type Player = Self & {
  score: Score; base: Body; budget: number; direct: boolean; respawn: number; lastChat: number
  wounds: Map<number, number>
}
const zero = () => ({ kills: 0, deaths: 0, assists: 0, heads: 0, damage: 0 })
const entry = (p: Player): Entry => ({ id: p.score.id, name: p.score.name, side: p.score.side })
const reward = (p: Player, n: number) => { p.cash = Math.min(LIMIT_CASH, p.cash + n) }
const initial = (): Board => ({ phase: 'warmup', scores: [0, 0], until: 0, round: 0, winner: -1, reason: '' })

// One match owns only players, a short pose history and live grenades.
// Callers supply elapsed server time. No render or transport dependencies.
export class Arena {
  size: Size
  readonly mode: ArenaMode
  readonly map: ArenaMap
  bomb?: BombState
  private lastUse = 0
  private dropper = 0
  private dropUntil = 0
  now = 0
  board = initial()
  players = new Map<number, Player>()
  events: Effect[] = []
  hazards: Throwable[] = []
  history = new History()
  revision = 0
  private serial = 0
  private friends: boolean
  constructor(size: Size, friends = false, mode: ArenaMode = 'elimination') {
    this.size = size
    this.friends = friends
    this.mode = mode
    this.map = arenaMap(mode)
  }
  // Map insertion order keeps the host's seat through a brief disconnect
  // and passes it to the next player after an actual departure.
  get host() { return this.friends ? this.players.keys().next().value : undefined }

  private team(side: Side) { return [...this.players.values()].filter(p => p.score.side === side) }
  private get full() { return this.players.size === this.size * 2 && [...this.players.values()].every(p => p.score.online) }
  private reset(p: Player, keep = false) {
    const side = p.score.side
    const index = this.team(side).indexOf(p)
    const old = p.body, b = fresh(old.id, ++this.serial, side, index, this.map)
    if (keep && old.alive) {
      for (const l of Object.values(old.belt)) b.belt[WEAPONS[l.id].slot] = load(l.id)
      b.gun = (b.belt[PRIMARY] ?? b.belt[2])!.id
      b.armor = old.armor
      b.helmet = old.helmet
    }
    p.body = b
    p.base = copyBody(b)
    p.budget = INPUT_MARGIN
    p.wounds.clear()
    p.purchases = []
    p.respawn = 0
  }
  join(id: number, raw: string, preferred?: number) {
    const name = cleanName(raw)
    if (!name) return 'Choose a name first.'
    if (this.players.has(id) || this.players.size >= this.size * 2) return 'Arena full. Try a different size or a private room.'
    const left = this.team(0).length, right = this.players.size - left
    const side = preferred === 0 || preferred === 1 ? preferred : (left <= right ? 0 : 1)
    if ((side === 0 ? left : right) >= this.size) return 'That team is full. Try Auto or the other team.'
    const body = fresh(id, 0, side, 0, this.map)
    const p: Player = { body, base: body, budget: 0, direct: false, ack: 0, cash: START_CASH, purchases: [],
      score: { id, name, side, online: true, ping: 0, ...zero() },
      respawn: 0, lastChat: -1000, wounds: new Map() }
    this.players.set(id, p)
    this.reset(p)
    if (this.board.phase === 'live' || this.board.phase === 'result' || this.board.phase === 'end') {
      p.body.alive = false
      p.body.hp = 0
    }
    this.revision++
    this.ready()
  }
  change(id: number, side: Side) {
    const p = this.players.get(id)
    if (!p || p.score.side === side || (side !== 0 && side !== 1)) return
    if (this.board.phase !== 'warmup') return 'Teams are locked for this match.'
    if (this.team(side).length >= this.size) return 'That team is full.'
    p.score.side = side
    this.hazards = this.hazards.filter(g => g.owner !== id)
    this.reset(p)
    this.revision++
  }
  online(id: number, active: boolean) {
    const p = this.players.get(id)
    if (!p) return
    if (!active) this.releaseBomb(p)
    p.score.online = active
    p.body.keys = 0
    p.body.aim = false
    p.body.vx = p.body.vz = 0
    this.revision++
    this.ready()
  }
  // Only a direct guest can replay a short window of missing commands.
  // Credit still comes exclusively from elapsed host time. A reconnect
  // (including a change to Relay) cannot bank movement while disconnected.
  inputRoute(id: number, direct: boolean) {
    const p = this.players.get(id)!
    if (p.direct || direct) p.budget = Math.min(p.budget, INPUT_MARGIN)
    p.direct = direct
  }
  remove(id: number) {
    const leaving = this.players.get(id)
    if (!leaving) return
    this.releaseBomb(leaving)
    this.players.delete(id)
    this.revision++
    this.hazards = this.hazards.filter(h => h.owner !== id)
    if (!this.players.size) {
      this.board = initial()
      this.bomb = undefined
      this.history.frames.length = 0
      this.events.length = 0
      return
    }
    if (this.board.phase === 'end' || this.board.phase === 'warmup') return
    if (!this.team(0).length || !this.team(1).length) {
      this.finish(this.team(0).length ? 0 : 1, 'Forfeit', true)
    } else if (this.board.phase === 'live') this.checkWipe()
  }
  private ready() {
    if (this.board.phase !== 'warmup' || !this.full) return
    this.begin()
  }
  start(id: number) {
    if (id !== this.host) return 'Only the room host can start the game.'
    if (this.board.phase !== 'warmup') return 'The match is already underway.'
    if ([...this.players.values()].some(p => !p.score.online)) return 'Waiting for a player to reconnect.'
    if (!this.team(0).length || !this.team(1).length) return 'Each team needs a player.'
    this.begin()
  }
  private begin() {
    for (const p of this.players.values()) {
      Object.assign(p.score, zero())
      p.cash = START_CASH
    }
    this.buyPhase()
  }
  private buyPhase() {
    const b = this.board
    b.round++
    const halftime = this.mode === 'defusal' && b.round === DEFUSE_HALF + 1
    if (halftime) {
      // Scores stay with the teams as each switches its role and spawn.
      b.scores.reverse()
      for (const p of this.players.values()) {
        p.score.side = (1 - p.score.side) as Side
        p.cash = START_CASH
      }
    }
    this.bomb = undefined
    this.dropper = this.dropUntil = 0
    b.winner = -1
    b.reason = ''
    b.phase = 'buy'
    b.until = this.now + BUY_TIME
    this.hazards.length = 0
    this.history.frames.length = 0
    for (const p of this.players.values()) this.reset(p, b.round > 1 && !halftime)
    if (this.mode === 'defusal') {
      const attackers = this.team(TERRORIST)
      const carrier = attackers[(b.round - 1) % attackers.length]
      if (carrier) this.bomb = { carrier: carrier.body.id }
    }
    this.revision++
  }
  buy(id: number, item: Item, life: number) {
    const p = this.players.get(id)
    if (!p || !isItem(item) || p.body.life !== life) return 'Shop unavailable.'
    return purchase(p, p.base, item, this.board.phase)
  }
  chat(id: number, raw: string, team: boolean) {
    const p = this.players.get(id)
    if (!p || typeof raw !== 'string' || typeof team !== 'boolean' || p.lastChat + 650 > this.now) return
    const text = Array.from(raw.replace(/\s+/g, ' ').trim()).slice(0, 140).join('')
    if (!text) return
    p.lastChat = this.now
    this.events.push({ t: 'chat', sender: entry(p), team, text })
  }

  input(id: number, i: Input) {
    const p = this.players.get(id)
    if (!p || !valid(i) || i.n <= p.ack || i.life !== p.body.life) return
    p.ack = i.n
    // Permit small bursts after jitter, but never accumulate movement or
    // reload time by sending more packets than the server clock allows.
    const ms = Math.min(i.ms, p.budget)
    p.budget -= ms
    const command = ms === i.ms ? i : { ...i, ms }
    const edge = i.keys & ~p.body.keys
    const shot = drive(p.body, command, this.board.phase, this.map)
    if (this.bomb && this.board.phase === 'live') this.objective(p, command, edge)
    if (!shot || this.board.phase === 'result' || this.board.phase === 'end') return
    const gun = shot.gun
    if (gun === 'smoke' || gun === 'bomb') {
      this.hazards.push(toss(++this.serial, this.now, p.body, gun))
      this.events.push({ t: 'shot', id, gun, origin: eyes(p.body), impacts: [], n: i.n })
      return
    }
    // The client timestamps the last rendered remote scene. Bound the
    // requested rewind by server-measured RTT and an absolute hard ceiling.
    const rewind = Math.min(MAX_REWIND, p.score.ping ? p.score.ping + 55 : MAX_REWIND)
    const time = clip(i.seen, this.now - rewind, this.now)
    const targets = this.history.frames.length ? this.history.sample(time) : [...this.players.values()].map(q => q.body)
    const { hits, impacts, origin } = trace(p.body, shot, targets, this.board.phase === 'warmup', this.map)
    this.events.push({ t: 'shot', id, gun, origin, impacts, n: i.n })
    for (const hit of hits.values()) {
      const q = this.players.get(hit.id)
      if (q && hit.life === q.body.life) this.damage(p, q, hit.damage, hit.head, gun, origin, i.n)
    }
    this.checkWipe()
  }
  private damage(p: Player, q: Player, raw: number, head: boolean, gun: WeaponId, from: Vec, n: number) {
    const b = q.body
    if (!b.alive || (p !== q && p.score.side === q.score.side)) return
    let dealt = raw
    if (head && b.helmet) {
      dealt -= Math.min(40, Math.round(dealt * .4))
      b.helmet = false
    } else if (!head && b.armor > 0) {
      const absorbed = Math.min(b.armor, Math.round(dealt * .38))
      dealt -= absorbed
      b.armor -= absorbed
    }
    dealt = Math.min(dealt, b.hp)
    b.hp -= dealt
    b.alive = b.hp > 0
    if (p !== q) {
      p.score.damage += dealt
      q.wounds.set(p.score.id, (q.wounds.get(p.score.id) ?? 0) + dealt)
      this.events.push({ t: 'hit', to: p.score.id, damage: dealt, head, kill: !b.alive, n })
    }
    this.events.push({ t: 'hurt', to: q.score.id, damage: dealt, name: p.score.name, gun, from, hp: b.hp })
    this.revision++
    if (b.alive) return
    this.releaseBomb(q)
    q.score.deaths++
    if (p !== q) {
      p.score.kills++
      if (head) p.score.heads++
      if (this.board.phase === 'live') reward(p, gun === 'knife' ? 650 : 300)
    }
    const helper = [...q.wounds].filter(([id, dmg]) => dmg >= 20 && id !== p.score.id && this.players.has(id))
      .sort((a, b) => b[1] - a[1])[0]
    const assist = helper && this.players.get(helper[0])
    if (assist) {
      assist.score.assists++
      if (this.board.phase === 'live') reward(assist, 150)
    }
    this.events.push({ t: 'kill', killer: entry(p), victim: entry(q), gun, head, assist: assist && entry(assist) })
    if (this.board.phase === 'warmup') q.respawn = this.now + 1800
  }
  private clearUse() {
    if (!this.bomb) return
    delete this.bomb.actor
    delete this.bomb.progress
  }
  private releaseBomb(p: Player) {
    const b = this.bomb
    if (!b) return
    if (b.actor === p.body.id) this.clearUse()
    if (b.carrier !== p.body.id) return
    b.carrier = 0
    b.pos = { x: p.body.x, y: p.body.y + .15, z: p.body.z }
    this.dropper = p.body.id
    this.dropUntil = this.now + 900
  }
  private objective(p: Player, i: Input, edge: number) {
    const b = this.bomb!, body = p.body
    if (!body.alive || !p.score.online) return
    if (!b.site && b.carrier === body.id && (edge & DROP)) {
      this.releaseBomb(p)
      return
    }
    const close = b.pos && distance(eyes(body), b.pos) < 2.35 && !blocked(eyes(body), b.pos, this.map)
    if (!b.site && !b.carrier && close && body.side === TERRORIST &&
        (this.dropper !== body.id || this.now >= this.dropUntil)) {
      // Use to retrieve. The planter can hold the same key to plant.
      if (i.keys & USE) {
        b.carrier = body.id
        delete b.pos
      }
    }
    const site = siteAt(body, this.map)
    const planting = !b.site && b.carrier === body.id && !!site && body.side === TERRORIST
    const defusing = !!b.site && body.side === CT && close
    const holding = !!(i.keys & USE) && !(i.keys & (FIRE | JUMP | RELOAD | DROP)) &&
      Math.abs(i.f) < .1 && Math.abs(i.x) < .1 && !i.slot && body.grounded &&
      Math.hypot(body.vx, body.vz) < .6
    if ((!planting && !defusing) || !holding) {
      if (b.actor === body.id) this.clearUse()
      return
    }
    if (b.actor && b.actor !== body.id) return
    b.actor = body.id
    b.progress = (b.progress ?? 0) + i.ms
    this.lastUse = this.now
    if (planting && b.progress >= PLANT_TIME) {
      b.site = site!.id
      b.pos = { x: body.x, y: .15, z: body.z }
      b.carrier = 0
      this.clearUse()
      this.board.until = this.now + FUSE_TIME
      reward(p, 300)
      this.revision++
    } else if (defusing && b.progress >= DEFUSE_TIME) {
      reward(p, 300)
      this.finish(CT, 'Bomb defused')
    }
  }
  private checkWipe() {
    if (this.board.phase !== 'live') return
    const a = this.team(0).some(p => p.body.alive), b = this.team(1).some(p => p.body.alive)
    if (this.mode === 'defusal') {
      if (!a) this.finish(TERRORIST, 'Counter-Terrorists eliminated')
      else if (!b && !this.bomb?.site) this.finish(CT, 'Terrorists eliminated')
    } else if (!a || !b) this.finish(a ? 0 : b ? 1 : -1, 'Elimination')
  }
  private finish(winner: -1 | Side, reason: string, forfeit = false) {
    const b = this.board
    b.winner = winner
    b.reason = reason
    if (winner !== -1 && !forfeit) b.scores[winner]++
    for (const p of this.players.values()) reward(p, p.score.side === winner ? 2600 : 1900)
    const completed = this.mode === 'defusal' ? Math.max(...b.scores) >= DEFUSE_WIN || b.round >= DEFUSE_HALF * 2
      : Math.max(...b.scores) >= WIN_SCORE
    if (!forfeit && completed && this.mode === 'defusal') {
      b.winner = b.scores[0] === b.scores[1] ? -1 : b.scores[0] > b.scores[1] ? 0 : 1
    }
    b.phase = forfeit || completed ? 'end' : 'result'
    this.bomb = undefined
    b.until = this.now + (b.phase === 'end' ? 15000 : 3700)
    this.hazards.length = 0
    this.revision++
  }
  private timeout() {
    if (this.mode === 'defusal') {
      const planted = this.bomb?.site
      if (planted && this.bomb?.pos) this.events.push({ t: 'burst', pos: this.bomb.pos, smoke: false })
      this.finish(planted ? TERRORIST : CT, planted ? 'Bomb detonated' : 'Time expired')
      return
    }
    const strength = (s: Side) => this.team(s).reduce((n, p) => n + (p.body.alive ? 1000 + p.body.hp : 0), 0)
    const d = strength(0) - strength(1)
    this.finish(d > 0 ? 0 : d < 0 ? 1 : -1, 'Time up')
  }
  private explode(g: Throwable) {
    const owner = this.players.get(g.owner)
    if (!owner) return
    for (const p of this.players.values()) {
      if (!p.body.alive) continue
      const center = { x: p.body.x, y: p.body.y + .87 - p.body.duck * .29, z: p.body.z }
      const d = distance(center, g)
      if (d >= 6.5 || blocked(g, center, this.map)) continue
      this.damage(owner, p, Math.max(1, Math.round(118 * (1 - Math.max(0, d - 1) / 5.5))),
        false, 'bomb', { x: g.x, y: g.y, z: g.z }, 0)
    }
    this.checkWipe()
  }
  advance(ms: number) {
    this.now += ms
    const b = this.board
    for (const p of this.players.values()) {
      p.budget = Math.min(p.direct ? RECOVERY_MS : 96, p.budget + ms)
      if (p.respawn && p.respawn <= this.now && b.phase === 'warmup') this.reset(p)
    }
    if (this.bomb?.actor && this.now - this.lastUse > 500) this.clearUse()
    if (live(b.phase)) {
      for (const g of this.hazards.slice()) {
        if (!live(this.board.phase)) break
        fly(g, Math.min(ms, Math.max(0, g.until - this.now + ms)), this.map)
        if (this.now < g.until) continue
        if (g.kind === 'smoke') {
          g.kind = 'cloud'
          g.until = this.now + 10000
          g.y += .9
        } else {
          this.hazards.splice(this.hazards.indexOf(g), 1)
          if (g.kind === 'cloud') continue
          this.explode(g)
        }
        this.events.push({ t: 'burst', pos: { x: g.x, y: g.y, z: g.z }, smoke: g.kind === 'cloud' })
      }
    }
    if (!b.until || this.now < b.until) return
    if (b.phase === 'buy') {
      b.phase = 'live'
      b.until = this.now + (this.mode === 'defusal' ? DEFUSE_ROUND_TIME : ROUND_TIME)
      for (const p of this.players.values()) {
        p.purchases = []
        // Keep at most the ordinary spawn margin for host/guest tick
        // alignment. Never carry a full recovery window out of the shop.
        p.budget = p.direct ? Math.min(INPUT_MARGIN, p.budget) : 0
      }
    } else if (b.phase === 'live') this.timeout()
    else if (b.phase === 'result') this.buyPhase()
    else if (b.phase === 'end') {
      this.board = initial()
      this.bomb = undefined
      for (const p of this.players.values()) {
        Object.assign(p.score, zero())
        this.reset(p)
        p.cash = START_CASH
      }
      this.ready()
    }
    this.revision++
  }

  sample() {
    const all = [...this.players.values()]
    const poses = all.map(p => pack(p.body))
    this.history.push(this.now, poses.map(unpack))
    const roster = all.map(p => p.score)
    const host = this.board.phase === 'warmup' ? this.host : undefined
    const hazards: Hazard[] = this.hazards.map(({ id, kind, x, y, z, until }) => ({ id, kind, x, y, z, until }))
    return (id: number, full: boolean): Snapshot => {
      const { body, ack, cash, purchases } = this.players.get(id)!
      return { t: 'frame', at: this.now, ...this.board, ...(this.mode === 'defusal' && { mode: this.mode, bomb: this.bomb }), ...(host !== undefined && { host }),
        self: { body, ack, cash, purchases },
        poses, hazards, ...(full && { roster }) }
    }
  }
}
