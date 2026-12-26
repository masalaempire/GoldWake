import assert from 'node:assert/strict'
import test from 'node:test'
import { BUY_TIME, type Size } from '../src/arena/catalog.ts'
import { ArenaHost, type Peer } from '../src/arena/host.ts'
import { decode, encode, FPS_VERSION, unpack, type Update, type Snapshot } from '../src/arena/protocol.ts'
import { defaults } from '../src/arena/rules.ts'
import { FIRE } from '../src/arena/sim.ts'
import type { ArenaKill, Identity } from '../src/arena/progress.ts'
import { NAME_RESERVED, NAME_UNAVAILABLE } from '../src/shared/account.ts'

function lobby(code: string, size: Size = 1) {
  const saved: ArenaKill[] = [], peers: Peer[] = []
  const host = new ArenaHost(size, code, () => {}, {
    ticket: t => t === 'verified' ? 'beijing' : undefined,
    identify: (name, session) => session ? { name: 'Captain', session } : { name: String(name) },
    record: async kill => { saved.push(kill); return 1 },
  })
  const game = host.game
  function connect(session?: string, fields = {}) {
    const received: Update[] = []
    const peer: Peer = { readyState: 1, bufferedAmount: 0, close() {}, send(data) { received.push(decode(data)) } }
    peers.push(peer)
    const send = (message: object) => host.message(peer, JSON.stringify(message))
    host.open(peer, session)
    send({ t: 'join', v: FPS_VERSION, name: 'Star', ...fields })
    const hello = received.find(m => m.t === 'hello')!
    assert.ok(hello)
    return { received, send, hello, peer }
  }
  function fire(id = 1, pitch = 0) {
    const shooter = game.players.get(id)!.body, victim = game.players.get(2)!.body
    Object.assign(shooter, { x: 9, z: 20.6 })
    Object.assign(victim, { x: 9, z: -20.6 })
    game.sample()
    game.input(id, { n: 1, life: shooter.life, x: 0, f: 0, keys: FIRE, ms: 8, seen: game.now, yaw: 0, pitch, slot: 0 })
    assert.equal(victim.hp, 0)
  }
  const close = () => { for (const peer of peers) host.close(peer, true) }
  return { saved, host, game, connect, fire, close }
}

test('public and standard private round winners earn a private credit, including across reconnect', async () => {
  for (const code of ['QABCDEFGHI', 'NABCDEFGHI', 'BJ-AABCDEFGHI']) {
    const { saved, host, game, connect, fire, close } = lobby(code)
    try {
      const first = connect('original-session')
      const other = connect('other-session')
      host.close(first.peer)
      const resumed = connect('another-session', { resume: first.hello.resume })
      assert.equal(resumed.hello.tracking, true)
      game.advance(BUY_TIME)
      fire()
      assert.equal(game.board.phase, 'result')
      assert.equal(saved.length, 1)
      assert.equal(saved[0].killer, 'original-session')
      assert.equal(saved[0].victim, 'other-session')
      assert.equal(saved[0].headshot, true)
      await Promise.resolve()
      assert.ok(resumed.received.some(m => m.t === 'credit'))
      assert.ok(!other.received.some(m => m.t === 'credit'))
      assert.ok(!JSON.stringify(other.received).includes('session'))
    } finally { close() }
  }
})

test('warm-up, local games, custom settings and guest submissions cannot write progress', () => {
  for (const kind of ['warmup', 'local', 'custom', 'guest']) {
    const { saved, game, connect, fire, close } = lobby(kind === 'local' ? 'LABCD2345' : 'NABCDEFGHI', 5)
    try {
      const session = kind === 'guest' ? undefined : 'player'
      const a = connect(session, { accountId: 'client', session: 'client', coins: 10000 })
      connect(session)
      if (kind === 'guest' || kind === 'local') assert.equal(a.hello.tracking, undefined)
      a.send({ t: 'kill', killer: 1, victim: 2, coins: 1000 })
      if (kind === 'custom') a.send({ t: 'configure', rules: { ...defaults('elimination'), speed: 2 } })
      if (kind !== 'warmup') {
        a.send({ t: 'start' })
        game.advance(BUY_TIME)
      }
      fire()
      assert.equal(saved.length, 0, kind)
    } finally { close() }
  }
})

test('an online seat keeps the verified name or guest label across chat and reconnects', () => {
  const { game, connect, host, close } = lobby('BJ-AABCDEFGHI', 5)
  try {
    const a = connect(undefined, { ticket: 'verified', name: 'Fake', guest: true })
    const b = connect(undefined, { name: 'Star', guest: false, session: 'fake' })
    const first = game.players.get(a.hello.id)!.score
    assert.equal(first.name, 'Captain')
    assert.equal(first.guest, undefined)
    assert.equal(game.players.get(b.hello.id)?.score.guest, true)
    b.send({ t: 'chat', text: 'Ahoy', team: false, sender: first })
    assert.deepEqual(a.received.find(m => m.t === 'chat')?.sender,
      { id: b.hello.id, name: 'Star', side: 1, guest: true })
    host.close(b.peer)
    const again = connect('different', { resume: b.hello.resume, name: 'Captain' })
    assert.equal(again.hello.resumed, true)
    assert.equal(again.hello.tracking, undefined)
    assert.equal(game.players.get(again.hello.id)?.score.name, 'Star')
    assert.equal(game.players.get(again.hello.id)?.score.guest, true)
  } finally { close() }
})

test('only trusted equipped finishes reach poses, and a reserved seat keeps them on reconnect', () => {
  for (const room of ['NABCDEFGHI', 'BJ-AABCDEFGHI', 'LABCD2345']) {
    const host = new ArenaHost(5, room, () => {}, {
      identify: (raw, session) => ({ name: String(raw), session,
        equipped: { flint: 'breakwater-flint', knife: 'breakwater-knife', fin: 'foundry-ada' } }),
      record: async () => 0,
    })
    const connect = (session?: string, resume?: string) => {
      const messages: Update[] = []
      const peer: Peer = { readyState: 1, bufferedAmount: 0, close() {}, send(value) { messages.push(decode(value)) } }
      host.open(peer, session)
      host.message(peer, JSON.stringify({ t: 'join', name: 'Plover', v: FPS_VERSION, resume,
        equipped: { flint: 'foundry-flint' }, skin: 'foundry-flint' }))
      return { peer, hello: messages.find(m => m.t === 'hello')! }
    }
    const signed = connect('private-token'), guest = connect()
    try {
      const local = room.startsWith('L')
      assert.deepEqual(signed.hello.equipped, local ? undefined : { flint: 'breakwater-flint', knife: 'breakwater-knife' })
      assert.equal(guest.hello.equipped, undefined)
      const data = encode(host.game.sample()(guest.hello.id, true))
      assert.doesNotMatch(data, /private-token|equipped|breakwater-knife|owned|coins/)
      const poses = (decode(data) as Snapshot).poses
      assert.equal(unpack(poses[0]).skin, local ? undefined : 'breakwater-flint')
      assert.equal(unpack(poses[1]).skin, undefined)
      poses[0][11] = 999
      assert.equal(unpack(poses[0]).skin, undefined)
      poses[0][11] = 17
      assert.equal(unpack(poses[0]).skin, undefined, 'cannot display a knife on a pistol')
      host.close(signed.peer)
      const resumed = connect(undefined, signed.hello.resume)
      assert.equal(resumed.hello.resumed, true)
      assert.deepEqual(resumed.hello.equipped, signed.hello.equipped)
      host.close(resumed.peer, true)
    } finally { host.close(signed.peer, true); host.close(guest.peer, true) }
  }
})

test('only one pending identity check per socket, no abandoned seats or fail-open names', async () => {
  let lookups = 0
  let finish!: (identity: Identity) => void
  const pending = new Promise<Identity>(resolve => { finish = resolve })
  const host = new ArenaHost(5, 'BJ-AABCDEFGHI', () => {}, {
    ticket: () => undefined,
    identify: async name => {
      lookups++
      if (name === 'pending') return pending
      if (name === 'reserved') return { error: NAME_RESERVED }
      throw Error('private database failure')
    },
    record: async () => 0,
  })
  const replies: Update[] = []
  function open() {
    const peer: Peer = { readyState: 1, bufferedAmount: 0, close() {}, send(data) { replies.push(decode(data)) } }
    host.open(peer)
    const join = (name: string, ticket?: string) =>
      host.message(peer, JSON.stringify({ t: 'join', v: FPS_VERSION, name, ticket, guest: false }))
    return { peer, join }
  }
  const a = open()
  a.join('pending')
  a.join('different')
  assert.equal(lookups, 1)
  host.close(a.peer)
  finish({ name: 'Too late' })
  open().join('forged', 'bad')
  open().join('reserved')
  open().join('unavailable')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(lookups, 3)
  assert.equal(host.seats, 0)
  assert.equal(host.count, 0)
  assert.deepEqual(replies.filter(m => m.t === 'error' && m.fatal).map(m => m.t === 'error' && m.message),
    ['Your play ticket expired. Please rejoin.', NAME_RESERVED, NAME_UNAVAILABLE])
})

test('assists follow the host score and resetting private settings restores progress', () => {
  const { saved, game, connect, fire, close } = lobby('NABCDEFGHI', 5)
  try {
    const a = connect('killer')
    connect('victim')
    connect('helper')
    a.send({ t: 'configure', rules: { ...defaults('elimination'), infinite: true } })
    a.send({ t: 'configure', rules: defaults('elimination') })
    a.send({ t: 'start' })
    game.advance(BUY_TIME)
    const player = game.players.get(3)!.body, target = game.players.get(2)!.body
    Object.assign(player, { x: 9, z: 12 })
    target.x = 9
    game.sample()
    game.input(3, { n: 1, life: player.life, x: 0, f: 0, keys: FIRE, ms: 8, seen: game.now,
      yaw: 0, pitch: -.02, slot: 0 })
    assert.equal(target.hp, 40)
    assert.equal(saved.length, 0)
    fire()
    assert.equal(saved[0].helper, 'helper')
    assert.equal(saved[0].killer, 'killer')
  } finally { close() }
})

test('powder bomb self-kills are excluded, enemy bomb kills count in Bomb Defusal', () => {
  const { saved, game, connect, close } = lobby('BJ-QABCDEFGHID')
  try {
    connect(undefined, { ticket: 'verified' })
    connect('victim')
    game.advance(BUY_TIME)
    for (const player of game.players.values()) Object.assign(player.body, { x: 0, z: 37, y: 0 })
    game.hazards.push({ id: 1, owner: 1, x: 0, y: .8, z: 37, velocity: { x: 0, y: 0, z: 0 },
      kind: 'bomb', until: game.now })
    game.advance(8)
    assert.equal(game.players.get(1)?.score.deaths, 1)
    assert.equal(saved.length, 1)
    assert.equal(saved[0].mode, 'defusal')
    assert.equal(saved[0].killer, 'beijing')
    assert.equal(saved[0].victim, 'victim')
    assert.equal(saved[0].headshot, false)
  } finally { close() }
})
