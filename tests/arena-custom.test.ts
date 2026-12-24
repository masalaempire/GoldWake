import assert from 'node:assert/strict'
import test from 'node:test'
import { BUY_TIME, TICK, type ArenaMode } from '../src/arena/catalog.ts'
import { Arena } from '../src/arena/game.ts'
import { ArenaHost, type Peer } from '../src/arena/host.ts'
import { arenaMap, BREAKWATER, FOUNDRY, overlaps, siteAt } from '../src/arena/map.ts'
import { decode, encode, FPS_VERSION, type Snapshot, type Update } from '../src/arena/protocol.ts'
import { defaults, readRules, type Rules } from '../src/arena/rules.ts'
import { FIRE, RUN, type Input } from '../src/arena/sim.ts'
import { Prediction } from '../src/arena/client/prediction.ts'

const rush: Rules = { ...defaults('elimination'), rounds: 5, loadout: 'knife', seconds: 30, speed: 2 }
const setup = (rules: Partial<Rules>, mode: ArenaMode = 'elimination') => {
  const a = new Arena(5, true, mode)
  assert.equal(a.join(1, 'Star', 0, { ...defaults(mode), ...rules }), undefined)
  assert.equal(a.join(2, 'Anchor', 1), undefined)
  assert.equal(a.start(1), undefined)
  return a
}
function input(a: Arena, id: number, patch: Partial<Input>): Input {
  const p = a.players.get(id)!
  return { n: p.ack + 1, life: p.body.life, keys: 0, x: 0, f: 0, yaw: p.body.yaw,
    pitch: 0, ms: TICK, seen: a.now, slot: 0, ...patch }
}
const frame = (a: Arena, id = 1) => decode(encode(a.sample()(id, true))) as Snapshot

test('private game settings reject invalid or partial values and strip unknown fields', () => {
  for (const value of [null, {}, [], 2, { rounds: 1 }, ...[
    { rounds: -1 }, { rounds: 31 }, { rounds: 2.5 }, { seconds: 0 }, { seconds: 1e9 },
    { map: 'unknown' }, { speed: 3 }, { speed: -.5 }, { speed: '1' }, { speed: .55 }, { speed: NaN },
    { loadout: 'bomb' }, { loadout: '__proto__' }, { damage: 'any' }, { infinite: 1 },
  ].map(p => ({ ...rush, ...p }))]) assert.equal(readRules(value), undefined)
  assert.deepEqual(readRules({ ...rush, side: 0, admin: true }), rush)
  for (const speed of [.5, 1, 1.75, 2.5]) assert.equal(readRules({ ...rush, speed })?.speed, speed)
})

test('only a private or local host can configure warm-up, including after host transfer', () => {
  const publicGame = new Arena(2)
  assert.match(publicGame.join(1, 'Fox', 0, rush)!, /creator/)
  publicGame.join(1, 'Fox')
  assert.ok(publicGame.configure(1, rush))
  assert.equal(frame(publicGame).rules, undefined)
  const a = new Arena(5, true)
  a.join(1, 'Fox')
  assert.ok(a.join(2, 'Gull', 1, rush))
  assert.equal(a.players.size, 1)
  a.join(2, 'Gull')
  const old = frame(a, 2)
  assert.ok(a.configure(2, rush))
  assert.ok(a.configure(1, { ...rush, speed: 100 }))
  assert.equal(frame(a, 2).self.body.life, old.self.body.life)
  assert.equal(a.configure(1, { ...rush, map: 'foundry' }), undefined)
  const guest = frame(a, 2)
  assert.equal(guest.rules?.speed, 2)
  assert.equal(guest.self.body.z, 38)
  assert.notEqual(guest.self.body.life, old.self.body.life)
  assert.equal(guest.self.body.gun, 'knife')
  assert.deepEqual(Object.keys(guest.self.body.belt), ['3'])
  assert.ok(a.buy(2, 'long', guest.self.body.life))
  a.remove(1)
  assert.equal(a.host, 2)
  assert.equal(a.configure(2, defaults('elimination')), undefined)
  assert.equal(a.map, BREAKWATER)
  assert.equal(frame(a, 2).rules, undefined)
  a.join(3, 'Sky')
  a.start(2)
  assert.ok(a.configure(2, rush))
  a.advance(BUY_TIME)
  assert.ok(a.configure(2, rush))
  a.remove(2); a.remove(3)
  assert.equal(a.rules, undefined)
})

test('high speed movement, prediction, ammo and map are identical on the host and guest', () => {
  const a = setup({ ...rush, map: 'foundry', speed: 2.5, infinite: true, loadout: 'corsair' })
  const prediction = new Prediction()
  assert.equal(a.board.until, 3000)
  a.advance(3000)
  assert.equal(a.board.until - a.now, 30000)
  prediction.accept(frame(a), 0, true)
  assert.equal(prediction.map.solids, FOUNDRY.solids)
  assert.equal(prediction.map.sites.length, 0)
  for (let t = 1; t <= 140; t++) {
    a.advance(TICK)
    // Hold the original movement heading. The replicated pose includes recoil.
    const i = input(a, 1, { keys: RUN | FIRE, f: 1, slot: 3, yaw: Math.PI, pitch: 0 })
    prediction.apply(i)
    a.input(1, i)
    const body = a.players.get(1)!.body
    assert.deepEqual(prediction.body, body)
    assert.equal(body.gun, 'corsair')
    assert.ok(Math.abs(body.x) < .0001)
    assert.equal(body.belt[1]?.mag, 25)
    if (t === 16) assert.ok(body.z > -34)
    if (t % 8 === 0) prediction.accept(frame(a), t * TICK, false)
  }
  assert.ok(a.events.filter(e => e.t === 'shot').length > 15)
  assert.ok(a.players.get(1)!.body.z < -27, 'high speed cannot pass through spawn cover')
})

test('one hit kills bypass armor, headshots only suppress body hits and powder bombs', () => {
  for (const damage of ['lethal', 'heads', 'normal'] as const) {
    const a = setup({ damage })
    const p = a.players.get(1)!, q = a.players.get(2)!
    assert.equal(!!a.buy(1, 'bomb', p.body.life), damage === 'heads')
    assert.equal(!!a.buy(2, 'vest', q.body.life), damage !== 'normal')
    a.advance(BUY_TIME)
    p.body.x = q.body.x = 9
    a.sample()
    a.input(1, input(a, 1, { keys: FIRE, pitch: -.018, slot: 2 }))
    // Equip the pistol after a grenade purchase.
    for (let j = 0; j < 16; j++) {
      a.advance(TICK)
      a.input(1, input(a, 1, {}))
    }
    a.input(1, input(a, 1, { keys: FIRE, pitch: -.018 }))
    assert.equal(q.body.hp, damage === 'heads' ? 100 : damage === 'lethal' ? 0 : 63)
    if (damage === 'heads') {
      for (let j = 0; j < 65; j++) { a.advance(TICK); a.input(1, input(a, 1, {})) }
      a.input(1, input(a, 1, { keys: FIRE }))
      assert.equal(q.body.alive, false)
    }
  }
})

test('fixed round count plays through the last round and resets awards for the rematch', () => {
  const a = setup({ ...rush, rounds: 3, loadout: 'flint' })
  for (let i = 1; i <= 3; i++) {
    assert.equal(a.board.round, i)
    assert.equal(a.board.clutch, undefined)
    assert.equal(a.board.mvp, undefined)
    a.advance(3000)
    a.players.get(1)!.body.x = a.players.get(2)!.body.x = 9
    a.sample()
    const winner = i === 3 ? 2 : 1
    a.input(winner, input(a, winner, { keys: FIRE }))
    assert.equal(frame(a).clutch?.id, winner)
    if (i < 3) {
      assert.equal(a.board.phase, 'result')
      a.advance(3700)
    }
  }
  assert.equal(a.board.phase, 'end')
  assert.equal(a.board.winner, 0)
  assert.equal(a.board.clutch?.side, 1)
  assert.equal(a.board.mvp?.id, 1)
  assert.equal(a.board.mvp?.kills, 2)
  const mvp = frame(a).mvp
  a.remove(1)
  assert.deepEqual(frame(a, 2).mvp, mvp)
  a.advance(15000)
  assert.equal(a.board.mvp, undefined)
  assert.equal(a.board.clutch, undefined)
  assert.equal(a.rules?.rounds, 3)
})

test('both Breakwater bombsites have level, reachable bounds, and a short defusal game swaps sides', () => {
  const map = arenaMap('defusal', 'breakwater')
  assert.equal(map.sites.length, 2)
  for (const s of map.sites) {
    for (let x = s.x - s.w / 2; x <= s.x + s.w / 2; x += .1)
      for (let z = s.z - s.d / 2; z <= s.z + s.d / 2; z += .1) {
        assert.ok(!map.solids.some(b => overlaps(x, z, b, .32)))
      }
    assert.equal(siteAt({ x: s.x, y: 0, z: s.z }, map)?.id, s.id)
  }
  const a = setup({ ...rush, rounds: 2, seconds: 15 }, 'defusal')
  a.advance(3000); a.advance(15000)
  assert.equal(a.board.clutch?.play, 'survival')
  a.advance(3700)
  assert.equal(a.players.get(1)!.body.side, 1)
  assert.deepEqual(a.board.scores, [0, 1])
  assert.equal(a.bomb?.carrier, 1)
  a.advance(3000); a.advance(15000)
  assert.equal(a.board.phase, 'end')
  assert.equal(a.board.winner, -1)
  assert.equal(a.board.clutch?.id, 2)
  assert.ok(a.board.mvp)
})

test('custom rules cross the private and LAN wire, transfer on reconnect and stay out of public rooms', () => {
  for (const code of ['LABCD2345', 'BJ-AABCDEFGHI', 'NABCDEFGHI', 'OPEN', 'NEA-QABCDEFGHI']) {
    const host = new ArenaHost(5, code)
    function connect(fields: object) {
      const messages: Update[] = []
      const peer: Peer = { readyState: 1, bufferedAmount: 0, send: data => messages.push(decode(data)), close() {} }
      const send = (message: object) => host.message(peer, JSON.stringify(message))
      host.open(peer)
      send({ t: 'join', v: FPS_VERSION, name: 'Fox', ...fields })
      return { peer, messages, send }
    }
    const first = connect({ rules: rush })
    if (code.includes('OPEN') || code.includes('-Q')) {
      assert.ok(first.messages.some(m => m.t === 'error' && m.fatal))
      assert.equal(host.game.rules, undefined)
      continue
    }
    const hello = first.messages.find(m => m.t === 'hello')!
    assert.ok(hello.resume)
    const guest = connect({})
    assert.deepEqual(guest.messages.find(m => m.t === 'frame')?.rules, rush)
    guest.send({ t: 'configure', rules: defaults('elimination') })
    assert.ok(guest.messages.some(m => m.t === 'error' && !m.fatal))
    const legacy = connect({ v: 1 })
    assert.ok(legacy.messages.some(m => m.t === 'error' && m.fatal))
    host.close(first.peer)
    const resumed = connect({ resume: hello.resume })
    assert.equal(resumed.messages.find(m => m.t === 'hello')?.resumed, true)
    assert.deepEqual(resumed.messages.find(m => m.t === 'frame')?.rules, rush)
    resumed.send({ t: 'configure', rules: defaults('elimination') })
    assert.equal(host.game.rules, undefined)
    host.close(resumed.peer, true); host.close(guest.peer, true)
  }
})
