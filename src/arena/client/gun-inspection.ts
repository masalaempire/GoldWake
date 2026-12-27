import * as T from 'three'
import { frameInspection, type Handheld, type Insets } from './inspection-framing.ts'

const ease = T.MathUtils.smoothstep
const angles = new T.Euler(), presentation = new T.Quaternion(), roll = new T.Quaternion()
const barrel = new T.Vector3(0, 0, 1)
const inverse = new T.Quaternion(), open = new T.Quaternion()
const palm = new T.Vector3(), rotated = new T.Vector3(), rest = new T.Vector3()

// The support group turns about the trigger. Offset it by the change in
// palm position so the glove opens around the fore-end instead of orbiting it.
function releaseHand({ root, support, grip }: Handheld, t: number, aspect: number) {
  const drop = ease(t, .015, .144) * (1 - ease(t, .535, .706))
  const slide = ease(t, .766, .854) * (1 - ease(t, .854, .963))
  support.release = ease(t, 0, .071) * (1 - ease(t, .637, .732)) + .62 * slide
  support.position.set(0, 0, 0)
  support.quaternion.identity()
  if (!drop && !slide) return

  palm.set(-.058, -.102, -grip)
  if (drop) {
    // Let the forearm fall below the frame in camera space. The muzzle
    // can now turn independently while the fingers wait below the rail.
    inverse.copy(root.quaternion).invert()
    rest.set(-.225 * Math.min(aspect, 1), -.465, -.61)
      .sub(root.position).applyQuaternion(inverse).divideScalar(root.scale.x)
    open.setFromEuler(angles.set(.26, .94, -.16, 'YXZ')).premultiply(inverse)
    support.quaternion.slerp(open, drop)
    support.position.copy(palm).lerp(rest, drop)
    // Reach clear of the magazine before the wrist sweeps inward.
    support.position.z -= (t < .5 ? .28 : .55) * drop * (1 - drop)
  } else {
    // Briefly ease the grip as the stock comes home to the shoulder.
    support.rotation.set(.11 * slide, -.09 * slide, -.13 * slide)
    support.position.copy(palm)
    support.position.y -= .083 * slide
    support.position.z -= .043 * slide
  }
  support.position.sub(rotated.copy(palm).applyQuaternion(support.quaternion))
}

// Swing about the firing hand, then roll around the bore independently.
// A steeper diagonal keeps the receiver and stock readable on narrow screens.
export function gunInspection(kit: Handheld, t: number, aspect: number, inset: Insets, lift: number) {
  const long = kit.grip > 0
  const portrait = ease(1.48 - aspect, 0, 1.08)
  const overshoot = ease(t, .046, .173) - ease(t, .173, .267)
  const study = ease(t, .193, .57)
  const breath = Math.sin((t - .17) * Math.PI * 4)
  const tip = ease(t, .515, .61) - ease(t, .61, .743)
  const catchUp = ease(t, .593, .726)
  const settle = ease(t, .72, .888)

  let pitch: number, yaw: number, cant: number, twist: number
  if (long) {
    // Present the side panel, then lift the muzzle and turn the top of
    // the receiver towards the eye just as the supporting palm returns.
    const weight = ease(kit.front, .59, 1.12)
    pitch = .07 + .04 * study + .13 * tip + .08 * catchUp - .06 * settle
    yaw = 1.32 + .105 * study + .1 * overshoot - (.75 - .055 * weight) * catchUp + .04 * settle
    cant = -.16 - .74 * portrait - .072 * overshoot + .033 * study - .14 * tip - .16 * catchUp
    twist = -.17 + .225 * study + .032 * breath + .67 * catchUp - .17 * settle
  } else {
    // A sidearm balances on one wrist. Raise its nose sooner, turn the
    // lock through the light, then glance down the sights on the way back.
    const wrist = ease(t, .39, .67)
    pitch = .12 + .09 * tip + .16 * wrist - .09 * settle
    yaw = 1.38 + .14 * overshoot + .08 * study - .53 * wrist
    cant = -.24 - .53 * portrait - .11 * overshoot + .09 * study - .29 * wrist + .13 * settle
    twist = -.3 + .2 * study + .97 * wrist + .045 * breath - .36 * settle
  }

  presentation.setFromEuler(angles.set(pitch, yaw, cant + .012 * breath, 'ZXY'))
    .multiply(roll.setFromAxisAngle(barrel, twist))
  const pull = 1.033 + .019 * tip - .014 * overshoot
  frameInspection(kit, presentation, aspect, inset, lift, pull,
    .27 + .075 * study - (long ? .68 : .47) * catchUp, -.72 + .05 * breath + .1 * tip)
  if (long) releaseHand(kit, t, aspect)
}
