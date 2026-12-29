import assert from 'node:assert/strict'
import test from 'node:test'
import { Prediction } from '../src/arena/client/prediction.ts'
import { TICK, KNIFE } from '../src/arena/catalog.ts'
import { Arena } from '../src/arena/game.ts'
import { ArenaHost, type Peer } from '../src/arena/host.ts'
import { arenaMap } from '../src/arena/map.ts'
import { CHECKPOINTS, FINISH, HIGHWATER, startingPose } from '../src/arena/parkour.ts'
import { FPS_VERSION, decode, encode, type Snapshot, type Update } from '../src/arena/protocol.ts'
import { defaults } from '../src/arena/rules.ts'
import { FIRE, JUMP, RUN, USE, load, type Input } from '../src/arena/sim.ts'
import { highwaterRoute } from './highwater-route.ts'
import { parkourCoins } from '../src/shared/account.ts'
import type { ParkourFinish } from '../src/arena/progress.ts'

function runner() {
  const game = new Arena(5, true, 'parkour')
  assert.equal(game.join(1, 'Petrel'), undefined)
  const p = game.players.get(1)!
  function tick(i: Input) { game.advance(i.ms); game.input(1, i) }
  function press(keys: number, f = 0, slot = 0, yaw = 0) {
    tick({ n: p.ack + 1, life: p.body.life, ms: TICK, x: 0, f, yaw, pitch: 0, keys, slot, seen: 0 })
  }
  return { game, p, tick, press }
}

test('Highwater is finishable with ordinary inputs, at different cadences and takeoff points', t => {
  assert.equal(FINISH, 32)
  assert.equal(arenaMap('parkour', 'foundry'), HIGHWATER)
  assert.notEqual(arenaMap('elimination', 'highwater'), HIGHWATER)
  for (const hz of [30, 40, 60, 64, 90, 120]) for (const early of [0, .24, -.13]) {
    const { game, p, tick } = runner()
    const prediction = new Prediction()
    const snapshot = () => decode(encode(game.sample()(1, true))) as Snapshot
    prediction.accept(snapshot(), 0, true)
    const route = highwaterRoute(() => p.body, 1000 / hz, early)
    let jumps = 0, landings = 0, paid = 0
    game.onFinish = id => { assert.equal(id, 1); paid++ }
    for (const i of route) {
      const airborne = !p.body.grounded
      prediction.apply(i)
      tick(i)
      assert.equal(p.ack, i.n)
      assert.equal(p.body.life, 1)
      if (i.keys & JUMP) jumps++
      if (airborne && p.body.grounded) {
        assert.equal(p.score.run!.step, ++landings)
        assert.equal(p.body.y, HIGHWATER.solids[landings].h)
        const state = snapshot()
        assert.deepEqual(state.run, p.score.run)
        assert.deepEqual(prediction.body, p.body)
        prediction.accept(state, game.now, false)
      }
      assert.equal(paid, landings === FINISH ? 1 : 0)
    }
    assert.equal(jumps, FINISH)
    assert.equal(landings, FINISH)
    const run = p.score.run!
    assert.equal(run.falls, 0)
    assert.equal(run.finishes, 1)
    assert.ok(run.time! > 0)
    if (!early) t.diagnostic(hz + ' Hz · ' + landings + ' landings · ' + (run.time! / 1000).toFixed(3) + ' s')
  }
})

test('a run can recover at every checkpoint and still earn exactly one finish', () => {
  const { game, p, tick, press } = runner()
  game.join(2, 'Sail')
  const other = game.players.get(2)!
  const untouched = structuredClone(other.score.run)
  const run = p.score.run!
  let rewards = 0
  game.onFinish = () => { rewards++ }
  function cross(to: number) {
    const ack = p.ack
    for (const i of highwaterRoute(() => p.body, TICK, 0, run.step)) {
      tick({ ...i, n: ack + i.n })
      if (run.step === to) break
    }
    assert.equal(run.step, to)
  }
  for (const [index, gate] of [0, ...CHECKPOINTS].entries()) {
    cross(gate + 2)
    const attempt = p.body.life, started = run.started
    for (let j = 0; j < 80 && p.body.life === attempt; j++) press(RUN, 1, 0, Math.PI / 2)
    assert.notEqual(p.body.life, attempt)
    assert.equal(run.falls, index + 1)
    assert.equal(run.step, gate)
    assert.equal(run.started, started)
    const { x, y, z, yaw, pitch } = p.body
    assert.deepEqual({ x, y, z, yaw, pitch }, startingPose(gate))
    assert.ok(p.body.grounded && p.body.hp === 100 && !p.score.deaths)
    assert.deepEqual(other.score.run, untouched)
    assert.equal(rewards, 0)
  }
  cross(FINISH)
  const finalTime = run.time
  assert.ok(finalTime && finalTime > 0)
  // Leave the finish, respawn there and try to jump on it again.
  for (let j = 0; j < 75; j++) press(RUN, 1)
  for (let j = 0; j < 65; j++) press(JUMP)
  assert.equal(run.time, finalTime)
  assert.equal(run.step, FINISH)
  assert.equal(run.falls, 4)
  assert.equal(rewards, 1)
})

test('the sprint gap rules out a walking jump, even with a full run-up', () => {
  // Deck 26 is 4.725 m of open water, +0.25 m up. Even the full
  // footprint on both sides cannot cover that gap at walking speed.
  const a = HIGHWATER.solids[25], b = HIGHWATER.solids[26]
  const gap = a.x - b.x - (a.w + b.w) / 2
  const time = (7.2 + Math.sqrt(7.2 ** 2 - 42 * (b.h - a.h))) / 21
  assert.ok(gap > 5.55 * 1.095 * time + .64)
})

test('knife-only runs are independent of teams, buys, combat, timers, departures and lobby settings', () => {
  const { game, p, press } = runner()
  assert.match(game.join(2, 'Cheat', 0, { ...defaults('elimination'), speed: 2.5 })!, /fixed/)
  assert.equal(game.join(2, 'Friend'), undefined)
  assert.ok(game.start(1))
  assert.ok(game.change(1, 1))
  assert.ok(game.configure(1, { ...defaults('elimination'), speed: 2, damage: 'lethal' }))
  for (const item of ['bomb', 'smoke', 'fin', 'long', 'vest'] as const) assert.ok(game.buy(1, item, p.body.life))
  const friend = game.players.get(2)!
  for (let i = 0; i < 180; i++) press(FIRE, 0, 1 + i % 5)
  assert.ok(game.events.filter(e => e.t === 'shot').length >= 5)
  assert.ok(game.events.every(e => e.t === 'shot' && !e.impacts.length))
  assert.equal(game.hazards.length, 0)
  assert.equal(friend.body.hp, 100)
  assert.equal(p.score.damage, 0)
  assert.deepEqual(p.body.belt, { [KNIFE]: load('knife') })
  game.remove(2)
  game.advance(600000)
  assert.equal(game.board.phase, 'live')
  assert.equal(game.board.until, 0)
  assert.equal(p.body.life, 1)
  assert.equal(p.body.gun, 'knife')
  assert.equal(game.join(3, 'Late'), undefined)
  assert.ok(game.players.get(3)!.body.alive)
})

test('a finish requires ordered grounded landings and pays once per run, across reconnects and replays', async () => {
  for (const room of ['QABCDEFGHIK', 'BJ-AABCDEFGHIK', 'KABCD2345', 'NABCDEFGHIK']) {
    const reports: ParkourFinish[] = []
    const host = new ArenaHost(5, room, () => {}, {
      identify: (name, session) => ({ name: String(name), session }),
      record: () => assert.fail('Parkour must never pay for kills'),
      finish: async run => { reports.push(run); return parkourCoins(run.elapsedMs) + (reports.length === 1 ? 10000 : 0) },
    })
    const tracked = room.startsWith('Q') || room.startsWith('BJ-')
    const peers: Peer[] = []
    function join(session?: string, resume?: string) {
      const messages: Update[] = []
      const peer: Peer = { readyState: 1, bufferedAmount: 0, close() {}, send(data) { messages.push(decode(data)) } }
      peers.push(peer)
      const send = (msg: object) => host.message(peer, JSON.stringify(msg))
      host.open(peer, session)
      send({ t: 'join', v: FPS_VERSION, name: 'Sparrow', resume, coins: 500, run: { step: FINISH } })
      return { peer, send, messages, hello: messages.find(m => m.t === 'hello')! }
    }
    try {
      const first = join(room.startsWith('N') ? undefined : 'original-session'), watcher = join('other-session')
      const game = host.game, p = game.players.get(first.hello.id)!
      first.send({ t: 'finish', id: 1, step: FINISH, coins: 50 })
      assert.equal(game.sample()(1, false).run!.step, 0)
      // Even a misplaced body standing on the finish without the other
      // landings is insufficient. The successful runs below use only inputs.
      Object.assign(p.body, startingPose(FINISH))
      game.input(1, { n: 1, life: p.body.life, ms: 1, x: 0, f: 0, yaw: 0, pitch: 0, keys: JUMP, slot: 0, seen: 0 })
      Object.assign(p.body, startingPose(FINISH), { grounded: true, vy: 0 })
      game.input(1, { n: 2, life: p.body.life, ms: 1, x: 0, f: 0, yaw: 0, pitch: 0, keys: 0, slot: 0, seen: 0 })
      assert.equal(game.sample()(1, false).run!.step, 0)
      first.send({ t: 'restart', life: p.body.life })
      let active = first
      for (let attempt = 1; attempt <= 2; attempt++) {
        const ack = p.ack
        for (const i of highwaterRoute(() => p.body)) {
          if (attempt === 2 && i.n === 500) game.advance(25000)
          game.advance(i.ms)
          game.input(1, { ...i, n: ack + i.n })
          if (attempt === 1 && p.score.run!.step === 16 && active === first) {
            host.close(first.peer)
            active = join('replacement-session', first.hello.resume)
            assert.ok(active.hello.resumed)
            assert.equal(active.hello.id, first.hello.id)
          }
          if (attempt === 1 && p.score.run!.step === 25 && i.keys & JUMP) {
            const speed = p.body.vx
            host.close(active.peer)
            game.advance(400)
            active = join('replacement-session', active.hello.resume)
            assert.ok(active.hello.resumed)
            assert.equal(p.body.vx, speed)
            assert.ok(!p.body.grounded)
          }
        }
        await Promise.resolve()
        assert.equal(p.score.run!.finishes, attempt)
        assert.equal(p.score.run!.step, FINISH)
        assert.equal(game.sample()(1, false).courseCoins, attempt === 1 ? 20 : 25)
        if (tracked) assert.equal(reports.at(-1)?.elapsedMs, p.score.run!.time)
        assert.equal(p.payout, tracked ? 'saved' : undefined)
        assert.equal(game.sample()(1, false).podiumBonus, tracked && attempt === 1 ? 10000 : undefined)
        assert.equal(game.sample()(watcher.hello.id, false).podiumBonus, undefined)
        const finished = p.body.life
        const again = { t: 'input', i: { n: p.ack + 1, life: finished, ms: TICK, f: 0, x: 0,
          yaw: 0, pitch: 0, keys: USE, slot: 0, seen: 0 } }
        active.send(again)
        active.send(again)
        assert.equal(game.sample()(1, false).run!.step, 0)
        assert.equal(p.score.run!.finishes, attempt)
        assert.ok(p.score.run!.best)
        assert.notEqual(p.body.life, finished)
        assert.equal(reports.length, tracked ? attempt : 0)
      }
      assert.equal(new Set(reports.map(r => r.id)).size, reports.length)
      assert.ok(reports.every(r => r.session === 'original-session'))
      assert.deepEqual(active.messages.filter(m => m.t === 'credit'), tracked ? [{ t: 'credit', coins: 10020 }, { t: 'credit', coins: 5 }] : [])
      assert.ok(!watcher.messages.some(m => m.t === 'credit'))
      assert.doesNotMatch(encode(game.sample()(watcher.hello.id, true)), /session|payout/)
    } finally { for (const peer of peers) host.close(peer, true) }
  }
})
