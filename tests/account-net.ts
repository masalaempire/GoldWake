// Two real sessions, a real local Worker and its D1 database. Never create
// test accounts or enter a matchmaking queue on a deployed game.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { once } from 'node:events'
import { candidate } from '../src/cloudflare/routes.ts'
import { decode, FPS_VERSION, type Order, type Snapshot, type Update } from '../src/arena/protocol.ts'
import { FIRE } from '../src/arena/sim.ts'
import { TICK, withMode, courseForRoom } from '../src/arena/catalog.ts'
import { arenaMap } from '../src/arena/map.ts'
import { FINISH } from '../src/arena/parkour.ts'
import { highwaterRoute } from './highwater-route.ts'
import { COINS_PER_KILL, NAME_RESERVED, parkourCoins, type AccountState } from '../src/shared/account.ts'
import { VERSION, type Message } from '../src/shared/socket.ts'
import { Decoder } from '../src/shared/wire.ts'

const base = new URL(process.env.GAME_URL ?? 'http://127.0.0.1:8787')
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname), 'Run the accounts test on local Wrangler only')
const room = candidate('N')

async function until(done: () => unknown, message: string, timeout = 5000) {
  const end = Date.now() + timeout
  while (!done()) {
    if (Date.now() > end) throw Error('Timed out waiting for ' + message)
    await wait(10)
  }
}

class Player {
  username = 'gw_' + randomBytes(5).toString('hex')
  password = randomBytes(20).toString('hex')
  cookie = ''
  ws?: WebSocket
  frame?: Snapshot
  hello?: Extract<Update, { t: 'hello' }>
  shownName = ''
  credits: number[] = []
  seq = 0

  async account(action = '') {
    const res = await fetch(base.origin + '/api/account' + (action ? '/' + action : ''), {
      redirect: 'error', method: action ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', Origin: base.origin, Cookie: this.cookie },
      body: action ? JSON.stringify(action === 'logout' ? {} : { username: this.username, password: this.password }) : undefined,
    })
    assert.equal(res.status, 200, 'account ' + action)
    const cookie = res.headers.get('Set-Cookie')
    if (cookie) {
      assert.match(cookie, /HttpOnly/)
      this.cookie = cookie.split(';')[0]
    }
    return (await res.json() as AccountState).profile
  }
  send(msg: Order) { this.ws!.send(JSON.stringify(msg)) }
  async join(resume?: string, code = room) {
    const url = new URL('/fps-socket?room=' + code + '&size=5', base)
    url.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:'
    this.frame = this.hello = undefined
    const ws = this.ws = new WebSocket(url, { origin: base.origin, headers: { Cookie: this.cookie } })
    this.shownName = ''
    // A modified client cannot override its username at join or reconnect.
    ws.on('open', () => this.send({ t: 'join', v: FPS_VERSION, name: 'Fake name', resume }))
    ws.on('message', raw => {
      const msg = decode(raw.toString())
      if (msg.t === 'ping') this.send({ t: 'pong', nonce: msg.nonce })
      if (msg.t === 'frame') {
        this.frame = msg
        const self = msg.roster?.find(p => p.id === this.hello?.id)
        if (self) {
          this.shownName = self.name
          assert.equal(self.guest, undefined)
        }
      }
      if (msg.t === 'hello') this.hello = msg
      if (msg.t === 'credit') this.credits.push(msg.coins)
      if (msg.t === 'error') assert.fail(msg.message)
    })
    await until(() => this.frame && this.hello?.tracking, 'signed-in join')
    assert.equal(this.shownName, this.username)
  }
  input(x: number, keys = 0, yaw = 0) {
    const { at, self } = this.frame!
    this.send({ t: 'input', i: { n: ++this.seq, life: self.body.life, x, f: 0, keys,
      yaw, pitch: 0, slot: 0, seen: at, ms: TICK } })
  }
}

const a = new Player(), b = new Player()

async function checkNames() {
  const sea = randomBytes(5).toString('hex')
  const address = (path: string) => new URL(path, base).href.replace(/^http/, 'ws')
  const race = (cookie = '') => {
    const ws = new WebSocket(address('/socket?sea=' + sea), { origin: base.origin, headers: { Cookie: cookie } })
    const decoder = new Decoder()
    let id = 0, error = '', resume = ''
    ws.on('message', raw => {
      const msg = JSON.parse(raw.toString()) as Message
      if (msg.t === 'hello') resume = msg.resume
      if (msg.t === 'world') id = decoder.read(msg.f).self
      if (msg.t === 'no') error = msg.error
    })
    ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', v: VERSION, compact: true })))
    return {
      ws, get ready() { return !!resume }, get me() { return decoder.people.get(id) }, get error() { return error },
      join(name: string) { ws.send(JSON.stringify({ t: 'crew', join: { name, flag: 1, ship: 0, guest: false } })) },
    }
  }
  const guest = race(), late = race()
  let signed: ReturnType<typeof race> | undefined
  try {
    await until(() => guest.ready && late.ready, 'two harbors before signup')
    guest.join(a.username)
    await until(() => guest.me, 'guest aboard before signup')
    assert.equal(guest.me?.guest, true)
    assert.equal((await a.account('register'))?.coins, 0)
    late.join(a.username.toUpperCase())
    await until(() => late.error, 'name check at crew selection')
    assert.equal(late.error, NAME_RESERVED)
    assert.equal(!!late.me, false)
    late.join('Lucky Marlow')
    await until(() => late.me, 'guest can retry on the same socket')
    assert.equal(late.me?.guest, true)
    signed = race(a.cookie)
    await until(() => signed?.ready, 'signed harbor')
    signed.join('SomeoneElse')
    await until(() => signed?.me, 'signed captain')
    assert.equal(signed.me?.name, a.username)
    assert.equal(signed.me?.guest, undefined)
    assert.equal(guest.me?.name, a.username)
    assert.equal(guest.me?.guest, true)
    const arena = new WebSocket(address('/fps-socket?room=' + room + '&size=5'), { origin: base.origin })
    await once(arena, 'open')
    const reply = once(arena, 'message')
    arena.send(JSON.stringify({ t: 'join', v: FPS_VERSION, name: a.username.toUpperCase(), guest: false }))
    const result = decode((await reply)[0].toString())
    arena.close()
    assert.ok(result.t === 'error' && result.fatal && result.message === NAME_RESERVED)
  } finally {
    for (const peer of [guest, late, signed]) if (peer?.ws.readyState === 1) {
      peer.ws.send(JSON.stringify({ t: 'bye' }))
      peer.ws.close(1000)
    }
  }
}
async function duel() {
  const players = [a,b]
  for (let i = 0; i < 140 && players.some(p => p.frame!.self.body.x < 8.95); i++) {
    for (const p of players) p.input(p.frame!.self.body.x < 8.95 ? 1 : 0)
    await wait(16)
  }
  for (let i = 0; i < 12; i++) {
    for (const p of players) p.input(0)
    await wait(16)
  }
  const from = a.frame!.self.body, to = b.frame!.self.body
  assert.ok(from.x > 8.5 && to.x > 8.5)
  a.input(0, FIRE, Math.atan2(to.x - from.x, from.z - to.z))
  await until(() => !b.frame!.self.body.alive, 'lethal hit')
}
// Read the real Worker pose after each command. Even a slow test machine
// cannot accumulate a backlog or steer from an unacknowledged landing.
async function parkour(p: Player, code: string) {
  const before = await p.account('register')
  assert.equal(before?.coins, 0)
  await p.join(undefined, code)
  const body = p.frame!.self.body
  assert.equal(p.frame!.mode, 'parkour')
  const course = courseForRoom(code)
  assert.equal(p.frame!.course, course)
  assert.equal(body.gun, 'knife')
  for (const i of highwaterRoute(() => p.frame!.self.body, TICK, 0, 0, arenaMap('parkour', course))) {
    p.send({ t: 'input', i })
    await until(() => p.frame!.self.ack === i.n, 'parkour input ' + i.n)
    assert.equal(p.frame!.self.body.life, body.life, 'fell before deck ' + (p.frame!.run!.step + 1))
  }
  await until(() => p.frame?.payout === 'saved' && p.credits.length > 0, 'finish receipt')
  assert.equal(p.frame!.run!.step, FINISH)
  assert.equal(p.frame!.run!.falls, 0)
  const coins = parkourCoins(p.frame!.run!.time!) + (p.frame!.podiumBonus ?? 0)
  const res = await fetch(new URL('/api/arena/parkour/leaderboard?course=' + course, base), { headers: { Cookie: p.cookie } })
  assert.equal(res.status, 200)
  const board = await res.json()
  assert.equal(board.personal.username, p.username)
  assert.equal(board.personal.bestMs, Math.floor(p.frame!.run!.time! / 10) * 10)
  assert.ok(board.personal.rank >= 1)
  assert.deepEqual(p.credits, [coins])
  p.send({ t: 'leave' })
  p.ws!.close(1000)
  await p.account('logout')
  assert.deepEqual(await p.account('login'), { ...before, coins })
  console.log(code + ' · ' + FINISH + ' landings · 0 falls · +' + coins + ' coins after re-login · combat totals unchanged')
}
async function combat() {
  assert.equal(await a.account(), null)
  await checkNames()
  const before = await a.account()
  assert.equal(before?.coins, 0)
  await b.account('register')
  await a.join()
  await b.join()
  await duel()
  assert.equal(a.frame?.phase, 'warmup')
  assert.deepEqual(await a.account(), before)
  assert.equal((await b.account())?.deaths, 0)
  a.send({ t: 'start' })
  await until(() => a.frame?.phase === 'buy', 'buy phase')
  const first = b.hello!
  b.ws!.close(4010)
  await until(() => b.ws!.readyState === WebSocket.CLOSED, 'disconnect')
  await b.join(first.resume)
  assert.equal(b.hello?.resumed, true)
  assert.equal(b.hello?.id, first.id)
  await until(() => a.frame?.phase === 'live', 'live round', 17000)
  await duel()
  await until(() => a.frame?.phase === 'result' && a.credits.length > 0, 'round result and committed reward')
  assert.deepEqual(a.credits, [COINS_PER_KILL])
  assert.deepEqual(b.credits, [])
  assert.equal(a.frame?.self.cash, 3900)
  const after = await a.account()
  assert.deepEqual(after, { username: a.username, kills: 1, deaths: 0, assists: 0, headshots: 1, coins: COINS_PER_KILL })
  assert.deepEqual(await b.account(), { username: b.username, kills: 0, deaths: 1, assists: 0, headshots: 0, coins: 0 })
  await a.account('logout')
  assert.equal(await a.account(), null)
  assert.deepEqual(await a.account('login'), after)
  console.log('Race and FPS names, guest reservations, warm-up exclusion, reconnect, private coin credit and saved stats passed.')
}
try {
  if (process.argv.includes('--parkour'))
    await Promise.all([parkour(a, 'NEA-OPEN-R'), parkour(b, withMode(room, 'parkour', 'mossfall'))])
  else await combat()
} finally {
  for (const p of [a,b]) {
    if (p.ws?.readyState === 1) { p.send({ t: 'leave' }); p.ws.close(1000) }
    if (p.cookie) await p.account('logout')
  }
}
