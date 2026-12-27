import { strict as assert } from 'node:assert'
import test from 'node:test'
import { shotRay, shotSpread, trace } from '../src/arena/aim.ts'
import { GUN_GROUPS, TICK, WEAPONS } from '../src/arena/catalog.ts'
import { Prediction } from '../src/arena/client/prediction.ts'
import { Replay } from '../src/arena/client/replay.ts'
import { Arena } from '../src/arena/game.ts'
import { direction } from '../src/arena/map.ts'
import { decode, encode, pack, unpack, type Snapshot } from '../src/arena/protocol.ts'
import { clearSpray } from '../src/arena/recoil.ts'
import { defaults } from '../src/arena/rules.ts'
import { AIM, DUCK, FIRE, JUMP, RELOAD, RUN, copyBody, drive, fresh, load, movementSpread, type Body, type Input } from '../src/arena/sim.ts'
import { random } from '../src/shared/world.ts'

function input(p: Body, n: number, options: Partial<Input> = {}): Input {
  return { n, life: p.life, ms: TICK, x: 0, f: 0, yaw: 0, pitch: 0, seen: 0, keys: FIRE, slot: 0, ...options }
}
function automatic(gun: 'riptide' | 'corsair', seed = 12127489) {
  const p = fresh(1, 1, 0, 0)
  p.gun = gun
  p.belt[1] = load(gun)
  p.spray.seed = seed
  return p
}

test('only actual sprint movement adds ground spread, independent of direction and lobby speed', () => {
  for (const speed of [.5, 1, 2.5]) {
    const rules = { ...defaults('elimination'), speed }
    function travel(keys: number, x: number, f: number) {
      const p = fresh(1, 1, 0, 0)
      p.gun = 'harrier'
      p.belt[1] = load('harrier')
      for (let n = 1; n <= 14; n++) drive(p, input(p, n, { keys, x, f }), 'live', undefined, rules)
      return p
    }
    for (const keys of [0, DUCK | RUN, AIM | RUN]) assert.equal(movementSpread(travel(keys, 1, 1), speed), 0)
    assert.equal(movementSpread(travel(RUN, 0, 0), speed), 0)
    for (const [x, f] of [[0, 1], [1, 0], [-1, 1]]) {
      const p = travel(RUN, x, f)
      assert.ok(Math.abs(movementSpread(p, speed) - .04) < .0001)
      drive(p, input(p, 15, { keys: AIM, ms: 0 }), 'live', undefined, rules)
      assert.ok(movementSpread(p, speed) > .039, 'a key release cannot cancel momentum')
      for (let n = 16; n <= 28; n++) drive(p, input(p, n, { keys: 0 }), 'live', undefined, rules)
      assert.equal(movementSpread(p, speed), 0)
    }
  }
})

test('airborne spread starts on takeoff, persists through the apex and ends on landing', () => {
  const p = fresh(1, 1, 0, 0)
  const shot = drive(p, input(p, 1, { keys: JUMP | FIRE }), 'live')!
  assert.equal(shot.gun, 'flint')
  assert.equal(movementSpread(p), .08)
  let apex = false, falling = false
  for (let n = 2; n < 60 && !p.grounded; n++) {
    drive(p, input(p, n, { keys: DUCK }), 'live')
    if (p.grounded) break
    apex ||= Math.abs(p.vy) < .2
    falling ||= p.vy < -1
    assert.equal(movementSpread(p), .08)
  }
  assert.ok(apex && falling && p.grounded)
  assert.equal(movementSpread(p), 0)
  for (const gun of ['knife', 'smoke', 'bomb'] as const)
    assert.equal(shotSpread({ gun, aim: false }, 0, .08), 0)
})

test('sprints and jumps widen the actual shot pattern for all guns, including both shotguns', () => {
  for (const gun of GUN_GROUPS.flatMap(group => group.items)) {
    const p = fresh(1, 1, 0, 0)
    p.gun = gun
    function radius() {
      const { impacts, origin } = trace(p, { gun, aim: false }, [], false, undefined, false, () => .999999)
      assert.equal(impacts.length, WEAPONS[gun].pellets)
      return Math.max(...impacts.map(q => Math.hypot(q.x - origin.x, q.y - origin.y) / (origin.z - q.z)))
    }
    const still = radius()
    p.keys = RUN
    p.vx = 7.35 * (WEAPONS[gun].slot === 2 ? 1.055 : 1)
    const sprint = radius()
    p.grounded = false
    const jump = radius()
    assert.ok(Math.abs(still - WEAPONS[gun].spread) < .00001, gun)
    assert.ok(Math.abs(sprint - still - .04) < .00001, gun)
    assert.ok(Math.abs(jump - still - .08) < .00001, gun)
  }
})

test('a scoped Long rifle loses perfect accuracy in a jump, with the same sight for spectators', t => {
  const a = new Arena(2)
  a.join(1, 'Shooter')
  const p = a.players.get(1)!.body
  a.buy(1, 'long', p.life)
  const prediction = new Prediction()
  prediction.accept(a.sample()(1, true), 0, true)
  const i = input(p, 1, { keys: JUMP | FIRE | AIM })
  const roll = t.mock.method(Math, 'random', () => .81)
  const shot = prediction.apply(i)!
  assert.equal(roll.mock.callCount(), 0)
  a.input(1, i)
  const event = a.events.find(e => e.t === 'shot')!
  assert.equal(event.aim, true)
  assert.ok(!p.aim && p.reload > 0)
  assert.deepEqual(p, prediction.body)
  const cone = shotSpread(shot, p.duck, movementSpread(p))
  const impact = event.impacts[0], o = event.origin
  assert.ok(Math.abs(Math.hypot(impact.x - o.x, impact.y - o.y) / (o.z - impact.z) - cone * .9) < 1e-8)
  assert.equal(cone, .08)
  const actor = unpack(pack(p, { long: 'breakwater-long' }))
  assert.equal(actor.skin, 'breakwater-long')
  assert.equal(movementSpread(actor), cone)
  assert.equal(movementSpread(unpack(pack(fresh(1, 1, 0, 0)))), 0)
})

test('recoil starts at zero, then a sustained burst climbs and sweeps both ways at any tick rate', () => {
  for (const id of ['riptide', 'corsair'] as const) {
    function burst(seed: number, hz = 64, duck = false) {
      const p = automatic(id, seed)
      if (duck) p.duck = 1
      const angles: number[][] = []
      for (let n = 1; n <= 3 * hz; n++) {
        if (drive(p, input(p, n, { ms: 1000 / hz, keys: FIRE | (duck ? DUCK : 0) }), 'live'))
          angles.push([p.yaw, p.pitch])
      }
      return angles
    }
    const shots = burst(12127489)
    assert.equal(shots.length, WEAPONS[id].mag)
    assert.deepEqual(shots[0], [0, 0])
    assert.ok(shots.slice(0, 3).every(([x]) => x === 0))
    if (id === 'riptide') {
      assert.ok(shots.slice(1, 5).every(([x, y], k) => x === 0 && y > shots[k][1]))
      assert.ok(shots.slice(4).every(([, y]) => y === shots[4][1]))
      assert.ok(shots[4][1] > .03 && shots[4][1] < .039)
    } else {
      assert.ok(shots.slice(1).every(([, y], k) => y > shots[k][1]))
      assert.ok(shots.at(-1)![1] > .14)
    }
    assert.ok(shots.some(([x]) => x > .005) && shots.some(([x]) => x < -.005))
    assert.notDeepEqual(burst(981237012), shots)
    for (const hz of [40, 60, 120]) assert.deepEqual(burst(12127489, hz), shots)
    const crouched = burst(12127489, 64, true)
    assert.ok(crouched[6][1] < shots[6][1] && Math.abs(crouched[6][0]) < Math.abs(shots[6][0]))
  }
})

test('countering automatic recoil leaves just the hip-fire cone, with matching predicted and host poses', t => {
  t.mock.method(Math, 'random', random(4312))
  for (const gun of ['riptide', 'corsair'] as const) for (const compensate of [false, true]) {
    const arena = new Arena(2)
    arena.join(1, 'Anchor')
    const p = arena.players.get(1)!.body
    arena.buy(1, gun, p.life)
    const predict = new Prediction()
    const state = () => decode(encode(arena.sample()(1, true))) as Snapshot
    predict.accept(state(), 0, true)
    for (let n = 1; n <= 166; n++) {
      arena.advance(TICK)
      const { rise, side } = predict.body!.spray
      const i = input(p, n, compensate ? { pitch: -rise, yaw: -side } : {})
      predict.apply(i)
      arena.input(1, i)
      assert.deepEqual(predict.body, p)
      const f = state()
      const spectator = unpack(f.poses[0])
      assert.ok(Math.abs(spectator.yaw - p.yaw) <= .00051)
      assert.ok(Math.abs(spectator.pitch - p.pitch) <= .00051)
      if (n % 5 === 0) predict.accept(f, arena.now, false)
    }
    const shots = arena.events.filter(e => e.t === 'shot')
    const hits = shots.filter(e => e.impacts[0].kind === 'target')
    assert.equal(shots.length, WEAPONS[gun].mag)
    assert.equal(shots[0].impacts[0].kind, 'target')
    const radii = shots.map(e => Math.hypot(e.impacts[0].x, e.impacts[0].y - 1.62))
    const cone = 11 * WEAPONS[gun].spread
    if (compensate) {
      assert.ok(radii.every(r => r <= cone + 1e-6))
      assert.ok(radii.some(r => r > cone * .75))
    } else if (gun === 'riptide') {
      assert.ok(hits.length > shots.length / 2)
      assert.ok(radii.every(r => r < .47 + cone))
      assert.ok(radii.some(r => r > .35))
    } else assert.ok(hits.length > 0 && hits.length < shots.length / 2)
  }
})

test('tap fire settles, short gaps retain kick, and switching or reloading clears the active burst', () => {
  const p = automatic('riptide')
  for (let n = 1; n <= 42; n++) drive(p, input(p, n), 'live')
  const before = copyBody(p)
  assert.ok(before.spray.rise > 0 && before.spray.side !== 0)
  for (let n = 43; n < 48; n++) drive(p, input(p, n, { keys: 0 }), 'live')
  assert.equal(p.spray.rise, before.spray.rise)
  for (let n = 48; n < 58; n++) drive(p, input(p, n, { keys: 0 }), 'live')
  assert.ok(p.spray.rise > 0 && p.spray.rise < before.spray.rise)
  for (let n = 58; n < 90; n++) drive(p, input(p, n, { keys: 0 }), 'live')
  assert.deepEqual(p.spray, clearSpray(before.spray.seed))
  assert.ok(drive(p, input(p, 90), 'live'))
  assert.equal(p.pitch, 0)
  assert.equal(p.yaw, 0)
  drive(p, input(p, 91, { keys: 0, slot: 2 }), 'live')
  assert.equal(p.gun, 'flint')
  assert.equal(p.spray.count, 0)
  assert.equal(p.pitch, 0)
  drive(before, input(before, 43, { keys: RELOAD }), 'live')
  for (let n = 44; n < 150; n++) drive(before, input(before, n, { keys: 0 }), 'live')
  assert.equal(before.spray.count, 0)
  assert.equal(before.belt[1]?.mag, WEAPONS.riptide.mag)
})

test('Riptide recoil is bounded separately from spread on both spawns, even with unlimited ammo', () => {
  const rng = random(9527)
  const rules = { ...defaults('elimination'), infinite: true }
  for (let k = 0; k < 64; k++) {
    const p = automatic('riptide', Math.floor(rng() * 4294967296))
    const yaw = k % 2 ? Math.PI : 0
    if (yaw) p.z = -p.z
    let left = false, right = false
    for (let n = 1; n <= 500; n++) {
      const shot = drive(p, input(p, n, { yaw }), 'live', undefined, rules)
      if (!shot) continue
      const pt = trace(p, shot, [], true, undefined, false, () => 0).impacts[0]
      assert.equal(pt.kind, 'target')
      assert.ok(Math.hypot(pt.x, pt.y - 1.62) < .47)
      if (p.spray.count >= 5) assert.ok(Math.abs(pt.y - 2.005) < .001)
      left ||= pt.x < -.12
      right ||= pt.x > .12
    }
    assert.ok(left && right)
  }
})

test('a clutch replay shows the actual automatic firing angle and reuses the authoritative impact', t => {
  t.mock.method(Math, 'random', () => .04)
  const a = new Arena(1, true)
  a.join(1, 'Shooter', 0, { ...defaults('elimination'), loadout: 'riptide', damage: 'lethal', rounds: 1 })
  a.join(2, 'Opponent', 1)
  a.advance(3000)
  const p = a.players.get(1)!.body, q = a.players.get(2)!.body
  p.x = q.x = 9
  p.spray.seed = 12127489
  const replay = new Replay()
  replay.accept(decode(encode(a.sample()(2, true))) as Snapshot, a.now)
  for (let n = 1; n <= 80 && a.board.phase === 'live'; n++) {
    a.advance(TICK)
    // Miss above the target, then steer back onto the head on shot ten.
    const pitch = p.spray.count < 9 ? .1 : -.035
    const yaw = p.spray.count < 9 ? 0 : -p.spray.side + .002
    a.input(1, input(p, n, { yaw, pitch, seen: a.now }))
    for (const e of a.events.splice(0)) replay.event(e)
    replay.accept(decode(encode(a.sample()(2, true))) as Snapshot, a.now)
  }
  assert.equal(a.board.clutch?.gun, 'riptide')
  const last = replay.draw(a.now + 1150)!
  assert.ok(last.final)
  assert.equal(last.actor.yaw, .002)
  assert.equal(last.actor.pitch, 0)
  const shots = last.events.filter(e => e.t === 'shot')
  assert.equal(shots.length, 10)
  assert.equal(shots.at(-1)!.impacts[0].kind, 'body')
})

test('hip fire samples a bounded circular disk with a rare exact center, even when looking up or down', () => {
  const rng = random(1224)
  for (const pitch of [0, -1.54, 1.54]) {
    const yaw = 2.95, center = direction(yaw, pitch)
    let exact = 0, inner = 0, bias = 0
    for (let j = 0; j < 10000; j++) {
      const v = shotRay(yaw, pitch, WEAPONS.long.spread, rng, .01)
      assert.ok(Math.abs(Math.hypot(v.x, v.y, v.z) - 1) < 1e-10)
      if (v.x === center.x && v.y === center.y && v.z === center.z) exact++
      const dot = center.x * v.x + center.y * v.y + center.z * v.z
      const radius = Math.sqrt(Math.max(0, 1 / (dot * dot) - 1))
      assert.ok(dot > 0 && radius <= WEAPONS.long.spread + 1e-8)
      if (radius <= WEAPONS.long.spread / 2) inner++
      bias += Math.cos(yaw) * v.x + Math.sin(yaw) * v.z
    }
    assert.ok(exact > 65 && exact < 135)
    assert.ok(inner > 2300 && inner < 2800)
    assert.ok(Math.abs(bias / 10000) < .001)
  }
})

test('only the host rolls hip-fire spread, while the trigger-time scope flag survives automatic reload', t => {
  const a = new Arena(2)
  a.join(1, 'Shooter')
  const p = a.players.get(1)!.body
  a.buy(1, 'long', p.life)
  const prediction = new Prediction()
  const snapshot = a.sample()(1, true)
  prediction.accept(snapshot, 0, true)
  const roll = t.mock.method(Math, 'random', () => .9)
  const first = input(p, 1)
  prediction.apply(first)
  prediction.accept(snapshot, TICK, false)
  assert.equal(roll.mock.callCount(), 0)
  a.input(1, first)
  a.input(1, first)
  assert.equal(roll.mock.callCount(), 2)
  for (let n = 2; n <= 120; n++) {
    a.advance(TICK)
    a.input(1, input(p, n, { keys: AIM }))
  }
  a.input(1, input(p, 121, { keys: AIM | FIRE }))
  assert.equal(roll.mock.callCount(), 2)
  const [hip, scoped] = a.events.filter(e => e.t === 'shot')
  assert.equal(hip.aim, false)
  assert.notEqual(hip.impacts[0].kind, 'target')
  assert.equal(scoped.aim, true)
  assert.equal(scoped.impacts[0].kind, 'target')
  assert.equal(p.aim, false)
  assert.ok(p.reload > 0)
  const shooter = { ...p, x: 9 }, target = { ...fresh(2, 2, 1, 0), x: 9 }
  assert.equal(trace(shooter, { gun: 'long', aim: false }, [target]).hits.size, 0)
  assert.ok(trace(shooter, { gun: 'long', aim: true }, [target]).hits.get(2)?.head)
})
