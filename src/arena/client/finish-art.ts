import * as T from 'three'
import { lacquer, physical } from './pbr.ts'
import { canvasTexture, type Batch } from './batch.ts'
import { bladeArtwork } from './boarding-knife.ts'
import { skinById, type Skin, type Collection } from '../skins.ts'
import { makeBrush, type FinishArt } from './finishes/tools.ts'
import { harbor } from './finishes/harbor.ts'
import { sky } from './finishes/sky.ts'
import { wild } from './finishes/wild.ts'
import { vault } from './finishes/vault.ts'

// Each finish provides enamel, accent, bright etching and metal colours.
const art: Record<Collection, FinishArt> = { ...harbor, ...sky, ...wild, ...vault }
export function palette(skin: Skin) {
  const [dark, accent, light, metal] = art[skin.collection].colors[skin.weapon]
  return { dark, accent, light, metal }
}

/** How strongly each rarity glows. Lower tiers stay plain lacquer. */
const power = { common: 0, uncommon: 0, rare: 0, epic: 1.5, legendary: 2.6, knife: 2.2 }
export type Flair = { core: number; edge: number; motes: number; ring: boolean; molten: boolean }
/** Shot effects of an Epic, Legendary or Knife finish. */
export function flair(id?: string): Flair | undefined {
  const skin = skinById(id)
  if (!skin || !power[skin.tier]) return
  const { accent, light } = palette(skin)
  return { core: light, edge: accent, motes: skin.tier === 'epic' ? 7 : 16, ring: skin.tier !== 'epic', molten: skin.collection === 'foundry' }
}

// Coordinates are millimetres from the trigger towards the muzzle and
// down towards the magazine. A common space carries a motif across panel
// joins. Top faces get a second projection so they also read from the hip.
export function enamel(panels: Batch, skin: Skin, front: number, usage: 'close' | 'thumbnail' | 'remote') {
  const blade = skin.weapon === 'knife', rifle = front > .5
  const left = blade ? 54 : rifle ? -365 : -165, top = blade ? -104 : rifle ? -264 : -164
  const width = (blade ? 500 : front * 1000 + 12) - left
  const height = (blade ? 64 : rifle ? 330 : 255) - top
  const strength = usage === 'remote' ? 0 : power[skin.tier]
  const material = physical ? lacquer(strength, skin.tier === 'legendary') : new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide,
    flatShading: true, specular: 0x303336, shininess: 26 })
  const mesh = panels.mesh(material, false)
  mesh.name = 'enamel'
  const g = mesh.geometry, p = g.getAttribute('position'), n = g.getAttribute('normal')
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const along = blade ? y : Math.abs(n.getZ(i)) > .75 ? .06 + x : -z
    // Keep the same projection around a fluted cylinder or scope. Only
    // the flat upper rails wrap the artwork onto a horizontal surface.
    const down = blade ? bladeArtwork(x * 1000, y * 1000) : (Math.abs(n.getY(i)) > .9999 ? x : -y) * 1000
    uv[2 * i] = (along * 1000 - left) / width
    uv[2 * i + 1] = 1 - (down - top) / height
  }
  g.setAttribute('uv', new T.BufferAttribute(uv, 2))
  const sharp = physical && usage === 'close' ? 4 : 1
  const w = sharp * (rifle ? 768 : 512), h = sharp * (blade ? 160 : rifle ? 320 : 288)
  const paint = (glow: boolean) => canvasTexture(w, h, c => {
    c.scale(w / width, h / height)
    c.translate(-left, -top)
    draw(c, skin, glow)
  })
  material.map = paint(false)
  if (strength) {
    material.emissiveMap = paint(true)
    if (!physical) material.emissive.set(0x8a8a8a)
  }
  return mesh
}

function draw(c: CanvasRenderingContext2D, skin: Skin, glow: boolean) {
  const brush = makeBrush(c, skin.code, glow, palette(skin))
  art[skin.collection].draw(skin.weapon, brush)
  if (glow) return
  const { base, gleam, roll } = brush
  // Salt flecks or fine abrasion. The seed keeps pattern placement
  // identical for the player, their teammates and the item preview.
  c.globalAlpha = .39
  for (let i = 0; i < 920; i++) {
    c.fillStyle = i % 3 ? base : gleam
    c.fillRect(roll() * 1540 - 390, roll() * 438 - 209, roll() * 12 + 1, roll() * 2 + .5)
  }
}
