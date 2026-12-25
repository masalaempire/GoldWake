import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { History, MAX_REWIND, shotRay, trace } from '../src/arena/aim.ts'
import { random } from '../src/shared/world.ts'
import { kick } from '../src/arena/recoil.ts'
import { TICK, WEAPONS, isGun, type WeaponId } from '../src/arena/catalog.ts'
import { Arena } from '../src/arena/game.ts'
import { boxDistance, direction, wallDistance } from '../src/arena/map.ts'
import { FIRE, eyes, fresh, type Pose } from '../src/arena/sim.ts'
import { SceneClock } from '../src/arena/client/prediction.ts'

const close = (a: number, b: number, delta = 1e-6) => assert.ok(Math.abs(a - b) < delta, a + ' vs ' + b)
const shooter = (x = 9, z = 16) => ({ ...fresh(1, 1, 0, 0), x, z })
const target = (x = 9, z = -16) => ({ ...fresh(2, 2, 1, 0), x, z })
const shot = (gun: WeaponId = 'flint', aim = false) => ({ gun, aim })

const centered = (p: Pose, s: ReturnType<typeof shot>, players: Pose[], practice = false) =>
  trace(p, s, players, practice, undefined, false, () => 0)

test('center rays align with the camera, including the scoped Long rifle', () => {
  const c = new PerspectiveCamera()
  for (const yaw of [-3.14, -1.7, 0, .38, 1.42, 3.14]) for (const pitch of [-1.54, -.2, 0, .7, 1.54]) {
    c.rotation.set(pitch, -yaw, 0, 'YXZ')
    for (const fov of [22, 55, 71, 90]) {
      c.fov = fov
      c.updateProjectionMatrix()
      c.updateMatrixWorld()
      const center = new Vector3(0, 0, -.5).unproject(c).normalize()
      const v = shotRay(yaw, pitch, 0)
      close(center.x, v.x)
      close(center.y, v.y)
      close(center.z, v.z)
    }
  }
  for (const gun of Object.keys(WEAPONS) as WeaponId[]) {
    if (!isGun(gun) || WEAPONS[gun].pellets > 1) continue
    for (const aim of [true, false]) {
      // Fix the spread sample at the center to isolate hit-box geometry.
      const hit = centered(shooter(), shot(gun, aim), [target()]).hits.get(2)
      assert.equal(hit?.head, true)
      assert.equal(hit.damage, WEAPONS[gun].head)
    }
  }
})

test('scatterguns roll nine bounded pellets per shell and ignore a stale scope flag', () => {
  for (const id of ['blunder', 'gale'] as const) {
    const gun = WEAPONS[id]
    const run = (seed: number, aim: boolean) =>
      trace(shooter(), shot(id, aim), [], false, undefined, false, random(seed))
    const a = run(1, true), b = run(2, false)
    assert.deepEqual(a, run(1, false))
    assert.notDeepEqual(a.impacts, b.impacts)
    const radial = a.impacts.map(v => Math.hypot(v.x - a.origin.x, v.y - a.origin.y) / (a.origin.z - v.z))
    assert.equal(radial.length, 9)
    assert.ok(radial[0] > 0 && radial[0] < .24 * gun.spread)
    assert.ok(radial.slice(1, 5).every(r => r >= .4 * gun.spread && r <= .6 * gun.spread))
    assert.ok(radial.slice(5).every(r => r >= .8 * gun.spread && r <= gun.spread))
    const result = trace(shooter(9, 2), shot(id), [target(9, 1)])
    assert.equal(result.impacts.length, 9)
    assert.equal(result.hits.size, 1)
    assert.equal(result.hits.get(2)?.damage, gun.head * 9)
    assert.equal(trace(shooter(), shot(id), [target()]).hits.size, 0)
  }
  for (const gun of Object.keys(WEAPONS) as WeaponId[]) {
    assert.equal(kick(gun, true, 0), kick(gun, false, 0) * (WEAPONS[gun].zoom > 1 ? .66 : 1))
  }
})

test('cover wins before a target, including point-blank, parallel and near-vertical rays', () => {
  const p = shooter(0, 20.6), center = trace(p, shot(), [target(0, -20.6)], true)
  assert.equal(center.hits.size, 0)
  assert.equal(center.impacts[0].kind, 'target')
  close(center.impacts[0].z, 9.6)
  p.z = 9.6001
  close(wallDistance(eyes(p), direction(0, 0)), .0001)
  assert.equal(trace(p, shot('knife'), [target(0, 7)]).hits.size, 0)
  const box = { x: 3, z: 0, w: 1, d: 2, h: 2, kind: 'crate' as const }
  assert.equal(boxDistance({ x: 2.499, y: 1, z: 2 }, direction(0, 0), box), Infinity)
  assert.equal(boxDistance({ x: 2.5, y: 1, z: 2 }, direction(0, 0), box), 1)
  close(boxDistance({ x: 3, y: 3, z: 0 }, direction(0, -Math.PI / 2), box), 1)
  assert.equal(boxDistance({ x: 3, y: 3, z: 0 }, direction(0, Math.PI / 2), box), Infinity)
  assert.equal(boxDistance({ x: 3, y: 1, z: 0 }, direction(0, 0), box), 0)
})

test('nearest enemy, elevation, crouch and armor-height cover use the actual target stance', () => {
  const p = shooter(), near = { ...target(9, 5), id: 3 }
  const friend = { ...target(9, 8), side: p.side, id: 4 }
  const hit = (targets: Pose[]) => [...centered(p, shot(), targets).hits.values()]
  assert.equal(hit([target(), near, friend])[0].id, 3)
  assert.equal(hit([near, target()]).length, 1)
  assert.equal(hit([{ ...near, alive: false }, target()])[0].id, 2)
  assert.equal(hit([{ ...near, duck: 1 }]).length, 0)
  assert.equal(hit([{ ...near, y: .85 }])[0].head, false)
  p.pitch = Math.atan2(-.54, 11)
  assert.ok(hit([{ ...near, duck: 1 }])[0].head)
  p.pitch = Math.atan2(-.69, 11)
  assert.equal(hit([near])[0].damage, 60)
  p.pitch = 0
  const behind = { ...near, x: 9.225 }
  assert.equal(hit([behind]).length, 0)
  assert.equal(hit([{ ...behind, x: 9.22 }])[0].head, true)
})

test('sub-tick interpolation uses the shortest rotation and never crosses a respawn', () => {
  const h = new History()
  h.push(100, [{ ...target(8), yaw: 3.1 }])
  h.push(120, [{ ...target(10), yaw: -3.1, duck: 1 }])
  const mid = h.sample(110)[0]
  close(mid.x, 9); close(mid.yaw, Math.PI); close(mid.duck, .5)
  h.push(140, [{ ...target(2), life: 4 }])
  assert.equal(h.sample(139)[0].x, 10)
  assert.equal(h.sample(140)[0].x, 2)
  assert.equal(h.sample(1000)[0].x, 2)
})

test('server rewinds moving targets to the rendered time, within measured and absolute bounds', () => {
  function tryHit(age: number, ping: number, nextLife = false) {
    const a = new Arena(1)
    a.join(1, 'one'); a.join(2, 'two')
    a.advance(13000)
    const p = a.players.get(1)!, q = a.players.get(2)!
    p.score.ping = ping
    p.body.x = 9
    q.body.x = 8.6
    a.sample(); a.advance(16)
    q.body.x = 9.4
    a.sample(); a.advance(age - 8)
    if (nextLife) q.body.life++
    a.sample()
    a.input(1, { n: 1, ms: 1, life: p.body.life, yaw: 0, pitch: 0, keys: FIRE, seen: a.now - age, x: 0, f: 0, slot: 0 })
    return q.body.hp
  }
  assert.equal(tryHit(93, 80), 0)
  assert.equal(tryHit(106, 9), 100)
  assert.equal(tryHit(MAX_REWIND + 22, 420), 100)
  assert.equal(tryHit(50, 20, true), 100)
})

test('remote playback is monotonic, stays within a short buffer, and stops on a stall', () => {
  const clock = new SceneClock()
  let now = 1000, previous = 0
  for (let j = 0; j < 200; j++) {
    const at = j * TICK
    now = 1000 + at + (j % 7 === 0 ? 4 : 0)
    clock.receive(at, now)
    const seen = clock.advance(now)
    assert.ok(seen >= previous && seen <= at)
    if (j > 100) assert.ok(at - seen < 25)
    previous = seen
  }
  const frozen = clock.advance(now + 400)
  assert.equal(clock.advance(now + 1000), frozen)
  assert.equal(frozen, 199 * TICK)
})
