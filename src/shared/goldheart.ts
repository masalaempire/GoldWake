import type { Island, Point } from './world.ts'

// One common coastline for sailing, swimming, chart ink and the water shader.
// The angle is a compass bearing, clockwise from north.
export const GOLDHEART: Island = { id: 0, x: 0, z: 0, radius: 180, home: 0, seed: 7634, name: 'Goldheart' }
export const CRAG = 16
export const COAST_MARGIN = 16
export const COAST_EXTENT = GOLDHEART.radius + COAST_MARGIN
export const trailRings = [[29,2],[76,5],[131,7]] as const
export const coastWaves = [[7, 3, 0.5], [5, 5, -1.4], [2.5, 9, 0.7], [1.5, 15, 0.1]]
export function coastRadius(a: number) {
  let r = GOLDHEART.radius
  for (const [size, count, offset] of coastWaves) r += size * Math.sin(count * a + offset)
  return r
}
// A tidal river shares the sea's water level. Positive distance means water,
// including inside the channel. The pool is large enough to turn a ship.
export const pool = { x: 34, z: 16, radius: 21 }
export const river = { bend: 9, frequency: .057, halfWidth: 13, widenAt: GOLDHEART.radius-29, flare: .16, end: COAST_EXTENT+6 }
export const riverX = (z: number) => pool.x + river.bend * Math.sin((z - pool.z) * river.frequency)
export const riverWidth = (z: number) => river.halfWidth + Math.max(0, z - river.widenAt) * river.flare
export function riverDistance(x: number, z: number) {
  const t = Math.min(river.end, Math.max(pool.z, z))
  return Math.max(pool.radius - Math.hypot(x - pool.x, z - pool.z),
    riverWidth(t) - Math.hypot(x - riverX(t), z - t))
}
export function waterDistance(x: number, z: number) {
  const sea = Math.hypot(x, z) - coastRadius(Math.atan2(x, -z))
  return Math.max(sea, riverDistance(x,z))
}
export function shoreDistance(i: Island, p: Point) {
  return i.id === GOLDHEART.id ? waterDistance(p.x,p.z) : Math.hypot(p.x-i.x,p.z-i.z)-i.radius
}
export function groundHeight(x: number, z: number) {
  const d = Math.hypot(x, z), inland = -waterDistance(x,z)
  if (inland <= 0) return Math.max(-3, inland * .24)
  const hills = Math.sin(x * .089 + .4) * Math.cos(z * .073) * 1.9 +
    Math.sin(.047 * (x + z)) * 1.4 + Math.sin(.24 * x - .17 * z) * .31
  const ramp = Math.min(1, Math.max(0, (inland - 7) / 30))
  const fade = ramp * ramp * (3 - 2 * ramp)
  return Math.min(inland, 19) * .108 + fade * (hills + 2.9 + Math.max(0, 92 - d) * .064)
}

// The four sites sit in clearings on the outer footpath. They are navigation
// references, never hints about the positions of buried chests.
export const sites = [
  { name: 'Sun Gate', x: 0, z: -76 },
  { name: 'Twin Idols', x: 76, z: 0 },
  { name: 'Crown Ruins', x: 0, z: 76 },
  { name: 'Lost Anchor', x: -76, z: 0 },
]
export function trailDistance(x: number, z: number) {
  const d = Math.hypot(x, z), a = Math.atan2(x, -z)
  const bend = 4 * Math.sin(d * Math.PI / 38) * Math.cos(3 * a + .8)
  const wave = Math.sin(4*a)
  let nearest = Math.abs(d * wave * .25 - bend)
  for (const [radius,width] of trailRings) nearest = Math.min(nearest,Math.abs(d-radius-width*wave))
  return nearest
}
export type Prop = Point & {
  kind: 'palm' | 'tree' | 'stone' | 'pillar' | 'idol' | 'anchor'
  radius: number
  height: number
  seed: number
}
const cell = (x: number, z: number) => Math.floor(x / 12) * 100 + Math.floor(z / 12)
const cells = new Map<number, Prop[]>()
const none: Prop[] = []
export const obstacles = (p: Point) => cells.get(cell(p.x, p.z)) ?? none

// Only solid trunks, stones and masonry block sailors. Low leaves are soft.
// Store neighbors together so a step, cannon sweep or spawn check is local.
function grove() {
  const props: Prop[] = []
  let seed = GOLDHEART.seed
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  function place(kind: Prop['kind'], x: number, z: number, radius: number, height: number) {
    const prop = { kind, x, z, radius, height, seed: Math.floor(random() * 1e8) }
    props.push(prop)
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const k = cell(x + i * 12, z + j * 12)
      if (!cells.has(k)) cells.set(k, [])
      cells.get(k)!.push(prop)
    }
  }
  for (const side of [-1, 1]) {
    place('pillar', side * 4, -76, 1.45, 8)
    place('idol', 76, side * 4.7, 1.6, side === 1 ? 6 : 8.5)
    for (const z of [71, 81]) place('pillar', side * 5, z, 1.3, z === 71 ? 5.4 : side === 1 ? 8 : 3.2)
  }
  place('anchor', -76, 0, 2, 6.5)
  for (let n = 0; n < 3400 && props.length < 550; n++) {
    const x = (random()*2 - 1) * COAST_EXTENT, z = (random()*2 - 1) * COAST_EXTENT
    const d = Math.hypot(x, z), inland = -shoreDistance(GOLDHEART, { x, z })
    if (inland < 8 || d < CRAG + 5 || trailDistance(x, z) < 3.3) continue
    if (sites.some(s => Math.hypot(x - s.x, z - s.z) < 11)) continue
    if (inland < 22 && random() < .65) continue
    const kind = random() < .13 ? 'stone' : inland < 26 || random() < .45 ? 'palm' : 'tree'
    const r = kind === 'stone' ? 1.1 + random() * 1.35 : kind === 'tree' ? .57 : .35
    if (obstacles({ x, z }).some(o => Math.hypot(o.x - x, o.z - z) < o.radius + r + 4.4)) continue
    place(kind, x, z, r, kind === 'stone' ? r * (1 + random()) :
      kind === 'tree' ? 9 + random() * 8 : 5.7 + random() * 5.1)
  }
  return props
}
export const jungle = grove()
