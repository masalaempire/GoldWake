import { random } from '../../../shared/world.ts'
import { FOUNDRY } from '../../map.ts'
import { circle, fill, label, path, patina, tau, type Paint, type Pen } from './surfaces.ts'

const paper = '#fff0ce', safety = '#ffbb3d', rust = '#d44923', pond = '#007994'
const iron = '#243448', shadow = '#17212e', edge = '#9cacae'
const accent = (west: boolean) => west ? rust : pond

function stripe(c: Pen, y: number, h: number, color = safety) {
  fill(c, iron, 0, y, 512, h)
  for (let i = -50; i < 553; i += 56)
    path(c, color, i, y, i + 26, y, i + 5, y + h, i - 21, y + h)
}
function rivet(c: Pen, x: number, y: number, s = 4) {
  circle(c, x, y + 2, s + 1, '#132234bf')
  circle(c, x, y, s, '#b4bbb8')
  circle(c, x - 1, y - 1.5, s * .58, '#e6e2c9')
}
function steel(c: Pen, tint: string, n = 14) {
  fill(c, tint)
  const w = 512 / n
  for (let i = 0; i < n; i++) {
    const x = i * w
    fill(c, '#1d203027', x, 0, w * .38, 512)
    fill(c, '#15132547', x, 0, w * .11, 512)
    fill(c, '#fff8e04d', x + w * .38, 0, w * .102, 512)
    for (const y of [39, 476]) rivet(c, x + w * .72, y, 2.25)
  }
}
function bricks(c: Pen) {
  fill(c, '#91574a')
  const r = random(4511)
  for (let i = 0; i < 25; i++) for (let j = -1; j < 9; j++) {
    const x = j * 65 + (i % 2 ? 32 : 0), y = i * 21
    fill(c, ['#b76446', '#c07256', '#c17b5b', '#d08c65'][Math.floor(r() * 4)], x, y, 63, 19)
    fill(c, '#ffc19b62', x, y, 63, 1.8)
  }
}
function plinth(c: Pen, color: string) {
  fill(c, '#84878b', 0, 362, 512, 150)
  fill(c, color, 0, 362, 512, 34)
  fill(c, paper, 0, 405, 512, 7)
  fill(c, '#434955', 0, 478, 512, 34)
  for (let i = 0; i < 512; i += 128) {
    fill(c, '#4544527d', i, 414, 3, 64)
    fill(c, '#f5ebd679', i + 3, 414, 2, 64)
    for (const dx of [12, 117]) circle(c, i + dx, 424, 3.2, '#49444b8a')
  }
}
function windows(c: Pen, west: boolean) {
  if (west) bricks(c)
  else steel(c, '#8cabb5')
  plinth(c, accent(west))
  fill(c, '#2b192f5c', 32, 55, 448, 244)
  fill(c, edge, 38, 45, 436, 237)
  fill(c, shadow, 43, 50, 426, 227)
  for (let i = 0; i < 7; i++) for (let j = 0; j < 3; j++) {
    const x = 51 + i * 60, y = 57 + 72 * j
    const bright = (5 * i + 2 * j) % 6 <= 1
    const color = west ? bright ? '#ffd982' : '#e28a57' : bright ? '#b4f7f4' : '#4f869a'
    fill(c, color, x, y, 51, 65)
    path(c, '#30364e35', x, y, x + 51, y, x + 51, y + 65)
    fill(c, '#17212e58', x, y, 51, 7)
  }
  fill(c, iron, 27, 273, 458, 14)
}
function garage(c: Pen, west: boolean) {
  const tint = accent(west)
  if (west) bricks(c)
  else steel(c, '#93acb3')
  plinth(c, tint)
  fill(c, '#343340', 59, 91, 394, 421)
  for (let i = 0; i < 18; i++) {
    const y = 127 + i * 21
    fill(c, i < 2 ? tint : '#777f88', 82, y, 348, 18)
    fill(c, '#bcc7c889', 82, y, 348, 4)
  }
  for (const x of [65, 431]) {
    fill(c, '#c7bab0', x, 100, 16, 412)
    fill(c, '#d39a39', x, 356, 16, 156)
    for (const y of [361, 404, 447]) fill(c, shadow, x, y, 16, 21)
  }
  fill(c, iron, 48, 57, 416, 68)
  fill(c, tint, 54, 62, 404, 53)
  label(c, west ? 'CASTING   /   04' : 'PUMPS   /   09', 256, 92, 38, paper, 367)
  fill(c, shadow, 108, 216, 296, 55)
  for (let i = 0; i < 4; i++) fill(c, west ? '#ffb86a' : '#7cd0d8', 115 + 72 * i, 223, 66, 40)
  fill(c, '#2c2d37', 451, 329, 33, 70)
  circle(c, 467, 348, 8, '#91e683')
  circle(c, 467, 377, 8, '#ef7941')
  label(c, 'KEEP  CLEAR', 256, 434, 31, paper, 290)
}
function millLogo(c: Pen, x: number, y: number, w: number, tint: string) {
  c.save()
  c.translate(x, y)
  c.scale(w / 120, w / 120)
  for (let i = 0; i < 3; i++) {
    path(c, tint, -50, -36, -11, -60, 42, -31, 25, -19, -11, -38, -50, -14)
    c.rotate(tau / 3)
  }
  circle(c, 0, 0, 13.5, tint)
  c.restore()
}
function destination(c: Pen, west: boolean) {
  fill(c, accent(west))
  fill(c, '#141c3459', 0, 411, 512, 101)
  stripe(c, 10, 27)
  label(c, west ? 'A' : 'B', 256, 254, 438, paper, 380)
  label(c, west ? 'FURNACE' : 'COOLING', 256, 459, 62, paper, 426)
  for (const x of [26, 486]) for (const y of [57, 388, 456]) rivet(c, x, y, 6)
}
function directions(c: Pen, forward: boolean) {
  // The two spawn gates face in opposite directions. Arrows are painted in
  // the local coordinates of the face, so west stays on the furnace side.
  fill(c, shadow)
  for (const left of [true, false]) {
    const west = left === forward
    const x = left ? 11 : 259
    fill(c, accent(west), x, 30, 242, 452)
    label(c, west ? 'A' : 'B', left ? 177 : 335, 289, 413, paper, 109)
    c.save()
    c.translate(left ? 66 : 446, 257)
    if (!left) c.scale(-1, 1)
    path(c, paper, -42, 0, 5, -145, 5, -63, 39, -63, 39, 63, 5, 63, 5, 145)
    c.restore()
  }
}
function container(c: Pen, west: boolean) {
  const tint = west ? '#c3542c' : '#197792'
  steel(c, tint, 11)
  for (const x of [5, 475]) {
    fill(c, '#0f243e66', x, 0, 32, 512)
    for (const y of [28, 478]) rivet(c, x + 15, y, 6)
  }
  fill(c, '#fff5dc', 58, 86, 282, 102)
  millLogo(c, 108, 137, 75, tint)
  label(c, 'G W  /  7', 239, 142, 45, shadow, 170)
  fill(c, shadow, 382, 73, 73, 118)
  for (let i = 0; i < 3; i++) label(c, ['CAU', '44G', '097'][i], 418, 102 + i * 31, 20, paper, 57)
  path(c, safety, 339, 382, 381, 334, 423, 382, 381, 430)
  label(c, '!', 381, 389, 53, iron)
  for (const y of [13, 478]) fill(c, '#2331456b', 0, y, 512, 22)
}
function doors(c: Pen) {
  fill(c, '#374556')
  for (const x of [21, 266]) {
    fill(c, '#5f7683', x, 22, 226, 468)
    for (let j = 0; j < 5; j++) {
      fill(c, '#455867', x + 9, j * 87 + 49, 208, 40)
      fill(c, '#9da6a9', x + 9, j * 87 + 86, 208, 6)
    }
    for (const dx of [46, 162]) {
      fill(c, shadow, x + dx, 21, 16, 469)
      fill(c, edge, x + dx + 2, 21, 9, 469)
      for (const y of [70, 232, 363, 425]) fill(c, '#bdc4bf', x + dx - 8, y, 29, 19)
      fill(c, '#d4d5c8', x + dx - 27, 373, 56, 11)
    }
  }
  fill(c, safety, 74, 179, 98, 105)
  label(c, '07', 124, 238, 67, shadow, 89)
}
function fan(c: Pen) {
  fill(c, '#657685')
  for (const x of [34, 478]) for (const y of [34, 478]) rivet(c, x, y, 11)
  circle(c, 256, 256, 236, iron)
  circle(c, 256, 256, 221, edge)
  circle(c, 256, 256, 213, shadow)
  c.save()
  c.translate(256, 256)
  for (let j = 0; j < 9; j++) {
    c.rotate(tau / 9)
    path(c, '#627580', 0, 0, -48, -139, -18, -201, 67, -180, 35, -104)
    path(c, '#8ca0a8', 0, 0, -18, -201, 67, -180, 35, -104)
  }
  for (let i = 66; i <= 200; i += 25) {
    c.beginPath()
    c.arc(0, 0, i, 0, tau)
    c.lineWidth = 5
    c.strokeStyle = '#1f2e3d'
    c.stroke()
  }
  circle(c, 0, 0, 57, '#303d51')
  circle(c, 0, 0, 43, safety)
  circle(c, 0, 0, 26, iron)
  c.restore()
}

function ventilation(c: Pen) {
  fill(c, '#475762')
  for (const y of [30, 274]) {
    fill(c, shadow, 24, y, 464, 209)
    for (let j = 0; j < 8; j++) {
      fill(c, '#718592', 39, y + 10 + j * 23, 433, 16)
      fill(c, '#b2bab6', 39, y + 10 + j * 23, 433, 3)
    }
    fill(c, iron, 249, y, 14, 209)
  }
}
function foundryMark(c: Pen) {
  steel(c, '#61707d')
  millLogo(c, 256, 198, 257, safety)
  label(c, 'FOUNDRY', 256, 391, 76, paper, 447)
  stripe(c, 448, 30)
}

export function millTiles(defusal: boolean) {
  const r = random(2737)
  const tiles: Record<string, Paint> = {
    garageA: c => garage(c, true), garageB: c => garage(c, false),
    glassA: c => windows(c, true), glassB: c => windows(c, false),
    siteA: c => destination(c, true), siteB: c => destination(c, false),
    toSites: c => directions(c, true), fromSites: c => directions(c, false),
    mill: foundryMark, doors, fan, grille: ventilation,
    boxA: c => container(c, true), boxB: c => container(c, false),
    brick: c => { bricks(c); plinth(c, rust) },
    steel: c => { steel(c, '#a9babe'); plinth(c, pond) },
    cement: c => {
      fill(c, '#a4a398')
      for (let i = 0; i < 5; i++) {
        const x = i * 127
        fill(c, '#737579', x, 0, 3, 512)
        for (const y of [73, 441]) circle(c, x + 64, y, 6, '#777571')
      }
      stripe(c, 110, 186)
    },
    roof: c => steel(c, '#5c7280', 11),
    deck: c => {
      fill(c, '#7c8d96')
      for (let i = 0; i <= 512; i += 32) for (let j = 0; j <= 512; j += 32) {
        path(c, '#444e5c', i, j, i + 12, j - 9, i + 18, j - 6, i + 6, j + 5)
        path(c, '#bebaaa', i + 14, j + 11, i + 19, j + 7, i + 30, j + 19, i + 25, j + 22)
      }
      for (const y of [16, 493]) for (const x of [16, 493]) rivet(c, x, y, 6)
    },
    service: c => {
      fill(c, '#a4a9aa')
      plinth(c, '#49556b')
      fill(c, shadow, 113, 105, 286, 407)
      fill(c, '#4a6879', 123, 118, 266, 392)
      fill(c, shadow, 160, 159, 192, 99)
      for (let j = 0; j < 4; j++) fill(c, '#91c8d1', 166 + 46 * j, 164, 41, 87)
      fill(c, shadow, 136, 344, 65, 13)
      label(c, 'CREW  ONLY', 256, 298, 23, paper, 213)
    },
    kiln: c => {
      bricks(c)
      fill(c, shadow, 43, 74, 426, 362)
      fill(c, '#a2492a', 59, 94, 394, 326)
      const g = c.createLinearGradient(0, 125, 0, 413)
      g.addColorStop(0, '#611e24')
      g.addColorStop(.61, '#fc4912')
      g.addColorStop(.95, '#ffc641')
      g.addColorStop(1, '#ffed9a')
      c.fillStyle = g
      c.fillRect(72, 115, 368, 290)
      for (let j = 0; j < 39; j++) {
        const x = 78 + j * 9.2, h = r() * 138
        path(c, j % 2 ? '#ffab2fc0' : '#fff48696', x, 404, x - 5, 382 - h * .43, x + 7,
          363 - h * .65, x + 3, 357 - h, x + 15, 374 - h * .55, x + 13, 373, x + 9, 403)
      }
      for (let i = 0; i < 62; i++) {
        const x = 77 + r() * 340, y = 146 + r() * 238
        path(c, '#ffe59085', x, y, x + 6, y + 16, x - 2, y + 24)
      }
      for (let x = 80; x <= 434; x += 30) fill(c, '#401c20', x, 115, 9, 290)
      stripe(c, 437, 33)
    },
    signal: c => {
      steel(c, '#8a9297')
      fill(c, '#55616a', 0, 156, 512, 279)
      fill(c, iron, 16, 167, 480, 248)
      for (let i = 0; i < 3; i++) {
        const x = 26 + i * 157
        fill(c, '#717f85', x, 175, 146, 231)
        fill(c, '#43505f', x + 13, 207, 121, 29)
        for (let j = 0; j < 4; j++) fill(c, '#384759', x + 13, 354 + j * 9, 121, 5)
        for (const dx of [23, 37, 51]) circle(c, x + dx, 220, 5, dx === 23 ? safety : '#6adaa0')
      }
      stripe(c, 433, 30)
    },
    railcar: c => {
      steel(c, '#c97b34', 16)
      fill(c, '#772e24', 0, 323, 512, 74)
      fill(c, '#fff2cf', 0, 312, 512, 12)
      fill(c, shadow, 0, 402, 512, 110)
      for (const x of [48, 127, 385, 464]) {
        circle(c, x, 459, 39, '#595665')
        circle(c, x, 459, 29, iron)
        circle(c, x, 459, 11, edge)
      }
      fill(c, '#70462f', 66, 92, 380, 166)
      label(c, 'FREIGHT  27', 256, 182, 77, paper, 350)
      for (const x of [74, 436]) for (const y of [104, 247]) rivet(c, x, y)
    },
    ct: c => { steel(c, '#546674'); label(c, defusal ? 'CT' : 'TIDE', 256, 278, 267, paper); stripe(c, 406, 34, '#52d5df') },
    t: c => { steel(c, '#546674'); label(c, defusal ? 'T' : 'EMBER', 256, 278, 267, paper); stripe(c, 406, 34, '#fa7c40') },
  }
  return Object.fromEntries(Object.entries(tiles).map(([name, paint]) => [name, (c: Pen) => {
    paint(c)
    // Chips along the top seam, with scattered streaks from the rivets.
    for (let i = 0; i < 21; i++) {
      const x = r() * 512, h = r() * 82
      path(c, '#62272030', x, 0, x + r() * 7, h, x + r() * 16, 0)
      fill(c, '#cc723334', x, r() * 500, 2, r() * 28)
    }
    patina(c, r, 1500)
  }]))
}

// The tracks, runoff trenches and paint are flush with the collision plane.
function tracks(c: Pen, x: number, z: number, length: number) {
  fill(c, '#63636a', x - 1.57, z, 3.14, length)
  for (let t = z; t < z + length; t += .72) {
    fill(c, '#433c41', x - 1.45, t, 2.9, .32)
    fill(c, '#786056', x - 1.45, t, 2.9, .24)
    for (const u of [-1, 1]) fill(c, iron, x + u * .97 - .16, t, .32, .22)
  }
  for (const u of [-1, 1]) {
    fill(c, shadow, x + u * .97 - .09, z, .22, length)
    fill(c, '#bdc2b9', x + u * .97 - .08, z, .134, length)
    fill(c, '#4e4e55', x + u * 1.62 - .09, z, .18, length)
    fill(c, '#c7bbaa', x + u * 1.62 - .09, z, .04, length)
  }
}

export function apron(c: Pen, defusal: boolean) {
  const r = random(42126)
  fill(c, '#727178', -36, -43, 72, 86)
  for (let i = 0; i < 24; i++) for (let j = 0; j < 28; j++) {
    const x = 3 * i - 36, z = j * 86 / 28 - 43
    fill(c, ['#a4a3a1', '#adaba4', '#a6a6a0', '#b3ada4'][Math.floor(r() * 4)], x, z, 2.961, 3.03)
    fill(c, '#e7d7bd87', x, z, 2.94, .049)
    if (r() < .32) path(c, '#6154577a', x, z + 1.61, x + .51, z + .78, x + .92, z + .86,
      x + 1.51, z, x + .98, z + .94, x + .54, z + .82)
  }
  for (const side of [-1, 1]) {
    const x = side * 24.5
    fill(c, '#54566748', x - 5.1, -13, 10.2, 49)
    for (const tx of [-2.2, 2.2]) {
      fill(c, '#372d3c22', x + tx, -9, .54, 43)
      fill(c, '#372d3c22', x + tx + .81, -8, .33, 42)
    }
    for (let z = -10; z < 36; z += 1.4) {
      fill(c, '#e5d7b489', x, z, .19, .85)
      fill(c, '#ffe29eb5', side * 19.25, z, .14, 1.34)
    }
    if (defusal) for (const z of [36, 15.2, .3]) {
      const u = side * (z === 36 ? 17 : 23.2)
      circle(c, u, z, 1.4, side < 0 ? '#ab4621cd' : '#03778bc9')
      label(c, side < 0 ? 'A' : 'B', u, z + .12, 2.25, paper)
      path(c, paper, u - 1.36, z - 1.96, u, z - 2.78, u + 1.36, z - 1.96, u + 1.36, z - 1.55,
        u, z - 2.31, u - 1.36, z - 1.55)
    }
    for (const z of [-38.1, -4.8, 24]) {
      const x0 = side * 12
      fill(c, '#4a4b57', x0 - 6, z, 12, .53)
      for (let x = x0 - 5.95; x <= x0 + 5.96; x += .17) fill(c, edge, x, z, .084, .53)
    }
    c.save()
    c.rotate(side > 0 ? 0 : Math.PI)
    fill(c, side > 0 ? rust : pond, -14, 35.3, 28, .2)
    for (let i = -14; i < 14; i += .66) fill(c, paper, i, 35.72, .42, .1)
    label(c, side > 0 ? (defusal ? 'T' : 'EMBER') + '   /   DISPATCH' : (defusal ? 'CT' : 'TIDE') + '   /   NORTH GATE', 0, 40.7, 1.6, '#303b4c', 17)
    c.restore()
  }
  tracks(c, -.9, -13, 38)
  tracks(c, -32.77, -42, 37)
  // Bright corners sit exactly on the legal plant bounds at both sites.
  if (defusal) for (const s of FOUNDRY.sites) {
    const { x, z, w, d } = s
    c.save()
    c.translate(x, z)
    fill(c, s.id === 'A' ? '#cb512baf' : '#117d95b0', -w / 2, -d / 2, w, d)
    for (const u of [-1, 1]) {
      for (let i = 0; i < d; i += .75) fill(c, paper, u * (w / 2 - .125) - .111, i - d / 2, .22, .51)
      for (let i = 0; i < w; i += .66) fill(c, paper, i - w / 2, u * (d / 2 - .125) - .111, .45, .22)
      for (const v of [-1, 1]) {
        const cx = (w / 2 - .205) * u, cz = (d / 2 - .205) * v
        fill(c, safety, cx, cz, -.39 * u, -1.61 * v)
        fill(c, safety, cx, cz, -1.61 * u, -.39 * v)
      }
    }
    circle(c, 0, 0, 2.76, paper)
    circle(c, 0, 0, 2.57, accent(s.id === 'A'))
    label(c, s.id, 0, .26, 5.2, paper, 4.5)
    for (let j = 0; j < 2; j++) {
      label(c, 'PLANT  ZONE', 0, 4.26, 1.14, paper, 6.8)
      c.rotate(Math.PI)
    }
    c.restore()
  }
  for (let i = 0; i < 16500; i++)
    fill(c, i % 2 ? '#efdebc3d' : '#28162325', r() * 72 - 36, r() * 86 - 43, .02 + r() * .23, .04 + r() * .06)
}
