import { compass, shaded, type Batch, type Tint, type V } from './batch.ts'

// Millimetres in the grip's frame. Each station describes both faces of
// the blade. The point lies in the plane of the tang, even on the clip.
type Station = [length: number, spine: number, edge: number, halfThickness: number, grind: number]
const profile: Station[] = [
  [ 58, -44,  37, 11,  0],
  [ 90, -44,  37, 11,  0],
  [ 98, -44,  32, 11,  0],
  [106, -44,  34, 11,  2],
  [116, -44,  51, 11, 16],
  [147, -43,  48, 11, 16],
  [190, -42,  45, 11, 15],
  [236, -42,  45, 11, 15],
  [284, -44,  48, 10, 16],
  [322, -48,  49, 10, 16],
  [347, -52,  47,  9, 16],
  [368, -45,  43,  9, 16],
  [392, -41,  36,  8, 15],
  [414, -40,  26,  7, 14],
  [435, -42,  13,  6, 12],
  [455, -47,  -7,  5, 10],
  [474, -54, -31,  3,  7],
  [492, -64, -64,  0,  0],
]

// Knife motifs follow the centre of the decorated flat from heel to tip.
// Both faces use the same longitudinal projection, including the clip.
const center = ([, spine, edge, , grind]: Station) => (spine + edge - grind) / 2
export function bladeArtwork(x: number, length: number) {
  let i = 1
  while (i < profile.length - 1 && length > profile[i][0]) i++
  const a = profile[i - 1], b = profile[i]
  const f = (length - a[0]) / (b[0] - a[0])
  return x - (center(a) * (1 - f) + center(b) * f) - .157 * (length - 64)
}

const point = (x: number, y: number, z: number): V => [x / 1000, y / 1000, z / 1000]
type Finish = { dark: number; accent: number; light: number; metal: number }
export function boardingKnife(b: Batch, panels: Batch, ink?: Finish) {
  const brass = ink?.metal ?? 0xd3903d, light = ink?.light ?? 0xffdb86
  const grip = ink?.dark ?? 0x412327, cord = ink?.accent ?? 0x854526
  const steel = 0xb2cbd8, bright = 0xe5f6fc, shadow = 0x364856

  // Wide painted flats, a narrow spine bevel and a brighter cutting edge.
  // The choil behind the sharpened edge leaves room for the index finger.
  for (const d of [-1, 1]) {
    const sections = profile.map(([y, back, edge, h, grind]) => {
      const swedge = Math.min((edge - back) * .29, y <= 347 ? 4 : 11)
      return [
        point(back, y, d * h * (y <= 347 ? .63 : .19)),
        point(back + swedge, y, d * h),
        point(edge - grind, y, d * h),
        point(edge - grind * .22, y, d * h * .28),
        point(edge, y, 0),
      ]
    })
    for (let i = 1; i < sections.length; i++) {
      const a = sections[i - 1], z = sections[i]
      const strip = (part: Batch, k: number, tint: Tint) => {
        if (i === sections.length - 1) part.tri(a[k], a[k + 1], z[k], tint)
        else part.quad(a[k], a[k + 1], z[k + 1], z[k], tint)
      }
      strip(b, 0, profile[i][0] <= 347 ? shadow : steel)
      strip(panels, 1, ink ? 0xffffff : 0x869eaf)
      strip(b, 2, steel)
      strip(b, 3, bright)
      if (d === 1) {
        const back = ([x, y, z]: V): V => [x, y, -z]
        if (i === sections.length - 1) b.tri(a[0], z[0], back(a[0]), 0x738c9c)
        else b.quad(a[0], z[0], back(z[0]), back(a[0]), 0x738c9c)
      }
    }
    // Tapered fuller and the maker's compass at the heel.
    const groove = (x: number, y: number, z: number) => point(x, y, d * z)
    b.quad(groove(-34, 119, 11.4), groove(-27, 129, 11.4), groove(-29, 263, 11.4), groove(-34, 259, 11.4), shadow)
    b.tri(groove(-34, 259, 11.4), groove(-29, 263, 11.4), groove(-38, 326, 10.5), shadow)
    b.tri(groove(-34, 120, 11.7), groove(-32, 124, 11.7), groove(-34, 259, 11.7), brass)
    compass(b, point(-4, 83, d * 11.5), .019, light, brass)
  }

  // The guard sweeps forward on the edge side and back at the thumb.
  // Each octagonal section has a flat front and chamfered shoulders.
  const guard = [
    [-96,  22,  6, 11], [-89,  21, 13, 16], [-72,  34, 10, 19],
    [-49,  46, 12, 25], [-32,  47, 16, 31], [32, 47, 16, 31],
    [ 54,  49, 11, 24], [ 73,  59, 10, 19], [ 88, 75, 13, 16], [97, 78, 6, 10],
  ].map(([x, y, h, depth]) => [
    point(x, y + h, depth * .65), point(x, y + h * .6, depth),
    point(x, y - h * .6, depth), point(x, y - h, depth * .65),
    point(x, y - h, -depth * .65), point(x, y - h * .6, -depth),
    point(x, y + h * .6, -depth), point(x, y + h, -depth * .65),
  ])
  for (let i = 0; i < guard.length; i++) {
    const row = guard[i], prev = guard[i - 1]
    for (let j = 0; j < row.length; j++) {
      const k = (j + 1) % row.length
      if (prev) b.quad(prev[j], row[j], row[k], prev[k], j === 0 || j === 6 ? shaded(brass, 1.3) : brass)
      if ((!i || i === guard.length - 1) && j && k) b.tri(row[0], row[j], row[k], brass)
    }
  }
  for (const d of [-1, 1]) {
    b.gem(point(0, 47, d * 30), [.027, .02, .009], grip)
    b.gem(point(0, 47, d * 37), [.012, .012, .005], light)
  }

  // Turned grip with a palm swell and diagonal leather winding. Only the
  // outer wrap changes colour, leaving a dark seam between adjacent turns.
  const band = (from: number, to: number, r: number, end: number, color: Tint) =>
    b.tube(point(0, from, 0), point(0, to, 0), r / 1000, color, 14, end / 1000)
  band(12, 34, 40, 46, brass)
  band( 8, 15, 42, 42, light)
  const radius = (t: number) => 34 + 6 * Math.sin(Math.PI * t)
  const wrap = (t: number, angle: number, offset: number) => {
    const r = radius(t) + offset
    return point(Math.cos(angle) * r, 9 - t * 211 + Math.sin(angle) * 8, Math.sin(angle) * r)
  }
  for (let i = 0; i < 9; i++) {
    const a = i / 9, f = (i + 1) / 9
    band(9 - f * 211, 9 - a * 211, radius(f), radius(a), grip)
    for (let j = 0; j < 14; j++) {
      const u = j * Math.PI / 7, v = (j + 1) * Math.PI / 7
      const slice = (t: number, g: number, r: number, s: number, color: Tint) =>
        b.quad(wrap(t, u, r), wrap(t, v, r), wrap(g, v, s), wrap(g, u, s), color)
      slice(a, a + .018, -1, 2, cord)
      slice(a + .018, f - .022, 2, 2, grip)
      slice(f - .022, f, 2, -1, shaded(grip, .65))
    }
  }
  band(-204, -188, 44, 39, brass)
  band(-210, -204, 45, 45, light)
  band(-235, -210, 46, 45, grip)
  band(-248, -235, 28, 47, brass)
  b.hoop(point(0, -255, 0), .022, .006, brass)
  for (const d of [-1, 1])
    b.gem(point(0, -222, d * 45), [.015, .012, .006], cord)
}
