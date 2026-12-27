import * as T from 'three'
import { Batch, unlit, type V } from '../batch.ts'
import { crateFittings, downpipe, harborWall, ivy, roofTiles } from './dressing.ts'
import { harborScenery, sea, type Hill } from './scatter.ts'
import { Kind, physical, type Mirror } from '../pbr.ts'
import { CLOTH } from '../surface.ts'
import { palm, sprig } from '../../../client/art/flora.ts'
import { random } from '../../../shared/world.ts'
import { BREAKWATER, type Block } from '../../map.ts'
import { cloudy, daylight, faces, floor, illuminate, minimal, Panels, sky, tau, type Face } from './surfaces.ts'
import { harborTiles, paving } from './harbor-paint.ts'
import type { Weather } from '../sky.ts'

const ivory = 0xffedcf, sand = 0xe3bc87, terra = 0xc45636, cobalt = 0x24639a
const wood = 0x975532, ink = 0x203b52, gold = 0xffba43, jade = 0x11878c
const palette = [0xffc640, 0xe95338, 0x0fb7b0, ivory, 0x245eb3]

function awning(b: Batch, f: Face, u: number, y: number, w: number, color: number) {
  const { point, bar } = f
  const n = Math.round(w / .43) | 1
  const p = (i: number, dy: number, out: number) => point(u + w * (i / n - .5), y + dy, out)
  b.matter(CLOTH)
  for (let i = 0; i < n; i++) {
    const tint = i % 2 ? ivory : color
    b.quad(p(i, -.37, .79), p(i + 1, -.37, .79), p(i + 1, 0, .02), p(i, 0, .02), tint)
    b.quad(p(i, -.53, .8), p(i + 1, -.53, .8), p(i + 1, -.37, .79), p(i, -.37, .79), tint)
    b.quad(p(i, -.53, .8), p(i + .22, -.62, .81), p(i + .78, -.62, .81), p(i + 1, -.53, .8), tint)
  }
  b.matter()
  bar(u, y, .04, w + .18, .1, .12, wood)
  for (const i of [0, n]) b.tube(p(i, -.67, .03), p(i, -.4, .78), .029, wood, 5)
}
const lanterns: V[] = []
function lantern(b: Batch, lit: Batch, f: Face, u: number, y: number) {
  lanterns.push(f.point(u, y - .25, .9))
  const { point, bar } = f
  bar(u, y + .26, .16, .07, .075, .31, ink)
  b.tube(point(u, y + .09, .23), point(u, y + .23, .23), .18, ink, 6, .045)
  b.tube(point(u, y - .22, .23), point(u, y - .16, .23), .085, ink, 6, .154)
  lit.tube(point(u, y - .16, .23), point(u, y + .09, .23), .13, 0xffce67, 6, .16)
  bar(u, y - .04, .369, .027, .25, .03, ink)
}
function blossoms(b: Batch, f: Face, u: number, y: number, r: () => number, n = 6) {
  for (let i = 0; i < n; i++) {
    const t = i / n - .5, v = y + .15 - r() * .16
    const x = u + t * n * .22
    b.rock(f.point(x, v, .055), [.36, .26, .28], i % 2 ? 0x399453 : 0x77ac36, [r(), r(), r()])
    const drop = i % 4 ? 1 : 3
    for (let j = 0; j < drop; j++) {
      b.rock(f.point(x, v + .12 - j * .22, .23), [.23, .19, .21], (i + j) % 2 ? 0xe62767 : 0xff5888, [r(), r(), r()])
      if (j > 0) b.rock(f.point(x - .11, v - j * .23, .12), [.14, .22, .16], 0x488834)
    }
  }
}

function cargo(b: Batch, panels: Panels, a: Block, r: () => number) {
  const { x, z, w, h, d, style, base = 0 } = a
  const garden = style === 'planter', well = style === 'well', ceramic = well || garden
  const height = h - base
  panels.top(well ? 'mosaic' : 'boards', a)
  const color = ceramic ? ivory : wood
  for (const f of faces(b, panels, a)) {
    if (ceramic) {
      const n = Math.ceil(f.width / 1.8)
      for (let i = 0; i < n; i++) f.panel(well ? 'azulejo' : 'limestone', f.width * ((i + .5) / n - .5),
        height / 2, f.width / n)
      f.bar(0, height - .196, .009, f.width, .06, .025, well ? cobalt : jade)
    } else {
      const n = Math.max(1, Math.round(f.width / 2.4))
      for (let i = 0; i < n; i++) f.panel(style === 'pallet' ? 'fresh' : 'crate', f.width * ((i + .5) / n - .5),
        height / 2, f.width / n)
      crateFittings(b, f)
    }
  }
  for (const y of [base + .06, h - .068])
    b.box([x, y, z], [w + .048, .12, d + .048], color)
  // Keep the playable top at h. The rim is four strips around the inlay.
  for (const s of [-1, 1]) {
    if (ceramic) {
      b.box([x + s * (w - .18) / 2, h, z], [.18, .023, d], sand)
      b.box([x, h, z + s * (d - .18) / 2], [w - .18, .023, .18], sand)
    } else {
      for (const t of [-1, 1])
        b.box([x + s * (w / 2 - .035), h - height / 2, z + t * (d / 2 - .035)], [.105, height, .105], 0x623b2e)
    }
  }
  if (!garden || minimal) return
  b.box([x, h + .001, z], [w - .4, .015, d - .4], 0x5b4635)
  // Low flowers keep the head of a crouched player visible over the planter.
  const count = Math.ceil((w - .4) / .29)
  for (let i = 0; i < count; i++) for (const sign of [-1, 1]) {
    const u = x + ((i + .5) / count - .5) * (w - .49), v = z + sign * (d - .52) * (.3 + r() * .12)
    b.rock([u, h, v], [.27, .109, .25], i % 3 ? 0x498d33 : 0x7ba92a, [0, r(), 0])
    sprig(b, [u, h, v], r, .15 + r() * .08)
    if (i % 3) b.gem([u, h + .125, v], [.095, .083, .093], i % 4 ? 0xff3a71 : gold)
  }
}

function architecture(b: Batch, lights: Batch, panels: Panels, a: Block, r: () => number) {
  const { x, z, w, h, d, kind, style, side, base = 0 } = a
  const color = side ? terra : jade, sign = side ? -1 : 1
  if (kind === 'step') {
    b.box([x, h / 2, z], [w, h, d], sand)
    b.box([x, h - .064, z + sign * .265], [w, .128, .089], ivory)
    for (const s of [-1, 1]) b.box([x + s * (w / 2 - .27), h - .018, z], [.18, .04, d], color)
    return
  }
  const rim = kind === 'rim', deck = kind === 'deck', quay = style === 'quay'
  const low = deck || quay, kiosk = style === 'kiosk', market = style === 'market' || style === 'fish' || kiosk
  const cap = low ? sand : market ? terra : ivory
  if (!rim) panels.top(deck ? 'boards' : low ? 'limestone' : 'clay', a, Math.ceil(w / 4), Math.ceil(d / 4))
  if (!rim && !low) roofTiles(b, a, r)
  // Corner joints are carved sandstone. Keep all playable roofs flat.
  b.box([x, h - .1, z], [w + .12, .184, d + .12], cap)
  b.box([x, h - .225, z], [w + .063, .074, d + .063], low ? cobalt : color)
  b.box([x, base + .115, z], [w + .036, .23, d + .036], low ? 0x9e7957 : sand)
  if (rim) {
    // Close vertical seams where the sea wall drops for a view of the harbour.
    b.box([x, h / 2, z], [w - .07, h - .14, d - .07], ivory)
  }
  for (const f of faces(b, panels, a)) {
    const { width, height, nx, nz, bar, panel } = f
    const n = rim ? Math.round(width / (quay ? 2.7 : 4.8)) | 1 : low ? Math.max(1, Math.round(width / 3.25)) : 1
    const span = width / n
    for (let i = 0; i < n; i++) {
      const u = width * ((i + .5) / n - .5)
      if (low) {
        const mid = !rim && !base && !deck
        const tile = mid && nz && n === 2 ? (i === 0 ? 'center' : 'limestone') : 'limestone'
        panel(tile, u, height / 2, span)
        if (mid && nz && i === 1) {
          bar(u, height - .5, .02, span - .25, .08, .055, jade)
          bar(u, .52, .02, span - .25, .08, .055, jade)
        }
        if (deck || rim) {
          bar(u, height - .39, .03, span, .16, .07, wood)
          bar(u - span / 2 + .105, height * .49, .036, .21, height * .89, .103, wood)
        }
        continue
      }
      if (rim) {
        const center = nz && i === Math.floor(n / 2)
        const gate = !center && (i === 1 || i === n - 2)
        const tile = center ? side ? 'ember' : 'tide' : gate ? side ? 'spice' : 'sea'
          : ['peach', 'villa', 'yellow', 'green', 'villa'][i % 5]
        panel(tile, u, h / 2, span)
        if (minimal) continue
        harborWall(b, f, tile, u, span, false)
        if (i % 3 === 1) downpipe(b, f, u - span / 2 + .16, h)
        else if (i % 3 === 2 && h > 4) ivy(b, f, u + span * .33, 2.1, r)
        bar(u - span / 2 + .04, h / 2, .047, .139, h - .25, .102, sand)
        if (i % 2) lantern(b, lights, f, u + span / 2 - .12, 3.17)
        if (!gate && !center && !nz && (i + (side ?? 0)) % 3 === 0) {
          bar(u, h * .33, .055, span * .58, .21, .18, terra)
          if (h > 4.4) blossoms(b, f, u - span * .24, h, r, 8)
        }
        if (gate) awning(b, f, u, h - .42, span * .84, side ? terra : cobalt)
      } else {
        const shop = market && (w > d ? nz : nx)
        const front = Math.abs(nz) && Math.abs(z) > 12 && sign === nz
        const tint = style === 'fish' ? cobalt : x * sign < 0 ? side ? jade : terra : side ? terra : jade
        const stall = kiosk ? (side ? 'spices' : 'cafe') : style === 'fish' ? 'fish' : tint === terra ? 'citrus' : 'bazaar'
        const tile = shop ? stall : width < 2.9 ? 'villa' :
          front ? 'harbor' : nx ? 'peach' : side ? 'spice' : 'sea'
        panel(tile, u, height / 2, span)
        if (minimal) continue
        harborWall(b, f, tile, u, span, !!front)
        if (!shop && nx) downpipe(b, f, width / 2 - .24, h)
        if (!shop && nz && !front) ivy(b, f, span * .3, 1.9, r)
        if (shop) {
          awning(b, f, u, h * (kiosk ? .94 : .72), span * .94, tint)
          // Leave the spawn-facing shelves flush around their practice plates.
          bar(0, h * (front ? .49 : .315), .06, span * .89, .125, .18, wood)
          if (style === 'fish') {
            // Cork floats and a life ring over the blue stall.
            const hoop = f.point(width * .348, h * .55, .13)
            b.hoop(hoop, .365, .078, 0xf6682a, [0, 0, 0], 16)
            for (const s of [-1, 1]) {
              bar(width * .348 + s * .368, h * .55, .13, .168, .169, .161, ivory)
              bar(width * .348, h * .55 + s * .368, .13, .169, .168, .161, ivory)
            }
            for (let j = 0; j < 6; j++)
              b.rock(f.point(-width * .36 + .23 * j, h * .345, .14), [.108, .085, .104], j % 2 ? ivory : terra)
          }
        }
        if (front || shop) lantern(b, lights, f, span / 2 - .25, h - .73)
        if (!market && width > 3) {
          if (nz) blossoms(b, f, -span * .29, h, r, 7)
          if (tile === 'peach') bar(0, h * .33, .055, span * .56, .16, .16, ivory)
        }
      }
    }
    if (rim || low || minimal) continue
    for (const s of [-1, 1]) {
      bar(s * (width / 2 - .065), height / 2, .016, .14, height - .24, .069, sand)
      for (const y of [.46, 1.06, 1.66])
        bar(s * (width / 2 - .126), y, .03, .26, .245, .068, ivory)
    }
  }
  if (deck) {
    // Boardwalk edging tracks the exact two entrances and drop to mid.
    for (const s of [-1, 1])
      b.box([x + (w / 2 - .075) * s, h, z], [.15, .012, d], ivory)
    for (let i = 0; i < 6; i++) b.box([x - 2.94 + i * 1.1, h, z - d / 2 + .095], [.66, .014, .19], gold)
  }
}

function bunting(b: Batch, start: V, end: V, sag: number, count: number) {
  const pos = (i: number, dy = 0): V => {
    const t = i / count
    return [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t - sag * 4 * t * (1 - t) + dy,
      start[2] + (end[2] - start[2]) * t - dy * .16]
  }
  for (let i = 0; i < count; i++) {
    b.tube(pos(i), pos(i + 1), .022, ink, 4)
    b.matter(CLOTH).tri(pos(i + .14), pos(i + .89), pos(i + .58, i % 3 === 0 ? -.85 : -.63), palette[i % palette.length]).matter()
  }
}
function lighthouse(b: Batch, lights: Batch, x: number, z: number) {
  b.rock([x, -2, z], [9, 5, 7], 0x827968)
  for (let j = 0; j < 6; j++)
    b.tube([x, j * 2.7, z], [x, (j + 1) * 2.7, z], 3.2 - j * .268, j % 2 ? ivory : 0xe94631, 16, 2.93 - j * .268)
  b.tube([x, 16.2, z], [x, 16.87, z], 2.6, ink, 16)
  b.hoop([x, 17.52, z], 2.46, .066, ink, [Math.PI / 2, 0, 0], 16)
  lights.tube([x, 16.87, z], [x, 18.93, z], 1.46, 0xffdf81, 12)
  for (let j = 0; j < 12; j++) {
    const u = Math.cos(j * tau / 12), v = Math.sin(j * tau / 12)
    b.tube([x + u * 1.48, 16.82, z + v * 1.48], [x + u * 1.48, 19, z + v * 1.48], .079, ink, 6)
    b.tube([x + u * 2.46, 16.82, z + v * 2.46], [x + u * 2.46, 17.54, z + v * 2.46], .048, ink, 5)
  }
  b.tube([x, 18.93, z], [x, 21, z], 2.08, 0xcf422e, 16, .15)
  b.tube([x, 20.65, z], [x, 23.2, z], .084, ink)
  b.tri([x, 23.2, z], [x + 3.28, 22.46, z + .4], [x, 21.5, z], 0xff5b30)
}
function sailboat(b: Batch, x: number, z: number, color: number) {
  const p = (dz: number, y: number, dx = 0): V => [x + dx, y, z + dz]
  b.tube(p(0, -1), p(0, 14.55), .137, wood)
  b.tube(p(-6.4, 1.2), p(6.4, 1.2), .107, ink)
  for (const s of [-1, 1]) {
    const h = s > 0 ? 14 : 11
    for (let j = 0; j < 7; j++) {
      const sail = (i: number, side: number) =>
        p(s * (.15 + (6 - i * .847) * side), 1.47 + i * (h - 1.47) / 7, -Math.sin(Math.PI * i / 7) * s * 1.14)
      b.quad(sail(j, 0), sail(j, 1), sail(j + 1, 1), sail(j + 1, 0), j === 1 || j === 5 ? color : ivory)
    }
    b.tube(p(0, 14), p(s * 7, 0), .026, ink, 4)
  }
  b.tri(p(0, 14.5), p(2.2, 13.9), p(0, 13.4), color)
  b.rock(p(0, -.6), [2, 1.66, 8], wood, [0, 0, 0], 1)
}

function seafront(scene: T.Scene, panels: Panels, lights: Batch) {
  const b = new Batch(), r = random(9044)
  b.chamfer = false
  const hills: Hill[] = []
  if (physical) sea(scene, 226, -2.12)
  else b.box([0, -2.4, 0], [226, .55, 226], 0x16acc3)
  b.box([0, -1, 0], [37, 1.96, 49], sand)
  for (let i = 0; i < 46; i++) {
    const a = i * tau / 46, radius = 62 + r() * 33, x = Math.sin(a) * radius, z = Math.cos(a) * radius
    const h = r() * 18 + 6
    b.rock([x, -6, z], [13, h, 14], 0x7295ab, [0, a, 0])
    b.rock([x, h * .32 - 1, z], [10, h * .48, 11], 0x70a970, [0, a, 0])
    hills.push({ center: [x, h * .32 - 1, z], size: [10, h * .48, 11], turn: a })
  }
  for (const s of [-1, 1]) {
    // A gap in each waterfront reveals sails. The bell tower and light are
    // deliberately on opposite ends, so even the skyline tells you the side.
    sailboat(b, s * 28, -s * 8, s > 0 ? cobalt : terra)
    for (let i = 0; i < 6; i++) {
      const x = s * (i < 3 ? 24 + r() * 4 : -19 + (i - 3) * 14)
      const z = i < 3 ? s * (i === 0 ? -21 : i === 1 ? 6 : 18) : s * (30 + r() * 9)
      const h = 6.2 + 5.5 * r(), w = 6.3 + r() * 3, d = 6.4 + r() * 3
      const tint = [0xffd794, 0xfff0d6, 0xfaa481][i % 3]
      b.box([x, (h - 3) / 2, z], [w, h + 3, d], tint)
      b.box([x, h - .09, z], [w + .3, .18, d + .3], wood)
      const block: Block = { x, z, w: w + .04, d: d + .04, h: h - .17, base: h - 4.35, kind: 'block' }
      for (const f of faces(b, panels, block)) {
        if (f.nx * x > 0 || f.nz * z > 0) continue
        for (const k of [-1, 1]) f.panel(['villa', 'yellow', 'peach'][i % 3], k * f.width / 4, 2.09, f.width / 2)
      }
      const span = w / 2 + .36, depth = d / 2 + .36
      for (const t of [-1, 1]) {
        const u = z + depth * t
        b.tri([x - span, h, u], [x + span, h, u], [x, h + 1.96, u], tint)
        const v = x + span * t
        b.quad([v, h, z - depth], [v, h, z + depth], [x, h + 1.96, z + depth], [x, h + 1.96, z - depth], terra)
        b.tube([v, h, z - depth], [v, h, z + depth], .135, 0xe37049)
      }
      b.tube([x, h + 1.96, z - depth], [x, h + 1.96, z + depth], .2, terra)
      b.box([x + 1.8, h + 1.48, z + 1.44], [.86, 2.6, .86], ivory)
      b.box([x + 1.8, h + 2.83, z + 1.44], [1.08, .25, 1.08], terra)
    }
    for (const [x, z, h] of [[22, -17, 9], [20, -4, 7], [22, 9, 12], [20.7, 20, 8],
      [-15, 27, 11], [-6, 28, 9], [6, 27, 12], [16, 29, 8]]) palm(b, [s * x, -.2, s * z], h, r, true)
    for (const z of [-22, 0, 22]) {
      b.tube([s * 19.6, 0, z], [s * 19.6, 9, z], .129, wood)
      b.gem([s * 19.6, 9, z], [.24, .39, .24], gold)
    }
    bunting(b, [19.6 * s, 8.65, 22 * s], [19.6 * s, 8.65, 0], 1.7, 19)
    bunting(b, [-19.6, 8.3, 22 * s], [19.6, 8.3, s * 22], 2.74, 32)
  }
  lighthouse(b, lights, 1.8, -36)
  b.box([-4, 8, 36], [6, 19, 6], ivory)
  b.box([-4, 17.5, 36], [6.68, .52, 6.68], cobalt)
  b.tube([-4, 17.6, 36], [-4, 21, 36], 2.47, sand, 12)
  for (let i = 0; i < 12; i++) {
    const a = tau * i / 12
    b.box([-4 + 2.28 * Math.sin(a), 19.46, 36 + 2.28 * Math.cos(a)], [.65, 2, .32], ink, [0, a, 0])
  }
  b.rock([-4, 21.12, 36], [2.96, 3.16, 2.96], cobalt, [0, 0, 0], 2)
  b.tube([-4, 24, 36], [-4, 25.35, 36], .186, gold, 8, .016)
  b.gem([-4, 24.46, 36], [.38, .53, .38], gold)
  scene.add(b.mesh(undefined, false))
  harborScenery(scene, BREAKWATER, hills)
  // Ray-marched clouds replace the modeled ones. The gulls stay.
  const birds = new Batch(), clouds = cloudy() ? new Batch() : birds
  for (let i = 0; i < 14; i++) {
    const a = tau * i / 14, x = 106 * Math.cos(a), z = 106 * Math.sin(a), y = r() * 24 + 17
    clouds.rock([x, y - 1.5, z], [24, 1.85, 13], 0xd4f2fc, [0, -a + Math.PI / 2, 0], 1)
    for (let j = -2; j <= 2; j++) {
      const height = (3 - Math.abs(j)) * (2.4 + r())
      clouds.rock([x - Math.sin(a) * j * 6, y + height * .36, z + Math.cos(a) * j * 6],
        [6 + r() * 5, height * .64, 8], j % 2 ? 0xfffef3 : 0xf3fcff, [0, r(), 0], 1)
    }
    // Small pairs of gulls against the clear parts of the sky.
    for (let j = 0; j < 3; j++) {
      const u = x * .57 + j * 2.4, v = z * .57 + j * 3.15, h = y - 3.2 + r() * 4
      for (const k of [-1, 1]) {
        const mid: V = [u + k * .48, h + .34, v + k * .27]
        birds.tri([u, h, v], mid, [u + k * 1.27, h + .24, v + k * .68], 0x425e71)
      }
    }
  }
  scene.add(birds.mesh(new T.MeshBasicMaterial({ vertexColors: true, fog: false }), false))
}

// A bright trade-wind noon: separate white heaps over deep blue.
const fair: Weather = {
  horizon: 0xfff0cc, middle: 0x65d9f9, zenith: 0x1761b0,
  sun: new T.Vector3(-22, 31, 17), light: new T.Color(1.12, 1.03, .88), shade: new T.Color(.36, .52, .74), bounce: new T.Color(.42, .5, .56),
  cover: .56, base: 1150, top: 2900, veil: .4, disc: new T.Color(1, .93, .72), glow: .7,
}
export function harbor(scene: T.Scene, defusal: boolean, mirror: Mirror) {
  lanterns.length = 0
  scene.fog = new T.FogExp2(0xb7e6ed, .0082)
  scene.background = new T.Color(0x8fe4ec)
  daylight(scene, [-22, 31, 17], 34, 0xffe9c4, 0xfffcf4, 0xb6c9e8)
  sky(scene, fair)
  floor(scene, BREAKWATER, c => paving(c, defusal), mirror, .565)
  const b = new Batch(), lights = new Batch(), panels = new Panels(harborTiles, { crate: Kind.wood, fresh: Kind.wood, boards: Kind.wood,
    azulejo: Kind.ceramic, mosaic: Kind.ceramic, clay: Kind.clay }), r = random(46103)
  for (const a of BREAKWATER.solids) {
    if (a.kind === 'crate') cargo(b, panels, a, r)
    else architecture(b, lights, panels, a, r)
  }
  if (!minimal) {
    bunting(b, [-19.6, 8.8, 0], [19.6, 8.8, 0], 2.25, 34)
    illuminate(scene, lanterns, 0xffb454, 1.5, 5)
    seafront(scene, panels, lights)
    scene.add(lights.mesh(unlit, false))
  }
  scene.add(b.mesh(), panels.mesh())
}
