import test from 'node:test'
import assert from 'node:assert/strict'
import { TICK } from '../src/arena/catalog.ts'
import { BREAKWATER, FOUNDRY, blocked, ground, overlaps, siteAt, type ArenaMap } from '../src/arena/map.ts'
import { JUMP, RUN, drive, fresh } from '../src/arena/sim.ts'

function walker(map: ArenaMap, x: number, z: number) {
  const p = Object.assign(fresh(1, 1, 0, 0, map), { x, z })
  let n = 0
  function walk(frames: number, forward: number, lateral = 0, keys = 0) {
    for (let j = 0; j < frames; j++) {
      drive(p, { n: ++n, life: 1, f: forward, x: lateral, ms: TICK, keys, yaw: 0, pitch: 0, slot: 0, seen: 0 }, 'live', map)
      assert.ok(!map.solids.some(b => b.h > p.y + 1e-5 && overlaps(p.x, p.z, b, .3199)))
    }
  }
  return { p, walk }
}

test('raised cover rests on a deck and independent map solids never interpenetrate', () => {
  for (const map of [BREAKWATER, FOUNDRY]) {
    for (const [i, a] of map.solids.entries()) {
      if (a.base) {
        for (const x of [a.x - a.w / 2, a.x + a.w / 2]) for (const z of [a.z - a.d / 2, a.z + a.d / 2])
          assert.equal(ground(x, z, a.base, .001, map), a.base)
      }
      for (const b of map.solids.slice(i + 1)) {
        if ((a.base ?? 0) >= b.h || (b.base ?? 0) >= a.h) continue
        const crossing = Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 1e-6 && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 1e-6
        assert.ok(!crossing, JSON.stringify([a, b]))
      }
    }
  }
})

test('both Breakwater terraces are accessible by vault and have a clear stair exit', () => {
  for (const sign of [-1, 1]) {
    const { p, walk } = walker(BREAKWATER, 13.2 * sign, -.8 * sign)
    walk(43, -sign, 0, JUMP)
    assert.equal(p.y, 1.08)
    walk(6, -sign)
    walk(44, -sign, 0, JUMP)
    assert.equal(p.y, 2.16)
    assert.ok(p.grounded)
    walk(105, -sign, 0, RUN)
    assert.equal(p.y, 0)
    assert.ok(p.z * sign > 15.5)
  }
})

test('both Foundry service stairs support uninterrupted ascent and descent', () => {
  for (const sign of [1, -1]) {
    const { p, walk } = walker(FOUNDRY, -33 * sign, sign > 0 ? 15 : -37)
    walk(92, sign, 0, RUN)
    assert.equal(p.y, 2.16)
    assert.ok(p.grounded)
    walk(90, -sign, 0, RUN)
    assert.equal(p.y, 0)
    assert.ok(p.grounded)
  }
})

test('the lookout covers a crouched player but leaves a standing view of the plaza entrance', () => {
  for (const sign of [-1, 1]) {
    const lookout = { x: 13.4 * sign, y: 2.16, z: 6.35 * sign }
    const lane = { x: 0, y: 1.62, z: 3.6 * sign }
    assert.ok(!blocked({ ...lookout, y: lookout.y + 1.62 }, lane))
    assert.ok(blocked({ ...lookout, y: lookout.y + 1.08 }, lane))
  }
})

test('Foundry connectors link the side lanes to the two sides of the rail car', () => {
  for (const [x, z, direction] of [[-20, 7.7, 1], [19, 12.8, -1]]) {
    const { p, walk } = walker(FOUNDRY, x, z)
    walk(120, 0, direction, RUN)
    assert.ok(Math.abs(p.x) < 7)
    assert.equal(p.y, 0)
  }
})

test('Foundry start positions stay screened and both entire marked plant zones remain level and open', () => {
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++)
    assert.ok(blocked({ ...FOUNDRY.spawn(0, i), y: 1.62 }, { ...FOUNDRY.spawn(1, j), y: 1.62 }, FOUNDRY))
  for (const s of FOUNDRY.sites) {
    for (let x = s.x - s.w / 2; x <= s.x + s.w / 2; x += .5)
      for (let z = s.z - s.d / 2; z <= s.z + s.d / 2; z += .5) {
        assert.equal(siteAt({ x, y: 0, z })?.id, s.id)
        assert.ok(!FOUNDRY.solids.some(b => overlaps(x, z, b, .32)), s.id + ' at ' + x + ', ' + z)
      }
  }
})
