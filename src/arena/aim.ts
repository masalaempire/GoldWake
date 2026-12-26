import { WEAPONS, canScope, clip, lerp, wrap } from './catalog.ts'
import { BREAKWATER, at, direction, wallDistance, type Vec } from './map.ts'
import { eyeHeight, eyes, movementSpread, type Body, type Pose, type Shot } from './sim.ts'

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
// Radius in the sight plane at one metre. Apply the movement penalty after
// stance and optics so even a pinpoint scope loses accuracy in the air.
export function shotSpread(shot: Shot, duck: number, movement = 0) {
  const g = WEAPONS[shot.gun]
  if (!g.spread) return 0
  const stance = 1 - clip(duck, 0, 1) * (g.pellets > 1 ? .55 : .68)
  const optic = shot.aim && canScope(shot.gun) ? (shot.gun === 'long' ? 0 : .08) : 1
  return g.spread * stance * optic + movement
}

// Only the host samples the disk. Square root gives uniform area and the
// Long rifle keeps its existing one-percent chance of a centered hip shot.
export function shotRay(yaw: number, pitch: number, radius: number, random = Math.random, centerChance = 0) {
  if (!radius) return direction(yaw, pitch)
  const r = random()
  if (r <= centerChance) return direction(yaw, pitch)
  return offsetRay(yaw, pitch, random() * Math.PI * 2, radius * Math.sqrt((r - centerChance) / (1 - centerChance)))
}

// Rotate the shell as a whole, then vary the angle and radius of each
// pellet within its sector. Keep one pellet near the aim point.
function pellet(yaw: number, pitch: number, j: number, cone: number, spin: number, random: () => number) {
  if (!j) return shotRay(yaw, pitch, cone * .23, random)
  const angle = spin + j * Math.PI / 2 + (j > 4 ? Math.PI / 4 : 0) + (random() - .5) * .48
  const radius = j > 4 ? .8 + random() * .2 : .4 + random() * .2
  return offsetRay(yaw, pitch, angle, radius * cone)
}
export type Hit = { id: number; life: number; head: boolean; damage: number }
export type Impact = Vec & { kind: 'wall' | 'body' | 'air' | 'target' }

export function trace(shooter: Pose | Body, shot: Shot, players: Pose[], practice = false, map = BREAKWATER,
  headsOnly = false, random = Math.random, speed = 1) {
  const g = WEAPONS[shot.gun], o = eyes(shooter)
  const hits = new Map<number, Hit>(), impacts: Impact[] = []
  const targets = players.filter(p => p.alive && p.side !== shooter.side && p.id !== shooter.id)
  const cone = shotSpread(shot, shooter.duck, movementSpread(shooter, speed))
  const spin = g.pellets > 1 ? random() * Math.PI * 2 : 0
  for (let j = 0; j < g.pellets; j++) {
    const v = g.pellets > 1 ? pellet(shooter.yaw, shooter.pitch, j, cone, spin, random) :
      shotRay(shooter.yaw, shooter.pitch, cone, random, shot.gun === 'long' && !shot.aim ? .01 : 0)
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
