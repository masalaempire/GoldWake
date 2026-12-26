// Exercise the actual browser protocol on either real-time host. Uses unique
// private room codes so a check cannot join an existing public match.
import { strict as assert } from 'node:assert'
import { setTimeout as wait } from 'node:timers/promises'
import { candidate } from '../src/cloudflare/routes.ts'
import { decode, FPS_VERSION, type Order, type Update, type Snapshot, type Score } from '../src/arena/protocol.ts'
import { FIRE, type Input } from '../src/arena/sim.ts'
import { TICK, type Item } from '../src/arena/catalog.ts'

const endpoint = process.env.GAME_URL ?? 'http://127.0.0.1:4173'
const room = candidate('N')
const peers: Player[] = []
async function until(test: () => unknown, label: string, max = 5000) {
  const start = performance.now()
  while (!test()) {
    if (performance.now() - start > max) throw Error('Timed out waiting for ' + label)
    await wait(8)
  }
}
class Player {
  ws!: WebSocket
  id = 0
  code = ''
  seq = 0
  frame!: Snapshot
  roster: Score[] = []
  events: Update[] = []
  gaps: number[] = []
  confirms: number[] = []
  sent = new Map<number, number>()
  last = 0
  get me() { return this.frame.self.body }
  send(order: Order) { this.ws.send(JSON.stringify(order)) }
  async connect(name: string, size: number, resume?: string, full = false) {
    peers.push(this)
    const url = new URL('/fps-socket', endpoint)
    url.protocol = url.protocol === 'https:' || url.protocol === 'wss:' ? 'wss:' : 'ws:'
    url.searchParams.set('room', room)
    url.searchParams.set('size', String(size))
    const ws = this.ws = new WebSocket(url)
    ws.onopen = () => this.send({ t: 'join', name, v: FPS_VERSION, resume })
    ws.onmessage = ev => {
      const m = decode(ev.data)
      if (m.t === 'ping') return this.send({ t: 'pong', nonce: m.nonce })
      if (m.t === 'hello') { this.code = m.resume; this.id = m.id }
      if (m.t !== 'frame') { this.events.push(m); return }
      const now = performance.now(), when = this.sent.get(m.self.ack)
      if (when) {
        this.confirms.push(now - when)
        this.sent.delete(m.self.ack)
      }
      if (this.last) this.gaps.push(now - this.last)
      this.last = now
      this.frame = m
      if (m.roster) this.roster = m.roster
    }
    await until(() => this.frame || ws.readyState === 3, 'join', 8000)
    if (!full) assert.ok(this.frame, 'expected to join ' + JSON.stringify(this.events))
    return this
  }
  buy(item: Item) { this.send({ t: 'buy', item, life: this.me.life }) }
  input(options: Partial<Input> = {}) {
    const n = ++this.seq
    this.sent.set(n, performance.now())
    this.send({ t: 'input', i: { n, life: this.me.life, x: 0, f: 0, yaw: 0, pitch: 0,
      ms: TICK, keys: 0, slot: 0, seen: this.frame.at, ...options } })
  }
  leave() { if (this.ws.readyState === 1) { this.send({ t: 'leave' }); this.ws.close(1000) } }
}
const pct = (arr: number[], p: number) => [...arr].sort((a, b) => a - b)[Math.floor(arr.length * p)]?.toFixed(1)
try {
  const a = await new Player().connect('Anchor', 1)
  assert.equal(a.frame.phase, 'warmup')
  a.buy('corsair')
  await until(() => a.me.gun === 'corsair', 'free warmup buy')
  a.input({ keys: FIRE })
  await until(() => a.events.some(e => e.t === 'shot' && e.impacts[0]?.kind === 'target'), 'warmup bullseye')
  const b = await new Player().connect('Bow', 1)
  await until(() => a.frame.phase === 'buy', 'round setup')
  assert.equal(a.me.gun, 'flint')
  assert.notEqual(a.me.side, b.me.side)
  assert.equal(a.frame.self.cash, 1000)
  b.buy('riptide')
  a.buy('twin')
  await until(() => a.me.gun === 'twin' && b.events.some(e => e.t === 'error' && !e.fatal), 'server pricing')
  assert.equal(a.frame.self.cash, 150)
  const extra = await new Player().connect('Extra', 1, undefined, true)
  assert.ok(extra.events.some(e => e.t === 'error' && e.fatal))
  b.ws.close(4010, 'Simulated interruption')
  await until(() => a.roster.some(q => q.id === b.id && !q.online), 'reservation')
  const c = await new Player().connect('Reconnect', 1, b.code)
  assert.equal(c.id, b.id)
  assert.ok(c.events.some(e => e.t === 'hello' && e.resumed))
  assert.equal(c.frame.round, 1)

  const squad = await Promise.all(Array.from({ length: 10 }, (_, i) => new Player().connect('Squad ' + i, 5)))
  await until(() => squad.every(p => p.roster.length === 10), '5v5 roster')
  assert.equal(squad.filter(p => p.me.side === 0).length, 5)
  assert.equal(a.roster.length, 2)
  const [one, mate, rival] = [squad[0], squad.find(p => p.me.side === squad[0].me.side && p !== squad[0])!,
    squad.find(p => p.me.side !== squad[0].me.side)!]
  one.send({ t: 'chat', team: true, text: 'Flank left' })
  await until(() => mate.events.some(e => e.t === 'chat'), 'team chat')
  for (let i = 0; i < 120; i++) {
    for (const p of squad) p.input({ x: 1, yaw: i / 24, keys: FIRE })
    await wait(16)
  }
  assert.ok(!rival.events.some(e => e.t === 'chat'))
  assert.ok(squad.every(p => Math.abs(p.me.z) === 20.6 && p.me.belt[2]!.mag === 1))
  const gaps = squad.flatMap(p => p.gaps), confirms = squad.flatMap(p => p.confirms)
  assert.ok(squad.every(p => p.confirms.length > 10))
  console.log('5v5 • frame gap median', pct(gaps, .5), 'ms • p95', pct(gaps, .95),
    'ms • input confirmation median', pct(confirms, .5), 'ms')
  for (const p of squad) p.leave()
  await until(() => a.frame.phase === 'live', 'buy phase end', 17000)
  a.buy('vest')
  for (let i = 0; i < 140 && [a, c].some(p => p.me.x < 8.95); i++) {
    for (const p of [a, c]) p.input({ x: p.me.x < 8.95 ? 1 : 0 })
    await wait(16)
  }
  // Let the target coast to rest before aiming. Otherwise the server can
  // rewind to a still-moving pose and a valid spread sample can miss.
  for (let i = 0; i < 12; i++) {
    for (const p of [a, c]) p.input()
    await wait(16)
  }
  assert.ok(a.me.x > 8.5 && c.me.x > 8.5)
  assert.ok([a, c].every(p => Math.abs(p.me.vx) < .05))
  assert.ok(a.frame.poses.every(p => p[11] === undefined), 'guests use the original weapon models')
  assert.equal(a.me.armor, 0)
  const when = performance.now()
  const yaw = Math.atan2(c.me.x - a.me.x, a.me.z - c.me.z)
  a.input({ keys: FIRE, yaw })
  await until(() => a.events.some(e => e.t === 'hit' && e.kill), 'confirmed kill')
  const hitMs = performance.now() - when
  await until(() => c.frame.phase === 'result' && a.roster.some(p => p.kills === 1), 'round result')
  assert.deepEqual(c.frame.scores, [1, 0])
  assert.equal(c.frame.clutch?.id, a.id)
  assert.equal(c.frame.clutch?.gun, 'twin')
  assert.equal(c.frame.mvp, undefined)
  assert.equal(c.me.hp, 0)
  assert.ok(c.events.some(e => e.t === 'kill' && e.head && e.killer.id === a.id))
  assert.ok(!c.events.some(e => e.t === 'hit'))
  assert.equal(a.frame.self.cash, 3050)
  await until(() => a.frame.round === 2 && c.me.alive, 'next buy')
  assert.equal(a.frame.clutch, undefined)
  assert.equal(a.me.gun, 'twin')
  assert.equal(c.me.gun, 'flint')
  console.log('1v1 • buy, reconnect, hitscan headshot, score, payout, next round • hit received within',
    hitMs.toFixed(1), 'ms')
} finally {
  for (const p of peers) p.leave()
}
