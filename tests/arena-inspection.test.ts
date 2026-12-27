import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3, Mesh } from 'three'
import { GUN_GROUPS } from '../src/arena/catalog.ts'
import { SKINS } from '../src/arena/skins.ts'
import { firstPerson, model } from '../src/arena/client/arms.ts'
import { Batch } from '../src/arena/client/batch.ts'
import { boardingKnife } from '../src/arena/client/boarding-knife.ts'
import { palette } from '../src/arena/client/finish-art.ts'
import { Inspection, inspectionPose } from '../src/arena/client/inspection.ts'
import { AIM, FIRE, RELOAD, USE, DROP, drive, fresh, type Body } from '../src/arena/sim.ts'

test('weapon inspection never changes the body or delays the first shot', () => {
  const clock = new Inspection()
  const body = fresh(1, 1, 0, 0), before = structuredClone(body)
  clock.begin(body, 100)
  assert.ok(clock.progress(body, 850) > 0)
  assert.deepEqual(body, before)
  const shot = drive(body, { n: 1, life: 1, keys: FIRE, x: 0, f: 0, seen: 0, yaw: 0, pitch: 0, slot: 0, ms: 12 }, 'live')
  assert.equal(shot?.gun, 'flint')
  assert.equal(clock.progress(body, 851), 0)
  assert.equal(body.belt[2]?.mag, 0)
})

test('combat, objective use, death, life changes and switches interrupt inspection', () => {
  const clock = new Inspection()
  const changes: Partial<Body>[] = [
    { reload: 500 }, { wait: 20 }, { draw: 50 }, { aim: true }, { burst: 1 }, { alive: false },
    { life: 2 }, { gun: 'knife' }, ...[FIRE, AIM, RELOAD, USE, DROP].map(keys => ({ keys })),
  ]
  for (const delta of changes) {
    const body = fresh(1, 1, 0, 0)
    clock.begin(body, 0)
    assert.ok(clock.progress(body, 100) > 0)
    assert.equal(clock.progress({ ...body, ...delta }, 200), 0)
    assert.equal(clock.progress(body, 201), 0, 'the old animation cannot restart')
  }
  for (const gun of ['bomb', 'smoke'] as const) {
    const body = { ...fresh(1, 1, 0, 0), gun }
    clock.begin(body, 0)
    assert.equal(clock.progress(body, 500), 0)
  }
  const body = fresh(1, 1, 0, 0)
  clock.begin(body, 0)
  assert.equal(clock.progress(body, 3000), 0)
  clock.begin(body, 3001)
  clock.cancel()
  assert.equal(clock.progress(body, 3200), 0)
})

test('all gun and knife silhouettes fit the inspection camera on wide and portrait screens', () => {
  const point = new Vector3()
  for (const id of [...GUN_GROUPS.flatMap(g => [...g.items]), 'knife'] as const) {
    const kit = firstPerson(id), root = kit.root
    const mesh = model(id) as Mesh
    const coords = mesh.geometry.getAttribute('position')
    for (const aspect of [390 / 844, 1, 4 / 3, 16 / 9, 2.35]) {
      const camera = new PerspectiveCamera(54, aspect, .03, 5)
      const margin = aspect > 1 ? { top: .31, bottom: .21, side: .12 } : { top: .17, bottom: .3, side: .065 }
      root.scale.setScalar((id === 'knife' ? .72 : .735) * Math.min(1, .61 + aspect * .39))
      for (const phase of [.19, .35, .52, .73]) {
        const weight = inspectionPose(kit, phase, aspect, margin)
        assert.equal(weight, 1)
        kit.sleeves(weight)
        root.updateMatrixWorld()
        let left = 1, right = -1, top = -1, bottom = 1
        for (let i = 0; i < coords.count; i++) {
          point.fromBufferAttribute(coords, i).applyMatrix4(root.matrixWorld).project(camera)
          left = Math.min(left, point.x)
          right = Math.max(right, point.x)
          bottom = Math.min(bottom, point.y)
          top = Math.max(top, point.y)
        }
        const note = id + ' at aspect ' + aspect
        assert.ok(right <= 1.001 - 2 * margin.side && left >= 2 * margin.side - 1.001, note)
        assert.ok(top <= 1.001 - 2 * margin.top && bottom >= 2 * margin.bottom - 1.001, note)
        assert.ok(Math.max(right - left, top - bottom) > .65, note)
      }
    }
  }
})

test('the Boarding knife keeps the same silhouette with a finish and both faces meet at the tip', () => {
  const stock = new Batch(), hardware = new Batch(), artwork = new Batch()
  boardingKnife(stock, stock)
  boardingKnife(hardware, artwork, palette(SKINS.find(s => s.weapon === 'knife')!))
  const vertices = (batch: Batch) => {
    const points = new Set<string>()
    for (let i = 0; i < batch.positions.length; i += 3)
      points.add(batch.positions.slice(i, i + 3).join(','))
    return points
  }
  assert.deepEqual(vertices(stock), new Set([...vertices(hardware), ...vertices(artwork)]))
  const verticesOfBlade = vertices(artwork), tip = new Set<string>()
  for (let i = 0; i < artwork.positions.length; i += 3) {
    const [x, y, z] = artwork.positions.slice(i, i + 3)
    assert.ok(verticesOfBlade.has([x, y, -z].join(',')))
    if (y > .49) tip.add([x, z].join(','))
  }
  assert.equal(tip.size, 1)
})

test('unknown and incompatible skins safely share the stock mesh, with independent transforms', () => {
  const stock = model('flint') as Mesh
  for (const key of ['not-a-finish', 'breakwater-ada', 'foundry-knife']) {
    const cloned = model('flint', key) as Mesh
    assert.equal(cloned.geometry, stock.geometry)
    cloned.position.set(3, 4, 5)
    assert.equal(stock.position.length(), 0)
  }
  const colors = SKINS.map(s => palette(s))
  assert.ok(colors.every(c => Object.values(c).every(n => Number.isInteger(n) && n >= 0 && n <= 0xffffff)))
  assert.equal(new Set(colors.map(c => JSON.stringify(c))).size, colors.length)
})
