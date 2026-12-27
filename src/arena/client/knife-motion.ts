import * as T from 'three'
import { WEAPONS } from '../catalog.ts'
import type { Handheld, Insets } from './inspection-framing.ts'
import { knifePalmY, orientKnife } from './hands.ts'
import { inspectionPose } from './inspection.ts'

const ease = T.MathUtils.smoothstep
const cycle = WEAPONS.knife.cycle

// A camera owns one local swing. Each raider has a separate clock so a
// spectator sees the same stroke and a pistol flash cannot start a slash.
export class KnifeSwing {
  private start = -Infinity
  backhand = false
  private fromInspect = false
  private origin = new T.Vector3()
  private orientation = new T.Quaternion()
  private guardOrigin = new T.Vector3()
  private guardOrientation = new T.Quaternion()

  reset() {
    this.start = -Infinity
    this.backhand = this.fromInspect = false
  }
  strike(now: number, inspected?: Handheld) {
    this.backhand = now - this.start < cycle * 1.65 && !this.backhand
    this.start = now
    this.fromInspect = inspected?.id === 'knife'
    if (this.fromInspect && inspected) {
      this.origin.copy(inspected.root.position)
      this.orientation.copy(inspected.root.quaternion)
      inspected.support.getWorldPosition(this.guardOrigin)
      inspected.support.getWorldQuaternion(this.guardOrientation)
    }
  }
  progress(now: number) { return T.MathUtils.clamp((now - this.start) / cycle, 0, 1) }

  // Join the cut in progress instead of snapping back to the wind-up.
  // This is visual only. Strike timing still belongs to the simulation.
  transition(t: number, pos: T.Vector3, q: T.Quaternion) {
    if (!this.fromInspect || t >= .31) return 0
    const weight = 1 - ease(t, 0, .31)
    pos.lerp(this.origin, weight)
    q.slerp(this.orientation, weight)
    return weight
  }

  // The other hand may still be in view as inspection starts or ends.
  transitionGuard(guard: T.Group, weight: number) {
    guard.position.lerp(this.guardOrigin, weight)
    guard.quaternion.slerp(this.guardOrientation, weight)
  }
}

// Metres from guard, then absolute forearm and blade angles in radians.
type Key = [phase: number, x: number, y: number, z: number, yaw: number, rise: number, roll: number, tip: number]
const guard = [.36, .64, 1.49, .76] as const
function stroke(keys: Key[]) {
  const frames: Key[] = [[0, 0, 0, 0, ...guard], ...keys, [1, 0, 0, 0, ...guard]]
  const curve = new T.CubicInterpolant(new Float32Array(frames.map(k => k[0])),
    new Float32Array(frames.flatMap(k => k.slice(1))), 7)
  curve.settings = { endingStart: T.ZeroSlopeEnding, endingEnd: T.ZeroSlopeEnding }
  return curve
}
const forehand = stroke([
  [.086,  .048,  .044,  .014,   .11, .6,   .83, .51],
  [.166, -.055,  .087, -.113,   .38, .48,  .91, .74],
  [.262, -.248,  .078, -.215,   .73, .31, 1.29, .88],
  [.385, -.336,  .048, -.193,   .85, .33, 1.5,  .92],
  [.484, -.315,  .016, -.151,   .8,  .37, 1.43, .88],
  [.645, -.214, -.057, -.062,   .66, .35, 1.02, .87],
  [.798, -.036, -.045,  .016,   .28, .45, 1.27, .86],
  [.917,  .006,  .004,  .004,   .37, .66, 1.5,  .75],
])
const backhand = stroke([
  [.089, -.127, -.019, -.028,   .59, .48, 1.02, .76],
  [.176, -.286, -.009, -.111,   .82, .57,  .49, .68],
  [.276, -.167,  .052, -.175,   .49, .64, -.31, .72],
  [.386,  .049,  .084, -.173,   .12, .62, -.81, .75],
  [.508,  .092,  .038, -.094,  -.12, .54, -.85, .75],
  [.668,  .021, -.059, -.017,   .22, .48,  .14, .77],
  [.805, -.008, -.035,  .016,   .29, .46, 1.19, .89],
  [.924,  .001,  .004,  .002,   .37, .66, 1.5,  .75],
])

const rotation = new T.Euler(), wrist = new T.Vector3(), inverse = new T.Quaternion()
function pose(pos: T.Vector3, q: T.Quaternion, scale: number, side: number, swing: KnifeSwing, t: number,
  draw: number, bob: number, sway: number) {
  const k = (swing.backhand ? backhand : forehand).evaluate(t)
  const narrow = 1 - side
  orientKnife(q, k[3] * (1 - .45 * narrow), k[4] - .1 * narrow - .22 * draw,
    k[5] * (1 - .52 * narrow) + .85 * sway, k[6] + .14 * narrow + .09 * draw)
  pos.set((.206 + k[0]) * side + sway, -.181 + k[1] + bob - draw * .209, -.515 + k[2] - .067 * narrow)
  // Keep the centre of the clenched fist on its path as the blade turns.
  pos.add(wrist.set(0, -knifePalmY * scale, 0).applyQuaternion(q))
  return swing.transition(t, pos, q)
}

export function knifePose(kit: Handheld, swing: KnifeSwing, now: number, aspect: number, draw: number,
  stride: number, gait: number, inspection: number, inset?: Insets) {
  const { root, support } = kit, side = Math.min(1, aspect / 1.4), t = swing.progress(now)
  const breath = Math.sin(now * .00236)
  const sway = Math.sin(gait) * stride * .01 + .0024 * breath
  const bob = Math.sin(gait * 2) * stride * .006 + .0021 * Math.cos(now * .00236)
  const interrupted = pose(root.position, root.quaternion, root.scale.x, side, swing, t, draw, bob, sway)
  if (inspection) inspectionPose(kit, inspection, aspect, inset)

  // Counter-rotate the left wrist out of the weapon's frame. The open
  // guard can then tuck out of the slash and lead the return independently.
  const inspect = ease(inspection, 0, .123) * (1 - ease(inspection, .8, .981))
  const pull = ease(t, 0, .165) * (1 - ease(t, .62, .964))
  const tuck = Math.max(pull, inspect, draw)
  support.position.set(-.09 - (.118 + .072 * pull) * side - .62 * sway, -.216 + bob * .7 - .298 * tuck, -.46 + .056 * tuck)
  support.quaternion.setFromEuler(rotation.set(.207 - .11 * tuck + .012 * breath, -.435 + .2 * pull, -.23, 'YXZ'))
  if (interrupted) swing.transitionGuard(support, interrupted)
  inverse.copy(root.quaternion).invert()
  support.position.sub(root.position).applyQuaternion(inverse).divideScalar(root.scale.x)
  support.quaternion.premultiply(inverse)
  kit.sleeves(1)
}

// Trace a narrow highlight just inside the tip, feathered on both edges.
// Fixed time offsets keep the wake the same length at 30 and 144 Hz.
const segments = 12
const blade = [[.012, .24, 0], [-.018, .405, .26], [-.046, .465, 1], [-.064, .492, 0]]
export function knifeTrail() {
  const geometry = new T.BufferGeometry(), indices: number[] = [], colors: number[] = []
  for (let i = 0; i <= segments; i++) {
    const fade = (1 - i / segments) ** 2
    for (let j = 0; j < blade.length; j++) {
      colors.push(1, 1, 1, fade * blade[j][2])
      if (j === 0 || i === 0) continue
      const k = i * blade.length + j, prev = k - blade.length
      indices.push(prev - 1, prev, k - 1, prev, k, k - 1)
    }
  }
  geometry.setIndex(indices)
  geometry.setAttribute('position', new T.BufferAttribute(
    new Float32Array((segments + 1) * blade.length * 3), 3).setUsage(T.DynamicDrawUsage))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 4))
  const material = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending,
    depthWrite: false, side: T.DoubleSide, fog: false })
  const trail = new T.Mesh(geometry, material)
  trail.visible = trail.frustumCulled = false
  return trail
}
const point = new T.Vector3(), center = new T.Vector3(), direction = new T.Quaternion()
export function traceBlade(trail: ReturnType<typeof knifeTrail>, kit: Handheld, swing: KnifeSwing, now: number, aspect: number) {
  const t = swing.progress(now)
  trail.visible = t > .08 && t < .54
  if (!trail.visible) return
  const p = trail.geometry.getAttribute('position'), scale = kit.root.scale.x
  for (let i = 0; i <= segments; i++) {
    if (i === 0) {
      center.copy(kit.root.position)
      direction.copy(kit.root.quaternion)
    } else {
      const phase = Math.max(0, t - .128 * i / segments)
      pose(center, direction, scale, Math.min(1, aspect / 1.4), swing, phase, 0, 0, 0)
    }
    for (let j = 0; j < blade.length; j++) {
      point.set(blade[j][0], blade[j][1], 0).multiplyScalar(scale).applyQuaternion(direction).add(center)
      p.setXYZ(i * blade.length + j, point.x, point.y, point.z)
    }
  }
  p.needsUpdate = true
  trail.material.opacity = .52 * ease(t, .08, .21) * (1 - ease(t, .36, .54))
}
