import { defaultMap, type ArenaMode, type MapId, type Side } from './catalog.ts'
import { HIGHWATER } from './parkour.ts'
import { MOSSFALL } from './mossfall.ts'
import { REDWASH } from './redwash.ts'

// Breakwater. Units are meters. The same solids drive the renderer, player
// collision, visibility, grenade bounces and bullet tests, including each step.
export type Vec = { x: number; y: number; z: number }
export const FOOT_RADIUS = .32
export type Block = {
  x: number; z: number; w: number; d: number; h: number
  kind: 'rim' | 'block' | 'crate' | 'step' | 'deck' | 'stack'
  side?: Side
  // A raised prop shares its footprint with the solid deck underneath.
  base?: number
  style?: 'market' | 'kiosk' | 'fish' | 'customs' | 'quay' | 'terrace' | 'planter' | 'well' | 'pallet' |
    'mill' | 'pump' | 'kiln' | 'freight' | 'turbine' | 'switch' | 'barrier' | 'dock'
}
export const WIDTH = 36, LENGTH = 48
export const SOLIDS: Block[] = []
for (const side of [0, 1] as const) {
  const s = side ? -1 : 1
  const put = (x: number, z: number, w: number, d: number, h: number, kind: Block['kind'],
    style?: Block['style'], base = 0) => SOLIDS.push({ x: x * s, z: z * s, w, d, h, kind, side, style, base })
  put(0, 24.5, 38, 1, 4.7, 'rim')
  // Harbour windows along the low lane. The high seawall protects the
  // terrace edge, including the jump from its forward crate.
  put(18.5, 10, 1, 28, 5.05, 'rim')
  put(18.5, -8, 1, 8, 2.55, 'rim', 'quay')
  put(18.5, -18, 1, 12, 4.3, 'rim')
  put(-4.65, 15, 5.3, 2.3, 4.65, 'block', 'market')
  put(4.65, 15, 5.3, 2.3, 5.8, 'block', 'customs')
  put(5.8, 16.85, 2.35, 1.4, 1.02, 'crate')
  put(-11.3, 17.4, 2.55, 2.55, 2.4, 'crate', 'pallet')
  put(14.55, 19.3, 3.4, 2.5, 1.05, 'crate', 'planter')
  put(0, 8.45, 5.4, 2.3, 2.75, 'block', 'quay')
  put(-3.65, 8.55, 1.9, 1.9, 1.02, 'crate')
  put(6.15, 8.85, 2.45, 2.45, 1.82, 'crate', 'pallet')
  // Two approaches to the lookout: broad rear stairs and a riskier
  // two-jump climb from the cross lane at the foot of the terrace.
  put(14.55, 6.4, 6.9, 6.8, 2.16, 'deck', 'terrace')
  for (let j = 0; j < 9; j++) put(13.05, 10.1 + j * .6, 3.9, .6, (9 - j) * .216, 'step')
  put(16.5, 4, 3, 2, 3.22, 'crate', 'planter', 2.16)
  put(11.95, 6.25, 1.7, 2.5, 3.27, 'block', 'quay', 2.16)
  put(12.55, 2, 2.5, 2, 1.08, 'crate')
  put(-13.65, 10.45, 5.35, 1.95, 4.25, 'block', 'fish')
  put(-11.5, 4.95, 2.2, 2.2, 1.03, 'crate', 'planter')
  put(-15.9, 1.55, 4.2, 3.1, 4.95, 'block', 'customs')
  // Offset half-walls frame the well. Leave the two long rifle lanes open.
  put(6.45, .8, 3.35, 4.6, 3.95, 'block', 'kiosk')
  put(5.5, -2.55, 2.45, 2.1, 1.04, 'crate')
  put(-3.35, 3.075, 1.85, 1.05, 1.13, 'crate', 'planter')
  put(-15.8, 14.75, 3.65, 1.35, 1.08, 'crate')
}
SOLIDS.push({ x: 0, z: 0, w: 3.2, d: 3.2, h: 1, kind: 'crate', style: 'well' })

export function spawn(side: Side, index: number) {
  const sign = side ? -1 : 1
  return { x: sign * [0, -1.55, 1.55, -3.1, 3.1][index % 5], y: 0, z: sign * 20.6,
    yaw: side ? Math.PI : 0, pitch: 0 }
}

// Painted bullseyes are only present in warm-up. They never act as cover.
export const TARGETS: Vec[] = []
for (const sign of [1, -1]) {
  TARGETS.push(
    { x: 0, y: 1.62, z: sign * 9.615 },
    { x: -5 * sign, y: 1.62, z: sign * 16.165 },
    { x: 11.3 * sign, y: 1.62, z: -sign * 16.11 },
    { x: 4.7 * sign, y: 1.62, z: sign * 23.985 },
  )
}

export type Site = { id: 'A' | 'B'; x: number; z: number; w: number; d: number }
export type ArenaMap = {
  id: MapId
  width: number; length: number; solids: Block[]; targets: Vec[];
  spawn: typeof spawn; sites: Site[]
}
export const BREAKWATER: ArenaMap = { id: 'breakwater', width: WIDTH, length: LENGTH, solids: SOLIDS, targets: TARGETS, spawn, sites: [] }

// Foundry: CT spawn and both sites are at the north end, with independent
// main routes on the outside and a contested connector through mid.
const foundry: Block[] = []
const wall = (x: number, z: number, w: number, d: number, h: number, style: Block['style'],
  kind: Block['kind'] = 'block', base = 0) =>
  foundry.push({ x, z, w, d, h, kind, base, style, side: x > 0 ? 1 : 0 })
wall(0, -43.5, 74, 1, 6, 'mill', 'rim')
wall(0, 43.5, 74, 1, 6, 'mill', 'rim')
wall(-36.5, 0, 1, 86, 6.8, 'kiln', 'rim')
wall(36.5, 0, 1, 86, 6.8, 'pump', 'rim')
// Split loading bays shield the spawns. The sightlines through the two
// central gates end at the switch houses, which also carry practice targets.
wall(-10, -32, 13, 2.5, 5.2, 'mill')
wall(10, -32, 13, 2.5, 4.2, 'pump')
wall(-10, 31, 13, 3, 4.8, 'mill')
wall(10, 31, 13, 3, 5.8, 'pump')
wall(0, 25, 7, 3.5, 3.8, 'switch')
wall(0, -25, 7, 3.5, 4.45, 'switch')
wall(-24, 33, 4, 4, 1.1, 'freight', 'crate')
wall(24, 33, 4, 4, 2.6, 'turbine', 'crate')

// Rail cut. The two openings between the sheds are deliberately staggered.
// The freight car and its low cargo let players change sides under cover.
wall(-13, 16.5, 9, 13, 7.6, 'mill')
wall(-13, 2, 9, 7, 5.5, 'kiln')
wall(13, 19, 9, 8, 6.6, 'pump')
wall(13, 6, 9, 9, 8.2, 'mill')
wall(-12, -13, 8, 13, 6.4, 'kiln')
wall(13, -11, 8, 15, 5.7, 'pump')
wall(-.9, 4.6, 4.6, 7.2, 3.25, 'freight', 'stack')
wall(-.9, -.2, 4.6, 2.4, 1.02, 'dock', 'deck')
wall(-5.2, -7, 3.5, 2.6, 1.14, 'barrier', 'crate')
wall(5, -2, 3.2, 2.5, 2.25, 'turbine', 'crate')
wall(-6, 15, 2.5, 3, 1.05, 'freight', 'crate')
wall(6, -17, 2.5, 3, 1.05, 'freight', 'crate')
wall(-1.4, -14, 4, 3, 3.4, 'switch')

// West: long rail siding, furnace gate and raised unloading platform.
// East: dogleg through the pipe works and a reverse-facing service walk.
function platform(x: number, z: number, w: number, d: number, direction: 1 | -1) {
  wall(x, z, w, d, 2.16, 'dock', 'deck')
  for (let i = 0; i < 9; i++)
    wall(x, z + direction * (d / 2 + .6 * i + .3), w, .6, (9 - i) * .216, 'dock', 'step')
}
wall(-26, 19, 9, 3, 4.8, 'mill')
wall(-22.8, 10.2, 3.2, 4, 2.35, 'freight', 'stack')
platform(-33, 1, 6, 14, 1)
wall(-34.9, -4, 2.2, 4, 3.3, 'barrier', 'crate', 2.16)
wall(-31.15, 3.2, 2.3, 3.6, 4.45, 'freight', 'crate', 2.16)
wall(-26.3, -.3, 3.6, 5.4, 2.85, 'turbine', 'crate')
wall(-21, -4.35, 2.4, 3.4, 1.1, 'barrier', 'crate')
wall(25, 23, 10, 3, 4.7, 'pump')
wall(31, 14, 5.4, 6, 3.85, 'turbine', 'crate')
wall(21.7, 9, 4, 6.7, 3.15, 'freight', 'stack')
wall(26.7, 3.3, 4.3, 2.6, 1.1, 'barrier', 'crate')
wall(31.3, -3, 5.9, 6, 5.4, 'pump')
wall(20.1, -5.6, 3.3, 3.2, 2.35, 'turbine', 'crate')
// Site A is open around the center rail apron with a limited defender perch.
// B's dense flanks lead to a long, raised service walk behind the plant zone.
wall(-27, -10, 8, 2, 5.8, 'kiln')
wall(27, -12, 8, 2, 4.8, 'pump')
wall(-31.25, -25, 3.4, 5.5, 2.7, 'freight', 'stack')
wall(-19.3, -29, 2.4, 3.1, 1.12, 'barrier', 'crate')
wall(-19, -20, 3, 4, 2.5, 'turbine', 'crate')
wall(-29, -15.2, 4, 2.7, 1.12, 'barrier', 'crate')
wall(-26, -36, 4.4, 3, 2.4, 'freight', 'stack')
wall(-30.8, -32.7, 3.6, 4.5, 1.13, 'freight', 'crate')
platform(33, -22.5, 6, 15, -1)
wall(34, -17, 4, 2.8, 3.28, 'barrier', 'crate', 2.16)
wall(34, -26.4, 4, 3, 4.35, 'turbine', 'crate', 2.16)
wall(18.8, -30, 3.4, 3.5, 1.1, 'barrier', 'crate')
wall(19.45, -19, 2.1, 4, 3.1, 'freight', 'stack')
wall(25, -33, 4.4, 4.5, 3, 'turbine', 'crate')
wall(27.4, -15.4, 3, 2.15, 1.08, 'freight', 'crate')
export const FOUNDRY: ArenaMap = {
  id: 'foundry', width: 72, length: 86, solids: foundry,
  targets: [{ x: 0, y: 1.62, z: 26.76 }, { x: 0, y: 1.62, z: -26.76 }],
  spawn: (side, index) => ({ x: [0, -1.65, 1.65, -3.3, 3.3][index % 5], y: 0,
    z: side === 0 ? -38 : 38, yaw: side === 0 ? Math.PI : 0, pitch: 0 }),
  sites: [{ id: 'A', x: -25, z: -23, w: 8, d: 12 }, { id: 'B', x: 25, z: -23, w: 8, d: 12 }],
}
// Breakwater's defenders spawn in the south. Both courts sit just behind mid.
export const harborSites: Site[] = [
  { id: 'A', x: -7.8, z: 6.5, w: 4.4, d: 4.8 },
  { id: 'B', x: 8.55, z: 5.4, w: 4, d: 3.5 },
]
const harborDefusal = { ...BREAKWATER, sites: harborSites }
const foundryElimination = { ...FOUNDRY, sites: [] }
export function arenaMap(mode: ArenaMode, map = defaultMap(mode)) {
  if (mode === 'parkour') return map === 'mossfall' ? MOSSFALL : map === 'redwash' ? REDWASH : HIGHWATER
  if (mode === 'defusal') return map === 'breakwater' ? harborDefusal : FOUNDRY
  return map === 'foundry' ? foundryElimination : BREAKWATER
}
export const siteAt = (p: Vec, map = FOUNDRY) => map.sites.find(s =>
  Math.abs(p.x - s.x) <= s.w / 2 && Math.abs(p.z - s.z) <= s.d / 2 && p.y < .35)

export function overlaps(x: number, z: number, b: Block, r: number) {
  const u = Math.max(0, Math.abs(x - b.x) - b.w * .5)
  const v = Math.max(0, Math.abs(z - b.z) - b.d * .5)
  return u * u + v * v < r * r - 1e-9
}

export function ground(x: number, z: number, y: number, radius = FOOT_RADIUS, map = BREAKWATER) {
  let top = 0
  for (const b of map.solids) {
    if (b.h > top && b.h <= y + 1e-5 && overlaps(x, z, b, radius)) top = b.h
  }
  return top
}

// Distance to the entrance of a closed slab. Tangential rays count as cover.
// Avoid inverse-direction infinities for shots exactly parallel to a face.
export function boxDistance(o: Vec, v: Vec, b: Block) {
  let near = 0, far = Infinity
  const dx = b.x - o.x, dz = b.z - o.z, w = b.w / 2, d = b.d / 2
  if (Math.abs(v.x) < 1e-9) {
    if (Math.abs(dx) > w) return Infinity
  } else {
    const lo = (dx - w) / v.x, hi = (dx + w) / v.x
    near = Math.max(near, Math.min(lo, hi))
    far = Math.max(lo, hi)
  }
  if (Math.abs(v.z) < 1e-9) {
    if (Math.abs(dz) > d) return Infinity
  } else {
    const lo = (dz - d) / v.z, hi = (dz + d) / v.z
    near = Math.max(near, Math.min(lo, hi))
    far = Math.min(far, Math.max(lo, hi))
  }
  if (near > far) return Infinity
  if (Math.abs(v.y) < 1e-9) {
    if (o.y < 0 || o.y > b.h) return Infinity
  } else {
    const lo = -o.y / v.y, hi = (b.h - o.y) / v.y
    near = Math.max(near, Math.min(lo, hi))
    far = Math.min(far, Math.max(lo, hi))
  }
  return near <= far ? near : Infinity
}

export function wallDistance(o: Vec, ray: Vec, map = BREAKWATER) {
  let dist = ray.y < 0 ? -o.y / ray.y : Infinity
  for (const b of map.solids) dist = Math.min(dist, boxDistance(o, ray, b))
  return dist
}
export const at = (o: Vec, ray: Vec, d: number): Vec =>
  ({ x: o.x + ray.x * d, y: o.y + ray.y * d, z: o.z + ray.z * d })
export const direction = (yaw: number, pitch: number): Vec =>
  ({ x: Math.cos(pitch) * Math.sin(yaw), y: Math.sin(pitch), z: -Math.cos(pitch) * Math.cos(yaw) })
export const distance = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
export function blocked(a: Vec, b: Vec, map = BREAKWATER) {
  const d = distance(a, b)
  if (d < .001) return false
  return wallDistance(a, { x: (b.x - a.x) / d, y: (b.y - a.y) / d, z: (b.z - a.z) / d }, map) < d - .001
}
