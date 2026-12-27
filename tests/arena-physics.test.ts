import { strict as assert } from 'node:assert'
import test from 'node:test'
import { random } from '../src/shared/world.ts'
import { Arena } from '../src/arena/game.ts'
import { TICK, WEAPONS, type WeaponId } from '../src/arena/catalog.ts'
import { SOLIDS, blocked, overlaps } from '../src/arena/map.ts'
import { AIM, DUCK, FIRE, JUMP, RELOAD, RUN, copyBody, current, drive, eyes, fresh, load, movementSpread, valid,
  type Body, type Input } from '../src/arena/sim.ts'
import { decode, encode, type Snapshot } from '../src/arena/protocol.ts'
import { Prediction } from '../src/arena/client/prediction.ts'

const start = () => fresh(1, 1, 0, 0)
const input = (changes: Partial<Input> = {}): Input => ({
  n: 1, life: 1, f: 0, x: 0, ms: TICK, keys: 0, yaw: 0, pitch: 0, slot: 0, seen: 0, ...changes,
})
function run(p: Body, count: number, cmd: Partial<Input>) {
  const shots = []
  for (let j = 0; j < count; j++) {
    const shot = drive(p, input({ ...cmd, n: j + 1 }), 'live')
    if (shot) shots.push(shot)
  }
  return shots
}
function arm(p: Body, id: WeaponId) {
  p.belt[WEAPONS[id].slot] = load(id)
  p.gun = id
}
test('all 25 spawn pairs have solid cover and all ten spawns are clear', () => {
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
    const p = fresh(i, 1, 0, i), q = fresh(j + 5, 2, 1, j)
    for (const b of SOLIDS) {
      assert.ok(!overlaps(p.x, p.z, b, .32))
      assert.ok(!overlaps(q.x, q.z, b, .32))
    }
    assert.ok(blocked(eyes(p), eyes(q)))
  }
})
test('diagonal speed is normalized, sniper scope and crouching take priority over sprint', () => {
  const distance = (x: number, keys: number) => {
    const p = start()
    arm(p, 'long')
    run(p, 28, { f: 1, x, keys })
    return Math.hypot(p.x, p.z - 20.6)
  }
  assert.ok(Math.abs(distance(1, 0) - distance(0, 0)) < 1e-6)
  assert.ok(distance(0, RUN) > distance(0, 0))
  assert.ok(distance(0, AIM | RUN) < distance(0, 0))
  assert.ok(distance(0, DUCK | RUN) < distance(0, AIM))
})
test('carrying a pistol splits primary and knife speeds, both throwables move at knife speed', () => {
  for (const keys of [0, RUN, DUCK | RUN]) {
    const base = keys & DUCK ? 2.75 : keys & RUN ? 7.35 : 5.55
    for (const id of Object.keys(WEAPONS) as WeaponId[]) {
      const p = start()
      arm(p, id)
      run(p, 28, { f: 1, keys })
      const slot = WEAPONS[id].slot
      assert.ok(Math.abs(-p.vz - base * (slot === 1 ? 1 : slot === 2 ? 1.055 : 1.095)) < .0001, id)
      assert.ok(Math.abs(movementSpread(p) - (keys === RUN && slot <= 2 ? .04 : 0)) < .0001, id)
    }
  }
})
test('only weapons with optics accept scope input and switching cancels zoom', () => {
  for (const id of Object.keys(WEAPONS) as WeaponId[]) {
    const p = start()
    arm(p, id)
    const q = copyBody(p)
    const zoom = id === 'long' ? 4 : id === 'kite' ? 3 : id === 'harrier' || id === 'ada' ? 2 : 1
    assert.equal(WEAPONS[id].zoom, zoom)
    run(p, 12, { keys: RUN | AIM, f: 1 })
    run(q, 12, { keys: RUN, f: 1 })
    assert.equal(p.aim, zoom > 1)
    if (zoom === 1) assert.deepEqual(p, q)
    const shot = drive(p, input({ keys: FIRE | AIM }), 'live')
    assert.equal(shot?.aim, zoom > 1)
  }
  for (const id of ['long', 'harrier', 'ada', 'kite'] as const) {
    const p = start()
    arm(p, id)
    drive(p, input({ keys: AIM }), 'live')
    drive(p, input({ keys: AIM, slot: 2 }), 'live')
    assert.equal(p.gun, 'flint')
    assert.equal(p.aim, false)
    assert.equal(p.keys & AIM, 0)
  }
})
test('Twinlock keeps its quick second shot but needs 1.85 seconds to refill', () => {
  const p = start()
  arm(p, 'twin')
  assert.ok(drive(p, input({ keys: FIRE }), 'live'))
  run(p, 4, { ms: 50 })
  assert.ok(drive(p, input({ keys: FIRE, ms: 14 }), 'live'))
  assert.equal(p.reload, 1850)
  run(p, 36, { ms: 50 })
  drive(p, input({ ms: 49 }), 'live')
  assert.equal(p.reload, 1)
  assert.equal(current(p).mag, 0)
  drive(p, input({ ms: 1 }), 'live')
  assert.deepEqual(current(p), { id: 'twin', mag: 2, reserve: 20 })
})
test('stairs climb and descend without jumping, short crates can be vaulted but walls cannot', () => {
  const p = start()
  p.x = 13; p.z = 16
  run(p, 64, { f: 1, keys: RUN })
  assert.equal(p.y, 2.16)
  run(p, 72, { f: -1, keys: RUN })
  assert.equal(p.y, 0)
  assert.ok(p.grounded)
  p.x = 0; p.z = 3.78; p.vz = 0
  run(p, 48, { f: 1, keys: JUMP })
  assert.equal(p.y, 1)
  assert.ok(p.grounded)
  run(p, 140, { f: 1, keys: JUMP })
  assert.ok(Math.abs(p.z + 6.98) < 1e-6)
  assert.equal(p.y, 0)
})
test('randomized full-speed, diagonal, jump and crouch movement never enters solid cover', () => {
  const r = random(95140)
  for (let j = 0; j < 20; j++) {
    const p = fresh(1, 1, j % 2 ? 1 : 0, j % 5)
    for (let n = 0; n < 75; n++) {
      const yaw = r() * Math.PI * 2, keys = (r() < .2 ? DUCK : RUN) | (r() < .5 ? JUMP : 0)
      run(p, 10, { f: 1, x: r() * 2 - 1, yaw, keys, ms: 8 + 56 * r() })
      assert.ok(Math.abs(p.x) <= 17.681 && Math.abs(p.z) <= 23.681 && p.y >= 0)
      assert.ok(!SOLIDS.some(b => b.h > p.y + 1e-5 && overlaps(p.x, p.z, b, .3199)))
    }
  }
})
test('fixed weapon cycles across input frequency, no burst boost from redundant zero-time commands', () => {
  for (const id of ['corsair', 'riptide', 'ada', 'bastion', 'wisp', 'gale'] as const) for (const hz of [40, 60, 64, 120]) {
    const p = start()
    arm(p, id)
    // The first input fires at t=0. The final sample precedes one second
    // by one tick, which can put a late cycle just beyond this interval.
    const step = 1000 / hz, cycle = WEAPONS[id].cycle
    for (let n = 0; n < hz; n++) {
      drive(p, input({ n: n + 1, keys: FIRE, ms: step }), 'live')
      assert.equal(WEAPONS[id].mag - current(p).mag, 1 + Math.floor(n * step / cycle), id + ' at ' + hz + ' Hz')
    }
    run(p, 1, { keys: FIRE, ms: 64 })
    assert.ok(run(p, 200, { keys: FIRE, ms: 0 }).length <= 1)
  }
})
test('manual and empty reloads conserve rounds, semi-auto requires release, switching cancels a reload', () => {
  const p = start()
  arm(p, 'fin')
  assert.equal(run(p, 80, { keys: FIRE }).length, 1)
  assert.equal(current(p).mag, 11)
  drive(p, input({ keys: RELOAD }), 'live')
  assert.equal(p.reload, WEAPONS.fin.reload)
  drive(p, input({ slot: 3 }), 'live')
  assert.equal(p.reload, 0)
  assert.equal(p.gun, 'knife')
  assert.equal(p.wait <= 0, true)
  drive(p, input({ slot: 2 }), 'live')
  run(p, 16, {})
  run(p, 82, { keys: RELOAD })
  assert.deepEqual(current(p), { id: 'fin', mag: 12, reserve: 47 })
  const q = start()
  run(q, 1, { keys: FIRE })
  assert.equal(current(q).mag, 0)
  assert.ok(q.reload > 0)
  run(q, 60, {})
  assert.deepEqual(current(q), { id: 'flint', mag: 1, reserve: 17 })
})
test('prediction reconciles delayed authoritative inputs without double-debiting ammo or jump impulses', () => {
  const game = new Arena(2), predicted = new Prediction()
  game.join(1, 'Tern')
  const p = game.players.get(1)!
  game.buy(1, 'riptide', p.body.life)
  const frame = () => decode(encode(game.sample()(1, false))) as Snapshot
  predicted.accept(frame(), 0, true)
  const inFlight: Input[] = []
  for (let n = 1; n <= 200; n++) {
    const i = input({ n, f: .85, x: .67, yaw: n * .023, keys: (n % 60 < 28 ? FIRE : 0) | (n % 42 === 0 ? JUMP : 0) })
    predicted.apply(i)
    inFlight.push(i)
    game.advance(TICK)
    if (inFlight.length > 6) {
      game.input(1, inFlight.shift()!)
      const before = copyBody(predicted.body!)
      predicted.accept(frame(), game.now + 60, false)
      assert.deepEqual(predicted.body, before)
    }
  }
  for (const i of inFlight) { game.advance(TICK); game.input(1, i) }
  assert.deepEqual(predicted.body, p.body)
})
test('input validation, life IDs, stale sequences and time budget prevent forged fire and speed', () => {
  for (const bad of [{ n: 0 }, { x: 1.1 }, { f: NaN }, { ms: 65 }, { keys: 256 }, { yaw: Infinity },
    { pitch: 1.59 }, { slot: 9 }, { seen: -Infinity }, { life: 1.5 }]) assert.ok(!valid(input(bad)))
  const game = new Arena(1)
  game.join(1, 'Tern')
  const p = game.players.get(1)!
  game.buy(1, 'riptide', p.body.life)
  game.input(1, input({ life: 0, n: 1000, keys: FIRE }))
  assert.equal(p.ack, 0)
  for (let i = 1; i <= 50; i++) game.input(1, input({ n: i, ms: 64, keys: FIRE | RUN, f: 1 }))
  assert.equal(p.body.belt[1]?.mag, 29)
  assert.ok(p.body.z > 20.3)
  game.advance(1000)
  game.input(1, input({ n: 49, keys: FIRE }))
  assert.equal(p.ack, 50)
  assert.equal(p.body.belt[1]?.mag, 29)
})
test('wire round-trip retains every inventory and movement field, with no other player private state', () => {
  const game = new Arena(3)
  game.join(1, 'Rook')
  game.join(2, 'Gull')
  const p = game.players.get(1)!
  for (const id of ['helmet', 'vest', 'bomb', 'smoke', 'twin', 'harrier'] as const) game.buy(1, id, p.body.life)
  game.input(1, input({ keys: AIM | DUCK | FIRE, pitch: .002721, f: .23, yaw: .002581 }))
  game.input(1, input({ n: 2, keys: RELOAD, pitch: .123456789, x: .8 }))
  const state = game.sample()(1, true)
  const packed = encode(state)
  assert.deepEqual(decode(packed), state)
  assert.ok(packed.length < JSON.stringify(state).length)
  const other = game.sample()(2, true)
  assert.ok(!encode(other).includes('twin'))
})
