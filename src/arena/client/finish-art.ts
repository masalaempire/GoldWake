import * as T from 'three'
import { lacquer, physical } from './pbr.ts'
import { canvasTexture, type Batch } from '../../client/art/batch.ts'
import { skinById, type Skin, type Collection, type FinishWeapon } from '../skins.ts'

// Dark enamel, accent, bright etch, metal. Names live in skins.ts and
// recipes follow the weapon rather than depending on its catalog order.
const colors: Record<Collection, Record<FinishWeapon, [number, number, number, number]>> = {
  breakwater: {
    flint:   [0x12565c, 0x32b4a0, 0xd3ffda, 0xe2ad60],
    fin:     [0x1a485d, 0xf27324, 0xffefa6, 0xe49d4b],
    mako:    [0x133943, 0xe9762e, 0xffe7a0, 0xe0a551],
    twin:    [0x163845, 0x08a590, 0xf6f1cc, 0xd4aa61],
    blunder: [0x275959, 0x72955a, 0xece4aa, 0xad894a],
    wisp:    [0x203c57, 0x57b4bb, 0xaefff1, 0xdac39f],
    riptide: [0x113354, 0x1abecd, 0xffe7ad, 0xff9d36],
    gale:    [0x205981, 0x45a7cb, 0xd4fcf9, 0xc5caba],
    trident: [0x164560, 0xdf5742, 0xffeda4, 0xddae57],
    corsair: [0x0b3761, 0x00bfbe, 0xe6fff5, 0xffb13d],
    ada:     [0x21305a, 0x7489c8, 0xe2fff8, 0x8bddde],
    bastion: [0x284756, 0xe58829, 0xf7e1ab, 0xc89043],
    mariner: [0x205a66, 0xb9ad70, 0xfce3a6, 0xcf8f47],
    harrier: [0x102442, 0x2482be, 0xacfafa, 0x9bc8cd],
    kite:    [0x254b6a, 0x52a6b7, 0xf1e6bf, 0xc2c5a6],
    long:    [0x281949, 0x9347cc, 0x85fffa, 0xffbc57],
    knife:   [0x061947, 0x047cb9, 0xd0f9ff, 0xffb52f],
  },
  foundry: {
    flint:   [0x36282a, 0xee5b19, 0xffcd70, 0xb96936],
    fin:     [0x361c25, 0x9f2e20, 0xff884a, 0xbc6336],
    mako:    [0x551423, 0xe54709, 0xffef98, 0xf7a02c],
    twin:    [0x332738, 0xc06b44, 0xffd6a3, 0xba754a],
    blunder: [0x342331, 0xc02712, 0xffb32e, 0xe37129],
    wisp:    [0x333134, 0xd63e17, 0xffb161, 0xb56939],
    riptide: [0x2b363d, 0x9f4821, 0xffd087, 0xb87040],
    gale:    [0x292a37, 0xdb3520, 0xff994b, 0xca6232],
    trident: [0x25162c, 0xe22d27, 0xffed83, 0xff772d],
    corsair: [0x2e2d2c, 0x925940, 0xfdb96f, 0xaa724a],
    ada:     [0x1b1625, 0xec4117, 0xffdf89, 0xff852c],
    bastion: [0x2b3946, 0x9d5841, 0xf6d592, 0xcb7943],
    mariner: [0x3a2b2b, 0x9c503b, 0xe2a768, 0xb17957],
    harrier: [0x2f323d, 0x6b7282, 0xd1bea8, 0xa36c49],
    kite:    [0x23243c, 0x8355a9, 0xffc372, 0xe19357],
    long:    [0x312329, 0xcb3327, 0xeec5a6, 0xb35a32],
    knife:   [0x2a1823, 0xc44c27, 0xffefa3, 0xff8b39],
  },
}
export function palette(skin: Skin) {
  const [dark, accent, light, metal] = colors[skin.collection][skin.weapon]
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
export function enamel(panels: Batch, skin: Skin, front: number) {
  const blade = skin.weapon === 'knife', rifle = front > .5
  const left = blade ? 54 : rifle ? -365 : -165, top = blade ? -82 : rifle ? -264 : -164
  const width = (blade ? 500 : front * 1000 + 12) - left
  const height = (blade ? 64 : rifle ? 330 : 255) - top
  const material = physical ? lacquer(power[skin.tier], skin.tier === 'legendary') : new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide,
    flatShading: true, specular: 0x303336, shininess: 26 })
  const mesh = panels.mesh(material, false)
  const g = mesh.geometry, p = g.getAttribute('position'), n = g.getAttribute('normal')
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const along = blade ? y : Math.abs(n.getZ(i)) > .75 ? .06 + x : -z
    // Keep the same projection around a fluted cylinder or scope. Only
    // the flat upper rails wrap the artwork onto a horizontal surface.
    const down = blade ? -x : Math.abs(n.getY(i)) > .9999 ? x : -y
    uv[2 * i] = (along * 1000 - left) / width
    uv[2 * i + 1] = 1 - (down * 1000 - top) / height
  }
  g.setAttribute('uv', new T.BufferAttribute(uv, 2))
  const sharp = physical ? 4 : 1
  const w = sharp * (rifle ? 768 : 512), h = sharp * (blade ? 160 : rifle ? 320 : 288)
  material.map = canvasTexture(w, h, c => {
    c.scale(w / width, h / height)
    c.translate(-left, -top)
    draw(c, skin)
  })
  if (power[skin.tier]) {
    material.emissiveMap = canvasTexture(w, h, c => {
      c.scale(w / width, h / height)
      c.translate(-left, -top)
      draw(c, skin, true)
    })
    if (!physical) material.emissive.set(0x8a8a8a)
  }
  return mesh
}

const hex = (rgb: number) => '#' + rgb.toString(16).padStart(6, '0')
const circle = Math.PI * 2
// The glow pass repeats the artwork with everything but its light lines dimmed.
function draw(c: CanvasRenderingContext2D, skin: Skin, glow = false) {
  const { dark, accent, light, metal } = palette(skin)
  const dim = (rgb: number, k: number) => hex([16, 8, 0].reduce((sum, s) => sum + (Math.round((rgb >> s & 255) * k) << s), 0))
  const base = glow ? '#000000' : hex(dark), ink = glow ? dim(accent, .34) : hex(accent), gleam = hex(light), trim = glow ? dim(metal, .16) : hex(metal)
  let state = skin.code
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
  if (skin.collection === 'breakwater') {
    switch (skin.weapon) {
      case 'flint':
        for (let x = -180; x < 560; x += 65) {
          c.save()
          c.translate(x, 18 * Math.sin(x))
          path(ink, 'M-19 21 L23 -104 39 -58 15 42 -46 117 Z')
          path(gleam, 'M-19 21 L15 -51 6 13 -46 117 Z')
          c.restore()
        }
        break
      case 'fin':
        path(ink, 'M75 -35 L362 -108 362 44 Z M75 -35 L-180 166 -180 83 Z')
        ring(75, -35, 36, trim)
        dot(75, -35, 22, base)
        star(75, -35, 29)
        star(227, -65, 17)
        break
      case 'mako':
        c.fillStyle = ink
        c.fillRect(-175, -110, 660, 140)
        for (let x = -195; x < 510; x += 54) {
          const y = -4 + roll() * 70
          path(base, 'M' + x + ' -124 l32 0 -52 ' + (124 + y) + 'Z')
          path(gleam, 'M' + x + ' 49 l27 0 7 -68Z')
        }
        ring(70, -33, 28, trim, 8)
        break
      case 'twin':
        c.fillStyle = '#bb302b'
        c.fillRect(-200, -220, 650, 192)
        c.fillStyle = ink
        c.fillRect(-200, -28, 650, 300)
        edge(gleam, 8, 'M-175 -28 H440')
        for (const x of [55, 108, 161]) {
          dot(x, -28, 19, base)
          ring(x, -28, 14, gleam)
        }
        break
      case 'blunder':
        bands(-50, 660, 185, 45, -.18, ink)
        for (let i = 0; i < 42; i++) {
          const x = roll() * 800 - 88, y = roll() * 190 - 135, r = roll() * 17 + 10
          dot(x, y, r, trim)
          dot(x - 3, y - 2, r * .9, gleam)
          dot(x - 2, y - 4, r * .55, base)
        }
        break
      case 'wisp':
        bands(-400, 780, 45, 6, -.6, ink)
        bands(-400, 780, 45, 4, .6, gleam)
        bands(-300, 760, 185, 11, -.6, trim)
        break
      case 'riptide':
        // An angular kingfisher diving towards the muzzle.
        path(ink, 'M-370 158 L72 -31 4 -151 143 -69 183 -15 211 -50 309 -61 363 -21 572 -5 312 16 253 3 126 35Z')
        path(gleam, 'M39 -5 L156 -25 212 -12 278 -25 233 24 191 112 128 37 -174 86Z')
        path(trim, 'M154 23 L258 8 199 130Z M266 -23 L534 -17 273 -7Z M-340 89 L93 -45 -111 56Z')
        path(base, 'M0 -75 L159 -11 -22 -22 114 1 -125 68 75 8 -98 10Z')
        dot(251, -29, 16, base)
        dot(255, -33, 6, gleam)
        ripples(ink, 163, 6, 29, 10)
        break
      case 'gale':
        ripples(ink, -100, 8, 26, 14)
        ripples(gleam, -11, 3, 26, 6)
        break
      case 'trident':
        c.fillStyle = ink
        c.fillRect(-400, -25, 1300, 30)
        for (let x = -350; x < 820; x += 35) {
          c.fillStyle = gleam
          c.fillRect(x, -41, 7, x % 105 === 0 ? 73 : 23)
        }
        for (const x of [87, 362, 637]) {
          dot(x, -11, 30, base)
          ring(x, -11, 24, trim)
          star(x, -11, 25)
        }
        break
      case 'corsair':
        // Curling crest crosses the stock, receiver and magazine.
        path(ink, 'M-404 85 Q-35 91 80 -37 C135 -111 232 -122 260 -54 Q204 -109 164 -53 C84 39 245 41 352 -42 Q455 -123 622 -55 Q480 -62 368 30 L181 181 -390 170Z')
        path(gleam, 'M-360 96 Q-56 60 74 -48 Q240 -176 266 -39 Q230 -77 213 -49 Q179 -77 167 -50 Q144 -30 190 -5 Q115 -19 159 -65 C82 -21 30 58 -360 117Z')
        path(gleam, 'M174 27 Q263 31 352 -55 C457 -133 515 -58 605 -58 Q486 -62 400 -18 Q445 -53 460 -67 Q392 -31 354 6 C288 58 255 43 175 48Z')
        edge(trim, 6, 'M-322 112 Q-18 85 124 -62 M228 71 C306 12 368 47 454 -64 M166 110 L287 73 M168 127 L293 91')
        ripples(base, 155, 4, 20, 10)
        for (const x of [-121, 31, 102, 208, 327, 567, 726]) star(x, 16 - (x % 74), 14)
        break
      case 'ada':
        for (let i = 0; i < 18; i++) {
          c.save()
          c.translate(0, i * 13 - 95)
          edge(i % 4 === 0 ? gleam : ink, i % 4 === 0 ? 4 : 9, 'M-390 32 C-172 188 112 -243 267 -41 S469 -118 604 -60 S781 9 956 -55')
          c.restore()
        }
        break
      case 'bastion':
        bands(-400, 976, 175, 90, -.58, ink)
        bands(-400, 976, 175, 11, -.58, gleam)
        ring(251, 154, 93, base, 20)
        ring(251, 154, 94, trim, 10)
        break
      case 'mariner':
        c.fillStyle = gleam
        c.fillRect(-400, -200, 1500, 440)
        bands(-380, 985, 88, 3, -.2, ink)
        ripples(ink, -155, 12, 7, 3)
        c.setLineDash([13, 11])
        edge(base, 6, 'M-234 79 C-132 -76 32 51 96 -21 S245 115 387 -12 S652 44 834 -65')
        c.setLineDash([])
        for (const x of [96, 387, 834]) {
          ring(x, -21, 30, base)
          star(x, -21, 52, base)
        }
        break
      case 'harrier':
        for (const x of [-180, 172, 526, 848]) {
          for (let i = 0; i < 4; i++) ring(x, -11, 39 + i * 19, ink, 8 - i)
          dot(x, -11, 34, gleam)
          dot(x + 15, -20, 30, base)
        }
        sparks(108, gleam)
        break
      case 'kite':
        c.fillStyle = gleam
        c.fillRect(-385, -270, 1480, 277)
        for (let x = -380; x < 1050; x += 132) {
          path(ink, 'M' + x + ' 17 l91 -110 -11 103Z')
          edge(base, 6, 'M' + (x + 99) + ' -103 l-9 132')
        }
        break
      case 'long':
        // A finned sea serpent with a gilded spine and a pearl eye.
        sparks(225, gleam)
        edge(trim, 76, 'M-386 126 C-163 204 -180 -133 -31 -51 S100 58 251 -19')
        edge(ink, 62, 'M-386 126 C-163 204 -180 -133 -31 -51 S100 58 251 -19')
        edge(gleam, 9, 'M-301 156 C-137 146 -195 -119 -42 -32 S103 78 254 3')
        path(trim, 'M208 -51 L76 -119 235 -81 208 -109 308 -69 426 -48 359 -22 291 -19 339 4 405 2 360 30 255 14 196 34 221 -8 156 -53Z')
        path(base, 'M212 -50 L175 -76 280 -61 402 -45 347 -36 268 -25 335 12 363 12 254 2 220 23 235 -12Z')
        path(gleam, 'M225 -69 L303 -48 253 -43 Z M346 -30 L363 -31 351 -6Z M313 -26 L329 -28 319 -10 Z')
        dot(272, -38, 17, base)
        star(272, -38, 24)
        for (let x = 432; x < 1065; x += 49) star(x, -48 + 29 * Math.sin(x / 66), 16, trim)
        bands(488, 1066, 267, 9, -.68, trim)
        break
      case 'knife':
        edge(ink, 34, 'M58 -42 Q107 68 172 -4 C271 -104 296 46 393 -52 T529 -67')
        edge(gleam, 6, 'M74 -44 Q107 54 170 -9 C270 -114 282 33 395 -58 T529 -71')
        edge(trim, 3, 'M80 19 Q97 77 192 -7 C245 -58 301 37 415 -60')
        for (const x of [136, 174, 211, 260, 317, 370]) star(x, -8 - (x - 112) * .15, x === 211 ? 17 : 8)
        break
    }
  } else {
    drawMetal()
  }

  function drawMetal() {
    switch (skin.weapon) {
      case 'flint':
        bands(-220, 502, 88, 25, -.61, ink)
        edge(gleam, 6, 'M32 -141 L112 -21 88 1 157 65 M194 -118 L129 -22 329 -36')
        star(100, -28, 29)
        break
      case 'fin':
        for (let y = -165; y < 228; y += 39) {
          for (let x = -215 + Math.abs(y % 78); x < 399; x += 78) {
            dot(x, y, 44, base)
            dot(x, y, 39, trim)
            dot(x, y + 3, 37, ink)
          }
        }
        break
      case 'mako':
        c.save()
        c.translate(65, -29)
        for (let i = 0; i < 19; i++) {
          c.rotate(circle / 19)
          path(ink, 'M-4 25 L-23 400 44 400 2 25Z')
          path(trim, 'M0 32 L-4 171 8 94Z')
        }
        dot(0, 0, 62, base)
        ring(0, 0, 56, trim, 7)
        dot(0, 0, 38, gleam)
        star(0, 0, 38, ink)
        c.restore()
        break
      case 'twin':
        for (let x = -105; x < 509; x += 160) {
          edge(ink, 20, 'M' + x + ' -188 l94 158 -106 167')
          edge(gleam, 6, 'M' + x + ' 99 l94 -129 -88 -142')
          ring(x + 94, -30, 12, trim, 7)
        }
        break
      case 'blunder':
        for (const x of [-146, 2, 210, 362, 521, 645]) {
          c.save()
          c.translate(x, -45)
          path(ink, 'M-82 49 Q-19 -55 74 -153 Q18 -82 29 -51 L119 -95 54 -14 31 68 57 10 110 35 44 91 54 121 -76 92Z')
          path(trim, 'M-51 70 L47 -66 -6 38 39 3 7 49 9 81 -12 65Z')
          c.restore()
        }
        sparks(192, gleam)
        break
      case 'wisp':
        bands(-360, 785, 110, 7, .72, ink)
        for (let i = 0; i < 120; i++) {
          c.save()
          c.translate(roll() * 1072 - 352, roll() * 275 - 192)
          c.rotate(-.36)
          c.fillStyle = i % 5 ? ink : gleam
          c.fillRect(0, 0, 7 + roll() * 22, 8)
          c.restore()
        }
        break
      case 'riptide':
        bands(-410, 680, 172, 49, -.37, ink)
        wheel(77, -17, 51, 12)
        wheel(180, 47, 42, 9)
        wheel(338, -12, 46, 11)
        break
      case 'gale':
        for (let x = -484; x < 1024; x += 117) {
          edge(ink, 62, 'M' + x + ' -177 l131 168 -131 168')
          edge(trim, 8, 'M' + (x + 48) + ' -177 l131 168 -131 168')
        }
        edge(gleam, 8, 'M-407 -11 H872')
        break
      case 'trident':
        for (let i = -1; i <= 1; i++) {
          c.save()
          c.translate(0, i * 41 - 7)
          const bolt = 'M-409 106 L-92 6 H47 L152 -42 115 4 336 -31 311 -6 510 -31 469 -9 845 -75'
          edge(ink, 27, bolt)
          edge(trim, 13, bolt)
          edge(gleam, 5, bolt)
          star(116, 0, 19)
          c.restore()
        }
        bands(140, 255, 32, 12, -.22, trim)
        sparks(84, gleam)
        break
      case 'corsair':
        bands(-370, 890, 198, 47, -.47, ink)
        bands(-313, 947, 198, 14, -.47, trim)
        bands(-285, 970, 198, 4, -.47, gleam)
        break
      case 'ada':
        // Nested copper channels and fine hairline cracks run from
        // buttstock to muzzle, crossing the gaps between shroud panels.
        path(glow ? base : '#50304d', 'M-353 201 L80 -170 260 -120 220 -20 298 150 150 261 -33 38Z')
        path(ink, 'M44 25 L246 -92 188 -22 377 -151 263 13 88 54Z')
        path(base, 'M67 21 L188 -25 236 165 203 313 139 67Z')
        const fault = 'M-396 148 L-256 119 -305 88 -49 21 21 3 66 -37 154 -7 228 -42 256 -38 348 -91 392 -32 481 -87 467 -55 659 -126 625 -63 911 -11'
        for (const [color, w] of [[base, 48], [ink, 32], [trim, 17], [gleam, 6]] as const) edge(color, w, fault)
        for (const crack of [
          'M64 -36 L107 -75 77 -126 185 -238', 'M152 -7 L226 119 178 201 237 328',
          'M390 -36 L415 -6 410 67 480 45', 'M462 -64 L531 -46 536 -21 687 -6',
          'M-86 25 L-76 77 -135 128', 'M290 -53 L302 17 377 -59',
        ]) {
          edge(ink, 11, crack)
          edge(gleam, 3, crack)
        }
        sparks(148, trim)
        break
      case 'bastion':
        bands(-403, 1030, 164, 54, 0, ink)
        for (let x = -317; x < 902; x += 82) {
          dot(x, -29, 18, base)
          dot(x, -31, 12, trim)
          dot(x, -34, 6, gleam)
        }
        wheel(251, 154, 85, 16)
        break
      case 'mariner':
        for (let x = -319; x < 980; x += 119) {
          edge(ink, 46, 'M' + x + ' -168 l0 366')
          for (let y = -78; y < 181; y += 59) {
            ring(x, y, 13, trim, 6)
            dot(x, y, 7, gleam)
          }
        }
        break
      case 'harrier':
        bands(-472, 1044, 33, 15, -.8, ink)
        bands(-362, 1145, 233, 38, .61, base)
        bands(-362, 1145, 233, 8, .61, trim)
        break
      case 'kite': {
        const temper = c.createLinearGradient(-66, -35, 391, 93)
        for (const [stop, color] of [[0, base], [.23, '#1c88a0'], [.37, ink], [.55, '#a03c28'], [.72, trim], [.86, gleam], [1, '#582f87']] as const)
          temper.addColorStop(stop, color)
        c.fillStyle = temper
        c.fillRect(-388, -211, 1550, 480)
        for (let y = -243; y < 203; y += 32)
          edge(base, 6, 'M-382 ' + y + ' q180 -30 276 0 t276 0 t276 0 t276 0 t276 0 t276 0')
        break
      }
      case 'long':
        bands(-397, 1227, 193, 48, .1, ink)
        for (let x = -277; x < 1150; x += 193) {
          edge(trim, 8, 'M' + x + ' -98 l61 64 -61 64 -61 -64 Z')
          edge(gleam, 5, 'M' + x + ' -64 l19 31 -19 32 -19 -32 Z')
        }
        break
      case 'knife':
        for (let y = -94; y < 80; y += 19) {
          for (let x = 53; x < 505; x += 23) {
            c.save()
            c.translate(x + (y % 38) / 2, y)
            c.rotate(roll() * .7 - .35)
            c.globalAlpha = .2 + roll() * .65
            path(roll() < .7 ? ink : trim, 'M-10 -3 L4 -9 12 -5 8 6 -1 8 -9 3 Z')
            c.restore()
          }
        }
        edge(base, 15, 'M58 -22 L174 3 189 -24 250 -8 273 -34 345 -32 480 -66')
        edge(trim, 8, 'M58 -22 L174 3 189 -24 250 -8 273 -34 345 -32 480 -66')
        edge(gleam, 3, 'M58 -22 L174 3 189 -24 250 -8 273 -34 345 -32 480 -66')
        star(189, -24, 17)
        break
    }
  }

  if (glow) return
  // Salt flecks or fine abrasion. The seed keeps pattern placement
  // identical for the player, their teammates and the item preview.
  c.globalAlpha = .39
  for (let i = 0; i < 920; i++) {
    c.fillStyle = i % 3 ? base : gleam
    c.fillRect(roll() * 1540 - 390, roll() * 438 - 209, roll() * 12 + 1, roll() * 2 + .5)
  }
}
