import { random } from '../../../shared/world.ts'
import { BREAKWATER, harborSites } from '../../map.ts'
import { circle, fill, label, path, patina, tau, type Pen, type Paint } from './surfaces.ts'

const cream = '#fff1cf', sand = '#edce9e', navy = '#1d4059', jade = '#118991', orange = '#de5934'
const blue = '#206195', deep = '#15426c', white = '#fff9e7', wood = '#99532d'

function arch(c: Pen, x: number, y: number, w: number, h: number, tint: string) {
  c.beginPath()
  c.arc(x, y + w / 2, w / 2, Math.PI, tau)
  c.lineTo(x + w / 2, y + h)
  c.lineTo(x - w / 2, y + h)
  c.closePath()
  c.fillStyle = tint
  c.fill()
}
function diamonds(c: Pen, y: number, color: string) {
  fill(c, color, 0, y, 512, 35)
  for (let i = 0; i < 12; i++) {
    const x = 512 * (i + .5) / 12
    path(c, cream, x - 17, y + 17, x, y + 3, x + 17, y + 17, x, y + 32)
    circle(c, x, y + 17, 5, '#f5ae39')
  }
}
function stucco(c: Pen, tint: string, band = blue) {
  fill(c, tint)
  fill(c, '#bf9466', 0, 445, 512, 67)
  for (let i = 0; i < 7; i++) fill(c, i % 2 ? sand : '#e5c493', i * 82 - 16, 451, 80, 55)
  fill(c, band, 0, 432, 512, 12)
  fill(c, cream, 0, 423, 512, 5)
  diamonds(c, 16, band)
  fill(c, '#bc774678', 0, 51, 512, 6)
}

function gate(c: Pen, tint: string, planks: string) {
  stucco(c, tint, planks)
  arch(c, 256, 72, 336, 448, '#b17b55')
  arch(c, 256, 68, 325, 446, cream)
  for (let j = 1; j < 16; j++) {
    const a = Math.PI * j / 16
    const xy = (r: number, t: number) => [256 + r * Math.cos(t), 231 - r * Math.sin(t)]
    path(c, '#cda574', ...xy(164, a), ...xy(115, a), ...xy(115, a + .016), ...xy(164, a + .016))
  }
  arch(c, 256, 98, 266, 420, navy)
  arch(c, 256, 112, 247, 409, '#31788b')
  for (let j = 0; j <= 8; j++) {
    const a = Math.PI * j / 8
    c.beginPath()
    c.moveTo(256, 234)
    c.lineTo(256 + 122 * Math.cos(a), 234 - 122 * Math.sin(a))
    c.strokeStyle = '#e1b971'
    c.lineWidth = 5
    c.stroke()
  }
  circle(c, 256, 234, 43, cream)
  circle(c, 256, 234, 32, '#fab737')
  fill(c, navy, 121, 230, 270, 291)
  for (let i = 0; i < 12; i++) {
    const x = 132 + i * 20.8
    fill(c, planks, x, 247, 19, 264)
    fill(c, '#f7f6e730', x, 247, 2, 264)
  }
  for (const x of [131, 259]) for (const y of [254, 465]) {
    fill(c, navy, x, y, 122, 20)
    fill(c, '#f3db9e88', x, y, 122, 3)
    for (const dx of [10, 112]) circle(c, x + dx, y + 11, 4, '#fcd58e')
  }
  for (const s of [-1, 1]) {
    const x = 256 + s * 25
    circle(c, x, 352, 16, navy)
    circle(c, x, 352, 11, '#ec9741')
    circle(c, x, 352, 6, navy)
    circle(c, x, 343, 4, '#ffe184')
    fill(c, sand, 238 + 146 * s, 226, 36, 23)
    fill(c, cream, 233 + 146 * s, 221, 46, 12)
  }
}

function shutters(c: Pen, tint: string, paint: string) {
  stucco(c, tint, paint)
  fill(c, '#8b4a3e44', 133, 118, 256, 245)
  fill(c, cream, 136, 105, 240, 237)
  fill(c, navy, 150, 118, 212, 211)
  for (const x of [159, 261]) for (const y of [127, 227]) {
    fill(c, '#377789', x, y, 92, 92)
    path(c, '#8ddbe343', x, y, x + 86, y, x, y + 83)
  }
  for (const x of [30, 375]) {
    fill(c, navy, x, 112, 107, 222)
    fill(c, paint, x + 5, 118, 97, 210)
    for (let i = 0; i < 12; i++) {
      fill(c, '#05193f60', x + 13, 132 + i * 15, 81, 7)
      fill(c, '#dcf5ee80', x + 13, 132 + i * 15, 81, 2)
    }
    for (const y of [140, 296]) fill(c, navy, x, y, 17, 21)
  }
  fill(c, '#9a593d88', 104, 340, 304, 30)
  fill(c, cream, 104, 330, 304, 18)
}
function storefront(c: Pen, fruit: boolean) {
  const tint = fruit ? orange : jade
  stucco(c, fruit ? '#ffce80' : '#fbeacf', tint)
  fill(c, '#743f32', 49, 142, 414, 320)
  fill(c, '#372d35', 66, 151, 380, 252)
  // Baskets of citrus and glazed ceramic bottles behind the counter.
  const r = random(fruit ? 541 : 1337)
  for (const y of [253, 344]) {
    for (let i = 0; i < 4; i++) {
      const x = 75 + 92 * i
      if (fruit) {
        for (let j = 0; j < 20; j++) {
          const a = x + r() * 70 + 9, b = y - 18 - r() * 32
          circle(c, a, b, 10, ['#fc8828', '#efb638', '#9bc545', '#d94824'][i])
          circle(c, a - 3, b - 3, 3, '#ffeda586')
        }
        fill(c, '#b86c38', x, y - 24, 86, 24)
        fill(c, '#eaa45e', x, y - 22, 86, 5)
      } else {
        for (let j = 0; j < 3; j++) {
          const u = x + 15 + j * 29, h = r() * 18 + 30
          const color = [cream, '#2989ae', '#d37644', '#72bead'][(i + j) % 4]
          fill(c, color, u - 4, y - h - 13, 8, 20)
          fill(c, color, u - 11, y - h, 22, h)
          fill(c, '#fff4c1a6', u - 8, y - h + 5, 4, h - 11)
        }
      }
    }
    fill(c, wood, 64, y, 384, 14)
    fill(c, '#eab179', 64, y, 384, 4)
  }
  fill(c, tint, 55, 364, 401, 95)
  diamonds(c, 389, tint)
  fill(c, '#ffe1b0', 39, 346, 434, 17)
  fill(c, '#5b31295e', 40, 363, 432, 10)
  fill(c, '#6c332f', 47, 64, 418, 77)
  fill(c, tint, 51, 57, 410, 74)
  label(c, fruit ? 'CITRUS' : 'BAZAAR', 256, 98, 63, white, 320)
  for (const x of [77, 435]) circle(c, x, 95, 8, '#ffd36e')
}

function kiosk(c: Pen, cafe: boolean) {
  const paint = cafe ? '#116668' : '#af4435'
  stucco(c, cafe ? '#fff0d2' : '#ffd28e', paint)
  fill(c, '#773f33', 40, 104, 432, 320)
  fill(c, paint, 46, 110, 420, 308)
  for (const x of [75, 437]) circle(c, x, 152, 8, '#ffc44f')
  label(c, cafe ? 'CAFÉ' : 'SPICE', 256, 158, 69, white, 292)
  fill(c, wood, 50, 196, 412, 160)
  fill(c, '#443035', 63, 206, 386, 139)
  if (cafe) {
    // Brass coffee urn and a rack of enamel cups.
    fill(c, '#c37334', 105, 250, 84, 75)
    fill(c, '#edaa4e', 120, 250, 20, 75)
    fill(c, '#f5c059', 100, 248, 94, 8)
    path(c, '#bd5d2b', 98, 248, 135, 228, 158, 228, 197, 248)
    circle(c, 147, 224, 7, '#ffd367')
    fill(c, '#ffcb79', 93, 324, 108, 15)
    fill(c, '#ffcb79', 185, 298, 32, 9)
    for (const y of [247, 318]) {
      for (let i = 0; i < 4; i++) {
        const x = 250 + i * 46
        circle(c, x + 27, y + 7, 10, cream)
        circle(c, x + 27, y + 7, 5, navy)
        fill(c, white, x, y, 25, 21)
        fill(c, jade, x, y + 2, 25, 4)
      }
      fill(c, sand, 238, y + 22, 198, 8)
    }
  } else {
    for (let i = 0; i < 5; i++) {
      const x = 109 + i * 74
      path(c, ['#cf421d', '#fcab28', '#eb7f20', '#9da946', '#be4e32'][i],
        x - 35, 306, x + 4, i % 2 ? 232 : 256, x + 35, 306)
      fill(c, '#d69452', x - 34, 305, 69, 34)
      fill(c, '#ffe3a2', x - 35, 305, 70, 9)
      fill(c, '#824a33', x - 11, 319, 22, 11)
    }
  }
  diamonds(c, 372, paint)
}

function fishmonger(c: Pen) {
  stucco(c, '#ffe3b3', blue)
  arch(c, 256, 67, 425, 391, '#985431')
  fill(c, deep, 40, 126, 432, 334)
  fill(c, '#183849', 65, 152, 382, 222)
  for (let i = 0; i < 5; i++) {
    c.save()
    c.translate(116 + 70 * i, 225 + (i % 3) * 17)
    fill(c, '#deaa75', -2, -116, 4, 113)
    c.rotate(i % 2 ? -.17 : .13)
    path(c, '#9edbdf', 0, 0, -22, -19, -17, 17, 0, 11, 17, 17, 22, -19)
    path(c, '#70bfcc', 0, 5, -21, 42, -24, 72, -14, 95, 0, 106, 17, 94, 25, 65, 19, 39)
    path(c, '#fff7db', 0, 6, 1, 67, -4, 89, 0, 106, 17, 94, 25, 65, 19, 39)
    circle(c, 9, 81, 5, deep)
    c.restore()
  }
  fill(c, '#f1bd73', 37, 359, 438, 23)
  fill(c, blue, 42, 388, 428, 54)
  diamonds(c, 396, blue)
  fill(c, cream, 47, 58, 418, 82)
  fill(c, blue, 51, 62, 410, 74)
  label(c, 'FISH  MARKET', 256, 104, 51, white, 375)
}

function emblem(c: Pen, title: string, tint: string) {
  stucco(c, '#fae5b9', tint)
  circle(c, 256, 202, 132, tint)
  circle(c, 256, 202, 121, cream)
  circle(c, 256, 202, 114, tint)
  if (title === 'TIDE' || title === 'EMBER') {
    circle(c, 256, 144, 28, cream)
    circle(c, 256, 144, 13, tint)
    fill(c, cream, 245, 164, 22, 112)
    fill(c, cream, 201, 184, 110, 16)
    path(c, cream, 167, 215, 215, 234, 198, 239, 256, 265, 314, 239, 297, 234,
      345, 215, 335, 263, 324, 252, 256, 294, 188, 252, 177, 263)
  } else {
    circle(c, 305, 154, 29, '#ffb531')
    path(c, white, 173, 222, 247, 115, 247, 222)
    path(c, white, 259, 222, 259, 145, 305, 222)
    path(c, cream, 166, 233, 342, 233, 315, 265, 194, 265)
    for (let i = 0; i < 5; i++) circle(c, 202 + 27 * i, 273, 14, tint)
  }
  label(c, title, 256, 383, 66, tint, 433)
}
function stone(c: Pen) {
  fill(c, '#cdaa82')
  for (let j = 0; j < 6; j++) for (let i = -1; i < 4; i++) {
    const x = i * 128 + (j % 2 ? 64 : 0), y = j * 86
    fill(c, ['#f0d6ad', '#efd3a7', '#f8dfbd', '#e8c596'][(j * 3 + i + 1) % 4], x + 1, y, 125, 83)
    fill(c, '#fff4d797', x + 1, y, 125, 4)
  }
}
function crate(c: Pen, striped: boolean) {
  fill(c, '#673a2b')
  for (let i = 0; i < 7; i++) {
    const x = 72 * i + 5
    fill(c, ['#c77d42', '#d39051', '#d89d60'][i % 3], x, 0, 69, 512)
    fill(c, '#f5bf81', x + 1, 0, 4, 512)
    for (let j = 0; j < 7; j++) fill(c, '#65231127', x + 6 + j * 7, (j + i) % 4 * 83, 2, 160)
  }
  if (!striped) {
    for (let i = 0; i < 2; i++) {
      path(c, '#63351d90', 15, 18, 76, 18, 495, 443, 495, 496, 442, 496, 15, 68)
      path(c, '#e7a961', 15, 18, 76, 18, 495, 436, 495, 496, 15, 35)
      c.translate(512, 0)
      c.scale(-1, 1)
    }
  }
  for (const x of [40, 435]) {
    fill(c, striped ? jade : '#744333', x, 0, 36, 512)
    fill(c, '#fff8cd47', x + 4, 0, 4, 512)
    for (const y of [38, 473]) circle(c, x + 19, y, 8, sand)
  }
  for (const y of [6, 466]) fill(c, '#83412d', 0, y, 512, 40)
  fill(c, cream, 169, 175, 174, 150)
  label(c, striped ? 'FRESH' : 'GW', 256, 233, 67, navy, 145)
  label(c, 'PORT  ·  07', 256, 289, 26, navy, 140)
}
function mosaic(c: Pen) {
  fill(c, deep)
  for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++)
    fill(c, (j + i) % 3 ? '#168f9f' : '#1d8098', i * 21.4, j * 21.4, 20, 20)
  circle(c, 256, 256, 223, cream)
  circle(c, 256, 256, 215, blue)
  circle(c, 256, 256, 190, cream)
  c.translate(256, 256)
  for (let i = 0; i < 16; i++) {
    c.rotate(tau / 16)
    circle(c, 0, -202, 5, '#ffc64c')
    const r = i % 2 ? 113 : i % 4 ? 145 : 186
    path(c, i % 2 ? jade : blue, 0, 0, -30, -53, 0, -r)
    path(c, i % 2 ? '#53babc' : '#ef803b', 0, 0, 30, -53, 0, -r)
  }
  circle(c, 0, 0, 44, cream)
  circle(c, 0, 0, 34, '#f3ac36')
}

export function harborTiles() {
  const r = random(563)
  const tiles: Record<string, Paint> = {
    limestone: stone, sea: c => gate(c, cream, blue), spice: c => gate(c, '#ffc385', orange),
    green: c => gate(c, '#fff3d8', jade),
    villa: c => shutters(c, cream, blue), peach: c => shutters(c, '#ffb27b', jade),
    yellow: c => shutters(c, '#ffdb85', '#147898'),
    citrus: c => storefront(c, true), bazaar: c => storefront(c, false),
    tide: c => emblem(c, 'TIDE', jade), ember: c => emblem(c, 'EMBER', orange),
    harbor: c => emblem(c, 'QUAY', blue), center: c => emblem(c, 'MID', jade),
    fish: fishmonger, cafe: c => kiosk(c, true), spices: c => kiosk(c, false),
    crate: c => crate(c, false), fresh: c => crate(c, true), mosaic,
    azulejo: c => {
      stone(c)
      diamonds(c, 52, blue)
      diamonds(c, 407, blue)
      fill(c, jade, 0, 102, 512, 293)
      for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) {
        const x = i * 85 + 43, y = j * 96 + 152
        path(c, cream, x - 39, y, x, y - 43, x + 39, y, x, y + 43)
        circle(c, x, y, 21, blue)
        circle(c, x, y, 11, '#ffba35')
      }
    },
    boards: c => {
      fill(c, '#784c39')
      for (let i = 0; i < 9; i++) {
        const y = i * 57
        fill(c, ['#c17b45', '#d2945a', '#d19b61'][i % 3], 0, y, 512, 54)
        fill(c, '#f4c584', 0, y + 2, 512, 3)
        for (const x of [29, 483]) circle(c, x, y + 27, 4, '#81573e')
        for (let k = 0; k < 7; k++) fill(c, '#69281620', r() * 380, y + r() * 50, r() * 250, 1.5)
      }
    },
    clay: c => {
      fill(c, '#893925')
      for (let j = 0; j < 9; j++) for (let i = 0; i < 11; i++) {
        const x = i * 47, y = j * 57
        fill(c, r() > .5 ? '#e57245' : '#ce5632', x, y, 44, 55)
        fill(c, '#f99659', x + 7, y, 12, 55)
        fill(c, '#a94430', x + 33, y, 10, 55)
      }
    },
  }
  return Object.fromEntries(Object.entries(tiles).map(([name, paint]) => [name, (c: Pen) => {
    c.save()
    paint(c)
    c.restore()
    patina(c, r)
  }]))
}

export function paving(c: Pen, defusal = false) {
  const r = random(5704)
  fill(c, '#b3977b', -18, -24, 36, 48)
  for (let j = 0; j < 60; j++) {
    const z = j * .8 - 24
    for (let i = -1; i < 30; i++) {
      const x = i * 1.2 - 18 + (j % 2 ? .6 : 0)
      fill(c, ['#ead7b4', '#e4cfac', '#f2dfb9', '#e6cfad', '#e4c69d'][Math.floor(r() * 5)], x, z, 1.18, .782)
      fill(c, '#fff2d0a1', x, z, 1.18, .027)
      fill(c, '#ab815348', x + 1.15, z, .03, .782)
      if (r() < .13) path(c, '#ac86685c', x, z + .57, x + .23, z + .42, x + .33, z + .46,
        x + .46, z + .78, x + .31, z + .49, x + .23, z + .45, x, z + .62)
    }
  }
  // Inlaid ceramic edging follows both long lanes. Colour reverses at mid.
  for (const side of [0, 1]) {
    c.save()
    c.rotate(Math.PI * side)
    const accent = side ? orange : jade
    for (const x of [-9.3, 9.3]) {
      for (const u of [x - 1.05, x + 1.05]) {
        fill(c, '#ad7957', u - .16, 0, .32, 18.2)
        for (let j = 0; j < 60; j++) {
          const z = j * .3
          fill(c, j % 3 ? cream : accent, u - .142, z, .285, .281)
          if (j % 3 === 0) path(c, cream, u - .105, z + .14, u, z + .03, u + .105, z + .14, u, z + .245)
        }
      }
      for (let j = 0; j < 90; j++) {
        const z = r() * 18.1, u = x - .84 + r() * 1.68
        fill(c, '#86481918', u, z, .04, r() * .4)
      }
    }
    fill(c, accent, -18, 18, 36, .14)
    fill(c, accent, -18, 18.31, 36, .04)
    for (let j = 0; j < 3; j++) {
      const z = 17.4 - .53 * j
      path(c, j === 1 ? '#e9a02d' : accent, -.54, z, 0, z - .34, .54, z, .54, z + .18, 0, z - .16, -.54, z + .18)
    }
    for (let j = 0; j < 5; j++) {
      const x = (j - 2) * 1.55
      circle(c, x, 20.6, .55, accent)
      circle(c, x, 20.6, .49, '#efdeb9')
      circle(c, x, 20.6, .31, '#ce9963')
      circle(c, x, 20.6, .24, cream)
    }
    label(c, defusal ? side ? 'T' : 'CT' : side ? 'EMBER' : 'TIDE', 0, 22.61, 1.55, accent, 7.5)
    c.restore()
  }
  circle(c, 0, 0, 3.74, '#c28b5d')
  circle(c, 0, 0, 3.68, blue)
  circle(c, 0, 0, 3.26, white)
  circle(c, 0, 0, 3.18, '#eab36f')
  circle(c, 0, 0, 3.06, '#ecd6ab')
  c.save()
  for (let i = 0; i < 48; i++) {
    c.rotate(tau / 48)
    const y = i % 6 ? 2.77 : 2.1
    path(c, cream, -.19, 3.48, 0, 3.3, .19, 3.48, 0, 3.64)
    if (i % 2 === 0) path(c, i % 6 ? '#d39654' : '#aaa063', 0, 3, -.11, y, .11, y)
  }
  c.restore()
  if (defusal) for (const { x, z, w, d, id } of harborSites) {
    c.save()
    c.translate(x, z)
    const ink = id === 'A' ? '#b84929' : '#126783'
    fill(c, ink + 'bb', -w / 2, -d / 2, w, d)
    c.strokeStyle = cream
    c.lineWidth = .105
    c.setLineDash([.32, .14])
    c.strokeRect(-w / 2 + .1, -d / 2 + .1, w - .2, d - .2)
    circle(c, 0, 0, 1.21, cream)
    circle(c, 0, 0, 1.1, ink)
    c.rotate(Math.PI)
    label(c, id, 0, .07, 1.91, white)
    c.restore()
  }
  for (let i = 0; i < 11500; i++)
    fill(c, i % 2 ? '#92523222' : '#fff9e83a', r() * 36 - 18, r() * 48 - 24, .018 + r() * .13, .01 + r() * .045)
  // A drift of petals against the bases of the planters.
  for (const b of BREAKWATER.solids) {
    if (b.style !== 'planter' || b.base) continue
    for (let j = 0; j < 68; j++) {
      const x = b.x + (r() - .5) * (b.w + 2.4), z = b.z + (r() - .5) * (b.d + 2.4)
      fill(c, ['#ef6a858e', '#dc305498', '#6b902a99'][j % 3], x, z, .082, .043)
    }
  }
}
