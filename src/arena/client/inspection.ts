import * as T from 'three'
import { isGun, type WeaponId } from '../catalog.ts'
import { AIM, FIRE, RELOAD, USE, DROP, type Body } from '../sim.ts'

// This clock belongs to the local controller. Neither pressing Inspect nor
// cancelling it sends an input packet or changes any gameplay timers.
const duration = 2400
const interrupted = (p: Body) => !p.alive || p.aim || p.draw || p.reload || p.burst || p.wait ||
  (p.keys & (AIM | FIRE | RELOAD | USE | DROP))

export class Inspection {
  private weapon?: WeaponId
  private start = 0
  private life = 0
  get active() { return !!this.weapon }

  begin(body: Body, now: number) {
    if (this.weapon || interrupted(body) || (!isGun(body.gun) && body.gun !== 'knife')) return
    this.weapon = body.gun
    this.life = body.life
    this.start = now
  }
  cancel() { this.weapon = undefined }
  progress(body: Body, now: number) {
    if (!this.weapon) return 0
    const elapsed = now - this.start
    if (this.life !== body.life || this.weapon !== body.gun || interrupted(body) || elapsed >= duration) {
      this.cancel()
      return 0
    }
    return Math.max(0, elapsed / duration)
  }
}

const position = new T.Vector3(), orientation = new T.Quaternion(), turn = new T.Euler()
const barrelAxis = new T.Vector3(0, 0, 1), tilt = new T.Quaternion()
const ease = T.MathUtils.smoothstep

// Sample short sections once per viewmodel. Fitting a single box around
// an optic, stock and magazine would leave large empty corners.
export function outline(weapon: T.Object3D, blade: boolean) {
  const axis = blade ? 'y' : 'z'
  const bounds = new T.Box3().setFromObject(weapon)
  const parts = Array.from({ length: 8 }, () => new T.Box3())
  const scale = (parts.length - 1e-5) / (bounds.max[axis] - bounds.min[axis])
  weapon.traverse(child => {
    if (!(child instanceof T.Mesh)) return
    const p = child.geometry.getAttribute('position')
    for (let n = 0; n < p.count; n++) {
      position.fromBufferAttribute(p, n)
      const section = Math.floor((position[axis] - bounds.min[axis]) * scale)
      parts[section].expandByPoint(position)
    }
  })
  const points: T.Vector3[] = []
  for (const box of parts) if (!box.isEmpty()) {
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) points.push(new T.Vector3(x, y, z))
  }
  return points
}

type Handheld = { root: T.Group; front: number; contour: T.Vector3[] }
const defaultInsets = { top: .18, bottom: .125, side: .065 }
export function inspectInsets() {
  const top = document.getElementById('matchTools')!.getBoundingClientRect().bottom
  const touch = document.body.classList.contains('touch')
  const portrait = touch && innerWidth < innerHeight
  const bottom = document.querySelector(portrait ? '#pad .jump' : '#right')!.getBoundingClientRect().top
  return {
    top: T.MathUtils.clamp((top + 12) / innerHeight, .14, .4),
    bottom: T.MathUtils.clamp((innerHeight - bottom + 8) / innerHeight, .11, portrait ? .33 : .27),
    side: touch && !portrait ? Math.min(.19, 143 / innerWidth) : defaultInsets.side,
  }
}

// The camera looks down -Z. Bring the midpoint of the decorated panel
// into view, then turn the wrist about the barrel axis. Portrait screens
// get a steeper diagonal so a long rifle can still fit across the view.
export function inspectionPose({ root, front, contour }: Handheld, progress: number, aspect: number, inset = defaultInsets) {
  const lift = ease(progress, 0, .19) * (1 - ease(progress, .78, 1))
  if (!lift) return 0
  const rock = ease(progress, .19, .66)
  if (front > 0) {
    const diagonal = ease(1.48 - aspect, 0, 1.08)
    orientation.setFromEuler(turn.set(.08, 1.23 + .21 * rock, -.13 - diagonal * .78, 'ZXY'))
    orientation.multiply(tilt.setFromAxisAngle(barrelAxis, -.24 + .74 * rock))
  } else {
    // Pause on each face of the blade and roll back around the grip.
    const roll = ease(progress, .22, .45) - ease(progress, .67, .84)
    orientation.setFromEuler(turn.set(-.16, -.34 + 3.13 * roll, .38 + .1 * rock, 'ZXY'))
  }
  // Fit the rotated silhouette to the 54-degree viewmodel frustum with
  // room around all four edges. The stock is much closer than the muzzle.
  const slope = Math.tan(27 * Math.PI / 180)
  const kx = (1 - 2 * inset.side) * slope * aspect
  const up = (1 - 2 * inset.top) * slope, down = (1 - 2 * inset.bottom) * slope
  let left = -Infinity, right = left, top = left, bottom = left
  for (const point of contour) {
    const { x, y, z } = position.copy(point).multiply(root.scale).applyQuaternion(orientation)
    left = Math.max(left, z - x / kx)
    right = Math.max(right, z + x / kx)
    top = Math.max(top, up * z + y)
    bottom = Math.max(bottom, down * z - y)
  }
  const depth = Math.max(.44, (left + right) / 2, (top + bottom) / (up + down))
  position.set((left - right) * kx / 2, (bottom - top + depth * (up - down)) / 2, -depth)
  root.position.lerp(position, lift)
  root.quaternion.slerp(orientation, lift)
  return lift
}
