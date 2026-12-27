import * as T from 'three'
import type { WeaponId } from '../catalog.ts'

export type Handheld = {
  id: WeaponId
  root: T.Group
  support: T.Group & { release: number }
  front: number
  grip: number
  sleeves: (weight: number) => void
  contour: T.Vector3[]
}
export type Insets = { top: number; bottom: number; side: number }
const position = new T.Vector3()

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

// Smooth the handoff when the diagonal first hits a different screen
// edge. Stay outside both clipping planes throughout the handoff.
function clearance(a: number, b: number) {
  const overlap = Math.max(0, .05 - Math.abs(a - b))
  return Math.max(a, b) + overlap * overlap / .2
}

// Fit the decorated panels inside the HUD margins of the 54° viewmodel
// camera. Bias moves the grip through the spare room on each axis, so the
// subject stays in frame even on a phone or behind the team banners.
export function frameInspection(kit: Handheld, orientation: T.Quaternion, aspect: number, inset: Insets,
  lift: number, depthFactor = 1, biasX = 0, biasY = 0, palmY?: number) {
  const { root, contour } = kit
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
  const depth = clearance(.44, clearance((left + right) / 2, (top + bottom) / (up + down))) * depthFactor
  let x = T.MathUtils.lerp(left - depth, depth - right, .5 + .5 * biasX) * kx
  if (palmY !== undefined) {
    // Follow the projected fist through a turn. Centring on the changing
    // outline would yank the wrist sideways when the blade goes edge-on.
    const palm = position.set(0, palmY, 0).multiply(root.scale).applyQuaternion(orientation)
    const aim = (depth - palm.z) * slope * aspect * biasX - palm.x
    x = T.MathUtils.clamp(aim, (left - depth) * kx, (depth - right) * kx)
  }
  const y = T.MathUtils.lerp(bottom - depth * down, depth * up - top, .5 + .5 * biasY)
  root.position.lerp(position.set(x, y, -depth), lift)
  root.quaternion.slerp(orientation, lift)
}
