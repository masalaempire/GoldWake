import { WEAPONS, lerp, wrap } from './catalog.ts'
import { BREAKWATER, at, direction, wallDistance, type Vec } from './map.ts'
import { eyeHeight, eyes, type Pose, type Shot } from './sim.ts'

export const MAX_REWIND = 230
export function blend(a: Pose, b: Pose, k: number): Pose {
  if (a.life !== b.life || a.alive !== b.alive) return k < 1 ? a : b
  return { ...b, x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k),
    yaw: a.yaw + wrap(b.yaw - a.yaw) * k, pitch: lerp(a.pitch, b.pitch, k), duck: lerp(a.duck, b.duck, k) }
}
type Frame = { at: number; poses: Pose[] }
export class History {
  frames: Frame[] = []
  push(time: number, poses: Pose[]) {
    const prev = this.frames.at(-1)
    if (prev && prev.at >= time) this.frames.pop()
    this.frames.push({ at: time, poses })
    while (this.frames.length > 2 && this.frames[1].at < time - MAX_REWIND - 50) this.frames.shift()
  }
  // Both ends interpolate between the same quantized snapshot poses. Never
  // blend two lives across a spawn, or extrapolate a target through cover.
  sample(time: number): Pose[] {
    const list = this.frames
    if (!list.length) return []
    for (let j = list.length - 1; j >= 0; j--) {
      const a = list[j], b = list[j + 1]
      if (a.at > time) continue
      if (!b || a.at === time) return a.poses
      const k = (time - a.at) / (b.at - a.at)
      return a.poses.map(p => {
        const q = b.poses.find(q => q.id === p.id)
        return q ? blend(p, q, k) : p
      })
    }
    return list[0].poses
  }
}

function cylinder(o: Vec, v: Vec, p: Vec, low: number, high: number, r: number) {
  const x = p.x - o.x, z = p.z - o.z
  const h2 = v.x * v.x + v.z * v.z
  let near = 0, far = Infinity
  if (h2 < 1e-12) {
    if (x * x + z * z > r * r) return Infinity
  } else {
    const dot = x * v.x + z * v.z
    const disc = h2 * r * r - (x * v.z - z * v.x) ** 2
    if (disc < 0) return Infinity
    const s = Math.sqrt(disc)
    near = Math.max(0, (dot - s) / h2)
    far = (dot + s) / h2
  }
  if (Math.abs(v.y) < 1e-9) {
    if (o.y > high || o.y < low) return Infinity
  } else {
    const a = (low - o.y) / v.y, b = (high - o.y) / v.y
    near = Math.max(near, Math.min(a, b))
    far = Math.min(far, Math.max(a, b))
  }
  return near <= far ? near : Infinity
}

// A circle in the sight plane stays circular even when aiming nearly straight up.
function offsetRay(yaw: number, pitch: number, angle: number, radius: number): Vec {
  const right = Math.cos(angle) * radius, up = Math.sin(angle) * radius, k = 1 / Math.hypot(1, radius)
  const h = Math.cos(pitch) - up * Math.sin(pitch)
  return { x: k * (h * Math.sin(yaw) + right * Math.cos(yaw)),
    z: k * (-h * Math.cos(yaw) + right * Math.sin(yaw)), y: k * (Math.sin(pitch) + up * Math.cos(pitch)) }
}
export function pellet(yaw: number, pitch: number, j: number): Vec {
  if (!j) return direction(yaw, pitch)
  return offsetRay(yaw, pitch, j * Math.PI / 2 + (j > 4 ? Math.PI / 4 : 0), .102 * (j > 4 ? 1 : .51))
}

// Tangent of the Long rifle's hip-fire half-angle (about 3.2 degrees).
export const LONG_SPREAD = .056
export function longHipFire(shot: Shot) { return shot.gun === 'long' && !shot.aim }

// Only the host samples this disk. One percent land exactly on the dot.
// Use sqrt for uniform area, avoiding a bias toward the center.
export function longRay(yaw: number, pitch: number, random = Math.random) {
  const r = random()
  if (r < .01) return direction(yaw, pitch)
  return offsetRay(yaw, pitch, random() * Math.PI * 2, LONG_SPREAD * Math.sqrt((r - .01) / .99))
}
export type Hit = { id: number; life: number; head: boolean; damage: number }
export type Impact = Vec & { kind: 'wall' | 'body' | 'air' | 'target' }

export function trace(shooter: Pose, shot: Shot, players: Pose[], practice = false, map = BREAKWATER, headsOnly = false) {
  const g = WEAPONS[shot.gun], o = eyes(shooter)
  const hits = new Map<number, Hit>(), impacts: Impact[] = []
  const targets = players.filter(p => p.alive && p.side !== shooter.side && p.id !== shooter.id)
  for (let j = 0; j < g.pellets; j++) {
    const v = longHipFire(shot) ? longRay(shooter.yaw, shooter.pitch) : pellet(shooter.yaw, shooter.pitch, j)
    const wall = wallDistance(o, v, map)
    let d = Math.min(wall, g.range), victim: Pose | undefined, head = false
    for (const target of targets) {
      const top = target.y + eyeHeight(target)
      const torso = cylinder(o, v, target, target.y, top - .208, .321)
      const skull = cylinder(o, v, target, top - .208, top + .237, .221)
      const t = Math.min(torso, skull)
      if (t >= d) continue
      d = t
      head = skull < torso
      victim = target
    }
    const pt = at(o, v, d)
    let kind: Impact['kind'] = wall <= g.range ? 'wall' : 'air'
    if (victim && (head || !headsOnly)) {
      const hit = hits.get(victim.id) ?? { id: victim.id, life: victim.life, damage: 0, head: false }
      hit.damage += head ? g.head : g.damage
      hit.head ||= head
      hits.set(victim.id, hit)
      kind = 'body'
    } else if (practice && kind === 'wall' && map.targets.some(p =>
      Math.abs(p.z - pt.z) < .025 && Math.hypot(p.x - pt.x, p.y - pt.y) <= .47)) kind = 'target'
    impacts.push({ ...pt, kind })
  }
  return { hits, impacts, origin: o }
}
