import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Quaternion, Vector3, Mesh } from 'three'
import { GUN_GROUPS, WEAPONS } from '../src/arena/catalog.ts'
import { SKINS } from '../src/arena/skins.ts'
import { firstPerson, model } from '../src/arena/client/arms.ts'
import { Batch } from '../src/arena/client/batch.ts'
import { boardingKnife } from '../src/arena/client/boarding-knife.ts'
import { palette } from '../src/arena/client/finish-art.ts'
import { Inspection, inspectionDuration, inspectionPose } from '../src/arena/client/inspection.ts'
import { knifePose, KnifeSwing, knifeTrail, traceBlade } from '../src/arena/client/knife-motion.ts'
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
  for (const gun of ['flint', 'corsair', 'knife'] as const) {
    const body = { ...fresh(1, 1, 0, 0), gun }
    const duration = inspectionDuration(gun)
    clock.begin(body, 0)
    assert.equal(clock.progress(body, duration / 2), .5)
    assert.equal(clock.progress(body, duration), 0)
    assert.ok(!clock.active)
    clock.begin(body, duration + 1)
    clock.cancel()
    assert.equal(clock.progress(body, duration + 200), 0)
  }
})

test('knife swings alternate, settle within the attack interval and restart from the displayed wrist', () => {
  const swing = new KnifeSwing(), kit = firstPerson('knife')
  const { root } = kit, aspect = 16 / 9, trail = knifeTrail(), cycle = WEAPONS.knife.cycle
  root.scale.setScalar(.72)
  const pose = (now: number, inspect = 0) => {
    knifePose(kit, swing, now, aspect, 0, 0, 0, inspect)
    traceBlade(trail, kit, swing, now, aspect)
  }
  pose(1000, .28)
  const raised = root.position.clone(), orientation = root.quaternion.clone()
  swing.strike(1000, kit)
  pose(1000)
  assert.ok(raised.distanceTo(root.position) < 1e-6)
  assert.ok(orientation.angleTo(root.quaternion) < 1e-6)
  for (let i = 0; i < 3; i++) {
    const start = 1000 + i * cycle
    if (i) swing.strike(start)
    assert.equal(swing.backhand, i === 1)
    pose(start + .38 * cycle)
    assert.equal(trail.visible, true)
    assert.equal(root.position.x > 0, i === 1)
    root.updateMatrixWorld()
    const tip = new Vector3(-.064, .492, 0).applyMatrix4(root.matrixWorld)
    const head = new Vector3().fromBufferAttribute(trail.geometry.getAttribute('position'), 3)
    assert.ok(tip.distanceTo(head) < 1e-6)
    pose(start + cycle)
    assert.ok(!trail.visible)
    assert.equal(swing.progress(start + cycle), 1)
    assert.ok(root.position.x > 0)
  }
  swing.strike(1000 + cycle * 5)
  assert.ok(!swing.backhand)
  swing.reset()
  assert.equal(swing.progress(1000 + cycle * 5), 1)
  trail.geometry.dispose()
  trail.material.dispose()
})

test('each cut sweeps the blade across the sights, including a held return cut', () => {
  const kit = firstPerson('knife'), { root, support } = kit, cycle = WEAPONS.knife.cycle
  const trail = knifeTrail()
  for (const aspect of [390 / 844, 1, 4 / 3, 3282 / 1910, 2.35]) {
    const swing = new KnifeSwing(), camera = new PerspectiveCamera(54, aspect, .03, 5)
    root.scale.setScalar(.72 * Math.min(1, .61 + .39 * aspect))
    for (let i = 0; i < 3; i++) {
      const start = 1000 + i * cycle, direction = i === 1 ? -1 : 1
      const previous = root.position.clone(), rotation = root.quaternion.clone()
      swing.strike(start, swing.carrying ? kit : undefined)
      const sample = (t: number) => {
        const now = start + t * cycle
        knifePose(kit, swing, now, aspect, 0, 0, 0, 0, undefined, true)
        traceBlade(trail, kit, swing, now, aspect)
        root.updateMatrixWorld()
        // Project the middle of the steel independently of the trail.
        return new Vector3(.006, .288, 0).applyMatrix4(root.matrixWorld).project(camera)
      }
      sample(0)
      if (i) {
        assert.ok(root.position.distanceTo(previous) < 1e-6)
        assert.ok(root.quaternion.angleTo(rotation) < 1e-6)
      }
      sample(.12)
      assert.ok(!trail.visible, 'the wind-up should leave no backwards trail')
      const load = sample(.18)
      assert.ok(load.x * direction > .4, 'blade must start on the outside')
      const contact = sample(.3)
      assert.ok(Math.abs(contact.x) < .2 && Math.abs(contact.y) < .12, 'cut missed the sights')
      assert.ok(new Vector3(1, 0, 0).applyQuaternion(root.quaternion).x * direction < -.5, 'edge must lead')
      assert.ok(trail.visible)
      const finish = sample(.48)
      assert.ok(finish.x * direction < -.58 && finish.y < load.y - .26, 'incomplete follow-through')
      assert.ok((load.x - finish.x) * direction > 1.2, 'less than 60% of the viewport swept')
      sample(.999)
      assert.ok(swing.carrying && !trail.visible)
      assert.ok(support.getWorldPosition(new Vector3()).y < -.4, 'guard popped up between cuts')
    }
    const released = 1000 + 3 * cycle
    knifePose(kit, swing, released + 200, aspect, 0, 0, 0, 0)
    assert.ok(!swing.carrying)
    const rest = root.position.clone()
    knifePose(kit, new KnifeSwing(), released + 200, aspect, 0, 0, 0, 0)
    assert.ok(rest.distanceTo(root.position) < 1e-6, 'release did not return to idle')
  }
  trail.geometry.dispose()
  trail.material.dispose()
})

test('the knife leads with the knuckles and keeps the wrist seated through both cuts and inspection', () => {
  const kit = firstPerson('knife'), { root } = kit
  const fist = root.getObjectByName('knife-fist')!, cuff = fist.getObjectByName('knife-cuff')!
  const anchor = cuff.position.clone(), forward = new Vector3(), sleeve = new Vector3(), joint = new Vector3()
  for (const aspect of [.46, 1, 16 / 9, 2.35]) {
    const swing = new KnifeSwing()
    root.scale.setScalar(.72 * Math.min(1, .61 + .39 * aspect))
    const check = (now: number, inspect = 0, draw = 0) => {
      knifePose(kit, swing, now, aspect, draw, 1, now * .012, inspect)
      root.updateMatrixWorld()
      // Measure the actual mesh landmarks, independent of the pose angles.
      cuff.getWorldPosition(joint)
      forward.set(-.046, -.08, -.053).applyMatrix4(fist.matrixWorld).sub(joint).normalize()
      cuff.getWorldDirection(sleeve).negate()
      assert.ok(cuff.position.distanceTo(anchor) < 1e-6, 'cuff slipped around the palm')
      assert.ok(forward.z < -.2, 'knuckles turned back towards the player')
      assert.ok(forward.angleTo(sleeve) < Math.PI / 9, 'wrist folded across the sleeve')
    }
    for (let step = 0; step <= 12; step++) check(step * 13, 0, 1 - step / 12)
    const back = new Vector3(0, 0, -1).transformDirection(fist.matrixWorld)
    assert.ok(forward.z < -.7 && back.y > .6 && back.z > .2, 'idle grip should face forward, palm down')
    for (let step = 0; step <= 306; step++) check(200 + step * 1000 / 60, step / 306)
    for (let i = 0; i < 2; i++) {
      const start = 6000 + i * WEAPONS.knife.cycle
      swing.strike(start)
      for (let step = 0; step <= 100; step++) check(start + WEAPONS.knife.cycle * step / 100)
    }
  }
})

test('knife inspection keeps the arm close when showing the reverse and passing edge-on', () => {
  const kit = firstPerson('knife'), swing = new KnifeSwing(), aspect = 3282 / 1910
  const camera = new PerspectiveCamera(54, aspect, .03, 5)
  const cuff = kit.root.getObjectByName('knife-cuff')!
  const palm = new Vector3(), last = new Vector3(), rim = new Vector3(), below = new Vector3()
  kit.root.scale.setScalar(.72)
  for (let frame = 0; frame <= 306; frame++) {
    knifePose(kit, swing, frame * 1000 / 60, aspect, 0, 0, 0, frame / 306, { top: .15, bottom: .145, side: .065 })
    kit.root.updateMatrixWorld()
    palm.set(0, -.09, 0).applyMatrix4(kit.root.matrixWorld)
    assert.ok(palm.z > -.8, 'grip pushed away from the camera')
    if (frame) assert.ok(last.distanceTo(palm) < .02, 'grip jumped as the blade changed sides')
    last.copy(palm)
    // Intersect the projected sleeve centreline with the bottom of the screen.
    rim.set(0, 0, .052).applyMatrix4(cuff.matrixWorld).project(camera)
    below.set(0, 0, .1).applyMatrix4(cuff.matrixWorld).project(camera)
    const slope = aspect * (below.x - rim.x) / (below.y - rim.y)
    assert.ok(below.y < rim.y && (1 + rim.y) * .5 * Math.hypot(1, slope) < .32, 'elbow extended too far')
  }
})

test('interrupting a knife turn carries both hands directly into the attack', () => {
  const kit = firstPerson('knife'), { root, support } = kit
  root.scale.setScalar(.72)
  for (const t of [.025, .08, .25, .425, .54, .66, .84, .94]) {
    const swing = new KnifeSwing()
    knifePose(kit, swing, 5000, 1.72, 0, 0, 0, t)
    const left = support.getWorldPosition(new Vector3()), rotation = support.getWorldQuaternion(new Quaternion())
    const previous = root.quaternion.clone()
    swing.strike(5000, kit)
    for (let frame = 0; frame <= 12; frame++) {
      knifePose(kit, swing, 5000 + frame * 1000 / 60, 1.72, 0, 0, 0, 0)
      if (frame === 0) {
        assert.ok(support.getWorldPosition(new Vector3()).distanceTo(left) < 1e-6)
        assert.ok(support.getWorldQuaternion(new Quaternion()).angleTo(rotation) < 1e-6)
      }
      assert.ok(root.quaternion.angleTo(previous) < .45, 'wrist snapped back to the wind-up')
      previous.copy(root.quaternion)
    }
  }
})

test('inspections turn smoothly through both knife faces and release and catch the rifle fore-end', () => {
  for (const id of ['knife', 'trident', 'long', 'mako'] as const) {
    const kit = firstPerson(id), { root, support } = kit, swing = new KnifeSwing()
    const previous = root.quaternion.clone(), previousPosition = root.position.clone()
    for (const aspect of [.46, 1, 16 / 9, 2.35]) {
      root.scale.setScalar(.72 * Math.min(1, .61 + .39 * aspect))
      for (let step = 0; step <= 300; step++) {
        const t = step / 300
        if (id === 'knife') {
          knifePose(kit, swing, t * inspectionDuration(id), aspect, 0, 0, 0, t)
          const normal = new Vector3(0, 0, 1).applyQuaternion(root.quaternion)
          if (t === .25 || t === .75) assert.ok(normal.z > .8)
          if (t === .55) assert.ok(normal.z < -.8)
        } else {
          root.position.set(.206 * Math.min(1, aspect / 1.32), -.164, -.537)
          root.rotation.set(-.028, .167 * Math.min(1, aspect / 1.32), -.045)
          inspectionPose(kit, t, aspect)
          if (kit.grip && t === .4) assert.equal(support.release, 1)
          if (!kit.grip || t === .75 || t === 1) assert.equal(support.release, 0)
        }
        if (step) {
          assert.ok(previous.angleTo(root.quaternion) < .15, id + ' rotation discontinuity at ' + t)
          assert.ok(previousPosition.distanceTo(root.position) < .055, id + ' translation discontinuity at ' + t)
        }
        previous.copy(root.quaternion)
        previousPosition.copy(root.position)
      }
    }
  }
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
      for (const phase of [.17, .19, .27, .35, .425, .52, .608, .65, .69, .73, .78]) {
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
