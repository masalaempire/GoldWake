import * as T from 'three'
import { REDWASH } from '../../redwash.ts'
import { CHECKPOINTS, FINISH } from '../../parkour.ts'
import type { Block } from '../../map.ts'
import { random } from '../../../shared/world.ts'
import { Batch, shaded, unlit, type V } from '../batch.ts'
import type { Mirror } from '../pbr.ts'
import { LEAF, MATTE } from '../surface.ts'
import { daylight, faces, fill, label, minimal, Panels, path, patina, sky, tau, type Paint } from './surfaces.ts'

const navy = 0x0b3842, turquoise = 0x10d8bd, cream = 0xfff3c8, maize = 0xffb62e
const route = REDWASH.solids
type Rand = () => number

function tiles() {
  const r = random(2701), atlas: Record<string, Paint> = {}
  for (let i = 0; i < 10; i++) atlas[i] = c => {
    fill(c, '#0b3842')
    label(c, String(i), 256, 265, 470, '#fff8cd')
  }
  for (const word of ['START', 'CHECKPOINT', 'FINISH']) atlas[word] = c => {
    fill(c, word === 'FINISH' ? '#9f2829' : '#095454')
    for (const y of [24, 466]) fill(c, '#f9b747', 0, y, 512, 16)
    label(c, word, 256, 270, 320, '#fffae2', 450)
  }
  // Wind-scoured sandstone. Fine parallel lines break up around hairline cracks.
  for (let k = 0; k < 3; k++) atlas['sand' + k] = c => {
    fill(c, ['#e89762', '#df8555', '#eda46a'][k])
    for (let j = 0; j < 62; j++) {
      const x = r() * 680 - 195, y = r() * 530, l = 30 + 300 * r()
      const bend = Math.sin(y * .029 + k) * 22 - 31
      path(c, j % 2 ? '#c3654025' : '#fff2ae39', x, y, x + l * .6, y + bend * .34,
        x + l, y + bend, x + l * .6, y + bend * .34 + r() * 8)
    }
    for (let i = 0; i < 8; i++) {
      const x = r() * 512, y = r() * 512
      path(c, '#702e254d', x, y, x + 49, y - 18, x + 66, y - 12, x + 138, y - 56,
        x + 65, y - 10, x + 49, y - 14)
    }
    patina(c, r, 900)
  }
  return atlas
}

// Stacked beds that flare into shared talus at the bottom of the gorge.
// Keep the upper lip flush with the playable rock before eroding the sides.
function stratum(b: Batch, r: Rand, a: Block, playable: boolean) {
  const { x, z, h, w, d } = a
  const u = w / 2, v = d / 2, k = playable ? .19 + r() * .18 : Math.min(u, v) * .33
  const rim = [[-u + k, v], [-u * .2, v], [u - k, v], [u, v - k], [u, v * .18], [u, -v + k],
    [u - k, -v], [u * .28, -v], [-u + k, -v], [-u, -v + k], [-u, v * .31], [-u, v - k]]
  const weathering = .52 + .48 * r()
  const wall = Math.max(w, d) > 20
  let prev: V[] = playable ? rim.map(([dx, dz]) => [x + dx * (1 - .23 / u), h, z + dz * (1 - .23 / v)]) : []
  const band = (height: number, spread: number, jitter: number, color: number) => {
    const ring = rim.map(([dx, dz]): V => {
      // A runner can brush right up against a wall. Keep the exposed
      // stone within the collision radius all the way down to the trail.
      const radial = spread + jitter * r()
      const out = wall && height > 0 ? Math.min(.22, radial) : radial
      return [x + dx * (1 + out / u), height + jitter * (r() - .5), z + dz * (1 + out / v)]
    })
    for (const [i, p] of ring.entries()) {
      const j = (i + 1) % ring.length
      if (prev.length) b.quad(prev[i], p, ring[j], prev[j], shaded(color, .83 + .27 * r()))
      else if (!playable) b.tri(p, ring[j], [x, h + .14, z], color)
    }
    prev = ring
  }
  band(h, -.04, .06, 0xe79862)
  band(h - .15, -.035, .14, 0xf8b676)
  band(h - .86 * weathering, -.23, .29, 0xc7653d)
  band(h - 1.05 * weathering, -.26, .15, 0x7b352b)
  band(h - 1.43 * weathering, -.12, .18, 0xe58450)
  band(h - 2.35, -.13, .42, 0xb3573e)
  band((h - 2.4) * .74, .06, .65, 0xa74933)
  band((h - 2.4) * .61, .19, .48, 0xd2724c)
  band((h - 2.4) * .31, .51, .81, 0xb4503b)
  band(-1.8, 1.15 + r() * 1.9, 1.56, 0x75393a)
}

function mark(b: Batch, paint: Batch, panels: Panels, a: Block, i: number) {
  const { x, z, h, w, d } = a
  panels.top('sand' + i % 3, { ...a, w: w - .36, d: d - .36, h: h + .004 })
  // Trail numbers hang on the faces visible from the previous landing.
  const last = route[i - 1]
  if (last) for (const f of faces(b, panels, a)) {
    const dx = last.x - x, dz = last.z - z
    if (dx * f.nx + dz * f.nz < .49 * Math.hypot(dx, dz)) continue
    f.bar(0, h - .42, .07, .98, .82, .07, navy)
    f.bar(0, h - .055, .11, 1.06, .09, .08, turquoise)
    f.panel(String(Math.floor(i / 10)), -.21, h - .46, .42, .65, .12)
    f.panel(String(i % 10), .21, h - .46, .42, .65, .12)
    b.tri(f.point(-.49, h - .82, .1), f.point(0, h - 1.17, .1), f.point(.49, h - .82, .1), navy)
  }
  if (i === FINISH) return
  const next = route[i + 1], dx = next.x - x, dz = next.z - z, l = Math.hypot(dx, dz)
  const scale = Math.min(1.22, Math.min(w, d) * .43)
  const shift = i % 8 ? 0 : 1.25
  const point = (u: number, v: number, y: number): V =>
    [x + (dx * (shift + scale * v) - dz * scale * u) / l, h + y,
      z + (dz * (shift + scale * v) + dx * scale * u) / l]
  for (const s of [-1, 1]) {
    const arrow = (k: number, height: number, color: number) =>
      paint.tri(point(0, k, height), point(s * k * .68, -k * .62, height), point(0, -k * .22, height), color)
    arrow(.95, .012, navy)
    arrow(.76, .018, cream)
    arrow(.46, .024, turquoise)
  }
}

// Eroded sandstone bridges span the major turns. Point their openings
// between the approach and departure so both jumps stay clear of the legs.
function arch(b: Batch, paint: Batch, panels: Panels, r: Rand, i: number) {
  const a = route[i], from = route[Math.max(0, i - 1)], to = route[Math.min(FINISH, i + 1)]
  const length = Math.hypot(to.x - from.x, to.z - from.z)
  const dx = (to.x - from.x) / length, dz = (to.z - from.z) / length
  // Leave the air over the starting position clear for free flight.
  const inset = !i ? -2.72 : i === FINISH ? 1.1 : 0
  const p = (u: number, y: number, v = 0): V =>
    [a.x - dz * u + dx * (inset + v), a.h + y, a.z + dx * u + dz * (inset + v)]
  for (const s of [-1, 1]) {
    const knuckle = s * (i === FINISH ? 5.2 : 4.72)
    const [x, , z] = p(knuckle, 0)
    stratum(b, r, { x, z, h: a.h + 4.46, w: 2.35, d: 2.3, kind: 'block' }, false)
    let root = p(knuckle, 3)
    for (let j = 1; j <= 8; j++) {
      const t = j / 8, height = 3 + 3.55 * Math.sqrt(t * (2 - t))
      const q = p(knuckle * (1 - t), height)
      b.tube(root, q, 1.21 - t * .48, j % 3 ? 0xc3623f : 0xd97b48, 5)
      b.rock(q, [1.1, .94 + .17 * r(), 1.12], j % 2 ? 0xd97b48 : 0xd47648, [0, r(), 0])
      root = q
    }
    b.tube(p(s * 1.65, 4.95), p(s * 1.65, 6.76), .035, navy, 5)
    for (let j = 0; j < 3; j++) {
      const u = s * (2.05 + j * .47), y = 4.92 - .28 * j
      b.tube(p(u, y), p(u + s * .46, y - .28), .018, navy, 4)
      paint.tri(p(u, y), p(u + s * .46, y - .28), p(u + s * .23, y - .81),
        [maize, cream, turquoise][j])
    }
  }
  const title = !i ? 'START' : i === FINISH ? 'FINISH' : 'CHECKPOINT'
  const span = title === 'CHECKPOINT' ? 2.13 : 1.82
  for (const s of [-1, 1])
    panels.quad(title, p(-span * s, 3.7, -.025 * s), p(span * s, 3.7, -.025 * s),
      p(span * s, 4.97, -.025 * s), p(-span * s, 4.97, -.025 * s))
  if (i === FINISH) for (let row = 0; row < 3; row++) for (let j = -7; j < 7; j++) {
    const u = j * .32, v = row * .32 - 2.88
    paint.quad(p(u, .012, v), p(u + .32, .012, v), p(u + .32, .012, v + .32),
      p(u, .012, v + .32), (j + row) % 2 ? cream : navy)
  }
}

function saguaro(b: Batch, r: Rand, x: number, y: number, z: number, k: number) {
  const angle = r() * tau, p = (u: number, h: number): V =>
    [x + k * u * Math.cos(angle), y + h * k, z + k * u * Math.sin(angle)]
  const color = r() > .5 ? 0x398361 : 0x428662
  b.tube(p(0, -.22), p(0, 1.92), .175 * k, color, 5, .145 * k)
  b.rock(p(0, 1.91), [.17 * k, .21 * k, .17 * k], color)
  for (const s of [-1, 1]) {
    const h = .58 + .47 * r()
    b.line([p(.05 * s, h), p(.34 * s, h), p(.47 * s, h + .13), p(.47 * s, h + .72)], .122 * k, color)
    b.rock(p(.47 * s, h + .73), [.135 * k, .16 * k, .135 * k], color)
    b.gem(p(.49 * s, h + .89), [.105 * k, .105 * k, .105 * k], 0xff4250)
  }
}

function agave(b: Batch, r: Rand, x: number, y: number, z: number, k: number) {
  b.matter(LEAF)
  for (let j = 0; j < 10; j++) {
    const t = tau * j / 10
    const dx = Math.cos(t) * k, dz = Math.sin(t) * k, f = r() * .52 + .3
    const blade: V = [x + dx * f, y + k * (1.15 - f), z + dz * f]
    for (const s of [-.14, .14]) b.tri([x, y - .06, z], [x + dz * s, y + k * .11, z - dx * s], blade,
      s < 0 ? 0x68953e : 0x9ab648)
  }
  b.matter(MATTE)
}

// A spring falls down the western wall into a green ribbon on the canyon floor.
function creek(b: Batch, paint: Batch, r: Rand) {
  const x = -39, z = -2
  const point = (u: number, y: number): V => [x + .34 + (13 - y) * .084, y, z + u]
  b.quad([x - 6, 13.22, z - 1.55], [x - 6, 13.22, z + 1.55], point(1.28, 13.18), point(-1.28, 13.18), 0x3bb8ba)
  for (let j = 0; j < 12; j++) {
    const u = j * .215 - 1.29
    b.quad(point(u, 13.18), point(u, .15), point(u + .23, .15), point(u + .23, 13.18),
      [0x62c8c4, 0x99e3db, 0x3bb8ba][j % 3])
    b.rock(point(u, .34), [1.1, .65 + r() * .55, 1], 0xe0fff1)
  }
  const channel = (t: number, side: number, y: number): V =>
    [-39 + 82 * t, y, -2 + Math.sin(t * 11) * 4 + (2.85 + .96 * Math.cos(t * 21)) * side]
  for (let j = 0; j < 64; j++) {
    const a = j / 64, c = (j + 1) / 64
    for (const side of [-1, 1]) {
      for (const [inner, outer, color] of [[0, .73, 0x179d9f], [.73, 1, 0x62d7c4], [1, 1.25, 0xedd586]])
        b.quad(channel(a, inner * side, .17), channel(c, inner * side, .17),
          channel(c, outer * side, .17), channel(a, outer * side, .17), color)
      const p = channel(a, (.12 + .75 * r()) * side, .19)
      paint.tri(p, [p[0] + .65, .19, p[2] + .06], [p[0] + .93, .19, p[2]], 0x95eada)
      if (!minimal && r() < .4) agave(b, r, ...channel(a, side * 1.23, .18), 1.1 + r())
    }
  }
}

function faults(b: Batch, r: Rand, a: Block) {
  // The four long walls have a face exposed to the trail. Wind-carved
  // alcoves, splinters and flowering plants break up their flat stretches.
  const wide = a.w > a.d, length = wide ? a.w : a.d
  const x = a.x - (wide ? 0 : Math.sign(a.x) * a.w / 2)
  const z = a.z - (wide ? Math.sign(a.z) * a.d / 2 : 0)
  const p = (u: number, y: number): V => [x + (wide ? u : 0), y, z + (wide ? 0 : u)]
  for (let j = 0; j < length; j++) {
    const u = j - length / 2 + .4
    const y = a.h * (.56 + .37 * r())
    const k = .6 + 1.3 * r(), tint = r() < .5 ? 0x9a4231 : 0xd37341
    b.rock(p(u, y), wide ? [k, k * .49, .29] : [.29, k * .49, k], tint)
    if (j % 4 === 0) agave(b, r, ...p(u, y + k * .28), .42)
    if (j % 6 === 0) {
      const h = a.h * .57
      b.rock(p(u, h), wide ? [1.34, h * .65, .31] : [.31, h * .65, 1.34], 0xb35435)
    }
  }
}

function valley(b: Batch, r: Rand) {
  // Stagger buttes above a lower, continuous escarpment, with angled faces to
  // catch the late light. One distant layer disappears into the dust.
  for (let j = 0; j < 50; j++) {
    const t = tau * j / 50, q = 70 + r() * 23
    const x = Math.cos(t) * q, z = Math.sin(t) * q
    const h = 9 + r() * 23 + 5 * Math.sin(t * 6)
    b.rock([x, -4, z], [21, h, 21], 0xb76551, [0, t, 0])
    if (j % 4 === 0) continue
    const k = 4 + r() * 6
    for (const [base, peak, wide, top, tint] of [
      [-.1, .46, 1.66, .95, 0x9b4d44], [.46, .72, .95, .68, 0xca6a47],
      [.72, .77, .68, .74, 0xf69b5a], [.77, 1, .74, .65, 0xbd5d43],
    ]) b.tube([x, base * h, z], [x, peak * h, z], wide * k, tint, 5, top * k)
    if (j % 3) b.tube([x + .31 * k, h * .9, z], [x + .31 * k, h + k, z], .29 * k, 0xb9563a, 5, .16 * k)
  }
  for (let j = 0; j < (minimal ? 64 : 190); j++) {
    const x = r() * 108 - 54, z = r() * 92 - 46, k = .4 + r() * 1.7
    b.rock([x, -.16, z], [k, k * .68, k * .83], j % 2 ? 0xdd8548 : 0xbd603a, [0, j, 0])
    if (Math.abs(z) < 6 || route.some(a => Math.abs(a.x - x) < a.w / 2 + 1.3 && Math.abs(a.z - z) < a.d / 2 + 1.3)) continue
    if (j % 4 === 0) saguaro(b, r, x, .18, z, 1 + r() * 2)
    else if (!minimal) agave(b, r, x + k, .03, z, .74 + r())
  }
}

export function buildRedwash(scene: T.Scene, _mirror: Mirror) {
  const sun: V = [46, 62, 25]
  scene.background = new T.Color(0xffdfb0)
  scene.fog = new T.FogExp2(0xffd4b2, .014)
  daylight(scene, sun, 60, 0xffebca, 0xfff2ee, 0xbb9dba)
  sky(scene, {
    horizon: 0xffdbac, middle: 0x76ceed, zenith: 0x2365bc, sun: new T.Vector3(...sun),
    light: new T.Color(1.22, .96, .72), shade: new T.Color(.45, .46, .66), bounce: new T.Color(.51, .39, .3),
    cover: .4, base: 1740, top: 3550, veil: .27, disc: new T.Color(1, .9, .6), glow: .75,
  })
  const b = new Batch().matter(MATTE), paint = new Batch(), panels = new Panels(tiles)
  const r = random(973)
  b.chamfer = false
  b.quad([-120, 0, 120], [120, 0, 120], [120, 0, -120], [-120, 0, -120], 0xe59958)
  valley(b, r)
  creek(b, paint, r)
  const stone = random(3271)
  for (const [i, a] of route.entries()) {
    stratum(b, stone, a, i <= FINISH)
    if (i > FINISH) {
      if (Math.max(a.w, a.d) > 20) faults(b, stone, a)
      for (let j = 0; j < 4; j++) saguaro(b, r, a.x + a.w * (r() - .5) * .7, a.h, a.z + a.d * (r() - .5) * .7, 1 + r())
      continue
    }
    mark(b, paint, panels, a, i)
    // Keep spines and rocks at the very outside of broad cliff paths.
    if (Math.max(a.w, a.d) > 4.2 && i !== FINISH) {
      const x = a.x + (a.w > a.d ? Math.sign(a.x) * (a.w / 2 - .56) : 0)
      const z = a.z + (a.d >= a.w ? Math.sign(a.z) * (a.d / 2 - .56) : 0)
      agave(b, r, x, a.h, z, .64)
      b.rock([x + .26, a.h, z + .16], [.3, .23, .3], 0xb85237)
    }
  }
  for (const i of [0, ...CHECKPOINTS, FINISH]) arch(b, paint, panels, r, i)
  const targets = new T.Group()
  scene.add(b.mesh(), paint.mesh(unlit, false), panels.mesh(), targets)
  return targets
}
