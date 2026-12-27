import * as T from 'three'
import { WEAPONS } from '../catalog.ts'
import type { Handheld, Insets } from './inspection-framing.ts'
import { knifePalmY, orientKnife } from './hands.ts'
import { inspectionPose } from './inspection.ts'

const ease = T.MathUtils.smoothstep
const cycle = WEAPONS.knife.cycle
export const cutStart = .18, cutCenter = .3, cutEnd = .54

// A camera owns one local swing. Each raider has a separate clock so a
// spectator sees the same stroke and a pistol flash cannot start a slash.
export class KnifeSwing {
  private start = -Infinity
  backhand = false
  private fromPose = false
  private heldThrough = 0
  private origin = new T.Vector3()
  private orientation = new T.Quaternion()
  private guardOrigin = new T.Vector3()
  private guardOrientation = new T.Quaternion()

  reset() {
    this.start = -Infinity
    this.heldThrough = 0
    this.backhand = this.fromPose = false
  }
  get carrying() { return this.heldThrough > cutEnd }
  strike(now: number, displayed?: Handheld) {
    this.backhand = now - this.start < cycle * 1.65 && !this.backhand
    this.heldThrough = 0
    this.start = now
    this.fromPose = displayed?.id === 'knife'
    if (displayed?.id === 'knife') {
      this.origin.set(0, knifePalmY * displayed.root.scale.y, 0)
        .applyQuaternion(displayed.root.quaternion).add(displayed.root.position)
      this.orientation.copy(displayed.root.quaternion)
      displayed.support.getWorldPosition(this.guardOrigin)
      displayed.support.getWorldQuaternion(this.guardOrientation)
    }
  }
  progress(now: number) { return T.MathUtils.clamp((now - this.start) / cycle, 0, 1) }

  // Stay on the far side to lead the next cut while fire is held. Only
  // slow the recovery, and always finish if no subsequent strike arrives.
  motion(now: number, held: boolean) {
    const age = Math.max(0, (now - this.start) / cycle)
    if (age < cutEnd) this.heldThrough = held ? 1 : 0
    if (!held) this.heldThrough = Math.min(this.heldThrough, age)
    const delay = Math.max(0, Math.min(age, this.heldThrough) - cutEnd) * .72
    const t = Math.min(1, age - delay)
    if (t === 1) this.heldThrough = 0
    return t
  }

  // Leave the displayed palm directly for the wind-up. Give the roll
  // longer to catch up, following a spherical Bézier through to contact.
  transition(t: number, pos: T.Vector3, q: T.Quaternion, narrow: number, sway: number) {
    if (!this.fromPose || t >= cutCenter) return 0
    const weight = 1 - ease(t, 0, .17)
    pos.lerp(this.origin, weight)
    const path = this.backhand ? backhand : forehand
    orientStroke(windUp, path.windUp, narrow, 0, sway, 1)
    orientStroke(contact, path.contact, narrow, 0, sway, 1)
    const u = t / cutCenter
    q.slerpQuaternions(this.orientation, windUp, u).slerp(windUp.slerp(contact, u), u)
    return weight
  }

  // The guard hand may still be tucked during an inspection or combo.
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
  // The interpolant reuses its output buffer. Copy these two poses once
  // for transitions, including the samples used to draw the trail.
  return { curve, windUp: curve.evaluate(cutCenter / 2).slice(), contact: curve.evaluate(cutCenter).slice() }
}
// Pull the fist out to the side first. The point trails the hand into
// contact, carries through the opposite side and comes back below the cut.
const forehand = stroke([
  [.073,  .108, -.019,  .027,   .16, .52,  .89,  .93],
  [.153,  .192,  .029, -.018,  -.11, .47, -.04,  .99],
  [.205,  .141,  .044, -.092,  -.07, .47, -.58,  .90],
  [.253,  .024,  .018, -.164,   .30, .56, -.78,  .88],
  [.301, -.194, -.027, -.202,   .74, .57, -.7,   .97],
  [.366, -.413, -.105, -.16,   1.02, .5,  -.04,  .98],
  [.457, -.488, -.101, -.071,   .89, .39,  .78, 1.08],
  [.543, -.472, -.086, -.025,   .73, .36, 1.27, 1.0],
  [.662, -.325, -.088,  .031,   .45, .39, 1.21, 1.02],
  [.81,  -.055, -.078,  .027,   .24, .47, 1.34,  .92],
  [.93,   .009,  .006,  .003,   .35, .65, 1.51,  .75],
])
const backhand = stroke([
  [.084, -.195, -.018, -.062,   .61, .55, 1.29,  .81],
  [.172, -.373,  .074, -.122,   .55, .49, 1.04,  .87],
  [.224, -.319,  .073, -.158,   .34, .53, 1.04,  .89],
  [.296, -.11,  -.002, -.191,  -.32, .55, 1.02,  .89],
  [.368,  .103, -.077, -.139,  -.66, .46,  .85,  .93],
  [.455,  .209, -.112, -.064,  -.62, .4,   .18, 1.01],
  [.542,  .172, -.105,  .016,  -.32, .42, -.48, 1.06],
  [.668,  .096, -.09,  .044,  -.01, .4,   .13, 1.08],
  [.823,  .006, -.048,  .014,   .32, .54, 1.21,  .87],
  [.938, -.006,  .006,  .001,   .37, .66, 1.51,  .75],
])

const windUp = new T.Quaternion(), contact = new T.Quaternion()
function orientStroke(q: T.Quaternion, k: ArrayLike<number>, narrow: number, draw: number, sway: number, sweep: number) {
  // Carry the point higher on phones so the cut still crosses the reticle.
  const raise = narrow * sweep
  orientKnife(q, k[3] * (1 - .45 * narrow) - Math.min(0, k[3]) * .34 * raise,
    k[4] - .1 * narrow + .18 * raise - .22 * draw,
    k[5] * (1 - .52 * narrow) + .85 * sway, k[6] + .14 * narrow - .09 * raise + .09 * draw)
}

const rotation = new T.Euler(), wrist = new T.Vector3(), inverse = new T.Quaternion()
function pose(pos: T.Vector3, q: T.Quaternion, scale: number, aspect: number, swing: KnifeSwing, t: number,
  draw: number, bob: number, sway: number) {
  const k = (swing.backhand ? backhand : forehand).curve.evaluate(t)
  const side = Math.min(1, aspect / 1.4), narrow = 1 - side
  // Fit the lateral reach to the viewmodel camera. Keep the existing
  // guard at both ends, even on a portrait screen or an ultrawide.
  const sweep = ease(t, 0, .145) * (1 - ease(t, cutEnd, .83))
  const span = T.MathUtils.lerp(side, Math.min(1.36, aspect / 1.72), sweep)
  orientStroke(q, k, narrow, draw, sway, sweep)
  // Keep the heel of the blade in view through the low left finish.
  const follow = swing.backhand ? 0 : ease(t, .34, .5) * (1 - ease(t, .57, .82))
  pos.set((.206 + k[0]) * span + sway + .135 * narrow * follow,
    -.181 + k[1] + bob - draw * .209, -.515 + k[2] - .067 * narrow)
  const interrupted = swing.transition(t, pos, q, narrow, sway)
  // Keep the centre of the clenched fist on its path as the blade turns.
  pos.add(wrist.set(0, -knifePalmY * scale, 0).applyQuaternion(q))
  return interrupted
}

export function knifePose(kit: Handheld, swing: KnifeSwing, now: number, aspect: number, draw: number,
  stride: number, gait: number, inspection: number, inset?: Insets, held = false) {
  const { root, support } = kit, side = Math.min(1, aspect / 1.4), t = swing.motion(now, held)
  const breath = Math.sin(now * .00236)
  const sway = Math.sin(gait) * stride * .01 + .0024 * breath
  const bob = Math.sin(gait * 2) * stride * .006 + .0021 * Math.cos(now * .00236)
  const interrupted = pose(root.position, root.quaternion, root.scale.x, aspect, swing, t, draw, bob, sway)
  if (inspection) inspectionPose(kit, inspection, aspect, inset)

  // Counter-rotate the left wrist out of the weapon's frame. The open
  // guard can then tuck out of the slash and lead the return independently.
  const inspect = ease(inspection, 0, .123) * (1 - ease(inspection, .8, .981))
  const pull = ease(t, 0, .134) * (1 - ease(t, .68, .967))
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
const blade = [[.012, .16, 0], [-.012, .329, .18], [-.043, .455, 1], [-.064, .492, 0]]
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
  trail.visible = t > cutStart && t < cutEnd
  if (!trail.visible) return
  const p = trail.geometry.getAttribute('position'), scale = kit.root.scale.x
  for (let i = 0; i <= segments; i++) {
    if (i === 0) {
      center.copy(kit.root.position)
      direction.copy(kit.root.quaternion)
    } else {
      // Leave the wind-up unlit. Including it would draw a hook in the
      // opposite direction as the point changes course.
      const phase = t - Math.min(.135, t - cutStart) * i / segments
      pose(center, direction, scale, aspect, swing, phase, 0, 0, 0)
    }
    for (let j = 0; j < blade.length; j++) {
      point.set(blade[j][0], blade[j][1], 0).multiplyScalar(scale).applyQuaternion(direction).add(center)
      p.setXYZ(i * blade.length + j, point.x, point.y, point.z)
    }
  }
  p.needsUpdate = true
  trail.material.opacity = .52 * ease(t, cutStart, .27) * (1 - ease(t, .395, cutEnd))
}
