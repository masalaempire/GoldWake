import assert from 'node:assert/strict'
import test from 'node:test'
import { COURSES, TICK } from '../src/arena/catalog.ts'
import { Prediction } from '../src/arena/client/prediction.ts'
import { Arena } from '../src/arena/game.ts'
import { ArenaHost, type Peer } from '../src/arena/host.ts'
import { startingPose } from '../src/arena/parkour.ts'
import { decode, encode, FPS_VERSION, unpack, type Snapshot, type Update } from '../src/arena/protocol.ts'
import { AIM, DROP, DUCK, FIRE, JUMP, RELOAD, RUN, USE, type Input } from '../src/arena/sim.ts'
import { highwaterRoute } from './highwater-route.ts'

for (const course of COURSES) test(course + ' ghosts can fly but cannot trigger actions or advance the course', () => {
  const game = new Arena(5, true, 'parkour', course)
  game.join(1, 'Watcher')
  game.join(2, 'Runner')
  const p = game.players.get(1)!, runner = game.players.get(2)!
  const other = structuredClone(runner.body)
  game.onFinish = () => assert.fail('Spectators cannot earn a finish')
  game.spectate(1, p.body.life, true)
  const life = p.body.life
  const snapshot = () => decode(encode(game.sample()(1, true))) as Snapshot
  const first = snapshot()
  assert.equal(first.self.body.ghost, true)
  assert.equal(first.roster![0].ghost, true)
  assert.equal(unpack(first.poses[0]).ghost, true)
  assert.equal(unpack(first.poses[1]).ghost, undefined)
  const prediction = new Prediction()
  prediction.accept(first, 0, true)
  assert.equal(prediction.map.id, course)
  function fly(keys: number, f = 0, x = 0, pitch = 0) {
    const i: Input = { n: p.ack + 1, life, ms: TICK, f, x, yaw: 0, pitch, keys, slot: 1, seen: 0 }
    game.advance(TICK)
    game.input(1, i)
    assert.equal(prediction.apply(i), undefined)
    assert.deepEqual(prediction.body, p.body)
  }
  const start = p.body.y
  for (let i = 0; i < 8; i++) fly(DUCK | FIRE | USE | RELOAD | DROP | AIM)
  assert.ok(p.body.y < start, 'flies through the starting surface')
  assert.equal(p.body.keys, DUCK)
  for (let i = 0; i < 16; i++) fly(JUMP | RUN)
  assert.ok(p.body.y > start)
  const before = p.body.y
  fly(0, 1, 1, .5)
  assert.ok(p.body.y > before && p.body.z < first.self.body.z && p.body.x > first.self.body.x)
  assert.ok(Math.hypot(p.body.vx, p.body.vy, p.body.vz) <= 9.00001)
  for (let i = 0; i < 700; i++) fly(RUN | JUMP, 1, 1)
  const { x, y, z } = p.body
  fly(RUN | JUMP, 1, 1)
  assert.deepEqual([p.body.x, p.body.y, p.body.z], [x, y, z], 'outer bounds')
  game.chat(1, 'test', false)
  game.restart(1, life)
  assert.equal(p.body.life, life)
  assert.deepEqual(p.score.run, { step: 0, falls: 0, finishes: 0 })
  assert.equal(snapshot().courseCoins, 0)
  assert.deepEqual(game.events, [])
  assert.deepEqual(runner.body, other)
})

test('spectating cancels an attempt, survives reconnect and always rejoins at the start with prior records', () => {
  const host = new ArenaHost(5, 'QABCDEFGHIK')
  const game = host.game
  const messages: Update[] = []
  const peer: Peer = { readyState: 1, bufferedAmount: 0, close() {}, send(data) { messages.push(decode(data)) } }
  const send = (msg: object) => host.message(peer, JSON.stringify(msg))
  try {
    host.open(peer)
    send({ t: 'join', v: FPS_VERSION, name: 'Skipper' })
    const hello = messages.find(m => m.t === 'hello')!
    const p = game.players.get(hello.id)!
    const route = (through: number) => {
      for (const i of highwaterRoute(() => p.body)) {
        game.advance(i.ms)
        game.input(hello.id, { ...i, n: p.ack + 1 })
        if (p.score.run!.step === through) break
      }
    }
    route(32)
    const best = p.score.run!.best, coins = p.courseCoins
    assert.ok(best && coins)
    send({ t: 'restart', life: p.body.life })
    route(8)
    const { life, x, y, z } = p.body
    send({ t: 'spectate', life, enabled: 'false' })
    assert.equal(p.score.run!.step, 8)
    send({ t: 'spectate', life, enabled: true })
    assert.deepEqual([p.body.x, p.body.y, p.body.z], [x, y, z])
    const ghost = p.body.life
    assert.notEqual(ghost, life)
    send({ t: 'spectate', life, enabled: false })
    send({ t: 'spectate', life: ghost, enabled: true })
    assert.equal(p.body.life, ghost)
    host.close(peer)
    host.open(peer)
    send({ t: 'join', v: FPS_VERSION, name: 'Skipper', resume: hello.resume })
    const resumed = messages.at(-1)
    assert.ok(resumed?.t === 'frame' && resumed.self.body.ghost)
    send({ t: 'spectate', life: ghost, enabled: false })
    assert.equal(p.body.ghost, undefined)
    assert.equal(p.score.ghost, undefined)
    assert.notEqual(p.body.life, ghost)
    const old = { n: p.ack + 1, life: ghost, ms: TICK, f: 1, x: 0, yaw: 0, pitch: 0, keys: JUMP, slot: 0, seen: 0 }
    send({ t: 'input', i: old })
    const start = startingPose(0)
    assert.deepEqual([p.body.x, p.body.y, p.body.z], [start.x, start.y, start.z])
    assert.deepEqual(p.score.run, { step: 0, falls: 0, finishes: 1, best })
    assert.equal(p.courseCoins, coins)
  } finally { host.close(peer, true) }
})

test('combat modes ignore ghost orders', () => {
  for (const mode of ['elimination', 'defusal'] as const) {
    const game = new Arena(1, false, mode)
    game.join(1, 'Player')
    const p = game.players.get(1)!, original = p.body
    game.spectate(1, original.life, true)
    assert.equal(p.body, original)
    assert.equal(p.body.ghost, undefined)
    assert.equal(p.score.run, undefined)
  }
})
