import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HullTrack, Pilot, Playback, Track } from '../src/client/motion.ts'
import { Match } from '../src/server/match.ts'
import {
  angle,
  DECK,
  HELM,
  neutral,
  random,
  sprinting,
  TICK,
  WALK,
  walkDelta,
  type Input,
  type Pirate,
} from '../src/shared/world.ts'

function setup() {
  const m = new Match(32)
  assert.equal(m.join(1, { name: 'Mina', flag: 0, ship: 0 }), '')
  const p = m.players.get(1)!,
    s = m.ships.get(p.team)!
  const pilot = new Pilot()
  pilot.reconcile(p, s, m.ships, m.islands, 0, 0, 180, true)
  return { m, p, s, pilot }
}

test('walking, releasing a key, and jumping work before a round trip', () => {
  const { p, pilot } = setup()
  const dest = { ...p }
  pilot.advance({ ...neutral(), forward: 1, seq: 1 }, 1 / 60)
  pilot.renderPlayer(dest)
  assert.ok(dest.z < p.z - 0.08)
  const stop = dest.z
  pilot.advance({ ...neutral(), seq: 2 }, 2 / 60)
  pilot.renderPlayer(dest)
  assert.equal(dest.z, stop)
  pilot.pressJump()
  pilot.advance({ ...neutral(), seq: 3 }, 3 / 60)
  pilot.renderPlayer(dest)
  assert.ok(dest.y > DECK + 0.09)
  assert.equal(p.y, DECK)
  assert.equal(p.z, 6.48)
})

test('sprint press and release match the server on deck, including with treasure', () => {
  for (const carrying of [false, true]) {
    const { m, s, p, pilot } = setup()
    Object.assign(s, { x: 0, z: 290 })
    if (carrying) {
      const chest = m.spawnItem({ x: 0, z: 0 }, 500)
      chest.owner = p.id
      p.held = chest.id
    }
    pilot.reconcile(p, s, m.ships, m.islands, 0, 0, 180, true)
    const dest = { ...p }
    let tick = 0
    for (const run of [false, true, false]) {
      const before = p.z
      for (let n = 0; n < 3; n++) {
        const i = { ...neutral(), forward: 1, run, seq: ++tick }
        m.input(p.id, i)
        m.step()
        pilot.advance(i, tick * TICK)
        pilot.renderPlayer(dest)
        assert.ok(Math.abs(dest.z - p.z) < 1e-6)
      }
      const speed = (before - p.z) / (3 * TICK)
      assert.ok(Math.abs(speed - WALK * (carrying ? .84 : 1) * (run ? 1.36 : 1)) < 1e-6)
    }
  }
})

test('sprinting respects diagonal speed, gun sights and stations', () => {
  const { p } = setup()
  Object.assign(p, { deck: 0, y: 1 })
  const run = { ...neutral(), run: true, forward: 1 }
  const diagonal = walkDelta(p, { ...run, right: 1 }, 1)
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.z) - WALK * 1.36) < 1e-6)
  assert.equal(sprinting(p, run), true)
  assert.equal(sprinting(p, { ...run, forward: 0 }), false)
  assert.equal(sprinting(p, { ...run, aim: true }), false)
  assert.equal(-walkDelta(p, { ...run, aim: true }, 1).z, WALK * .72)
  assert.equal(sprinting({ ...p, station: HELM }, run), false)
  assert.equal(sprinting({ ...p, dead: 1 }, run), false)
})

for (const ms of [200, 325, 400])
  test('smooth movement and release under jitter at ' + ms + ' ms RTT', () => {
    const { p, s, pilot, m } = setup(),
      rand = random(22)
    Object.assign(p, { x: 0, z: 290, deck: 0, y: -0.68, vy: 0 })
    pilot.reconcile(p, s, m.ships, m.islands, 0, 0, ms, true)
    const dest = { ...p },
      ideal = { ...p }
    const toServer: { at: number; input: Input }[] = []
    const toClient: { at: number; p: Pirate; ack: number }[] = []
    const errors: number[] = [],
      delayed: number[] = []
    let prev = p.z,
      largest = 0,
      sample = p.z
    for (let frame = 1; frame <= 210; frame++) {
      const now = frame / 60
      const input = { ...neutral(), forward: frame < 133 ? 1 : 0, seq: frame }
      if (frame % 8 === 1 || frame === 133)
        toServer.push({ at: now + ms / 2000 - 0.02 + 0.04 * rand(), input })
      while (toServer.length && toServer[0].at <= now) m.input(1, toServer.shift()!.input)
      if (frame % 2 === 0) m.step()
      if (frame % 4 === 0)
        toClient.push({
          at: now + ms / 2000 - 0.02 + 0.04 * rand(),
          p: { ...p },
          ack: m.controls.get(1)!.input.seq,
        })
      while (toClient.length && toClient[0].at <= now) {
        const data = toClient.shift()!
        sample = data.p.z
        pilot.reconcile(data.p, s, m.ships, m.islands, data.ack, data.at, ms, false)
      }
      pilot.advance(input, now)
      pilot.renderPlayer(dest)
      ideal.z += walkDelta(ideal, input, 1 / 60).z
      largest = Math.max(largest, Math.abs(prev - dest.z))
      prev = dest.z
      if (frame > 18 && frame < 128) {
        errors.push(Math.abs(ideal.z - dest.z))
        delayed.push(Math.abs(ideal.z - sample))
      }
    }
    const mean = (a: number[]) => a.reduce((sum, n) => sum + n, 0) / a.length
    assert.ok(mean(errors) < 0.16, 'Mean error ' + mean(errors) + ' m')
    assert.ok(mean(errors) < mean(delayed) * 0.25)
    assert.ok(largest < 0.16, 'Largest frame change ' + largest + ' m')
    assert.ok(Math.abs(dest.z - p.z) < 0.01)
  })

test('helm taps between server ticks, steering, and emergency stops', () => {
  const { p, pilot, m, s } = setup()
  m.act(1, 'use')
  assert.equal(p.station, HELM)
  const temp = { ...s },
    input = { ...neutral(), forward: 1, right: 1, seq: 1 }
  pilot.reconcile(p, s, m.ships, m.islands, 0, 0, 180, false)
  pilot.advance(input, TICK)
  assert.ok(pilot.renderShip(temp))
  assert.ok(temp.speed > 0 && temp.yaw > s.yaw)
  assert.equal(s.speed, 0)
  m.input(1, input)
  m.input(1, { ...neutral(), seq: 2 })
  m.step()
  assert.ok(s.speed > 0)
  pilot.pressJump()
  pilot.advance({ ...neutral(), seq: 3 }, 2 * TICK)
  pilot.renderShip(temp)
  assert.equal(temp.speed, 0)
  m.input(1, input)
  m.act(1, 'jump')
  m.step()
  assert.equal(s.speed, 0)
  assert.equal(s.throttle, 0)
})

test('deck changes snap to the new frame and reject old angles', () => {
  const { m, p, pilot, s } = setup(),
    dest = { ...p }
  const deck = p.deck
  s.yaw = 1.2
  s.throttle = 1
  s.speed = 4
  const old = { ...neutral(), forward: -1, deck, station: 0, seq: 42 }
  m.input(1, old)
  for (let step = 1; step < 10 && p.deck; step++) {
    pilot.advance(old, step * TICK)
    m.step()
  }
  assert.equal(p.deck, 0)
  const worldYaw = p.yaw
  assert.ok(Math.abs(worldYaw) > 1)
  m.input(1, { ...old, seq: 43 })
  assert.equal(p.yaw, worldYaw)
  pilot.reconcile(p, s, m.ships, m.islands, 42, 0.32, 210, false)
  pilot.renderPlayer(dest)
  assert.deepEqual(dest, p)
  p.dead = 3
  pilot.reconcile(p, s, m.ships, m.islands, 43, 0.39, 210, true)
  pilot.advance(old, 0.41)
  pilot.renderPlayer(dest)
  assert.equal(dest.z, p.z)
})

test('remote motion follows the short arc, stops on a stall, and resets on a new race', () => {
  const clock = new Playback(),
    track = new Track<{ x: number; z: number; yaw: number }>()
  const dest = { x: 0, z: 0, yaw: 0 }
  assert.ok(clock.receive(10, 2))
  track.add(10, { x: 0, z: 1, yaw: Math.PI - 0.04 })
  assert.ok(!clock.receive(10.1, 2.12))
  track.add(10.1, { x: 1, z: 1, yaw: -Math.PI + 0.04 })
  track.sample(10.05, dest)
  assert.ok(Math.abs(dest.x - 0.5) < 0.00001)
  assert.ok(Math.abs(angle(dest.yaw - Math.PI)) < 0.0001)
  for (let i = 1; i < 120; i++) assert.ok(clock.step(1 / 60, 2.12 + i / 60) <= 10.195)
  track.sample(13, dest)
  assert.ok(dest.x <= 1.901)
  assert.ok(clock.receive(0.01, 4.3))
  track.add(0.01, { x: 97, z: 0, yaw: 0 }, true)
  track.sample(0.02, dest)
  assert.equal(dest.x, 97)
})

test('releasing the helm while sailing never pulls the deck backward', () => {
  const { m, p, pilot, s } = setup()
  m.act(1, 'use')
  Object.assign(s, { x: 0, z: 200, speed: 5, throttle: 1, yaw: 0 })
  const hull = new HullTrack(),
    dest = { ...s }
  pilot.reconcile(p, s, m.ships, m.islands, 0, 0, 320, true)
  hull.add(0, { ...s, z: 202 }, true)
  hull.display(0, dest, pilot)
  assert.equal(dest.z, 200)
  m.act(1, 'use')
  pilot.reconcile({ ...p, station: 0 }, s, m.ships, m.islands, 0, 0.07, 320, true)
  for (let k = 1; k <= 30; k++) {
    const prev = dest.z,
      t = k * TICK
    hull.add(t, { ...s, z: 202 - 5 * t })
    hull.display(t, dest, pilot)
    assert.ok(dest.z <= prev + 0.0001 && prev - dest.z < 0.2)
  }
  assert.equal(dest.z, 197)
})

test('a full crew has separate deck positions and leaves the helm clear', () => {
  const { m, s } = setup()
  for (let i = 2; i <= 50; i++) assert.equal(m.join(i, { name: 'Racer ' + i, flag: 0, ship: s.id }), '')
  const points = [...m.players.values()].map((p) => [p.x, p.z].join(','))
  assert.equal(new Set(points).size, 50)
  const mate = m.players.get(2)!
  assert.ok(mate.x < -1.5 && mate.z < 5.8)
  m.act(1, 'use')
  assert.equal(m.players.get(1)!.station, HELM)
})
