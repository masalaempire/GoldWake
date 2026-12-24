import { clip } from './catalog.ts'
import { BREAKWATER, direction, distance, overlaps, type Vec } from './map.ts'
import type { Hazard } from './protocol.ts'
import { eyes, type Pose } from './sim.ts'

export const CLOUD_RADIUS = 3.8
export type Throwable = Hazard & { owner: number; velocity: Vec }

export function toss(id: number, now: number, p: Pose, kind: 'bomb' | 'smoke'): Throwable {
  const v = direction(p.yaw, p.pitch)
  return { ...eyes(p), owner: p.id, id, kind, until: now + (kind === 'bomb' ? 1500 : 1200),
    velocity: { x: v.x * 17, y: v.y * 17 + 3.6, z: v.z * 17 } }
}
export function fly(g: Throwable, ms: number, map = BREAKWATER) {
  if (g.kind === 'cloud') return
  const v = g.velocity, r = .1
  // Travel less than the radius in a substep even at the peak launch speed.
  for (let left = ms; left > 0; left -= 4) {
    const dt = Math.min(left, 4) * .001
    v.y -= dt * 18
    for (const axis of ['x', 'z'] as const) {
      const old = g[axis]
      g[axis] += v[axis] * dt
      if (Math.abs(g.x) > map.width / 2 - r || Math.abs(g.z) > map.length / 2 - r ||
          map.solids.some(b => b.h > g.y - r + 1e-6 && overlaps(g.x, g.z, b, r))) {
        g[axis] = old
        v[axis] *= -.54
      }
    }
    let floor = r
    for (const b of map.solids) {
      if (overlaps(g.x, g.z, b, r)) floor = Math.max(floor, b.h + r)
    }
    g.y += v.y * dt
    if (g.y < floor) {
      g.y = floor
      v.y = v.y < -1.2 ? v.y * -.39 : 0
      v.x *= .78
      v.z *= .78
    }
  }
}
export function cloudBetween(a: Vec, b: Vec, hazards: Hazard[]) {
  for (const h of hazards) {
    if (h.kind !== 'cloud') continue
    const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z
    const k = clip(((h.x - a.x) * x + (h.y - a.y) * y + (h.z - a.z) * z) /
      Math.max(.00001, x * x + y * y + z * z), 0, 1)
    if (distance({ x: a.x + k * x, y: a.y + k * y, z: a.z + k * z }, h) < CLOUD_RADIUS) return true
  }
  return false
}
