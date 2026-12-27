import * as T from 'three'
import { WEAPONS } from '../catalog.ts'
import type { Handheld, Insets } from './inspection-framing.ts'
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
    }
  }
  progress(now: number) { return T.MathUtils.clamp((now - this.start) / cycle, 0, 1) }

  // A cut from inspection begins at the raised wrist. This blend affects
  // only the visible hand. Strike timing still belongs to the simulation.
  transition(t: number, pos: T.Vector3, q: T.Quaternion) {
    if (!this.fromInspect || t >= .19) return 0
    const weight = 1 - ease(t, 0, .19)
    pos.lerp(this.origin, weight)
    q.slerp(this.orientation, weight)
    return weight
  }
}

// Phase, palm displacement in metres, then wrist pitch, twist and cant
// relative to guard. The hand leads the blade, passes through the cut and
// recovers on a lower arc. A chained cut leads with the opposite edge.
type Key = [number, number, number, number, number, number, number]
function stroke(keys: Key[]) {
  const curve = new T.CubicInterpolant(new Float32Array(keys.map(k => k[0])),
    new Float32Array(keys.flatMap(k => k.slice(1))), 6)
  curve.settings = { endingStart: T.ZeroSlopeEnding, endingEnd: T.ZeroSlopeEnding }
  return curve
}
const forehand = stroke([
  [0,     0,     0,     0,      0,    0,     0],
  [.075,  .045,  .041, -.055,   .08, -.18,  -.38],
  [.16,  -.096,  .077, -.172,  -.17, -.18,  -.08],
  [.267, -.345,  .049, -.216,  -.47, -.07, -1.04],
  [.386, -.393,  .058, -.173,  -.08,  .13, -2.12],
  [.485, -.388,  .055, -.132,  -.05,  .17, -2.21],
  [.642, -.228, -.094, -.062,  -.65,  .05, -1.52],
  [.775, -.041, -.104,  .016,  -.38,  .11,  -.24],
  [.908,  .008,  .003,  .004,   .04, -.02,   .04],
  [1,     0,     0,     0,      0,    0,     0],
])
const backhand = stroke([
  [0,     0,     0,     0,      0,    0,     0],
  [.093, -.128, -.017, -.037,   .14, -.67,  -.42],
  [.182, -.233,  .017, -.094,   .03,-1.73,  -.59],
  [.288, -.096,  .089, -.205,  -.29,-2.44, -1.17],
  [.414,  .083,  .076, -.155,   .06,-2.66, -1.95],
  [.523,  .119, -.014, -.069,   .09,-2.32, -2.24],
  [.667,  .068, -.082,  .027,  -.47, -.83, -1.23],
  [.795,  .012, -.037,  .017,  -.24, -.22,  -.19],
  [.916, -.004,  .005,  .002,   .025, .02,   .03],
  [1,     0,     0,     0,      0,    0,     0],
])

const rotation = new T.Euler(), wrist = new T.Vector3(), inverse = new T.Quaternion()
function pose(pos: T.Vector3, q: T.Quaternion, scale: number, side: number, swing: KnifeSwing, t: number,
  draw: number, bob: number, sway: number) {
  const k = (swing.backhand ? backhand : forehand).evaluate(t)
  const narrow = 1 - side
  const pitch = -.67 - .36 * narrow + k[3] * (1 - .5 * narrow) - draw * .34
  q.setFromEuler(rotation.set(pitch, 2.72 + k[4], 1.24 + k[5] + .12 * draw + sway * 1.2, 'ZXY'))
  pos.set((.19 + k[0]) * side + sway, -.176 + k[1] + bob - draw * .209, -.487 + k[2] - .067 * narrow)
  // Rotate about the centre of the clenched fist, not the crossguard.
  pos.add(wrist.set(0, .09 * scale, 0).applyQuaternion(q))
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
  const tuck = Math.max(pull, inspect, interrupted, draw)
  inverse.copy(root.quaternion).invert()
  support.position.set(-.09 - (.118 + .072 * pull) * side - .62 * sway, -.216 + bob * .7 - .298 * tuck, -.46 + .056 * tuck)
    .sub(root.position).applyQuaternion(inverse).divideScalar(root.scale.x)
  support.quaternion.setFromEuler(rotation.set(.207 - .11 * tuck + .012 * breath, -.435 + .2 * pull, -.23, 'YXZ'))
    .premultiply(inverse)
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
