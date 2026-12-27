import * as T from 'three'
import { Batch, unlit, type V } from '../batch.ts'
import { Kind, type Mirror } from '../pbr.ts'
import { CLOTH } from '../surface.ts'
import { CHECKPOINTS, FINISH, HIGHWATER } from '../../parkour.ts'
import type { Block } from '../../map.ts'
import { random } from '../../../shared/world.ts'
import { circle, faces, fill, illuminate, label, minimal, Panels, path, patina, tau, type Paint } from './surfaces.ts'
import { bay } from './highwater-bay.ts'

const ink = 0x123047, ivory = 0xfff4cf, gold = 0xffb529, teal = 0x00a492, rope = 0xe3bc81
const wood = 0x844727, dark = 0x502e25, sections = [0x1469a9, 0xed6435, 0x2355a0, 0xc13f38]
const decks = HIGHWATER.solids

// One atlas for every landing. Pair separate digits on the approach plates so
// they stay legible even on the lowest texture setting.
function tiles() {
  const r = random(4126)
  const tiles: Record<string, Paint> = {}
  for (let i = 0; i < 10; i++) tiles['digit' + i] = c => {
    fill(c, '#102e44')
    c.translate(256, 0)
    c.scale(1.5, 1)
    label(c, String(i), 0, 273, 456, '#fff7d7')
  }
  // Split the broad signs in half. A single square tile would lose the
  // lettering at a distance when anisotropic filtering is disabled.
  for (const [i, word] of ['CHECK', 'POINT', 'FIN', 'ISH'].entries()) tiles[word] = c => {
    const end = i >= 2
    fill(c, end ? '#702d25' : '#075554')
    fill(c, end ? '#952d21' : '#077773', 0, 33, 512, 446)
    for (const y of [26, 469]) fill(c, '#ffcc53', 0, y, 512, 14)
    const x = i % 2 ? 232 : 280
    label(c, word, x, 267, 345, '#fffada', 438)
    patina(c, r, 260)
  }
  for (const vertical of [false, true]) tiles[vertical ? 'spar' : 'teak'] = c => {
    if (vertical) { c.translate(512, 0); c.rotate(Math.PI / 2) }
    fill(c, '#573527')
    for (let i = 0; i < 8; i++) {
      const y = i * 64
      fill(c, ['#c78453', '#db9a5f', '#cc8850', '#d79056', '#b97548'][Math.floor(r() * 5)], 0, y, 512, 60)
      fill(c, '#f4bd80', 0, y + 2, 512, 2)
      for (let j = 0; j < 22; j++) {
        const x = r() * 510 - 60, v = y + r() * 52 + 4
        path(c, j % 2 ? '#633b2728' : '#ffda9c36', x, v, x + r() * 110, v - 1.6, x + r() * 285, v + 1.8)
      }
      for (const x of [31, 481]) {
        circle(c, x, y + 31, 5, '#66402b')
        circle(c, x, y + 30, 3, '#c5a16e')
      }
    }
    patina(c, r, 530)
  }
  return tiles
}

// The checkpoint towers carry long standards below the landing. Their broad
// silhouettes stand out from the slender trestles even across the whole bay.
function tower(b: Batch, a: Block, color: number) {
  const { x, z, h, w } = a, radius = w * .43
  const p = (y: number): V => [x, y, z]
  b.tube(p(-.43), p(h - 1.2), radius, 0xedd1a0, 12, radius * .83)
  b.tube(p(-.43), p(.88), radius * 1.04, 0x445d68, 12)
  b.tube(p(.88), p(1.12), radius * 1.04, ink, 12)
  b.tube(p(h - 1.48), p(h - .6), radius * .82, ink, 12, radius * 1.11)
  b.tube(p(h - .91), p(h - .78), radius * 1.05, gold, 12)
  for (let j = 0; j < 8; j++) {
    const angle = tau * j / 8, bottom = Math.max(2, h * .4)
    const cloth = (u: number, y: number): V => {
      const r = radius * (1.04 - .16 * y / h)
      return [x + r * Math.sin(angle) + u * Math.cos(angle), y, z + r * Math.cos(angle) - u * Math.sin(angle)]
    }
    const tint = j % 2 ? ink : color
    b.matter(CLOTH)
    b.quad(cloth(-.44, h - 1.1), cloth(.44, h - 1.1), cloth(.44, bottom), cloth(-.44, bottom), tint)
    b.tri(cloth(-.44, bottom), cloth(.44, bottom), cloth(0, bottom - .52), tint).matter()
    b.gem(cloth(0, bottom + .35), [.2, .32, .09], gold, [0, angle, 0])
  }
}

// The top and rim end at the actual collision edges so a narrow spar reads
// at its true width. All bracing and rigging stay below the landing.
function pier(b: Batch, panels: Panels, a: Block, i: number, gate: boolean) {
  const { x, z, w, d, h } = a, previous = decks[i - 1]
  const trim = i === FINISH ? gold : gate ? teal : sections[Math.floor(i / 8)]
  panels.top(d > w ? 'spar' : 'teak', a, Math.max(1, Math.round(w / 2.3)), Math.max(1, Math.round(d / 2.3)))
  b.box([x, h - .28, z], [w, .37, d], trim)
  b.box([x, h - .53, z], [w - .06, .16, d - .06], dark)
  b.box([x, h - .62, z], [w - .1, .05, d - .1], gold)
  for (const f of faces(b, panels, a)) {
    const { nx, nz, width, bar, panel } = f
    bar(0, h - .045, -.05, width, .1, .1, ivory)
    bar(0, h - .11, -.124, width - .205, .23, .043, gold)
    for (const s of [-1, 1]) {
      bar(s * (width / 2 - .135), h - .287, .005, .16, .34, .016, ink)
      if (!minimal) for (const y of [.175, .39])
        b.gem(f.point(s * (width / 2 - .135), h - y, .014), [.042, .042, .042], gold)
    }
    if (!previous) continue
    const dx = previous.x - x, dz = previous.z - z
    if (dx * nx + dz * nz < .5 * Math.hypot(dx, dz)) continue
    bar(0, h - .38, .018, .72, .56, .055, gold)
    bar(0, h - .38, .045, .669, .504, .02, ink)
    panel('digit' + Math.floor(i / 10), -.142, h - .38, .284, .45, .064)
    panel('digit' + i % 10, .142, h - .38, .284, .45, .064)
  }
  if (gate) return tower(b, a, trim)
  const u = w / 2 - .23, v = d / 2 - .23, thick = i ? .137 : .21
  // The narrower spars sit on the cross-trees of individual masts.
  if (Math.min(w, d) < 1.7 || (i > CHECKPOINTS[0] && i < CHECKPOINTS[1])) {
    const p = (y: number): V => [x, y, z]
    b.tube(p(-.45), p(h - .6), .39, wood, 8, .25)
    for (const y of [.5, h * .42, h - 2.5, h - .94])
      b.tube(p(y), p(y + .23), .42 - .11 * y / h, y < 1 ? ink : rope)
    for (const s of [-1, 1]) for (const t of [-1, 1])
      b.tube(p(h - 2.52), [x + s * u, h - .61, z + t * v], .092, dark, 5)
    return
  }
  for (const s of [-1, 1]) for (const t of [-1, 1]) {
    const p = (y: number): V => [x + s * u, y, z + t * v]
    b.tube(p(-.45), p(h - .57), thick, wood, 5)
    b.tube(p(-.4), p(.85), thick * 1.11, 0x304346, 5)
    b.tube(p(h - .98), p(h - .8), thick * 1.16, rope, 5)
    if (minimal) continue
    const deep = Math.min(h - 1.1, 3.4)
    b.tube(p(h - 1.05), [x - s * u, h - deep, z + t * v], .062, dark, 4)
    b.tube(p(h - 1.05), [x + s * u, h - deep, z - t * v], .067, wood, 4)
    if (h > 7) {
      b.tube(p(h * .5), p(h * .5 + .16), thick * 1.14, trim, 5)
      if (s > 0) b.tube(p(h * .5), [x - u, h * .5, z + t * v], .075, wood, 4)
      if (t > 0) b.tube(p(h * .5), [x + s * u, h * .5, z - v], .075, wood, 4)
    }
  }
}

// Inlaid arrows use a local frame pointing directly at the following deck,
// including on the doglegs. Dark surrounds keep them clear in sun and shade.
function heading(paint: Batch, a: Block, next: Block) {
  const dx = next.x - a.x, dz = next.z - a.z, length = Math.hypot(dx, dz)
  const scale = Math.min(1.24, Math.min(a.w, a.d) * .485) / length
  const offset = Math.min(a.w, a.d) >= 5 ? 1.23 / length : 0
  const point = (u: number, v: number, y: number): V =>
    [a.x + dx * offset + (dx * v - dz * u) * scale, a.h + y, a.z + dz * offset + (dz * v + dx * u) * scale]
  for (const s of [-1, 1]) {
    const chevron = (v: number, span: number, stroke: number, y: number, tint: number) =>
      paint.quad(point(0, v, y), point(s * span, v - span * .66, y),
        point(s * span, v - span * .66 - stroke, y), point(0, v - stroke, y), tint)
    chevron(.81, .71, .97, .009, ink)
    chevron(.694, .61, .32, .014, ivory)
    chevron(.255, .61, .272, .014, gold)
  }
}

function finishLine(paint: Batch, a: Block) {
  const { x, h, z, w, d } = a, n = 18, cell = (w - .34) / n
  for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++)
    paint.box([x + (i - n / 2 + .5) * cell, h + .009, z + d / 2 - .19 - (j + .5) * cell],
      [cell, .012, cell], (i + j) % 2 ? ivory : ink)
  // A compass rose at the top of the harbour.
  const p = (a: number, radius: number, y = .021): V => [x + Math.sin(a) * radius, h + y, z + Math.cos(a) * radius]
  for (let i = 0; i < 32; i++) {
    const a = tau * i / 32, b = a + tau / 32
    paint.quad(p(a, 1.41), p(a, 1.5), p(b, 1.5), p(b, 1.41), i % 2 ? ivory : gold)
    paint.tri(p(a, 1.41), p(b, 1.41), p(0, 0), ink)
    if (i % 4) continue
    for (const s of [-1, 1]) paint.tri(p(0, 0, .026), p(a, i % 8 ? .97 : 1.82, .026),
      p(a + s * tau / 16, .46, .026), s > 0 ? gold : ivory)
  }
}

function gate(b: Batch, paint: Batch, panels: Panels, lamps: V[], a: Block, i: number) {
  const previous = decks[i - 1], end = i === FINISH
  const nx = Math.sign(previous.x - a.x), nz = Math.sign(previous.z - a.z)
  // Each entry is straight. Put the poles outboard at the approach edge,
  // leaving the entire deck clear for the turn at each checkpoint.
  const span = (nx ? a.d : a.w) * .5 + .24, edge = (nx ? a.w : a.d) * .5 - .55
  const p = (u: number, y: number, v = 0): V =>
    [a.x + nz * u + nx * (edge + v), a.h + y, a.z - nx * u + nz * (edge + v)]
  const color = end ? 0xbc3727 : teal
  for (const s of [-1, 1]) {
    const u = s * span
    b.tube(p(u, -.85), p(u, 5.3), .132, wood, 8, .087)
    b.tube(p(u, -.61), p(u * .64, -.61), .11, dark, 5)
    b.tube(p(u, 1), p(u, 3.55), .129, color)
    for (const y of [0, .24, .89, 3.35, 4.7]) b.tube(p(u, y), p(u, y + .12), .156, gold)
    b.gem(p(u, 5.31), [.2, .33, .2], gold)
    b.tube(p(u - s * .38, 3.26), p(u - s * .38, 3.72), .032, ink, 4)
    const lamp = (y: number) => p(u - s * .38, y)
    paint.tube(lamp(2.94), lamp(3.28), .13, 0xffd270, 6, .17)
    b.tube(lamp(3.26), lamp(3.4), .21, ink, 6, .055)
    b.tube(lamp(2.89), lamp(2.97), .1, ink, 6, .17)
    lamps.push(lamp(2.8))
    // Streamers and swallowtails point away from the runway.
    const flag = (k: number, y: number) => p(u + s * k, y, .17 * Math.sin(k * 3))
    b.matter(CLOTH)
    for (let j = 0; j < 5; j++) {
      const k = j * .32, drop = .14 * k
      b.quad(flag(k, 5.08 - drop), flag(k + .32, 5.04 - drop),
        flag(k + .32, 4.2 - drop), flag(k, 4.24 - drop), j === 1 ? ivory : color)
    }
    b.tri(flag(1.6, 4.85), flag(2.26, 4.72), flag(1.6, 4.43), color)
    b.tri(flag(1.6, 4.43), flag(2.26, 3.88), flag(1.6, 4.01), color).matter()
  }
  b.tube(p(-span - .21, 4.58), p(span + .21, 4.58), .106, dark)
  b.tube(p(-span, 3.54), p(span, 3.54), .079, gold)
  const banner = end ? ['FIN', 'ISH'] : ['CHECK', 'POINT']
  for (const s of [-1, 1]) for (const [j, word] of banner.entries()) {
    const l = (j - 1) * span * s, r = j * span * s
    panels.quad(word, p(l, 3.54, s * .011), p(r, 3.54, s * .011),
      p(r, 4.58, s * .011), p(l, 4.58, s * .011))
  }
}

export function highwaterYard(scene: T.Scene, mirror: Mirror) {
  const b = new Batch(), paint = new Batch(), panels = new Panels(tiles, { teak: Kind.wood, spar: Kind.wood })
  const lamps: V[] = []
  b.chamfer = paint.chamfer = false
  bay(scene, mirror)
  for (const [i, a] of decks.entries()) {
    const checkpoint = i === FINISH || CHECKPOINTS.some(k => k === i)
    pier(b, panels, a, i, checkpoint)
    if (i === FINISH) finishLine(paint, a)
    else heading(paint, a, decks[i + 1])
    if (checkpoint) gate(b, paint, panels, lamps, a, i)
  }
  illuminate(scene, lamps, 0xffb24d, 3, 5)
  const targets = new T.Group()
  scene.add(b.mesh(), paint.mesh(unlit, false), panels.mesh(), targets)
  return targets
}
