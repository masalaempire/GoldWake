import * as T from 'three'
import { random } from '../../../shared/world.ts'
import type { Block } from '../../map.ts'
import { banks, MOSSFALL } from '../../mossfall.ts'
import { CHECKPOINTS, FINISH } from '../../parkour.ts'
import { Batch, shaded, unlit, type V } from '../batch.ts'
import { Kind, type Mirror } from '../pbr.ts'
import { cedar, ferns, gorge } from './mossfall-gorge.ts'
import { circle, faces, fill, illuminate, label, minimal, Panels, path, patina, type Paint } from './surfaces.ts'

const trail = MOSSFALL.solids
const gold = 0xffb533, cream = 0xfff5c6, ink = 0x143832, bark = 0x64341e, moss = 0x7bb240
type Dice = () => number

function artwork() {
  const r = random(29013)
  const tiles: Record<string, Paint> = {}
  for (let i = 0; i <= 9; i++) tiles['number' + i] = c => {
    fill(c, '#123932')
    c.translate(256, 0)
    c.scale(1.46, 1)
    label(c, String(i), 0, 271, 448, '#fff6cc')
  }
  for (const word of ['CHECK', 'POINT', 'FIN', 'ISH']) tiles[word] = c => {
    fill(c, word.length === 3 ? '#9a3122' : '#164137')
    for (const y of [24, 470]) fill(c, '#fbb43c', 0, y, 512, 16)
    label(c, word, word === 'CHECK' || word === 'FIN' ? 278 : 234, 266, 333, '#fff5cc', 430)
  }
  for (const vertical of [false, true]) tiles[vertical ? 'cedarZ' : 'cedarX'] = c => {
    if (vertical) { c.translate(512, 0); c.rotate(Math.PI / 2) }
    fill(c, '#b86d3c')
    for (let i = 0; i < 85; i++) {
      const x = r() * 850 - 400, y = r() * 512
      path(c, i % 2 ? '#71392082' : '#edb56883', x, y, x + 221, y - 9, x + 440, y, x + 189, y + r() * 17)
    }
    patina(c, r)
  }
  tiles.meadow = c => {
    fill(c, '#95b948')
    for (let i = 0; i < 170; i++) {
      const x = r() * 512, y = r() * 512
      circle(c, x, y, r() * 65, Math.hypot(x - 256, y - 256) < 211 ? '#dabc6982' : '#5e9d2e80')
    }
    for (let i = 0; i < 550; i++) {
      const x = r() * 512, y = r() * 512
      path(c, ['#5378338a', '#efbc3e', '#c8d54f', '#ffe59d'][i % 4], x, y, x + 3, y - 5, x + r() * 18, y + r() * 15)
    }
    patina(c, r)
  }
  return tiles
}

// Flare the rock as it descends into the creek. The uppermost ring matches
// the walkable surface, and the lower rings lean back towards the bank.
function outcrop(b: Batch, a: Block, dx: number, dz: number, r: Dice) {
  const { x, z, w, d, h } = a
  const edge = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]
  const ring = (height: number, flare: number, reach: number, variation: number) => edge.map(([u, v]): V => {
    const shift = Math.max(0, u * dx + v * dz) * reach
    return [x + u * (w * .5 + flare * r()) + dx * shift, height - r() * variation,
      z + v * (d * .5 + flare * r()) + dz * shift]
  })
  let previous = ring(h, 0, 0, 0)
  for (const [index, current] of [
    ring(h - .1, .08, 0, .24), ring(h - .78, .08, 0, .47),
    ring(h * .48, 1.35, 4, .85), ring(-1, 2.6, 9, 0),
  ].entries()) {
    for (let j = 0; j < edge.length; j++) {
      const k = (j + 1) % edge.length
      b.quad(previous[j], previous[k], current[k], current[j], shaded([moss, 0x766648, 0x525e56, 0x365351][index], .7 + r() * .52))
    }
    previous = current
  }
  // Flowing roots, eroded boulders and a strip of moss join each high
  // shoulder to the wooded embankment well below the jumping line.
  const p = (u: number, y: number, v: number): V => [x + dx * u - dz * v, y, z + dz * u + dx * v]
  const width = (dx ? w : d) / 2
  b.rock(p(width + 4, h * .17, 0), dx ? [6, h * .64, 3] : [3, h * .64, 6], 0x466b44)
  b.rock(p(width + 6, h * .43, 0), [4.5, h * .45, 4.5], 0x739d39)
  const root = [p(width + 8, h * .6, 0), p(width + 4, h * .6, 1), p(width + 2, h - 1.6, .5), p(width - .24, h - .69, 0)]
  b.line(root, .37, bark, 5)
  ferns(b, p(width + .16, h - .56, .12), 1, r)
}

function hillside(b: Batch, a: Block, dx: number, dz: number, r: Dice) {
  const { x, z, h, w, d } = a
  const reach = dx ? w : d, span = dx ? d : w
  const p = (u: number, y: number, v: number): V => [x + dx * u - dz * v, h + y, z + dz * u + dx * v]
  const root = p(reach / 2 + .48, -.33, 0)
  b.rock(root, [1.6, 1.25, 1.58], 0x759436)
  cedar(b, ...root, 7 + r() * 7.5, r)
  for (const s of [-1, 1]) {
    const shade = s < 0 ? 0x618929 : 0xa2be42
    b.tri(p(-reach / 2, 0, s * span / 2), p(reach / 2, 0, s * span / 2),
      p(-s * reach / 2, 0, -s * span / 2), shade)
    const middle = p(reach * .22, -.62, s * span * .77)
    b.rock(middle, dx ? [reach * .65, .87, 1.4] : [1.4, .87, reach * .65], 0x668c2e)
    b.rock(p(reach * .17, -h * .53, s * span * .65), [2.33, h * .68, 2.14], 0x405e4f)
    ferns(b, p(reach * .28, .03, s * span / 2), 1.32, r)
    b.tube(p(reach * .57, .42, 0), p(-reach * .35, -.1, s * span * .43), .39, bark, 5, .11)
  }
}

// Stripped cedar trunks are wedged between the rocks, still carrying
// broken branches. Their split top faces are the narrowest jumps.
function cedarLog(b: Batch, a: Block, r: Dice) {
  const { x, h, z, w, d } = a, along = w > d
  const len = Math.max(w, d) / 2, rad = Math.min(w, d) / 2
  const p = (u: number, y: number, v = 0): V => along ? [x + u, h + y, z + v] : [x + v, h + y, z + u]
  b.tube(p(-len, -rad), p(len, -rad), rad, bark, 10)
  b.box(p(0, -rad / 2), [w, rad - .01, d], 0x844625)
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const y = -rad * (.3 + .33 * k)
      b.tube(p(-len, y, s * rad), p(len, y, s * rad), .046, k % 2 ? 0xa86232 : bark, 4)
    }
    const u = s * (len - .6)
    b.tube(p(u, -rad * 1.4), p(u, -rad * .62, s * 1.33), .26, bark, 5, .14)
    b.rock(p(u, 1 - h), [1.91, h - 1.7, 1.91], 0x48584c, [0, r(), 0])
    b.rock(p(s * (len + .84), 1 - h, -.98), [2.44, h - 2, 2.63], 0x375f55)
    b.rock(p(u, -1.41), [1.25, .53, 1.31], 0x699234)
    b.tube(p(s * len, -rad), p(s * (len + .014), -rad), rad * .8, 0xda9552, 9)
  }
}

function landing(b: Batch, panels: Panels, a: Block, i: number, r: Dice) {
  const { x, h, z, w, d } = a
  const log = Math.min(w, d) < 2
  // The head of the channel has north/south banks. Elsewhere it winds
  // between the centre ridge and the walls to the east and west.
  const north = i >= 14 && i <= 22
  const bank = banks.get(i)
  const dx = bank ? Math.sign(bank.x - x) : north ? 0 : Math.sign(x) * (Math.abs(x) > 22 ? 1 : -1)
  const dz = bank ? Math.sign(bank.z - z) : north ? (z < -34 ? -1 : 1) : 0
  if (log) cedarLog(b, a, r)
  else outcrop(b, a, dx, dz, r)
  if (bank) {
    outcrop(b, bank, dx, dz, r)
    hillside(b, bank, dx, dz, r)
  }
  panels.top(log ? (w > d ? 'cedarX' : 'cedarZ') : 'meadow', a)
  const previous = trail[i - 1]
  for (const f of faces(b, panels, a)) {
    if (!minimal && !log) for (let k = 0; k < f.width * 2; k++) {
      const u = (r() - .5) * f.width
      b.tri(f.point(u - .12, h - .02, .04), f.point(u, h + .16 * r(), .075), f.point(u + .06, h - .1, .06), 0xabcf3b)
      if (Math.abs(u) < .6) continue
      if (k % 3 === 0) {
        b.gem(f.point(u, h + .08, .05), [.086, .085, .085], r() > .5 ? gold : 0xff795f)
      } else {
        const end = h - .41 - r() * 1.2
        b.tube(f.point(u, h - .08, .06), f.point(u, end, .24), .024, 0x3b6c2d, 3)
        for (let j = h - .17; j > end; j -= .26)
          b.gem(f.point(u + .05 * Math.cos(j * 11), j, .24), [.11, .18, .08], 0x71a732)
      }
    }
    if (!previous) continue
    const px = previous.x - x, pz = previous.z - z
    if (px * f.nx + pz * f.nz < .54 * Math.hypot(px, pz)) continue
    f.bar(0, h - .4, .104, .91, .69, .075, gold)
    f.bar(0, h - .4, .145, .85, .62, .02, ink)
    for (const k of [0, 1])
      f.panel('number' + (k ? i % 10 : Math.floor(i / 10)), (k - .5) * .343, h - .4, .347, .53, .161)
  }
}

// A navigational leaf, its tip aligned with the next landing.
function blaze(paint: Batch, a: Block, next: Block) {
  const dx = next.x - a.x, dz = next.z - a.z
  const scale = Math.min(1, Math.min(a.w, a.d) * .51) / Math.hypot(dx, dz)
  const lead = Math.min(a.w, a.d) > 4 ? 1.32 : 0
  const p = (u: number, v: number, y: number): V =>
    [a.x + (dx * (lead + v) - dz * u) * scale, a.h + y, a.z + (dz * (lead + v) + dx * u) * scale]
  for (const s of [-1, 1]) {
    paint.quad(p(0, 1, .012), p(s * .76, -.54, .012), p(0, -.29, .012), p(0, .06, .012), ink)
    paint.tri(p(0, .84, .019), p(s * .61, -.41, .019), p(0, -.13, .019), s < 0 ? cream : gold)
    paint.quad(p(0, -.43, .018), p(s * .59, -.64, .018), p(s * .5, -.77, .018), p(0, -.62, .018), ink)
  }
}

function arch(b: Batch, lit: Batch, panels: Panels, lights: V[], a: Block, i: number) {
  const prev = trail[i - 1], dx = prev.x - a.x, dz = prev.z - a.z
  const distance = Math.hypot(dx, dz), nx = dx / distance, nz = dz / distance
  const p = (u: number, y: number, v = 0): V => [a.x + nz * u + nx * v, a.h + y, a.z - nx * u + nz * v]
  const end = i === FINISH
  for (const s of [-1, 1]) {
    const u = s * 2.35
    b.tube(p(u, -1), p(u, 5.4), .24, bark, 8, .13)
    b.tube(p(u, 2.7), p(u * .55, 4.2), .104, bark)
    for (const y of [.2, .56, 3, 4.77]) b.tube(p(u, y), p(u, y + .16), .246, gold, 7)
    b.tube(p(0, 5.7), p(3.16 * s, 4.96), .24, 0x214e3d, 7)
    b.tube(p(0, 5.9), p(3.19 * s, 5.16), .12, moss, 7)
    b.tube(p(s * 2.92, 4.98), p(s * 2.92, 4.11), .032, bark, 4)
    lit.gem(p(s * 2.92, 3.73), [.27, .5, .27], 0xffb12d)
    lights.push(p(s * 2.92, 3.6))
    b.tube(p(s * 2.92, 3.35), p(s * 2.92, 3.04), .065, 0xd5512a)
  }
  b.tube(p(-2.78, 4.64), p(2.78, 4.64), .16, bark)
  for (const [j, title] of (end ? ['FIN', 'ISH'] : ['CHECK', 'POINT']).entries()) {
    const u = (j - 1) * 2.14
    panels.quad(title, p(u, 3.48, .13), p(u + 2.14, 3.48, .13), p(u + 2.14, 4.61, .13), p(u, 4.61, .13))
  }
  if (end) for (let j = 0; j < 4; j++) for (let k = 0; k < 18; k++)
    lit.box(p((k - 8.5) * .3, .013, 1.77 + j * .3), [.3, .019, .3], (j + k) % 2 ? cream : ink)
}

export function buildMossfall(scene: T.Scene, mirror: Mirror) {
  gorge(scene, mirror)
  const b = new Batch(), lit = new Batch(), lights: V[] = [], r = random(3584)
  const panels = new Panels(artwork, { cedarX: Kind.wood, cedarZ: Kind.wood })
  b.chamfer = lit.chamfer = false
  for (const [i, a] of trail.slice(0, FINISH + 1).entries()) {
    landing(b, panels, a, i, r)
    if (i !== FINISH) blaze(lit, a, trail[i + 1])
    if (i === FINISH || CHECKPOINTS.some(n => n === i)) arch(b, lit, panels, lights, a, i)
  }
  illuminate(scene, lights, 0xffbd31, 4, 6)
  const targets = new T.Group()
  scene.add(b.mesh(), lit.mesh(unlit, false), panels.mesh(), targets)
  return targets
}
