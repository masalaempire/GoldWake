import type { Batch, V } from '../../../client/art/batch.ts'
import { LEAF } from '../../../client/art/surface.ts'
import { physical } from '../pbr.ts'
import type { Block } from '../../map.ts'
import { tau, type Face } from './surfaces.ts'

// Modeled detail that sits on the painted walls. It repeats the coordinates of
// the paintings and stays within a hand's width of the collision surface. All
// of it is skipped with painted materials.
const cream = 0xfff1cf, navy = 0x1d4059, brass = 0xe4a044, iron = 0x35475c, steel = 0x718692, wood = 0x82492c

/** Pixel coordinates on a 512 px wall tile, u wide and the full wall high. */
function sheet(f: Face, u: number, span: number, y = f.height / 2, rise = f.height) {
  const map = (px: number) => (px / 512 - .012) / .976 - .5
  const at = (x: number, py: number, out: number): V => f.point(u + map(x) * span, y - map(py) * rise, out)
  const sx = span / 500, sy = rise / 500
  // Extrude a polygon, listed clockwise as seen on the wall.
  const slab = (b: Batch, color: number, depth: number, ...p: number[]) => {
    const n = p.length / 2, front: V[] = [], back: V[] = []
    for (let i = 0; i < n; i++) {
      front.push(at(p[2 * i], p[2 * i + 1], depth))
      back.push(at(p[2 * i], p[2 * i + 1], 0))
    }
    for (let i = 2; i < n; i++) b.tri(front[0], front[i], front[i - 1], color)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      b.quad(front[i], front[j], back[j], back[i], color)
    }
  }
  const box = (b: Batch, color: number, x: number, py: number, w: number, h: number, depth: number, out = depth / 2) =>
    b.box(at(x + w / 2, py + h / 2, out), f.nx ? [depth, h * sy, w * sx] : [w * sx, h * sy, depth], color)
  return { at, slab, box, sx, sy }
}

const paints: Record<string, number> = { villa: 0x206195, peach: 0x118991, yellow: 0x147898, sea: 0x206195, spice: 0xde5934, green: 0x118991 }
export function harborWall(b: Batch, f: Face, tile: string, u: number, span: number, front: boolean) {
  if (!physical) return
  const { at, slab, box, sx, sy } = sheet(f, u, span), paint = paints[tile]
  if (tile === 'villa' || tile === 'peach' || tile === 'yellow') {
    box(b, cream, 136, 104, 240, 14, .07)
    for (const x of [136, 362]) box(b, cream, x, 104, 14, 238, .07)
    box(b, cream, 249, 118, 12, 214, .045)
    box(b, cream, 150, 218, 212, 10, .045)
    box(b, cream, 104, 330, 304, 18, .13)
    for (const x of [118, 380]) slab(b, 0xbd8c62, .1, x, 348, x + 16, 348, x + 8, 374)
    for (const x of [30, 375]) {
      for (const dx of [0, 95]) box(b, paint, x + dx, 112, 12, 222, .055)
      for (const y of [112, 218, 324]) box(b, paint, x + 12, y, 83, 11, .055)
      for (let i = 0; i < 14; i++) {
        const y = 129 + i * 13.8 + (i > 6 ? 8 : 0)
        b.box(at(x + 53.5, y, .026), f.nx ? [.012, 11 * sy, 83 * sx] : [83 * sx, 11 * sy, .012], paint,
          f.nx ? [0, 0, f.nx * .5] : [-f.nz * .5, 0, 0])
      }
      for (const y of [140, 296]) box(b, iron, x + (x < 200 ? 88 : -4), y, 24, 9, .07)
    }
  } else if (tile === 'sea' || tile === 'spice' || tile === 'green') {
    // Cut stones follow the painted arch, with a proud keystone.
    const ring = (r: number, t: number): [number, number] => [256 + r * Math.cos(t), 231 - r * Math.sin(t)]
    for (let j = 0; j < 15; j++) {
      const a = Math.PI * (j + .035) / 15, c = Math.PI * (j + .965) / 15, key = j === 7
      slab(b, key ? 0xedce9e : j % 2 ? 0xffefd0 : 0xf4e0ba, key ? .13 : .065 + j % 2 * .012,
        ...ring(134, c), ...ring(key ? 178 : 163, c), ...ring(key ? 178 : 163, a), ...ring(134, a))
    }
    for (const x of [93, 389]) for (let y = 0; y < 5; y++)
      box(b, y % 2 ? 0xffefd0 : 0xf4e0ba, x + (y % 2 ? 0 : x < 200 ? 0 : -5), 233 + y * 56, y % 2 ? 29 : 34, 54, .07)
    for (let i = 1; i < 8; i++) {
      const a = Math.PI * i / 8, [x, y] = ring(44, a), [v, w] = ring(120, a)
      b.tube(at(x, y, .022), at(v, w, .022), .014, 0xe1b971, 6)
    }
    box(b, navy, 121, 229, 270, 16, .06)
    for (let i = 0; i < 12; i++) box(b, paint, 132 + i * 20.8, 247, 18.4, 262, .028 + i % 3 * .004)
    for (const x of [131, 259]) for (const y of [262, 470]) {
      box(b, iron, x, y, 122, 17, .05)
      for (const dx of [10, 44, 78, 112]) b.gem(at(x + dx, y + 8, .052), [.022, .022, .022], brass)
    }
    for (const s of [-1, 1]) {
      const x = 256 + s * 25
      b.tube(at(x, 344, 0), at(x, 344, .06), .035, brass, 10)
      b.hoop(at(x, 359, .062), 13 * sy, .014, brass, [0, f.nx ? Math.PI / 2 : 0, 0])
    }
  } else if (tile === 'citrus' || tile === 'bazaar' || tile === 'cafe' || tile === 'spices' || tile === 'fish') {
    const trim = tile === 'citrus' || tile === 'spices' ? 0xaf4435 : tile === 'fish' ? 0x206195 : 0x116668
    if (tile !== 'cafe' && tile !== 'spices') {
      for (const y of [54, 134]) box(b, trim, 45, y, 422, 7, .06)
      for (const x of [42, 463]) box(b, trim, x, 54, 7, 87, .06)
    }
    // The spawn-facing shelves stay flush behind their practice targets.
    if (front) return
    for (const x of [48, 455]) box(b, wood, x, 144, 11, 300, .11)
    if (tile === 'citrus' || tile === 'bazaar') for (const y of [253, 344]) {
      box(b, wood, 58, y, 397, 12, .15)
      for (let i = 0; i < 4; i++) {
        const x = 75 + 92 * i
        if (tile === 'citrus') {
          box(b, 0xb86c38, x, y - 22, 84, 22, .13)
          for (let j = 0; j < 14; j++) b.rock(at(x + 8 + (j % 7) * 11.5 + (j > 6 ? 5 : 0), y - (j > 6 ? 37 : 26), .055 + (j * 7 % 5) * .013),
            [9.5 * sx, 9.5 * sx, 9.5 * sx], [0xfc8828, 0xefb638, 0x9bc545, 0xd94824][i], [j, j, 0], 1)
        } else for (let j = 0; j < 3; j++) {
          const v = x + 15 + j * 29, h = 32 + (i * 7 + j * 11) % 17, color = [0xfff1cf, 0x2989ae, 0xd37644, 0x72bead][(i + j) % 4]
          b.tube(at(v, y, .07), at(v, y - h * .72, .07), 10 * sx, color, 12)
          b.tube(at(v, y - h * .72, .07), at(v, y - h, .07), 10 * sx, color, 12, 4 * sx)
          b.tube(at(v, y - h, .07), at(v, y - h - 10, .07), 4 * sx, color, 10)
          b.tube(at(v, y - h - 9, .07), at(v, y - h - 14, .07), 4.6 * sx, wood, 10)
        }
      }
    }
    if (tile === 'cafe') {
      b.tube(at(147, 325, .1), at(147, 252, .1), 36 * sx, 0xe39637, 16)
      b.tube(at(147, 252, .1), at(147, 230, .1), 40 * sx, 0xe39637, 16, 13 * sx)
      b.rock(at(147, 225, .1), [7 * sx, 7 * sx, 7 * sx], brass, [0, 0, 0], 1)
      b.tube(at(180, 302, .1), at(208, 302, .1), 4 * sx, brass, 8)
      for (const y of [247, 318]) {
        box(b, 0xedce9e, 238, y + 22, 198, 8, .13)
        for (let i = 0; i < 4; i++) {
          b.tube(at(262 + i * 46, y + 22, .07), at(262 + i * 46, y, .07), 9 * sx, i % 2 ? 0x118991 : 0xfff9e7, 14, 12 * sx)
          b.hoop(at(277 + i * 46, y + 10, .07), 6 * sx, .008, 0xfff9e7, [0, f.nx ? Math.PI / 2 : 0, 0])
        }
      }
    } else if (tile === 'spices') for (let i = 0; i < 5; i++) {
      const x = 109 + i * 74
      b.tube(at(x, 339, .08), at(x, 305, .08), 27 * sx, 0xb86c38, 14, 33 * sx)
      b.tube(at(x, 306, .08), at(x, i % 2 ? 236 : 260, .08), 30 * sx, [0xcf421d, 0xfcab28, 0xeb7f20, 0x9da946, 0xbe4e32][i], 16, .5 * sx)
    } else if (tile === 'fish') for (let i = 0; i < 5; i++) {
      const x = 116 + 70 * i, y = 225 + i % 3 * 17
      b.tube(at(x, y - 100, .07), at(x, y, .07), .008, wood, 5)
      b.rock(at(x, y + 58, .07), [20 * sx, 50 * sy, .055], i % 2 ? 0x84c4d2 : 0x9edbdf, [0, f.nx ? Math.PI / 2 : 0, 0], 1)
      slab(b, 0x70bfcc, .075, x - 20, y - 16, x, y + 6, x + 20, y - 16, x, y - 6)
      b.rock(at(x + 9, y + 84, .115), [3.5 * sx, 3.5 * sx, 3.5 * sx], 0x162433, [0, 0, 0], 1)
    }
  }
}

/** Overlapping barrel tiles, laid across the short side of a roof. */
export function roofTiles(b: Batch, a: Block, r: () => number) {
  if (!physical || a.h < 3.5) return
  const along = a.w < a.d, length = along ? a.w : a.d, width = along ? a.d : a.w
  const rows = Math.round(width / .2), steps = Math.max(2, Math.round(length / .46))
  const colors = [0xd8603a, 0xc9532f, 0xe57245, 0xb94a2c]
  for (let i = 0; i < rows; i++) for (let j = 0; j < steps; j++) {
    const v = (i + .5) / rows * width - width / 2, u = (j + .5) / steps * length - length / 2, half = length / steps * .56
    const p = (t: number, lift: number): V => along ? [a.x + u + t, a.h - .038 + lift, a.z + v] : [a.x + v, a.h - .038 + lift, a.z + u + t]
    b.tube(p(-half, .012), p(half, 0), .088, colors[Math.floor(r() * 4)], 10, .078)
  }
}
export function downpipe(b: Batch, f: Face, u: number, top: number, color = brass) {
  if (!physical) return
  b.tube(f.point(u, .12, .062), f.point(u, top - .32, .062), .043, color, 10)
  b.tube(f.point(u, top - .33, .062), f.point(u, top - .2, .1), .05, color, 10, .085)
  b.tube(f.point(u, .15, .062), f.point(u, .06, .13), .043, color, 10)
  for (let y = .7; y < top - .5; y += 1.15) b.tube(f.point(u, y, .062), f.point(u, y + .05, .062), .056, iron, 10)
}
/** Creeper hanging from the top of a wall. */
export function ivy(b: Batch, f: Face, u: number, drop: number, r: () => number) {
  if (!physical) return
  for (let strand = 0; strand < 9; strand++) {
    let x = u + (r() - .5) * 1.7, y = f.height - .12
    const end = y - drop * (.35 + r() * .65), points: V[] = []
    while (y > end) {
      points.push(f.point(x, y, .035))
      for (let k = 0; k < 3; k++) {
        const s = .055 + r() * .05, a = r() * tau, dx = Math.cos(a) * s, dy = Math.sin(a) * s
        const cx = x + (r() - .5) * .19, cy = y + (r() - .5) * .12, out = .045 + r() * .06
        b.matter(LEAF).quad(f.point(cx - dx, cy - dy, out), f.point(cx + dy * .7, cy - dx * .7, out + .02),
          f.point(cx + dx, cy + dy, out + .012), f.point(cx - dy * .7, cy + dx * .7, out),
          [0x2f7d3c, 0x4d9a3a, 0x6fae36, 0x25693f][Math.floor(r() * 4)]).matter()
      }
      x += (r() - .5) * .14
      y -= .09
    }
    b.line(points, .009, 0x5f4a30, 6)
  }
}
export function crateFittings(b: Batch, f: Face) {
  if (!physical) return
  const { width: w, height: h } = f
  for (const s of [-1, 1]) for (const y of [.13, h - .13]) {
    f.bar(s * (w / 2 - .12), y, .012, .23, .15, .02, iron)
    for (const d of [-.06, .06]) b.rock(f.point(s * (w / 2 - .12) + d, y, .024), [.015, .015, .015], steel, [0, 0, 0], 1)
  }
  if (h > .9) for (const s of [-1, 1]) {
    // A rope handle droops from two iron eyes.
    const x = s * w * .3, y = h * .72
    for (const d of [-.1, .1]) b.tube(f.point(x + d, y, 0), f.point(x + d, y, .045), .022, iron, 8)
    b.matter([0, 0, 0]).line([-.1, -.07, 0, .07, .1].map(d => f.point(x + d, y - .1 + Math.abs(d) ** 2 * 9.5, .05)), .015, 0xcb985b, 8).matter()
  }
}

// ---------------------------------------------------------------- Foundry

export function millWall(b: Batch, f: Face, tile: string, u: number, span: number) {
  if (!physical) return
  const { at, box, sx } = sheet(f, u, span)
  if (tile.startsWith('glass')) {
    for (const y of [45, 273]) box(b, iron, 32, y, 448, 10, .085)
    for (const x of [36, 467]) box(b, iron, x, 45, 9, 238, .085)
    for (let i = 1; i < 7; i++) box(b, 0x27374a, 43.5 + i * 60, 50, 6, 227, .05)
    for (let j = 1; j < 3; j++) box(b, 0x27374a, 43, 51 + 72 * j, 426, 6, .05)
    box(b, steel, 27, 283, 458, 8, .13)
  } else if (tile.startsWith('garage')) {
    for (let i = 0; i < 18; i++) {
      const y = 127 + i * 21
      if (y > 196 && y < 272) continue
      box(b, i < 2 ? tile === 'garageA' ? 0xd44923 : 0x007994 : 0x7b838b, 82, y, 348, 18, .032, .012)
    }
    for (const x of [64, 430]) box(b, steel, x, 100, 18, 410, .08)
    for (const y of [54, 119]) box(b, iron, 48, y, 416, 6, .11)
    box(b, steel, 82, 488, 348, 14, .06)
    box(b, iron, 449, 327, 37, 74, .09)
    for (const [y, c] of [[348, 0x91e683], [377, 0xef7941]]) b.tube(at(467, y, .08), at(467, y, .108), 7 * sx, c, 10)
  } else if (tile === 'steel') {
    const w = 512 / 14
    for (let i = 0; i < 14; i++) box(b, 0xa3b2b7, i * w + w * .42, 4, w * .5, 354, .05, .012)
    box(b, steel, 0, 356, 512, 9, .07)
  } else if (tile === 'brick') {
    box(b, 0x9a5b48, 0, 354, 512, 10, .06)
  }
}
/** Pipes, meters and ladders keep long blank walls busy. */
export function utilities(b: Batch, f: Face, u: number, seed: number, warm: boolean) {
  if (!physical) return
  const { bar, point, height: h } = f, tint = warm ? 0xf26828 : 0x20b9ce
  if (seed % 3 === 0) {
    bar(u, 1.62, .07, .5, .66, .14, 0x667784)
    bar(u, 1.62, .145, .43, .58, .012, 0x7f8f99)
    bar(u + .15, 1.6, .155, .035, .12, .02, iron)
    b.tri(point(u - .07, 1.72, .154), point(u + .05, 1.72, .154), point(u - .01, 1.82, .154), 0xffba38)
    for (const d of [-.13, 0, .13]) b.tube(point(u + d, 1.94, .06), point(u + d, h - .4, .06), .02, iron, 8)
    b.tube(point(u, 1.3, .06), point(u, .16, .06), .028, iron, 8)
  } else if (seed % 3 === 1) {
    // A pressure gauge and wheel valve on a branch pipe.
    b.tube(point(u, .2, .1), point(u, h - .5, .1), .062, tint, 12)
    for (const y of [.5, 1.15, 2.1]) b.tube(point(u, y, .1), point(u, y + .06, .1), .085, iron, 12)
    b.tube(point(u, 1.45, .1), point(u, 1.45, .19), .025, iron, 10)
    b.hoop(point(u, 1.45, .195), .13, .016, 0xd8402a, [0, f.nx ? Math.PI / 2 : 0, 0])
    for (const a of [0, 1, 2]) {
      const x = Math.cos(a * tau / 3) * .125, y = Math.sin(a * tau / 3) * .125
      b.tube(point(u, 1.45, .195), point(u + x, 1.45 + y, .195), .011, 0xd8402a, 8)
    }
    b.tube(point(u, 1.86, .1), point(u, 1.86, .185), .095, brass, 14)
    b.tube(point(u, 1.86, .185), point(u, 1.86, .19), .08, 0xfff0ce, 14)
    b.tube(point(u, 1.86, .193), point(u + .045, 1.91, .193), .005, 0xd8402a, 6)
  } else {
    for (const s of [-1, 1]) b.tube(point(u + s * .21, 2.3, .15), point(u + s * .21, h - .1, .15), .02, 0xffba38, 8)
    for (let y = 2.4; y < h - .15; y += .29) b.tube(point(u - .21, y, .15), point(u + .21, y, .15), .015, steel, 8)
    for (let y = 2.5; y < h; y += 1.3) for (const s of [-1, 1]) b.tube(point(u + s * .21, y, 0), point(u + s * .21, y, .15), .015, steel, 8)
  }
}
/** Ventilation and railings on roofs nobody can reach. */
export function rooftop(b: Batch, a: Block, seed: number) {
  if (!physical || a.h < 5.2 || a.kind === 'rim') return
  const { x, z, w, d, h } = a, across = w > d
  const p = (u: number, y: number, v: number): V => across ? [x + u, h + y, z + v] : [x + v, h + y, z + u]
  const long = Math.max(w, d), short = Math.min(w, d)
  if (short < 2.4) return
  for (let i = 0; i < Math.floor(long / 4.2); i++) {
    const u = (i + .5) * 4.2 - long / 2, v = (seed + i) % 2 ? short * .16 : -short * .16
    if ((seed + i) % 3 === 0) {
      b.box(p(u, .5, v), across ? [1.7, 1, 1.25] : [1.25, 1, 1.7], 0x8b979d)
      b.box(p(u, 1.02, v), across ? [1.8, .06, 1.35] : [1.35, .06, 1.8], iron)
      b.tube(p(u, 1.03, v), p(u, 1.13, v), .47, 0x27374a, 20)
      for (const r of [.12, .24, .36, .47]) b.hoop(p(u, 1.14, v), r, .012, steel, [Math.PI / 2, 0, 0])
      for (let j = 0; j < 7; j++) b.box(p(u, .2 + j * .1, v + .63), across ? [1.4, .035, .02] : [.02, .035, 1.4], 0x4f6171)
    } else if ((seed + i) % 3 === 1) {
      b.tube(p(u, 0, v), p(u, 1.1, v), .22, 0xb5c0c0, 16)
      b.tube(p(u, 1.18, v), p(u, 1.42, v), .42, steel, 16, .1)
      for (const s of [-1, 1]) b.tube(p(u + s * .19, 1.05, v), p(u + s * .19, 1.25, v), .018, iron, 8)
    } else {
      b.tube(p(u - .9, .3, v), p(u + .9, .3, v), .16, 0x9f4b24, 16)
      for (const s of [-1, 1]) {
        b.tube(p(u + s * .9, .3, v), p(u + s * .9, -.05, v), .16, 0x9f4b24, 16)
        b.tube(p(u + s * .55, .3, v), p(u + s * .49, .3, v), .21, iron, 16)
      }
    }
  }
  for (const s of [-1, 1]) {
    for (let u = -long / 2 + .2; u <= long / 2 - .15; u += (long - .4) / Math.ceil(long / 1.7))
      b.tube(p(u, 0, s * (short / 2 - .12)), p(u, .95, s * (short / 2 - .12)), .024, 0xffba38, 8)
    for (const y of [.5, .95]) b.tube(p(-long / 2 + .2, y, s * (short / 2 - .12)), p(long / 2 - .2, y, s * (short / 2 - .12)), .02, 0xffba38, 8)
  }
}
/** ISO corner castings, locking bars and handles on containers. */
export function freight(b: Batch, f: Face, tile: string) {
  if (!physical) return
  const { width: w, height: h, bar } = f
  if (h > 1.9) for (const s of [-1, 1]) for (const y of [.13, h - .13]) {
    bar(s * (w / 2 - .11), y, .012, .24, .24, .05, 0x4f6171)
    bar(s * (w / 2 - .11), y, .034, .1, .07, .01, 0x0f1b28)
  }
  if (tile !== 'doors') return
  const { box, at } = sheet(f, 0, w)
  for (const x of [21, 266]) for (const dx of [46, 162]) {
    b.tube(at(x + dx + 7, 16, .055), at(x + dx + 7, 494, .055), .021, steel, 10)
    for (const y of [70, 232, 425]) box(b, iron, x + dx - 9, y, 32, 17, .075)
    b.tube(at(x + dx + 7, 380, .07), at(x + dx - 38, 380, .07), .014, 0xb5c0c0, 8)
  }
  box(b, 0x27374a, 249, 20, 14, 472, .035)
  for (const y of [90, 256, 420]) for (const x of [14, 490]) b.tube(at(x, y - 14, .03), at(x, y + 14, .03), .028, iron, 10)
}
