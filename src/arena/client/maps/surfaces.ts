import * as T from 'three'
import { Batch, canvasTexture, type Tint, type V } from '../../../client/art/batch.ts'
import { architecture, bake, ground, Kind, physical, renderer, sheet, type Mirror } from '../pbr.ts'
import { Sky, type Weather } from '../sky.ts'
import { load } from '../graphics.ts'
import { enrich } from '../../../client/art/surface.ts'
import type { ArenaMap, Block } from '../../map.ts'

// Paint at twice the size on the High setting. The painters use fixed units,
// so lettering and mortar gain real detail instead of being enlarged.
const paintSize = () => sheet()
// Raise light mortar and planks a few millimetres so grazing sun picks them out.
const relief = (map: T.Texture, depth: number, gloss: number) =>
  enrich(new T.MeshLambertMaterial({ map, bumpMap: map, bumpScale: depth }), [0, 0, gloss])

// While this is set, painters skip glints, grime and lettering. What remains
// are the solid shapes, which the bake reads as a height map.
let sculpting = false
const solid = (color: string) => !sculpting || color.length < 9

export type Pen = CanvasRenderingContext2D
export type Paint = (c: Pen) => void
export const tau = Math.PI * 2

// Paint the detailed walls, doors, labels, and paving once. All the panels in a
// yard share one atlas, one opaque material and one draw, even on low settings.
export class Panels {
  private tiles: Record<string, [number, number]> = {}
  private xyz: number[] = []
  private uv: number[] = []
  private kind: number[] = []
  private atlas?: T.Texture
  private canvases: HTMLCanvasElement[] = []
  private kinds: number[]
  private cols: number
  private rows: number
  // Painters share a random sequence, so ask for a fresh set for the relief pass.
  constructor(create: () => Record<string, Paint>, kinds: Record<string, number> = {}, fallback: number = Kind.stone) {
    const tiles = create()
    const count = Object.keys(tiles).length
    const cols = this.cols = Math.ceil(Math.sqrt(count)), rows = this.rows = Math.ceil(count / cols)
    const size = Math.floor(paintSize() / cols)
    this.kinds = Object.keys(tiles).map(name => kinds[name] ?? fallback)
    const draw = (set: Record<string, Paint>) => (c: Pen) => {
      Object.entries(set).forEach(([name, paint], i) => {
        const u = i % cols, v = Math.floor(i / cols)
        this.tiles[name] = [u, v]
        c.save()
        c.translate(u * size, v * size)
        c.scale(size / 512, size / 512)
        c.beginPath()
        c.rect(0, 0, 512, 512)
        c.clip()
        paint(c)
        c.restore()
      })
    }
    if (physical) this.canvases = sculpt(cols * size, rows * size, draw(tiles), draw(create()))
    else this.atlas = canvasTexture(cols * size, rows * size, draw(tiles))
  }
  // Vertices run from lower left to upper left counterclockwise. Inset UVs
  // give every tile a bleed margin at oblique angles and lower mip levels.
  quad(tile: string, a: V, b: V, c: V, d: V) {
    const [u, v] = this.tiles[tile]
    const l = (u + .012) / this.cols, r = (u + .988) / this.cols
    const t = 1 - (v + .012) / this.rows, bottom = 1 - (v + .988) / this.rows
    this.xyz.push(...a, ...b, ...d, ...b, ...c, ...d)
    this.uv.push(l, bottom, r, bottom, l, t, r, bottom, r, t, l, t)
    const kind = this.kinds[v * this.cols + u], layer = kind === Kind.wood ? 1 : kind === Kind.metal ? 2 : 0
    for (let i = 0; i < 6; i++) this.kind.push(layer)
  }
  top(tile: string, block: Block, nx = 1, nz = 1) {
    const { x, z, w, d, h } = block
    const dx = w / nx, dz = d / nz
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const a = x - w / 2 + dx * i, b = z - d / 2 + dz * j
      this.quad(tile, [a, h, b + dz], [a + dx, h, b + dz], [a + dx, h, b], [a, h, b])
    }
  }
  mesh(gloss = .1) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    g.computeVertexNormals()
    if (physical) g.setAttribute('kind', new T.Float32BufferAttribute(this.kind, 1))
    const { cols, rows, kinds, canvases: [canvas, heights] } = this
    const m = new T.Mesh(g, physical
      ? architecture(bake({ canvas, relief: heights, cols, rows, kinds, span: [cols * 3, rows * 3] }))
      : relief(this.atlas!, .018, gloss))
    m.castShadow = m.receiveShadow = true
    return m
  }
}

// Local u runs to the viewer's right, y up from the block's base, out along
// the wall normal. The painted face is exactly on the collision surface.
export function face(batch: Batch, panels: Panels, a: Block, nx: number, nz: number) {
  const { x, z, w, d, base = 0 } = a
  const width = nx ? d : w, height = a.h - base
  const point = (u: number, y: number, out = 0): V =>
    [x + nx * (w / 2 + out) + nz * u, base + y, z + nz * (d / 2 + out) - nx * u]
  function panel(name: string, u = 0, y = height / 2, span = width, rise = height, out = 0) {
    const l = u - span / 2, r = u + span / 2, top = y + rise / 2, bottom = y - rise / 2
    panels.quad(name, point(l, bottom, out), point(r, bottom, out), point(r, top, out), point(l, top, out))
  }
  function bar(u: number, y: number, out: number, span: number, rise: number, depth: number, color: Tint) {
    batch.box(point(u, y, out), nx ? [depth, rise, span] : [span, rise, depth], color)
  }
  return { point, panel, bar, width, height, nx, nz }
}
export type Face = ReturnType<typeof face>
export function faces(batch: Batch, panels: Panels, a: Block) {
  // No geometry for the backs of the enclosing walls, which are off the map.
  if (a.kind === 'rim') return [a.d === 1 ? face(batch, panels, a, 0, -Math.sign(a.z))
    : face(batch, panels, a, -Math.sign(a.x), 0)]
  return [face(batch, panels, a, 0, 1), face(batch, panels, a, 0, -1),
    face(batch, panels, a, 1, 0), face(batch, panels, a, -1, 0)]
}

export function fill(c: Pen, color: string, x = 0, y = 0, w = 512, h = 512) {
  if (!solid(color)) return
  c.fillStyle = color
  c.fillRect(x, y, w, h)
}
export function circle(c: Pen, x: number, y: number, r: number, color: string) {
  if (!solid(color)) return
  c.fillStyle = color
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fill()
}
export function path(c: Pen, color: string, ...points: number[]) {
  if (!solid(color)) return
  c.fillStyle = color
  c.beginPath()
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
  c.fill()
}
export function label(c: Pen, value: string, x: number, y: number, size: number, color: string, width = 470) {
  if (sculpting) return
  c.font = '900 ' + size + 'px Arial, sans-serif'
  c.fillStyle = color
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(value, x, y, width)
}
export function patina(c: Pen, rng: () => number, count = 850) {
  for (let i = 0; i < count; i++) {
    const x = rng() * 512, y = rng() * 512
    fill(c, rng() < .54 ? '#311e2119' : '#fff9d923', x, y, rng() * 6 + .8, rng() * 2 + .7)
  }
  if (sculpting) return
  const fade = c.createLinearGradient(0, 0, 0, 512)
  fade.addColorStop(0, '#2d1f2570')
  fade.addColorStop(.075, '#332f3810')
  fade.addColorStop(.28, '#ffffed05')
  fade.addColorStop(.74, '#301a2300')
  fade.addColorStop(1, '#2319295c')
  c.fillStyle = fade
  c.fillRect(0, 0, 512, 512)
}

function sculpt(w: number, h: number, paint: Paint, repeat: Paint) {
  const canvas = document.createElement('canvas'), heights = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  heights.width = Math.round(w / 2)
  heights.height = Math.round(h / 2)
  paint(canvas.getContext('2d')!)
  const c = heights.getContext('2d')!
  c.scale(.5, .5)
  sculpting = true
  try { repeat(c) } finally { sculpting = false }
  return [canvas, heights]
}

export function floor(scene: T.Scene, map: ArenaMap, paint: Paint, mirror: Mirror, puddles: number) {
  const { width, length } = map
  const h = paintSize(), w = Math.round(h * width / length)
  const draw = (c: Pen) => {
    c.scale(w / width, h / length)
    c.translate(width / 2, length / 2)
    c.save()
    paint(c)
    c.restore()
    if (sculpting) return
    // Contact shading also works on phones with dynamic shadows disabled.
    for (const { x, z, w, d, base, kind } of map.solids) {
      if (base) continue
      c.fillStyle = '#544748'
      for (const radius of (kind === 'step' ? [.15] : [.74, .14])) {
        c.shadowColor = '#2e20367a'
        c.shadowBlur = radius * h / length
        c.fillRect(x - w / 2, z - d / 2, w, d)
      }
    }
  }
  let material: T.Material
  if (physical) {
    const [canvas, heights] = sculpt(w, h, draw, draw)
    material = ground(bake({ canvas, relief: heights, cols: 1, rows: 1, kinds: [Kind.stone], span: [width, length], puddles }), mirror)
  } else material = relief(canvasTexture(w, h, draw), .022, .07)
  const m = new T.Mesh(new T.PlaneGeometry(width, length), material)
  m.rotation.x = -Math.PI / 2
  m.receiveShadow = true
  m.name = 'paving'
  scene.add(m)
}

/** Give the brightest fittings on a map a real light, spaced so they cover it. */
export function illuminate(scene: T.Scene, spots: V[], color: number, power: number, reach: number) {
  const chosen: V[] = [], limit = physical ? load().lamps : 0
  const gap = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  while (chosen.length < Math.min(limit, spots.length)) {
    // Take the spot farthest from every light so far.
    const best = spots.reduce((a, b) => Math.min(...chosen.map(c => gap(b, c))) > Math.min(...chosen.map(c => gap(a, c))) ? b : a)
    if (chosen.includes(best)) break
    chosen.push(best)
    const light = new T.PointLight(color, power, reach, 1.8)
    light.position.set(...best)
    scene.add(light)
  }
}
/** Whether this page draws ray-marched clouds and chimney smoke. */
export const cloudy = () => physical && !!load().clouds
export const marching = () => ({ 0: 0, 2048: 40, 4096: 64, 6144: 96 })[load().clouds]
export function sky(scene: T.Scene, weather: Weather) {
  const { horizon, middle, zenith } = weather
  if (cloudy()) {
    const live = new Sky(renderer!, weather, load().clouds, marching())
    scene.userData.sky = live
    scene.add(live.mesh)
    return
  }
  const dome = new T.SphereGeometry(172, 48, 40)
  const pos = dome.getAttribute('position'), rgb: number[] = []
  const c = new T.Color(), mid = new T.Color(middle), high = new T.Color(zenith)
  for (let j = 0; j < pos.count; j++) {
    const k = Math.max(0, pos.getY(j) / 172)
    c.setHex(horizon).lerp(mid, Math.min(1, k * 3.8)).lerp(high, Math.min(1, k ** 1.2 * 1.65))
    rgb.push(c.r, c.g, c.b)
  }
  dome.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  scene.add(new T.Mesh(dome, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false })))
}

export function daylight(scene: T.Scene, position: V, distance: number, tint: number, ambient: number, sill: number) {
  const sun = new T.DirectionalLight(tint, physical ? 3.9 : 2.04)
  sun.position.set(...position)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { near: 1, far: distance * 3, left: -distance, right: distance, top: distance, bottom: -distance })
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -.00019
  sun.shadow.normalBias = .025
  scene.add(sun, new T.HemisphereLight(ambient, sill, physical ? .45 : 1.96))
}
