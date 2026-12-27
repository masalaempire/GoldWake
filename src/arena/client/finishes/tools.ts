import type { FinishWeapon } from '../../skins.ts'

export type Brush = ReturnType<typeof makeBrush>
export type FinishArt = {
  colors: Record<FinishWeapon, [number, number, number, number]>
  draw: (weapon: FinishWeapon, brush: Brush) => void
}

// Map a motif drawn around the origin onto a panel without changing the
// registration of the other marks or the matching light pass.
export function stamp(c: CanvasRenderingContext2D, x: number, y: number, scale: number, angle: number, paint: () => void) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  c.scale(scale, scale)
  paint()
  c.restore()
}

// Follow the bladeArtwork projection. The spine and edge curve around
// this centreline and meet 428 mm from the guard.
export function blade(c: CanvasRenderingContext2D, paint: () => void) {
  c.save()
  c.transform(1, -.157, 0, 1, 64, 0)
  paint()
  c.restore()
}

const hex = (rgb: number) => '#' + rgb.toString(16).padStart(6, '0')
const circle = Math.PI * 2
// The glow pass repeats the artwork with everything but its light lines dimmed.
export function makeBrush(c: CanvasRenderingContext2D, seed: number, glow: boolean,
  { dark, accent, light, metal }: { dark: number; accent: number; light: number; metal: number }) {
  const dim = (rgb: number, k: number) => hex([16, 8, 0].reduce((sum, s) => sum + (Math.round((rgb >> s & 255) * k) << s), 0))
  const base = glow ? '#000000' : hex(dark), ink = glow ? dim(accent, .34) : hex(accent), gleam = hex(light), trim = glow ? dim(metal, .16) : hex(metal)
  let state = seed
  const roll = () => ((state = Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const ground = c.createLinearGradient(-75, 175, 195, -225)
  ground.addColorStop(0, base)
  ground.addColorStop(.48, base)
  ground.addColorStop(1, ink)
  c.fillStyle = ground
  c.fillRect(-400, -300, 1600, 650)
  c.lineJoin = 'round'
  const path = (fill: string, d: string) => {
    c.fillStyle = fill
    c.fill(new Path2D(d))
  }
  const edge = (stroke: string, w: number, d: string) => {
    c.lineWidth = w
    c.strokeStyle = stroke
    c.stroke(new Path2D(d))
  }
  const dot = (x: number, y: number, r: number, color: string) => {
    c.beginPath()
    c.arc(x, y, r, 0, circle)
    c.fillStyle = color
    c.fill()
  }
  const ring = (x: number, y: number, r: number, color: string, w = 4) => {
    c.beginPath()
    c.arc(x, y, r, 0, circle)
    c.lineWidth = w
    c.strokeStyle = color
    c.stroke()
  }
  const star = (x: number, y: number, r: number, color = gleam) => {
    c.save()
    c.translate(x, y)
    c.scale(r, r)
    path(color, 'M0 -1 L.17 -.17 1 0 .17 .17 0 1 -.17 .17 -1 0 -.17 -.17 Z')
    c.restore()
  }
  const bands = (x: number, span: number, gap: number, w: number, tilt: number, color: string) => {
    c.save()
    c.transform(1, 0, tilt, 1, 0, 0)
    c.fillStyle = color
    for (; x < span; x += gap) c.fillRect(x, -300, w, 650)
    c.restore()
  }
  const ripples = (color: string, y: number, count: number, swing: number, w: number) => {
    for (let i = 0; i < count; i++) {
      const v = y + i * (w + 7)
      let d = 'M-440 ' + v
      for (let x = -440; x < 1150; x += 164)
        d += ' q41 ' + swing + ' 82 0 t82 0'
      edge(color, w, d)
    }
  }
  const wheel = (x: number, y: number, r: number, count: number) => {
    c.save()
    c.translate(x, y)
    ring(0, 0, r, trim, 10)
    for (let i = 0; i < count; i++) {
      c.rotate(circle / count)
      c.fillStyle = trim
      c.fillRect(-7, r, 14, 12)
      c.fillRect(-3, 0, 6, r)
    }
    dot(0, 0, r * .37, base)
    ring(0, 0, r * .37, gleam)
    c.restore()
  }
  const sparks = (count: number, color: string) => {
    for (let i = 0; i < count; i++) {
      const x = roll() * 1550 - 380, y = roll() * 310 - 210
      star(x, y, 3 + 11 * roll(), color)
    }
  }
  return { c, glow, base, ink, gleam, trim, roll, path, edge, dot, ring, star, bands, ripples, wheel, sparks }
}
