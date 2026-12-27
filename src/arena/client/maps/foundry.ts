import * as T from 'three'
import { Batch, canvasTexture, unlit, type V } from '../batch.ts'
import { random } from '../../../shared/world.ts'
import { FOUNDRY, type Block } from '../../map.ts'
import { cloudy, daylight, faces, floor, illuminate, marching, minimal, Panels, sky, tau, type Face } from './surfaces.ts'
import { freight, millWall, rooftop, utilities } from './dressing.ts'
import { foundryScenery } from './scatter.ts'
import { clock, Kind, renderer, type Mirror } from '../pbr.ts'
import { plume, type Weather } from '../sky.ts'
import { apron, millTiles } from './mill-paint.ts'

const safety = 0xffba38, ink = 0x273447, iron = 0x4f6171, zinc = 0xb5c0c0, red = 0xd8402a
const amber = 0xf26828, cyan = 0x20b9ce, cool = 0x167b9e, smoke = 0x374254

// All in-bounds utility runs are carried by the face of a real solid.
function conduit(b: Batch, f: Face, start: number, end: number, y: number, color: number, r = .12) {
  if (minimal) return
  const p = (u: number) => f.point(u, y, r)
  b.tube(p(start), p(end), r, color)
  const count = Math.ceil((end - start) / 2.9)
  for (let j = 0; j <= count; j++) {
    const u = start + (end - start - .09) * (j / count)
    b.tube(p(u), p(u + .09), r * 1.16, ink)
  }
}
function lamp(b: Batch, lit: Batch, f: Face, u: number, y: number, w: number, color: number) {
  if (minimal) return
  f.bar(u, y, .105, w + .16, .22, .24, ink)
  f.bar(u, y + .121, .15, w + .35, .06, .37, iron)
  lit.box(f.point(u, y, .23), f.nx ? [.053, .126, w] : [w, .126, .053], color)
}
const fires: V[] = []
function firebox(b: Batch, lit: Batch, f: Face, u: number, w: number, y: number, h: number) {
  fires.push(f.point(u, y * .8, 1.1))
  f.panel('kiln', u, y, w, h)
  if (minimal) return
  for (const s of [-1, 1]) {
    f.bar(u + s * w * .4, y, .066, .14, h * .74, .16, ink)
    f.bar(u, y + s * h * .34, .089, w * .85, .165, .19, ink)
  }
  const p = (i: number, dy: number) => f.point(u + (i - 5.5) * w * .06, y + h * dy, .018)
  for (let j = 0; j < 12; j++) {
    const glow = -.23 + .018 * Math.sin(j * 4)
    lit.quad(p(j - .32, -.28), p(j + .32, -.28), p(j + .32, glow), p(j - .32, glow - .014), 0xffdc63)
    lit.tri(p(j - .27, glow - .024), p(j + .32, glow - .024),
      p(j + .13, glow + .03 + .09 * Math.cos(j * 3.82) ** 2), 0xffb42a)
  }
  f.bar(u, y + h * .04, .043, w * .76, .085, .08, 0x612c2a)
}
function blower(b: Batch, f: Face, u: number, y: number, diameter: number) {
  f.bar(u, y, .039, diameter + .12, diameter + .12, .09, ink)
  f.panel('fan', u, y, diameter, diameter, .092)
  if (minimal) return
  b.hoop(f.point(u, y, .113), diameter * .444, .05, iron, [0, f.nx ? Math.PI / 2 : 0, 0], 14)
  b.tube(f.point(u, y, .095), f.point(u, y, .155), diameter * .085, safety, 8)
}
function cargo(b: Batch, lit: Batch, panels: Panels, a: Block) {
  const { x, z, w, d, h, base = 0, kind, style } = a
  const height = h - base, west = x < 0
  const platform = kind === 'deck', barrier = style === 'barrier', fan = style === 'turbine'
  const train = kind === 'stack' && Math.abs(x) < 5
  const tint = platform ? iron : barrier ? zinc : fan ? smoke : train ? 0x9f4b24 : west ? 0x773b30 : 0x194763
  if (kind === 'step') {
    b.box([x, h / 2, z], [w, h, d], iron)
    b.box([x, h - .028, z + (west ? .26 : -.26)], [w, .06, .086], safety)
    for (const s of [-1, 1]) b.box([x + (w / 2 - .085) * s, h - .068, z], [.17, .137, d], zinc)
    return
  }
  panels.top(platform ? 'deck' : 'roof', a, Math.ceil(w / 3.3), Math.ceil(d / 3.3))
  for (const y of [base + .082, h - .089]) b.box([x, y, z], [w + .053, .16, d + .053], tint)
  for (const f of faces(b, panels, a)) {
    const { width, nx, nz, bar, panel } = f
    if (platform) {
      const count = Math.ceil(width / 3)
      for (let i = 0; i < count; i++) {
        const u = width * ((i + .5) / count - .5)
        panel('grille', u, height / 2, width / count)
        bar(u - width / (2 * count) + .11, height / 2, .03, .22, height, .07, iron)
        bar(u, height - .086, .037, width / count * .7, .116, .05, safety)
      }
    } else if (fan) {
      panel('grille')
      if (nz || width >= height + .25) {
        const count = Math.max(1, Math.floor(width / height))
        const size = Math.min(height - .55, width / count - .42)
        for (let i = 0; i < count; i++) blower(b, f, width * ((i + .5) / count - .5), height / 2, size)
      } else bar(0, height * .73, .018, width - .18, .114, .06, west ? amber : cyan)
    } else if (barrier) {
      panel('cement')
    } else if (train && nx) {
      panel('railcar')
      for (const s of [-1, 1]) {
        bar(width * .423 * s, height * .6, .042, .14, height * .8, .1, ink)
        bar(width * .377 * s, height * .6, .042, .075, height * .8, .1, zinc)
        for (let j = 0; j < 6; j++) bar(width * .397 * s, .83 + .32 * j, .073, .38, .055, .08, zinc)
      }
    } else {
      const tile = nz && height > 1.9 ? 'doors' : west ? 'boxA' : 'boxB'
      panel(tile)
      freight(b, f, tile)
      if (train) {
        for (const s of [-1, 1]) lamp(b, lit, f, s * width * .37, height * .83, .42, 0xff533a)
      }
    }
    if (!minimal && !platform) for (const s of [-1, 1])
      bar(s * (width / 2 - .049), height / 2, .011, .114, height - .028, .036, tint)
  }
  if (platform) {
    for (const s of [-1, 1]) {
      b.box([x + (w / 2 - .115) * s, h, z], [.23, .023, d], safety)
      b.box([x, h, z + (d / 2 - .115) * s], [w - .46, .022, .23], safety)
    }
    for (let i = 1; i < d / 2.9; i++) b.box([x, h, z - d / 2 + d / Math.ceil(d / 2.9) * i], [w - .46, .018, .064], ink)
  }
  if (train) for (let i = 0; i < 7; i++)
    b.box([x, h - .014, z - 3 + i], [w, .052, .096], zinc)
}

function gate(b: Batch, lit: Batch, f: Face, west: boolean) {
  const { width: w, height: h } = f
  const name = west ? 'siteA' : 'siteB', stripe = west ? amber : cyan
  const post = w * .23
  const x = f.nz * (west ? 1 : -1)
  f.panel(name, x * post, h / 2, w * .54)
  if (west) firebox(b, lit, f, -x * w * .27, w * .46, h / 2, h)
  else {
    f.panel('steel', -x * w * .27, h / 2, w * .46)
    blower(b, f, -x * w * .27, h * .49, Math.min(w * .38, h * .66))
  }
  f.bar(-x * w * .04, h / 2, .046, .21, h - .2, .125, ink)
  lamp(b, lit, f, x * post, h - .41, w * .28, 0xfff0c6)
  f.bar(0, .26, .032, w - .22, .16, .08, stripe)
}

// The two site courts have landmarks on both the approach and the back wall.
// A planted player can look to either exit without losing their orientation.
function perimeter(b: Batch, lit: Batch, f: Face, a: Block) {
  const { width: w, nx, nz, height: h, panel, bar } = f
  const count = nx ? 13 : 11, span = w / count
  for (let i = 0; i < count; i++) {
    const u = w * ((i + .5) / count - .5)
    const [x, , z] = f.point(u, 0)
    const west = x < 0, id = west ? 'A' : 'B'
    const site = nx && Math.abs(z + 23) < 4.5
    const raised = !!nx && (west ? Math.abs(z - 1) < 9 : Math.abs(z + 23) < 10)
    if (site && z > -23) {
      panel(west ? 'brick' : 'steel', u, h / 2, span)
      const height = raised ? 3.67 : 5.3
      bar(u, h - height / 2 - .56, .037, height + .16, height + .18, .1, ink)
      panel('site' + id, u, h - height / 2 - .56, height, height, .112)
    } else if (nz && Math.abs(u) < 1) {
      panel(a.z < 0 ? 'ct' : 't', u, h / 2, span)
    } else if (nx && west && z < -23 && z > -35) {
      firebox(b, lit, f, u, span, h / 2, h)
    } else if ((raised || site) && !west) {
      panel('steel', u, h / 2, span)
      for (const s of [-1, 1]) blower(b, f, u + s * span * .23, h * .65, 2.55)
    } else {
      const tile = i % 5 === 3 ? 'mill' : i % 3 ? 'glass' + id : 'garage' + id
      panel(tile, u, h / 2, span)
      millWall(b, f, tile, u, span)
      if (tile === 'mill') utilities(b, f, u + span * .38, i, west)
    }
    bar(u - span / 2 + .12, h / 2, .046, .23, h - .18, .143, iron)
    if (i % 2 || site) lamp(b, lit, f, u, h - .43, 2, west ? 0xffdc88 : 0x9bfaff)
    if (!site && i % 3 === 2 && i % 5 !== 3) {
      conduit(b, f, u - span / 2, u + span / 2, h * .67, west ? amber : cyan, .095)
      conduit(b, f, u - span / 2, u + span / 2, h * .72, zinc, .065)
    }
  }
}
function building(b: Batch, lit: Batch, panels: Panels, a: Block, index: number) {
  const { x, z, w, h, d, kind, style } = a
  const west = x < 0, rim = kind === 'rim', booth = style === 'switch'
  const tint = booth ? safety : west ? amber : cyan
  const site = Math.abs(x) === 27 && d === 2
  if (!rim) panels.top('roof', a, Math.ceil(w / 5), Math.ceil(d / 5))
  rooftop(b, a, index)
  b.box([x, .113, z], [w + .048, .226, d + .048], ink)
  b.box([x, h - .12, z], [w + .18, .222, d + .18], ink)
  b.box([x, h - .24, z], [w + .08, .071, d + .08], zinc)
  for (const f of faces(b, panels, a)) {
    const { width, nx, nz, bar, panel, point } = f
    if (rim) {
      perimeter(b, lit, f, a)
      continue
    }
    if (!minimal) for (const s of [-1, 1]) {
      const pos = s * (width / 2 - .09)
      bar(pos, h / 2, .029, .184, h - .155, .076, iron)
      bar(pos, .851, .055, .21, 1.64, .106, ink)
      for (const y of [.45, .89, 1.33]) bar(pos, y, .076, .22, .24, .09, safety)
    }
    if (site && nz) {
      gate(b, lit, f, west)
    } else if (booth) {
      const spawn = Math.abs(z) > 22
      panel(nx ? 'service' : 'signal')
      if (spawn && nz) {
        const vertical = h - .935
        bar(0, vertical, .056, 5.94, 1.37, .126, ink)
        panel(nz > 0 ? 'toSites' : 'fromSites', 0, vertical, 5.86, 1.28, .13)
        for (const s of [-1, 1]) lamp(b, lit, f, 2.31 * s, h - .275, .88, 0xffdc87)
      } else if (nz) lamp(b, lit, f, 0, h - .43, 1.31, 0xffdc87)
    } else {
      const long = width > 7
      const n = long ? Math.ceil(width / 7) : 1, span = width / n
      const id = west ? 'A' : 'B'
      for (let i = 0; i < n; i++) {
        const u = width * ((i + .5) / n - .5)
        const bay = (index + i + nx + nz * 2 + 8) % 6
        const spawnExit = Math.abs(z) > 30 && nz === Math.sign(z)
        const hot = style === 'kiln' && i === 0 && width > 4.5 && (nx > 0 || nz > 0)
        const plant = style === 'pump' && bay === 3 && span > 4
        if (hot) firebox(b, lit, f, u, span, h / 2, h)
        else if (plant) {
          panel('steel', u, h / 2, span)
          blower(b, f, u, h * .58, Math.min(span * .78, h * .58))
        } else {
          const tile = width < 3 ? 'grille' : width < 4.4 ? 'service' :
            spawnExit ? (i ? 'glass' : 'garage') + id : bay === 0 && nz === 1 ? 'mill' :
              bay <= 1 ? 'garage' + id : bay <= 3 ? 'glass' + id : west ? 'brick' : 'steel'
          panel(tile, u, h / 2, span)
          millWall(b, f, tile, u, span)
          if (tile === 'brick' || tile === 'steel' || tile === 'mill') utilities(b, f, u + span * (tile === 'mill' ? .4 : .12), index + i + (nx ? 1 : 0), west)
        }
        if (i) bar(u - span / 2, h / 2, .039, .16, h - .28, .089, ink)
        if (span >= 3.4 && (i || !long || bay % 2)) lamp(b, lit, f, u, h - .48, span * .4, west ? 0xffe0a3 : 0xaefaff)
        if (!minimal && bay % 2 && span > 4) {
          const edge = u - span / 2 + .27
          b.tube(point(edge, .05, .084), point(edge, h - .36, .084), .085, zinc)
          for (const yy of [.36, h * .4, h * .88]) bar(edge, yy, .089, .212, .12, .215, ink)
        }
      }
      if (long && h >= 5.5 && nx) {
        conduit(b, f, -width / 2, width / 2, h - .77, tint)
        conduit(b, f, -width / 2, width / 2, h - 1.06, iron, .089)
      }
    }
  }
}

function crane(b: Batch, lights: Batch, x: number, z: number, s: number) {
  const orange = 0xe98025
  const p = (u: number, y: number, v = 0): V => [x + u * s, y, z + v]
  const rod = (a: V, v: V, r = .14, tint = orange) => b.tube(a, v, r, tint, 5)
  for (const k of [-1, 1]) {
    // Tapered legs on two rails and a second truss for real parallax.
    for (const j of [-1, 1]) {
      rod(p(14 * k, 0, 5 * j), p(11 * k, 20, 2 * j), .76)
      rod(p(14 * k, 1, 5 * j), p(11 * k, 18, -2 * j), .32)
      rod(p(12 * k, 13, 3 * j), p(6.3 * k, 19, 2 * j), .49)
    }
    const v = k * 2
    for (const y of [19, 22.5]) b.box(p(1.5, y, v), [45, .58, .53], orange)
    for (let i = 0; i < 15; i++) {
      const u = -21 + i * 3
      rod(p(u, 19, v), p(u + 3, 22.5, v), .232)
      rod(p(u, 22.5, v), p(u + 3, 19, v), .145, 0x9e4825)
    }
    rod(p(-10, 22.5, v), p(-7, 30, v), .345)
    rod(p(0, 22.5, v), p(-7, 30, v), .345)
    for (const u of [-21, 13, 24]) rod(p(-7, 30, v), p(u, 22.5, v), .091, ink)
    lights.box(p(-7, 30.4, v), [.38, .62, .38], 0xff5c35)
    b.box(p(22, 19.14, v), [2.8, .78, .88], ink)
    lights.box(p(22, 18.76, v), [2.34, .25, .77], 0xffdd80)
  }
  b.box(p(-7, 30), [.88, .62, 4.55], orange)
  b.box(p(-17.3, 20.81), [6, 3, 5.24], 0x4b5a6a)
  b.box(p(-5, 18.76), [6.3, .8, 5.8], ink)
  b.box(p(-5, 17), [4, 3.9, 4], safety)
  b.box(p(-5, 17.38), [4.2, 1.6, 4.11], 0x314e60)
  for (const u of [-6.7, -5, -3.3]) b.box(p(u, 17.38), [.18, 1.83, 4.19], orange)
  for (const k of [-1, 1]) rod(p(5 + k, 19), p(5 + k * .38, 12), .074, ink)
  b.box(p(5, 11.75), [1.61, 1.03, .91], safety)
  b.hoop(p(5, 10.61), .83, .179, ink, [0, .27, 0], 10)
}

const stacks: V[] = []
function chimney(b: Batch, lights: Batch, clouds: Batch, x: number, z: number, h: number, r: () => number) {
  for (let j = 0; j < 7; j++) {
    const y = h * j / 7, radius = 2.34 - .158 * j
    b.tube([x, y, z], [x, y + h / 7, z], radius, j < 3 ? 0x814434 : j % 2 ? 0xc34c34 : 0xffdcaa, 16, radius - .157)
  }
  for (const k of [.46, .72, 1]) {
    const y = h * k, radius = 3.25 - k * 1.5
    b.tube([x, y, z], [x, y + .4, z], radius, iron, 16)
    b.hoop([x, y + 1.3, z], radius * .92, .075, ink, [Math.PI / 2, 0, 0], 12)
    for (let i = 0; i < 8; i++) {
      const u = x + Math.sin(i * tau / 8) * radius * .92, v = z + Math.cos(i * tau / 8) * radius * .92
      b.tube([u, y, v], [u, y + 1.3, v], .047, ink, 4)
    }
  }
  lights.box([x + 1.48, h + 1.45, z], [.29, .46, .41], red)
  if (cloudy()) stacks.push([x, h + 1.2, z])
  for (let j = 0; j < 11; j++) {
    const size = 1.38 + j * .36
    clouds.rock([x + j * j * .132 - r() * 1.1, h + 1.14 * j + 1.56 + r(), z + r() * 2.2 - 1],
      [size * 1.31, size, size], j % 2 ? 0xa88886 : 0xb79891, [0, r(), 0], 1)
  }
}
function storage(b: Batch, lit: Batch, x: number, z: number, h: number, radius: number) {
  const tube = (lo: number, hi: number, w: number, color: number) =>
    b.tube([x, lo, z], [x, hi, z], w, color, 20)
  tube(-1, h, radius, 0x98bcc7)
  tube(h - 4.22, h - 2.25, radius + .041, cool)
  tube(h - 2.2, h - 1.93, radius + .05, 0x8ff9ee)
  for (const y of [h - 7.55, h - 1.4, h]) tube(y - .21, y, radius + .21, iron)
  b.tube([x, h, z], [x, h + 1.78, z], radius, zinc, 20, .58)
  tube(h + 1.57, h + 2.53, .69, ink)
  b.hoop([x, h + 1.24, z], radius + .1, .072, safety, [Math.PI / 2, 0, 0], 20)
  for (let j = 0; j < 16; j++) {
    const u = x + Math.cos(tau * j / 16) * (radius + .1), v = z + Math.sin(tau * j / 16) * (radius + .1)
    b.tube([u, h, v], [u, h + 1.24, v], .057, iron, 5)
    if (j % 4 === 0) lit.box([u, h - 1, v], [.42, .39, .42], 0xb1ffff)
  }
  const u = x - radius - .27
  for (const sign of [-1, 1]) b.box([u, h / 2, z + .56 * sign], [.138, h + 1.9, .123], safety)
  for (let i = 5; i < h + 1; i += .53) b.box([u, i, z], [.115, .105, 1.17], zinc)
}
function roofline(b: Batch, lights: Batch, x: number, z: number, w: number, h: number) {
  const color = x < 0 ? 0x915851 : 0x627283
  b.box([x, h / 2, z], [w, h, 9], color)
  const n = Math.ceil(w / 4.5), d = w / n
  for (let i = 0; i < n; i++) {
    const u = x - w / 2 + i * d
    for (const s of [-1, 1]) {
      const v = z + s * 4.5
      b.tri([u, h, v], [u + d, h, v], [u, h + 3, v], iron)
      b.box([u + d * .5, h - 2, v], [d - .4, 2.55, .16], ink)
      for (const k of [.2, .5, .8]) lights.box([u + k * d, h - 2.05, v + s * .091],
        [d * .23, 2.17, .065], (i + k * 10) % 3 === 0 ? 0xffc574 : 0x7a8693)
    }
    b.box([u, h + 1.5, z], [.23, 3, 9], 0x45667a)
    b.box([u + d * .5, h + 1.57, z], [Math.hypot(d, 3) + .28, .22, 9.68], ink, [0, 0, -Math.atan2(3, d)])
  }
}

function port(scene: T.Scene, lights: Batch) {
  const b = new Batch(), clouds = new Batch(), r = random(911)
  b.chamfer = false
  b.box([0, -.73, 0], [191, 1.2, 191], 0x53576a)
  for (let j = 0; j < 55; j++) {
    const a = j * tau / 55, radius = 87 + r() * 30, x = Math.sin(a) * radius, z = Math.cos(a) * radius
    const h = 13 + r() * 24
    b.rock([x, -4, z], [r() * 19 + 9, h, r() * 13 + 8], j % 2 ? 0x827985 : 0x776877, [0, a, 0])
    const y = 26 + r() * 24
    if (j % 5 === 1) for (let k = -2; k <= 2; k++)
      clouds.rock([x + 5 * k, y + r() * 2.8, z - k * 2], [9 + 8 * r(), .53 + r() * 1.61, 6 + r() * 5],
        k % 2 ? 0xe59b80 : 0xf0a782, [0, a, 0], 1)
  }
  for (const s of [-1, 1]) {
    roofline(b, lights, 26 * s, -52, 22, 9.1)
    roofline(b, lights, 24 * s, 53, 28, 11.23)
    for (let i = 0; i < 3; i++) {
      const x = (46 + r() * 6) * s, h = 8.3 + 4 * r(), z = -37 + 32 * i
      b.box([x, h / 2, z], [11, h, 19], i % 2 ? 0x87838d : 0x6a7686)
      b.box([x, h, z], [12, .6, 19.7], ink)
      for (let k = -4; k <= 4; k++) b.box([x - s * 5.5, h - 2.23, z + k * 2.1], [.17, 2.2, 1.67], 0x273c56)
      const lamp = (u: number, y: number): V => [s * 38.8, y, z + u]
      b.tube(lamp(0, 5), lamp(0, 13.9), .16, ink)
      b.box(lamp(0, 13.85), [.74, 1.5, 3.7], ink)
      for (const k of [-1.25, 0, 1.25]) for (const d of [-.32, .32])
        lights.box([s * 38.41, 13.85 + d, z + k], [.13, .51, .97], 0xfff2be)
    }
    // Colour-coded pipe rack runs just above the long boundary wall.
    for (let j = 0; j < 14; j++) {
      const x = s * 38.4, z = -42 + j * 6.4
      b.box([x, 4.02, z], [.36, 8.44, .32], iron)
      b.box([x, 7.5, z], [2.18, .27, .49], ink)
    }
    for (const dx of [-.55, .45]) {
      const x = s * (38.4 + dx)
      b.tube([x, 7.99, -42], [x, 7.99, 42], .376, dx > 0 ? zinc : s < 0 ? amber : cool, 10)
      for (let z = -42; z < 42; z += 6.4) b.tube([x, 7.99, z], [x, 7.99, z + .21], .455, ink, 10)
    }
  }
  chimney(b, lights, clouds, -42, -18, 26, r)
  chimney(b, lights, clouds, -45, -26, 22, r)
  chimney(b, lights, clouds, -44, 16, 20, r)
  chimney(b, lights, clouds, 14, 55, 25, r)
  for (const [x, z, h, w] of [[43, -22, 19, 5], [43, -10, 15, 4.3], [46, 17, 16, 5.7], [34, -52, 16, 4]])
    storage(b, lights, x, z, h, w)
  crane(b, lights, -4.8, -52, 1)
  crane(b, lights, -13, 62, -1)
  scene.add(b.mesh(undefined, false))
  if (cloudy()) {
    for (const at of stacks.splice(0)) scene.add(plume(renderer!, dusk, clock, at, 30, Math.round(marching() * .6), 0xa98d88))
    return
  }
  scene.add(clouds.mesh(unlit, false))
  const disk = canvasTexture(256, 256, c => {
    const g = c.createRadialGradient(128, 128, 0, 128, 128, 128)
    g.addColorStop(0, '#fffdef')
    g.addColorStop(.225, '#ffef9b')
    g.addColorStop(.23, '#ffb55ca8')
    g.addColorStop(.46, '#ff84423c')
    g.addColorStop(1, '#ff904500')
    c.fillStyle = g
    c.fillRect(0, 0, 256, 256)
  })
  const sun = new T.Sprite(new T.SpriteMaterial({ map: disk, transparent: true, depthWrite: false, fog: false }))
  sun.position.set(-67, 44, -112)
  sun.scale.setScalar(88)
  scene.add(sun)
}

// Broken cloud at sunset, lit from low behind the chimneys.
const dusk: Weather = {
  horizon: 0xffda92, middle: 0xf59a6a, zenith: 0x415280,
  sun: new T.Vector3(-67, 44, -112), light: new T.Color(1.5, .74, .36), shade: new T.Color(.3, .27, .42), bounce: new T.Color(.62, .3, .24),
  cover: .6, base: 1300, top: 2700, veil: .75, disc: new T.Color(1.5, 1, .5), glow: 1,
}
export function works(scene: T.Scene, defusal: boolean, mirror: Mirror) {
  fires.length = 0
  scene.background = new T.Color(0xffba84)
  scene.fog = new T.FogExp2(0xe5b1a1, .0046)
  sky(scene, dusk)
  daylight(scene, [-36, 49, -44], 59, 0xffc48c, 0xfff1eb, 0xa4bfe9)
  floor(scene, FOUNDRY, c => apron(c, defusal), mirror, .53)
  const b = new Batch(), lights = new Batch(), panels = new Panels(() => millTiles(defusal), { cement: Kind.stone, brick: Kind.brick,
    garageA: Kind.brick, glassA: Kind.brick, kiln: Kind.fire }, Kind.metal)
  FOUNDRY.solids.forEach((a, i) => {
    if (a.kind === 'block' || a.kind === 'rim') building(b, lights, panels, a, i)
    else cargo(b, lights, panels, a)
  })
  if (!minimal) {
    port(scene, lights)
    foundryScenery(scene, FOUNDRY, lights)
    illuminate(scene, fires, 0xff7a2c, 26, 13)
    scene.add(lights.mesh(unlit, false))
  }
  scene.add(b.mesh(), panels.mesh(.2))
}
